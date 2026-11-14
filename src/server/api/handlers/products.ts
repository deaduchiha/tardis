import { ORPCError } from '@orpc/server';
import { and, desc, eq, inArray, isNotNull, like, ne, or, sql } from 'drizzle-orm';
import z from 'zod';
import { formatCustomerName } from '@/lib/customer-name';
import { authMiddleware, requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query';
import { customers, invoiceItems, invoices, productItems, products } from '@/server/db/schema';

/** Buy prices are for staff who manage money; technicians only see sell data. */
function hideCosts<T extends object>(role: string | undefined, row: T): T {
  if (role !== 'technician') return row;
  return { ...row, boughtPrice: 0, lastBoughtPrice: null } as T;
}

const getProducts = authMiddleware
  .input(listQueryInputSchema(products))
  .handler(async ({ input, context }) => {
    // Filtering or sorting by a hidden cost would reveal it one comparison at a time
    const costFields = ['boughtPrice', 'lastBoughtPrice'];
    if (
      context.user?.role === 'technician' &&
      (costFields.includes(input.sort?.field ?? '') ||
        costFields.some((f) => (input.filters as Record<string, unknown> | undefined)?.[f] != null))
    ) {
      throw new ORPCError('FORBIDDEN', { message: 'شما دسترسی به این بخش را ندارید' });
    }
    const { items, pagination } = await runListQuery({
      table: products,
      input,
      searchColumns: ['name'],
      defaultSort: { field: 'id', direction: 'desc' },
    });

    // Compute aggregate unitCount / inventoryValue for products that use subProducts
    const subProductIds = items.filter((p) => (p as any).hasSubProducts).map((p) => p.id);

    let aggregates = new Map<number, { unitCount: number; inventoryValue: number }>();
    if (subProductIds.length > 0) {
      const rows = await db
        .select({
          productId: productItems.productId,
          unitCount:
            sql<number>`coalesce(sum(case when ${productItems.status} = 'in_stock' and (${productItems.invoiceItemId} is null or ${invoiceItems.kind} <> 'sell') then 1 else 0 end), 0)`.as(
              'unitCount',
            ),
          inventoryValue:
            sql<number>`coalesce(sum(case when ${productItems.status} = 'in_stock' and (${productItems.invoiceItemId} is null or ${invoiceItems.kind} <> 'sell') then ${productItems.price} else 0 end), 0)`.as(
              'inventoryValue',
            ),
        })
        .from(productItems)
        .leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id))
        .where(inArray(productItems.productId, subProductIds))
        .groupBy(productItems.productId);

      aggregates = new Map(
        rows.map((r) => [
          r.productId,
          { unitCount: r.unitCount, inventoryValue: r.inventoryValue },
        ]),
      );
    }

    const data = items.map((p) => {
      const hasSub = (p as any).hasSubProducts;
      const baseQty = p.qty ?? 0;
      const baseSellPrice = p.price ?? 0;

      if (!hasSub) {
        return {
          ...hideCosts(context.user?.role, p),
          unitCount: baseQty,
          inventoryValue: baseQty * baseSellPrice,
        };
      }

      const agg = aggregates.get(p.id) ?? { unitCount: 0, inventoryValue: 0 };
      return {
        ...hideCosts(context.user?.role, p),
        unitCount: agg.unitCount,
        inventoryValue: agg.inventoryValue,
      };
    });

    // Compute category totals across ALL matching products (ignoring pagination)
    const categoryConditions: any[] = [];

    // Apply category filter if present
    if (input.filters && (input.filters as any).category) {
      const catFilter = (input.filters as any).category;
      if (catFilter && typeof catFilter === 'object' && 'eq' in catFilter && catFilter.eq) {
        categoryConditions.push(eq(products.category, catFilter.eq as any));
      }
    }

    // Apply name search if present
    if (input.search && input.search.trim()) {
      categoryConditions.push(like(products.name, `%${input.search.trim()}%`));
    }

    const categoryWhere = categoryConditions.length
      ? and(...(categoryConditions as any))
      : undefined;

    const categoryRows = await db
      .select({
        category: products.category,
        count: sql<number>`count(*)`.as('count'),
      })
      .from(products)
      .where(categoryWhere)
      .groupBy(products.category);

    const totalsByCategory = {
      secondHand: 0,
      new: 0,
      accessory: 0,
    };
    for (const row of categoryRows) {
      if (row.category === 'secondHand') totalsByCategory.secondHand = row.count;
      else if (row.category === 'new') totalsByCategory.new = row.count;
      else if (row.category === 'accessory') totalsByCategory.accessory = row.count;
    }

    return {
      success: true,
      data,
      pagination,
      totalsByCategory,
    };
  });

const getProduct = authMiddleware
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const product = await db.select().from(products).where(eq(products.id, input.id)).get();

    if (!product) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Product not found',
      });
    }

    return {
      success: true,
      product: hideCosts(context.user?.role, product),
    };
  });

const createOrUpdateProduct = requirePermission('page:products:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1).optional(),
      name: z.string().trim().min(1),
      category: z.enum(['secondHand', 'new', 'accessory']),
      hasSubProducts: z.boolean().optional(),
      qty: z.coerce.number().int().min(0).default(0),
      boughtPrice: z.coerce.number().int().min(0).default(0),
      price: z.coerce.number().int().min(0),
    }),
  )
  .handler(async ({ input }) => {
    if (input.id) {
      const [product] = await db
        .update(products)
        .set({
          name: input.name,
          category: input.category,
          hasSubProducts: input.hasSubProducts ?? false,
          qty: input.qty,
          // Serial products: cost is the weighted average maintained by purchases — keep it
          ...(input.hasSubProducts ? {} : { boughtPrice: input.boughtPrice }),
          price: input.price,
        })
        .where(eq(products.id, input.id))
        .returning();

      if (!product) {
        throw new ORPCError('NOT_FOUND', {
          message: 'Product not found',
        });
      }

      return {
        success: true,
        product,
      };
    }

    const [product] = await db
      .insert(products)
      .values({
        name: input.name,
        category: input.category,
        hasSubProducts: input.hasSubProducts ?? false,
        qty: input.qty,
        boughtPrice: input.hasSubProducts ? 0 : input.boughtPrice,
        price: input.price,
      })
      .returning();

    if (!product) {
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'Failed to create product',
      });
    }

    return {
      success: true,
      product,
    };
  });

const deleteProduct = requirePermission('page:products:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const existing = await db.select().from(products).where(eq(products.id, input.id)).get();

    if (!existing) {
      throw new ORPCError('NOT_FOUND', {
        message: 'محصول یافت نشد',
      });
    }

    // invoice_items.productId and product_items.productId reference products.id
    // without ON DELETE CASCADE — hard delete would hit SQLITE_CONSTRAINT_FOREIGNKEY.
    const usedOnInvoice = await db
      .select({ id: invoiceItems.id })
      .from(invoiceItems)
      .where(eq(invoiceItems.productId, input.id))
      .limit(1)
      .get();

    if (usedOnInvoice) {
      throw new ORPCError('BAD_REQUEST', {
        message:
          'این محصول در فاکتور ثبت شده و قابل حذف نیست. برای حفظ تاریخچه فروش/خرید، محصول را حذف نکنید.',
      });
    }

    const linkedUnit = await db
      .select({ id: productItems.id })
      .from(productItems)
      .where(and(eq(productItems.productId, input.id), isNotNull(productItems.invoiceItemId)))
      .limit(1)
      .get();

    if (linkedUnit) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'این محصول زیرمحصول متصل به فاکتور دارد و قابل حذف نیست.',
      });
    }

    const product = await db.transaction(async (tx) => {
      // Safe: no invoice history — remove leftover in-stock units, then the product
      await tx.delete(productItems).where(eq(productItems.productId, input.id));

      const [deleted] = await tx.delete(products).where(eq(products.id, input.id)).returning();

      return deleted;
    });

    if (!product) {
      throw new ORPCError('NOT_FOUND', {
        message: 'محصول یافت نشد',
      });
    }

    return {
      success: true,
      product,
    };
  });

const getProductStats = authMiddleware
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const product = await db.select().from(products).where(eq(products.id, input.id)).get();

    if (!product) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Product not found',
      });
    }

    // Ignore canceled invoices in stats
    const statusCond = ne(invoices.status, 'canceled');

    const sellAgg = await db
      .select({
        soldQty: sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('soldQty'),
        soldAmount: sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('soldAmount'),
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(eq(invoiceItems.productId, input.id), eq(invoiceItems.kind, 'sell'), statusCond))
      .get();

    const buyAgg = await db
      .select({
        boughtQty: sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('boughtQty'),
        boughtAmount: sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('boughtAmount'),
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(eq(invoiceItems.productId, input.id), eq(invoiceItems.kind, 'buy'), statusCond))
      .get();

    const invoiceCount = sql<number>`count(distinct ${invoices.id})`.as('invoiceCount');
    const totalAmount = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('totalAmount');

    const customerRows = await db
      .select({
        id: customers.id,
        firstName: customers.firstName,
        lastName: customers.lastName,
        phone: customers.phone,
        invoiceCount,
        totalAmount,
      })
      .from(invoiceItems)
      .innerJoin(invoices, and(eq(invoices.id, invoiceItems.invoiceId), statusCond))
      .innerJoin(customers, eq(customers.id, invoices.customerId))
      .where(and(eq(invoiceItems.productId, input.id), eq(invoiceItems.kind, 'sell')))
      .groupBy(customers.id)
      .orderBy(desc(totalAmount));

    const customersWithName = customerRows.map((row) => ({
      ...row,
      name: formatCustomerName(row),
    }));

    let unitCountInStock = 0;
    let inventoryValue = 0;
    if ((product as any).hasSubProducts) {
      const unitAgg = await db
        .select({
          count: sql<number>`count(*)`.as('count'),
          value: sql<number>`coalesce(sum(${productItems.price}), 0)`.as('value'),
        })
        .from(productItems)
        .leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id))
        .where(
          and(
            eq(productItems.productId, input.id),
            eq(productItems.status, 'in_stock'),
            or(sql`${productItems.invoiceItemId} IS NULL`, ne(invoiceItems.kind, 'sell')),
          ),
        )
        .get();
      unitCountInStock = Number(unitAgg?.count ?? 0);
      inventoryValue = Number(unitAgg?.value ?? 0);
    } else {
      unitCountInStock = product.qty ?? 0;
      inventoryValue = unitCountInStock * (product.price ?? 0);
    }

    return {
      success: true,
      product,
      totals: {
        soldQty: sellAgg?.soldQty ?? 0,
        soldAmount: sellAgg?.soldAmount ?? 0,
        boughtQty: buyAgg?.boughtQty ?? 0,
        boughtAmount: buyAgg?.boughtAmount ?? 0,
        unitCountInStock,
        inventoryValue,
      },
      customers: customersWithName,
    };
  });

const getProductInvoices = authMiddleware
  .input(
    z.object({
      productId: z.coerce.number().int().min(1),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(10),
      kind: z.enum(['all', 'sell', 'buy']).optional().default('all'),
      status: z.enum(['all', 'draft', 'paid', 'canceled']).optional().default('all'),
    }),
  )
  .handler(async ({ input }) => {
    const product = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, input.productId))
      .get();

    if (!product) {
      throw new ORPCError('NOT_FOUND', {
        message: 'محصول یافت نشد',
      });
    }

    const conditions = [eq(invoiceItems.productId, input.productId)];

    if (input.kind === 'sell' || input.kind === 'buy')
      conditions.push(eq(invoiceItems.kind, input.kind));
    else conditions.push(inArray(invoiceItems.kind, ['sell', 'buy']));

    if (input.status !== 'all') conditions.push(eq(invoices.status, input.status));

    const whereClause = and(...conditions);

    const productQty = sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('productQty');
    const productAmount = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as(
      'productAmount',
    );

    const countRow = await db
      .select({
        total: sql<number>`count(distinct ${invoices.id})`.as('total'),
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(whereClause)
      .get();

    const total = Number(countRow?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / input.pageSize));
    const offset = (input.page - 1) * input.pageSize;

    const rows = await db
      .select({
        id: invoices.id,
        type: invoices.type,
        status: invoices.status,
        createdDate: invoices.createdDate,
        totalPrice: invoices.totalPrice,
        paidAmount: invoices.paidAmount,
        customerId: invoices.customerId,
        customerFirstName: customers.firstName,
        customerLastName: customers.lastName,
        customerPhone: customers.phone,
        productQty,
        productAmount,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .leftJoin(customers, eq(customers.id, invoices.customerId))
      .where(whereClause)
      .groupBy(invoices.id)
      .orderBy(desc(invoices.id))
      .limit(input.pageSize)
      .offset(offset);

    const items = rows.map((row) => {
      const customer =
        row.customerId != null
          ? {
              id: row.customerId,
              firstName: row.customerFirstName ?? '',
              lastName: row.customerLastName ?? '',
              phone: row.customerPhone ?? null,
              name: formatCustomerName({
                firstName: row.customerFirstName ?? '',
                lastName: row.customerLastName ?? '',
              }),
            }
          : null;

      return {
        id: row.id,
        type: row.type,
        status: row.status,
        createdDate: row.createdDate,
        totalPrice: row.totalPrice,
        paidAmount: row.paidAmount,
        productQty: Number(row.productQty ?? 0),
        productAmount: Number(row.productAmount ?? 0),
        customer,
      };
    });

    return {
      success: true,
      items,
      pagination: {
        page: input.page,
        pageSize: input.pageSize,
        total,
        totalPages,
      },
    };
  });

const getProductUnits = authMiddleware
  .input(
    z.object({
      productId: z.coerce.number().int().min(1),
      /**
       * When true, only return units that are currently available for sale/use:
       * - status = 'in_stock'
       * - not sold: either invoiceItemId IS NULL (e.g. manually added) or linked to a *buy* invoice item (came from buy)
       */
      onlyAvailable: z.boolean().optional().default(false),
      /**
       * Always include these unit ids (same product) even when onlyAvailable — e.g. the row's selected
       * serial while editing a sell invoice (unit is linked to this invoice and otherwise excluded).
       */
      includeUnitIds: z.array(z.coerce.number().int().min(1)).max(50).optional(),
      /** Search in serialNumber and description (API-side, use with debounce on client). */
      search: z
        .string()
        .trim()
        .transform((s) => s || undefined)
        .optional(),
      /**
       * When `onlyAvailable` is false: narrow listed units (e.g. product detail table).
       * Ignored when `onlyAvailable` is true (invoice unit picker).
       */
      stockFilter: z.enum(['all', 'in_stock', 'sold']).optional().default('all'),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(10),
    }),
  )
  .handler(async ({ input, context }) => {
    const baseCondition = eq(productItems.productId, input.productId);
    const availableOnlyCondition = and(
      baseCondition,
      eq(productItems.status, 'in_stock'),
      or(sql`${productItems.invoiceItemId} IS NULL`, ne(invoiceItems.kind, 'sell')),
    );
    const soldOnlyCondition = and(baseCondition, eq(invoiceItems.kind, 'sell'));
    const includeIds = input.includeUnitIds?.filter(Boolean) ?? [];
    const includeExtraCondition = includeIds.length
      ? and(baseCondition, inArray(productItems.id, includeIds))
      : undefined;

    const withAvailability = input.onlyAvailable
      ? includeExtraCondition
        ? or(availableOnlyCondition, includeExtraCondition)
        : availableOnlyCondition
      : input.stockFilter === 'in_stock'
        ? availableOnlyCondition
        : input.stockFilter === 'sold'
          ? soldOnlyCondition
          : baseCondition;

    const searchTerm = input.search?.trim();
    const searchCondition = searchTerm
      ? or(
          like(productItems.serialNumber, `%${searchTerm}%`),
          like(productItems.description, `%${searchTerm}%`),
        )
      : undefined;
    const whereClause = searchCondition ? and(withAvailability, searchCondition) : withAvailability;

    const baseQuery = db
      .select({
        id: productItems.id,
        productId: productItems.productId,
        serialNumber: productItems.serialNumber,
        price: productItems.price,
        boughtPrice: productItems.boughtPrice,
        partnerPrice: productItems.partnerPrice,
        description: productItems.description,
        invoiceItemId: productItems.invoiceItemId,
        createdAt: productItems.createdAt,
        updatedAt: productItems.updatedAt,
        linkedItemKind: invoiceItems.kind,
        invoiceId: invoiceItems.invoiceId,
      })
      .from(productItems)
      .leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id))
      .where(whereClause)
      .orderBy(desc(productItems.id));

    // When onlyAvailable (e.g. sell form dropdown), return all matching units without pagination.
    const usePagination = !input.onlyAvailable;
    const [rows, countResult] = await Promise.all([
      usePagination
        ? baseQuery.limit(input.pageSize).offset((input.page - 1) * input.pageSize)
        : baseQuery,
      usePagination
        ? db
            .select({ total: sql<number>`count(*)` })
            .from(productItems)
            .leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id))
            .where(whereClause)
            .get()
        : Promise.resolve(null),
    ]);

    const total = usePagination ? Number(countResult?.total ?? 0) : rows.length;
    const totalPages = usePagination ? Math.max(1, Math.ceil(total / input.pageSize)) : 1;

    const items = rows.map((row) => {
      const { linkedItemKind, invoiceId, ...rest } = row;
      return {
        ...hideCosts(context.user?.role, rest),
        isSold: linkedItemKind === 'sell',
        invoiceId: invoiceId ?? null,
        invoiceKind: linkedItemKind === 'sell' || linkedItemKind === 'buy' ? linkedItemKind : null,
      };
    });

    return {
      success: true,
      items,
      pagination: {
        page: input.page,
        pageSize: input.pageSize,
        total,
        totalPages,
      },
    };
  });

const createOrUpdateProductUnit = requirePermission('page:products:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1).optional(),
      productId: z.coerce.number().int().min(1),
      serialNumber: z.string().trim().min(1).optional().nullable(),
      price: z.coerce.number().int().min(0),
      boughtPrice: z.coerce.number().int().min(0),
      partnerPrice: z.coerce.number().int().min(0).optional().nullable(),
      description: z.string().trim().optional().nullable(),
    }),
  )
  .handler(async ({ input }) => {
    return db.transaction(async (tx) => {
      if (input.id) {
        const existing = await tx
          .select()
          .from(productItems)
          .where(eq(productItems.id, input.id))
          .get();

        if (!existing) {
          throw new ORPCError('NOT_FOUND', { message: 'Product unit not found' });
        }

        const [updated] = await tx
          .update(productItems)
          .set({
            serialNumber: input.serialNumber ?? null,
            price: input.price,
            boughtPrice: input.boughtPrice,
            partnerPrice: input.partnerPrice ?? null,
            description: input.description ?? null,
          })
          .where(eq(productItems.id, input.id))
          .returning();

        if (!updated) {
          throw new ORPCError('INTERNAL_SERVER_ERROR', {
            message: 'Failed to update product unit',
          });
        }

        return {
          success: true,
          item: updated,
        };
      }

      const [created] = await tx
        .insert(productItems)
        .values({
          productId: input.productId,
          serialNumber: input.serialNumber ?? null,
          price: input.price,
          boughtPrice: input.boughtPrice,
          partnerPrice: input.partnerPrice ?? null,
          description: input.description ?? null,
        })
        .returning();

      if (!created) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'Failed to create product unit' });
      }

      const productRow = await tx
        .select()
        .from(products)
        .where(eq(products.id, created.productId))
        .get();

      if (productRow) {
        await tx
          .update(products)
          .set({ qty: (productRow.qty ?? 0) + 1 })
          .where(eq(products.id, created.productId));
      }

      return {
        success: true,
        item: created,
      };
    });
  });

const deleteProductUnit = requirePermission('page:products:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    return db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(productItems)
        .where(eq(productItems.id, input.id))
        .get();

      if (!existing) {
        throw new ORPCError('NOT_FOUND', { message: 'Product unit not found' });
      }

      if (existing.invoiceItemId != null) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'امکان حذف واحدی که در فاکتور استفاده شده وجود ندارد.',
        });
      }

      const [deleted] = await tx
        .delete(productItems)
        .where(eq(productItems.id, input.id))
        .returning();

      if (!deleted) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'Failed to delete product unit' });
      }

      const productRow = await tx
        .select()
        .from(products)
        .where(eq(products.id, existing.productId))
        .get();

      if (productRow) {
        await tx
          .update(products)
          .set({ qty: Math.max(0, (productRow.qty ?? 0) - 1) })
          .where(eq(products.id, existing.productId));
      }

      return {
        success: true,
        item: deleted,
      };
    });
  });

const bulkUpdatePrices = requirePermission('page:products:write')
  .input(
    z.object({
      scope: z.enum(['all', 'selected', 'category']),
      productIds: z.array(z.coerce.number().int().min(1)).optional(),
      category: z.enum(['secondHand', 'new', 'accessory']).optional(),
      mode: z.enum(['percent', 'fixed']),
      direction: z.enum(['increase', 'decrease']),
      value: z.coerce.number().min(0),
    }),
  )
  .handler(async ({ input }) => {
    if (input.scope === 'selected' && (!input.productIds || input.productIds.length === 0)) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'برای تغییر گروهی انتخاب‌شده، حداقل یک محصول را انتخاب کنید.',
      });
    }
    if (input.scope === 'category' && !input.category) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'برای تغییر بر اساس دسته، دسته را انتخاب کنید.',
      });
    }
    if (input.mode === 'percent' && input.value > 100) {
      throw new ORPCError('BAD_REQUEST', { message: 'درصد نمی‌تواند بیشتر از ۱۰۰ باشد.' });
    }

    const conditions: ReturnType<typeof eq>[] = [];
    if (input.scope === 'selected' && input.productIds?.length) {
      conditions.push(inArray(products.id, input.productIds));
    }
    if (input.scope === 'category' && input.category) {
      conditions.push(eq(products.category, input.category));
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const list = await db
      .select({
        id: products.id,
        price: products.price,
        hasSubProducts: products.hasSubProducts,
      })
      .from(products)
      .where(where);

    if (list.length === 0) {
      throw new ORPCError('BAD_REQUEST', { message: 'هیچ محصولی برای به‌روزرسانی یافت نشد.' });
    }

    const computeNewPrice = (currentPrice: number) => {
      const delta =
        input.mode === 'percent' ? Math.round((currentPrice * input.value) / 100) : input.value;
      return Math.max(
        0,
        input.direction === 'increase' ? currentPrice + delta : currentPrice - delta,
      );
    };

    let updated = 0;
    for (const row of list) {
      const newProductPrice = computeNewPrice(row.price ?? 0);
      await db.update(products).set({ price: newProductPrice }).where(eq(products.id, row.id));
      updated += 1;

      // For products with sub-products, also update each unit's price (sub-products table).
      if (row.hasSubProducts) {
        const units = await db
          .select({ id: productItems.id, price: productItems.price })
          .from(productItems)
          .where(eq(productItems.productId, row.id));
        for (const unit of units) {
          const newUnitPrice = computeNewPrice(unit.price ?? 0);
          await db
            .update(productItems)
            .set({ price: newUnitPrice })
            .where(eq(productItems.id, unit.id));
        }
      }
    }

    return {
      success: true,
      updatedCount: updated,
    };
  });

export default {
  getProducts,
  getProduct,
  getProductUnits,
  createOrUpdateProductUnit,
  deleteProductUnit,
  createOrUpdateProduct,
  deleteProduct,
  getProductStats,
  getProductInvoices,
  bulkUpdatePrices,
};
