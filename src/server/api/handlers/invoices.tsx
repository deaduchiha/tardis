import type { InvoiceStatus, InvoiceType } from './invoice-balance';
import { ORPCError } from '@orpc/server';
import { and, eq, inArray, like, notExists, notInArray, or, sql } from 'drizzle-orm';
import z from 'zod';
import { formatCustomerName } from '@/lib/customer-name';
import { staffSharesSchema } from '@/lib/invoice-staff';
import {
  getInvoiceBalanceEffect,
  getSettlementBalanceDelta,
} from '@/server/api/handlers/invoice-balance';
import {
  applyRepairToolItems,
  restoreInvoicePartUsages,
} from '@/server/api/handlers/invoice-repair';
import { authMiddleware, requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query';
import {
  banks,
  customers,
  invoiceItems,
  invoicePartUsages,
  invoices,
  invoiceStaff,
  partItems,
  parts,
  productItems,
  products,
} from '@/server/db/schema';
import { getJobCost, recomputeJobCost } from '@/server/services/job-cost';
import { listInvoiceStaff, replaceInvoiceStaff } from '@/server/services/invoice-staff';
import { cancelPurchase, payPurchase, syncJobInternalCost } from '@/server/services/purchases';

const getInvoices = requirePermission('page:invoices')
  .input(
    listQueryInputSchema(invoices).extend({
      /** true → only invoices nobody is responsible for */
      unassigned: z.boolean().optional(),
      /** Invoice types to leave out (e.g. the invoices page hides purchases) */
      excludeTypes: z.array(z.enum(['sell', 'service', 'repair', 'buy'])).optional(),
    }),
  )
  .handler(async ({ input }) => {
    let extraSearchConditions: any[] = [];
    if (input.search?.trim()) {
      const q = `%${input.search.trim()}%`;
      const customerRows = await db
        .select({ id: customers.id })
        .from(customers)
        .where(
          or(like(customers.firstName, q), like(customers.lastName, q), like(customers.phone, q)),
        );
      const customerIds = customerRows.map((c) => c.id);
      if (customerIds.length) extraSearchConditions = [inArray(invoices.customerId, customerIds)];
    }

    const { items, pagination } = await runListQuery({
      table: invoices,
      input,
      searchColumns: ['description'],
      extraSearchConditions: extraSearchConditions.length ? extraSearchConditions : undefined,
      extraWhere: and(
        input.unassigned
          ? notExists(
              db
                .select({ one: sql`1` })
                .from(invoiceStaff)
                .where(eq(invoiceStaff.invoiceId, invoices.id)),
            )
          : undefined,
        input.excludeTypes?.length ? notInArray(invoices.type, input.excludeTypes) : undefined,
      ),
      defaultSort: { field: 'id', direction: 'desc' },
    });

    const customerIds = Array.from(
      new Set(items.map((i) => i.customerId).filter((id): id is number => id != null)),
    );
    let customerMap = new Map<
      number,
      {
        firstName: string;
        lastName: string;
        name: string;
        phone: string | null;
      }
    >();
    if (customerIds.length) {
      const customerRows = await db
        .select({
          id: customers.id,
          firstName: customers.firstName,
          lastName: customers.lastName,
          phone: customers.phone,
        })
        .from(customers)
        .where(inArray(customers.id, customerIds));
      customerMap = new Map(
        customerRows.map((c) => [
          c.id,
          {
            firstName: c.firstName,
            lastName: c.lastName,
            name: formatCustomerName(c),
            phone: c.phone ?? null,
          },
        ]),
      );
    }

    const staffByInvoice = await listInvoiceStaff(
      db,
      items.map((item) => item.id),
    );

    const data = items.map((inv) => {
      const customer = inv.customerId != null ? (customerMap.get(inv.customerId) ?? null) : null;
      return {
        ...inv,
        customer,
        staff: staffByInvoice.get(inv.id) ?? [],
      };
    });

    return {
      success: true,
      data,
      pagination,
    };
  });

const getInvoice = requirePermission('page:invoices')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const invoice = await db.select().from(invoices).where(eq(invoices.id, input.id)).get();

    if (!invoice) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Invoice not found',
      });
    }

    const staff = (await listInvoiceStaff(db, [invoice.id])).get(invoice.id) ?? [];

    let customer: {
      firstName: string;
      lastName: string;
      name: string;
      phone: string | null;
    } | null = null;
    if (invoice.customerId != null) {
      const row = await db
        .select({
          firstName: customers.firstName,
          lastName: customers.lastName,
          phone: customers.phone,
        })
        .from(customers)
        .where(eq(customers.id, invoice.customerId))
        .get();
      if (row) {
        customer = {
          firstName: row.firstName,
          lastName: row.lastName,
          name: formatCustomerName(row),
          phone: row.phone ?? null,
        };
      }
    }

    const items = await db
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoice.id));

    // Attach related product unit (sub-product / serial) info, if any, to each invoice item
    let itemsWithUnit: any[] = items;

    if (items.length) {
      const itemIds = items.map((i) => i.id);

      // Load products for these items so we can expose hasSubProducts on each item.
      const productIds = Array.from(
        new Set(items.map((i) => i.productId).filter((id): id is number => id != null)),
      );

      let productMap = new Map<number, typeof products.$inferSelect>();
      if (productIds.length) {
        const productRows = await db
          .select()
          .from(products)
          .where(inArray(products.id, productIds));
        productMap = new Map(productRows.map((p) => [p.id, p]));
      }

      const unitRows = await db
        .select()
        .from(productItems)
        .where(inArray(productItems.invoiceItemId, itemIds));

      // Group all units by invoice item so that:
      // - Sell items (qty=1) can still use the first unit for convenience fields.
      // - Buy items (qty>=1) can access the full units[] array to rebuild sub-product metadata.
      const unitsByInvoiceItemId = new Map<number, (typeof productItems.$inferSelect)[]>();
      for (const u of unitRows) {
        if (u.invoiceItemId == null) continue;
        const existing = unitsByInvoiceItemId.get(u.invoiceItemId) ?? [];
        existing.push(u);
        unitsByInvoiceItemId.set(u.invoiceItemId, existing);
      }

      itemsWithUnit = items.map((it) => {
        const units = unitsByInvoiceItemId.get(it.id) ?? [];
        const first = units[0];
        const product = it.productId != null ? productMap.get(it.productId) : undefined;
        const hasSubProducts = product ? Boolean((product as any).hasSubProducts) : false;

        return {
          ...it,
          unitId: first?.id ?? null,
          unitSerialNumber: first?.serialNumber ?? null,
          unitPrice: first?.price ?? null,
          unitDescription: first?.description ?? null,
          unitBoughtPrice: first?.boughtPrice ?? null,
          productBoughtPrice: product?.boughtPrice ?? null,
          units,
          hasSubProducts,
        };
      });
    }

    const usageRows = await db
      .select({
        id: invoicePartUsages.id,
        partItemId: invoicePartUsages.partItemId,
        quantity: invoicePartUsages.quantity,
        unitPrice: invoicePartUsages.unitPrice,
        totalPrice: invoicePartUsages.totalPrice,
        usedByUserId: invoicePartUsages.usedByUserId,
        serial: partItems.serial,
        partId: partItems.partId,
        partName: parts.name,
        cost: invoicePartUsages.unitCost,
      })
      .from(invoicePartUsages)
      .innerJoin(partItems, eq(invoicePartUsages.partItemId, partItems.id))
      .innerJoin(parts, eq(partItems.partId, parts.id))
      .where(eq(invoicePartUsages.invoiceId, invoice.id));

    const repairToolItems = usageRows.map((row) => ({
      partItemId: row.partItemId,
      quantity: row.quantity,
      unitPrice: row.unitPrice,
      totalPrice: row.totalPrice,
      usedByUserId: row.usedByUserId,
      serial: row.serial,
      partId: row.partId,
      partName: row.partName,
      cost: row.cost,
      partLabel: row.serial ? `${row.partName} — ${row.serial}` : row.partName,
    }));

    return {
      success: true,
      invoice: { ...invoice, customer, staff },
      items: itemsWithUnit,
      repairToolItems,
      jobCost: await getJobCost(db, invoice.id),
    };
  });

const settleInvoice = requirePermission('page:invoices')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
      deliveryDate: z.coerce.date().optional(),
    }),
  )
  .handler(async ({ input }) => {
    const target = await db
      .select({ type: invoices.type, bankId: invoices.bankId, status: invoices.status })
      .from(invoices)
      .where(eq(invoices.id, input.id))
      .get();
    if (!target) throw new ORPCError('NOT_FOUND', { message: 'فاکتور یافت نشد' });
    if (target.type === 'buy') {
      if (target.bankId == null) {
        throw new ORPCError('BAD_REQUEST', {
          message:
            'حساب بانکی این خرید مشخص نیست؛ پرداخت را از صفحه خریدها با انتخاب حساب ثبت کنید',
        });
      }
      // Purchases keep stock/cost/bank consistent in one place
      const { invoice } = await payPurchase(db, { id: input.id });
      return { success: true, invoice };
    }

    return db.transaction(async (tx) => {
      const invoice = await tx.select().from(invoices).where(eq(invoices.id, input.id)).get();

      if (!invoice) throw new ORPCError('NOT_FOUND', { message: 'فاکتور یافت نشد' });

      // Settling is idempotent: a paid invoice keeps its delivery date, because moving it
      // would silently move the job's commission into another month
      if (invoice.status === 'paid') return { success: true, invoice };

      let balanceDelta: number;
      try {
        balanceDelta = getSettlementBalanceDelta({
          status: invoice.status as InvoiceStatus,
          type: invoice.type as InvoiceType,
          totalPrice: invoice.totalPrice ?? 0,
          repairIsConsumable: invoice.repairIsConsumable,
        });
      } catch {
        throw new ORPCError('BAD_REQUEST', { message: 'فاکتور لغوشده قابل تسویه نیست' });
      }

      if (balanceDelta !== 0) {
        if (invoice.bankId == null)
          throw new ORPCError('BAD_REQUEST', {
            message: 'برای تسویه، حساب بانکی فاکتور باید مشخص باشد',
          });

        const bank = await tx.select().from(banks).where(eq(banks.id, invoice.bankId)).get();

        if (!bank)
          throw new ORPCError('BAD_REQUEST', {
            message: 'حساب بانکی این فاکتور یافت نشد',
          });

        await tx
          .update(banks)
          .set({ balance: bank.balance + balanceDelta })
          .where(eq(banks.id, bank.id));
      }

      const [updated] = await tx
        .update(invoices)
        .set({
          status: 'paid',
          paidAmount: invoice.totalPrice ?? 0,
          deliveryDate: input.deliveryDate ?? new Date(),
        })
        .where(eq(invoices.id, input.id))
        .returning();

      return {
        success: true,
        invoice: updated!,
      };
    });
  });

const serviceItemSchema = z.object({
  name: z.string().trim().min(1),
  price: z.coerce.number().int().min(0),
});

const repairItemSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  price: z.coerce.number().int().min(0),
});

const repairToolItemSchema = z.object({
  partItemId: z.coerce.number().int().min(1),
  quantity: z.coerce.number().int().min(1),
  unitPrice: z.coerce.number().int().min(0),
});

const sellItemSchema = z
  .object({
    productId: z.coerce.number().int().min(1).optional().nullable(),
    /** Free-text متفرقه line when productId is absent */
    customName: z.string().trim().min(1).optional(),
    qty: z.coerce.number().int().min(1),
    price: z.coerce.number().int().min(0),
    /**
     * Optional physical unit (sub-product / serial) to attach to this sell item.
     * For products with hasSubProducts=true, the UI enforces qty=1 and requires a unitId.
     */
    unitId: z.coerce.number().int().min(1).optional(),
  })
  .superRefine((val, ctx) => {
    const hasProduct = val.productId != null && val.productId > 0;
    const hasCustom = Boolean(val.customName?.trim());
    if (!hasProduct && !hasCustom) {
      ctx.addIssue({
        code: 'custom',
        message: 'انتخاب محصول یا وارد کردن نام متفرقه الزامی است',
        path: ['productId'],
      });
    }
    if (!hasProduct && val.unitId != null) {
      ctx.addIssue({
        code: 'custom',
        message: 'محصول متفرقه نمی‌تواند زیرمحصول داشته باشد',
        path: ['unitId'],
      });
    }
  });

function isCatalogSellItem(
  item: z.infer<typeof sellItemSchema>,
): item is z.infer<typeof sellItemSchema> & { productId: number } {
  return item.productId != null && item.productId > 0;
}

const buyItemSchema = z.object({
  productId: z.coerce.number().int().min(1),
  qty: z.coerce.number().int().min(1),
  price: z.coerce.number().int().min(0),
  /**
   * Optional details for each physical unit when buying products that have sub-products.
   * When provided, units.length must equal qty.
   */
  units: z
    .array(
      z.object({
        serialNumber: z.string().trim().min(1).optional().nullable(),
        price: z.coerce.number().int().min(0).optional(),
        description: z.string().trim().optional().nullable(),
      }),
    )
    .optional(),
});

const createOrUpdateInvoiceInput = z.object({
  id: z.coerce.number().int().min(1).optional(),
  deliveryDate: z.coerce.date().optional(),
  createdDate: z.coerce.date().optional(),
  discount: z.coerce.number().int().min(0).default(0),
  paidAmount: z.coerce.number().int().min(0).default(0),
  description: z.string().trim().optional(),
  type: z.enum(['sell', 'service', 'repair', 'buy']),
  repairIsConsumable: z.boolean().optional(),
  /** Optional cost amount; only for sell, service, repair. Ignored for buy. */
  costAmount: z.coerce.number().int().min(0).optional(),
  /**
   * Internal supplier cost of a service/repair job. Never shown to the customer.
   * Omitted = leave the linked supplier bill as is; null or amount 0 = remove it.
   */
  internalCost: z
    .object({
      supplierId: z.coerce.number().int().min(1).nullable().optional(),
      amount: z.coerce.number().int().min(0),
      description: z.string().trim().max(200).optional(),
    })
    .nullable()
    .optional(),
  customerId: z.coerce.number().int().min(1).optional(),
  /** Technicians and their shares. Omitted keeps the current ones; [] clears them. */
  staff: staffSharesSchema.optional(),
  bankId: z.coerce.number().int().min(1).optional(),
  status: z.enum(['draft', 'paid', 'canceled']).optional(),
  serviceItems: z.array(serviceItemSchema).optional(),
  repairItems: z.array(repairItemSchema).optional(),
  /** قطعات مصرفی — فقط برای فاکتور تعمیر */
  repairToolItems: z.array(repairToolItemSchema).optional(),
  sellItems: z.array(sellItemSchema).optional(),
  buyItems: z.array(buyItemSchema).optional(),
});

/**
 * Quick (re)assignment of who worked on invoices (the commission basis) without touching
 * items, status or payments. Several technicians can share a job. Open to anyone who can
 * manage invoices.
 */
const assignStaff = requirePermission('page:invoices')
  .input(
    z.object({
      invoiceIds: z.array(z.coerce.number().int().min(1)).min(1).max(200),
      /** Shares must add up to 100%; [] clears the assignment */
      staff: staffSharesSchema,
    }),
  )
  .handler(async ({ input }) => {
    const rows = await db
      .select({ id: invoices.id, type: invoices.type })
      .from(invoices)
      .where(inArray(invoices.id, input.invoiceIds));
    const eligible = rows
      .filter((row) => ['sell', 'service', 'repair'].includes(row.type))
      .map((row) => row.id);
    if (!eligible.length) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'کارشناس فقط برای فاکتور فروش، سرویس یا تعمیر قابل تعیین است',
      });
    }
    await db.transaction(async (tx) => {
      for (const invoiceId of eligible) await replaceInvoiceStaff(tx, invoiceId, input.staff);
    });
    return {
      success: true as const,
      updated: eligible.length,
      skipped: input.invoiceIds.length - eligible.length,
    };
  });

const createOrUpdateInvoice = requirePermission('page:invoices')
  .input(createOrUpdateInvoiceInput)
  .handler(async ({ input, context }) => {
    if (input.type === 'buy') {
      throw new ORPCError('BAD_REQUEST', { message: 'خرید را از بخش «خریدها» ثبت یا ویرایش کنید' });
    }
    return db.transaction(async (tx) => {
      const isUpdate = !!input.id;
      let costSnapshots = new Map<number, number | null>();

      // Load original invoice when updating so we can correctly adjust bank balance deltas
      let originalInvoice: typeof invoices.$inferSelect | null = null;
      if (isUpdate && input.id) {
        originalInvoice =
          (await tx.select().from(invoices).where(eq(invoices.id, input.id)).get()) ?? null;

        if (!originalInvoice) {
          throw new ORPCError('NOT_FOUND', { message: 'Invoice not found' });
        }

        // Restore part stock from previous repair tool usages before applying the new set
        costSnapshots = await restoreInvoicePartUsages(tx, input.id);
      }

      if (originalInvoice?.type === 'buy')
        throw new ORPCError('BAD_REQUEST', { message: 'خرید را از بخش خریدها ویرایش کنید' });
      if (originalInvoice?.repairIsConsumable && input.type !== 'repair')
        throw new ORPCError('BAD_REQUEST', { message: 'نوع هزینه تعمیر قدیمی قابل تغییر نیست' });
      if (originalInvoice?.status === 'canceled')
        throw new ORPCError('BAD_REQUEST', { message: 'فاکتور لغوشده قابل ویرایش نیست' });
      if (
        input.repairIsConsumable !== undefined &&
        Boolean(input.repairIsConsumable) !== Boolean(originalInvoice?.repairIsConsumable)
      )
        throw new ORPCError('BAD_REQUEST', {
          message: 'هزینه تعمیر جدید را از بخش خریدها ثبت کنید؛ نوع هزینه قدیمی قابل تغییر نیست',
        });
      const derivedCost =
        (input.type === 'service' || input.type === 'repair') &&
        !originalInvoice?.repairIsConsumable &&
        (!originalInvoice || originalInvoice.costSource === 'derived');
      if (input.buyItems?.length || (input.type !== 'sell' && input.sellItems?.length))
        throw new ORPCError('BAD_REQUEST', { message: 'نوع اقلام با نوع فاکتور مطابقت ندارد' });
      if (input.status === 'canceled')
        throw new ORPCError('BAD_REQUEST', {
          message: 'برای لغو فاکتور از عملیات لغو استفاده کنید',
        });
      if (
        originalInvoice &&
        ['service', 'repair'].includes(originalInvoice.type) &&
        !['service', 'repair'].includes(input.type)
      ) {
        const linked = await tx
          .select({ id: invoiceItems.id })
          .from(invoiceItems)
          .where(eq(invoiceItems.jobInvoiceId, originalInvoice.id))
          .limit(1);
        if (linked.length)
          throw new ORPCError('BAD_REQUEST', {
            message: 'این کار هزینه تأمین‌کننده دارد؛ نوع فاکتور قابل تغییر نیست',
          });
      }
      if (!input.bankId) {
        throw new ORPCError('BAD_REQUEST', { message: 'Bank is required' });
      }

      // Prepare items based on type
      const serviceItems = input.serviceItems ?? [];
      const repairItems = input.repairItems ?? [];
      const repairToolItems = input.type === 'repair' ? (input.repairToolItems ?? []) : [];
      const sellItems = input.sellItems ?? [];
      const buyItems = input.buyItems ?? [];

      // When editing, load original sell/buy items so we only apply stock delta (reverse original + apply new)
      const originalSellMap = new Map<number, number>();
      const originalBuyMap = new Map<number, number>();
      let existingItems: (typeof invoiceItems.$inferSelect)[] = [];
      if (isUpdate && input.id) {
        existingItems = await tx
          .select()
          .from(invoiceItems)
          .where(eq(invoiceItems.invoiceId, input.id));

        for (const row of existingItems) {
          if (row.kind === 'sell' && row.productId != null) {
            originalSellMap.set(
              row.productId,
              (originalSellMap.get(row.productId) ?? 0) + (row.qty ?? 0),
            );
          } else if (row.kind === 'buy' && row.productId != null) {
            originalBuyMap.set(
              row.productId,
              (originalBuyMap.get(row.productId) ?? 0) + (row.qty ?? 0),
            );
          }
        }

        // Release any product units (sub-products) associated with these invoice items
        if (existingItems.length) {
          const existingItemIds = existingItems.map((i) => i.id);
          await tx
            .update(productItems)
            .set({
              invoiceItemId: null,
              status: 'in_stock',
            })
            .where(inArray(productItems.invoiceItemId, existingItemIds));
        }
      }

      // Basic type → items validation
      if (input.type === 'service' && !serviceItems.length)
        throw new ORPCError('BAD_REQUEST', {
          message: 'Service invoice must have at least one service item',
        });
      if (input.type === 'repair' && !repairItems.length)
        throw new ORPCError('BAD_REQUEST', {
          message: 'Repair invoice must have at least one repair item',
        });
      if (input.type === 'sell' && !sellItems.length)
        throw new ORPCError('BAD_REQUEST', {
          message: 'Sell invoice must have at least one sell item',
        });
      if (input.type === 'buy') {
        if (!buyItems.length) {
          throw new ORPCError('BAD_REQUEST', {
            message: 'Buy invoice must have at least one buy item',
          });
        }
        for (const item of buyItems) {
          if (item.units && item.units.length !== item.qty) {
            throw new ORPCError('BAD_REQUEST', {
              message: 'تعداد زیرمحصول‌های واردشده باید با تعداد خرید برابر باشد',
            });
          }
        }
      }

      // Enforce stock rules for catalog sell lines (متفرقه skips stock)
      // On create: requested qty must be <= current stock.
      // On update: requested qty can reuse the originally sold qty for that invoice,
      // so the effective available stock = current stock + original sold qty for that product.
      if (input.type === 'sell') {
        for (const item of sellItems) {
          if (!isCatalogSellItem(item) && !item.customName?.trim()) {
            throw new ORPCError('BAD_REQUEST', {
              message: 'برای ردیف متفرقه، نام محصول الزامی است',
            });
          }
        }

        const catalogSellItems = sellItems.filter(isCatalogSellItem);
        const productIds = Array.from(new Set(catalogSellItems.map((i) => i.productId)));
        if (productIds.length) {
          const existingProducts = await tx
            .select()
            .from(products)
            .where(inArray(products.id, productIds));

          const productMap = new Map(existingProducts.map((p) => [p.id, p]));

          for (const item of catalogSellItems) {
            const product = productMap.get(item.productId);
            if (!product) {
              throw new ORPCError('BAD_REQUEST', {
                message: `Product with id ${item.productId} not found`,
              });
            }

            const hasSub = (product as any).hasSubProducts;

            // For products with physical units / serials, enforce qty=1 and require a unitId.
            if (hasSub) {
              if (item.qty !== 1) {
                throw new ORPCError('BAD_REQUEST', {
                  message: `برای محصول "${product.name}" که سریال دارد، هر ردیف باید تعداد ۱ داشته باشد`,
                });
              }
              if (!item.unitId) {
                throw new ORPCError('BAD_REQUEST', {
                  message: `برای محصول "${product.name}" باید یک زیرمحصول / سریال انتخاب کنید`,
                });
              }
            }

            const originalQtyForInvoice = isUpdate ? (originalSellMap.get(item.productId) ?? 0) : 0;
            const effectiveAvailable = (product.qty ?? 0) + originalQtyForInvoice;

            if (item.qty > effectiveAvailable) {
              throw new ORPCError('BAD_REQUEST', {
                message: `Not enough stock for product "${product.name}". Available: ${effectiveAvailable}, requested: ${item.qty}`,
              });
            }
          }
        }
      }

      // Calculate totals
      const serviceTotal = serviceItems.reduce((sum, item) => sum + item.price, 0);
      const repairTotal = repairItems.reduce((sum, item) => sum + item.price, 0);
      const sellTotal = sellItems.reduce((sum, item) => sum + item.price * item.qty, 0);
      const buyTotal = buyItems.reduce((sum, item) => sum + item.price * item.qty, 0);

      const itemsTotal = serviceTotal + repairTotal + sellTotal + buyTotal;
      const discount = input.discount ?? 0;
      const totalPrice = Math.max(0, itemsTotal - discount);
      const paid = input.paidAmount ?? 0;
      if (paid > totalPrice) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'مبلغ پرداخت‌شده نمی‌تواند بیشتر از مبلغ نهایی فاکتور باشد',
        });
      }

      const now = new Date();
      const createdDate = input.createdDate ?? now;

      let invoiceId: number;
      let savedInvoice: typeof invoices.$inferSelect;

      if (isUpdate) {
        // Preserve repairIsConsumable when not sent by the caller
        const repairIsConsumableValue =
          input.type === 'repair' && input.repairIsConsumable !== undefined
            ? input.repairIsConsumable
            : (originalInvoice?.repairIsConsumable ?? false);

        const costAmountValue =
          input.type === 'sell'
            ? (input.costAmount ?? null)
            : input.type === 'service' || input.type === 'repair'
              ? (input.costAmount ?? null)
              : null;

        const [existing] = await tx
          .update(invoices)
          .set({
            // A paid invoice always has a delivery date (payroll and reports depend on it): keep the
            // existing one on edit, or stamp it the first time the invoice becomes paid
            deliveryDate:
              input.deliveryDate ??
              (input.status === 'paid' ? (originalInvoice!.deliveryDate ?? new Date()) : null),
            createdDate: input.createdDate ?? originalInvoice!.createdDate,
            discount,
            paidAmount: input.paidAmount ?? 0,
            description: input.description,
            type: input.type,
            repairIsConsumable: repairIsConsumableValue,
            status: input.status ?? 'draft',
            costAmount: derivedCost ? 0 : costAmountValue,
            costSource: derivedCost ? 'derived' : (originalInvoice?.costSource ?? 'manual'),
            customerId: input.customerId,
            bankId: input.bankId,
            totalPrice,
          })
          .where(eq(invoices.id, input.id!))
          .returning();

        if (!existing) {
          throw new ORPCError('NOT_FOUND', { message: 'Invoice not found' });
        }

        invoiceId = existing.id;
        savedInvoice = existing;

        // Replace items for update
        await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
      } else {
        const costAmountValue =
          input.type === 'sell'
            ? (input.costAmount ?? null)
            : input.type === 'service' || input.type === 'repair'
              ? (input.costAmount ?? null)
              : null;

        const [created] = await tx
          .insert(invoices)
          .values({
            deliveryDate: input.deliveryDate ?? (input.status === 'paid' ? now : null),
            createdDate,
            discount,
            paidAmount: input.paidAmount ?? 0,
            description: input.description,
            type: input.type,
            repairIsConsumable: input.repairIsConsumable ?? false,
            status: input.status ?? 'draft',
            costAmount: derivedCost ? 0 : costAmountValue,
            costSource: derivedCost ? 'derived' : (originalInvoice?.costSource ?? 'manual'),
            customerId: input.customerId,
            bankId: input.bankId,
            totalPrice,
          })
          .returning();

        if (!created) {
          throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'Failed to create invoice' });
        }

        invoiceId = created.id;
        savedInvoice = created;
      }

      // Who worked on it: omitted keeps the current technicians, a list replaces them
      if (input.staff !== undefined) await replaceInvoiceStaff(tx, invoiceId, input.staff);

      // Insert items
      const itemsToInsert: (typeof invoiceItems.$inferInsert)[] = [];

      for (const item of serviceItems) {
        itemsToInsert.push({
          invoiceId,
          kind: 'service',
          name: item.name,
          description: null,
          productId: null,
          productName: null,
          qty: 1,
          price: item.price,
          totalPrice: item.price,
        } as any);
      }

      for (const item of repairItems) {
        itemsToInsert.push({
          invoiceId,
          kind: 'repair',
          name: item.name,
          description: item.description,
          productId: null,
          productName: null,
          qty: 1,
          price: item.price,
          totalPrice: item.price,
        } as any);
      }

      const sellItemUnitIds: (number | null)[] = [];

      if (sellItems.length) {
        const catalogSellItems = sellItems.filter(isCatalogSellItem);
        const productIds = Array.from(new Set(catalogSellItems.map((i) => i.productId)));
        const productMap = new Map<number, typeof products.$inferSelect>();
        if (productIds.length) {
          const existingProducts = await tx
            .select()
            .from(products)
            .where(inArray(products.id, productIds));
          for (const p of existingProducts) productMap.set(p.id, p);
        }

        for (const item of sellItems) {
          if (isCatalogSellItem(item)) {
            const product = productMap.get(item.productId);
            if (!product) {
              throw new ORPCError('BAD_REQUEST', {
                message: `Product with id ${item.productId} not found`,
              });
            }
            itemsToInsert.push({
              invoiceId,
              kind: 'sell',
              name: null,
              description: null,
              productId: product.id,
              productName: product.name,
              qty: item.qty,
              price: item.price,
              totalPrice: item.price * item.qty,
            } as any);
            sellItemUnitIds.push(item.unitId ?? null);
          } else {
            const customName = item.customName!.trim();
            itemsToInsert.push({
              invoiceId,
              kind: 'sell',
              name: customName,
              description: null,
              productId: null,
              productName: customName,
              qty: item.qty,
              price: item.price,
              totalPrice: item.price * item.qty,
            } as any);
            sellItemUnitIds.push(null);
          }
        }
      }

      if (buyItems.length) {
        const productIds = Array.from(new Set(buyItems.map((i) => i.productId)));
        const existingProducts = await tx
          .select()
          .from(products)
          .where(inArray(products.id, productIds));

        const productMap = new Map(existingProducts.map((p) => [p.id, p]));

        for (const item of buyItems) {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new ORPCError('BAD_REQUEST', {
              message: `Product with id ${item.productId} not found`,
            });
          }

          itemsToInsert.push({
            invoiceId,
            kind: 'buy',
            name: null,
            description: null,
            productId: product.id,
            productName: product.name,
            qty: item.qty,
            price: item.price,
            totalPrice: item.price * item.qty,
          } as any);
        }
      }

      let insertedItems: (typeof invoiceItems.$inferSelect)[] = [];
      if (itemsToInsert.length) {
        insertedItems = await tx
          .insert(invoiceItems)
          .values(itemsToInsert as any)
          .returning();
      }

      // Attach selected physical units (productItems) to their corresponding sell invoice items
      if (sellItems.length && insertedItems.length && sellItemUnitIds.length) {
        const sellInvoiceItems = insertedItems.filter((i) => i.kind === 'sell');

        for (let idx = 0; idx < sellInvoiceItems.length; idx++) {
          const unitId = sellItemUnitIds[idx];
          if (!unitId) continue;

          const invItem = sellInvoiceItems[idx];

          const unit = await tx
            .select()
            .from(productItems)
            .where(eq(productItems.id, unitId))
            .get();

          if (!unit) {
            throw new ORPCError('BAD_REQUEST', {
              message: 'زیرمحصول انتخاب‌شده یافت نشد',
            });
          }

          if (unit.productId !== invItem.productId) {
            throw new ORPCError('BAD_REQUEST', {
              message: 'زیرمحصول انتخاب‌شده با محصول این ردیف فاکتور هم‌خوانی ندارد',
            });
          }

          // Reject only if already sold (linked to a sell invoice item). Units from buy invoices are allowed.
          if (unit.invoiceItemId != null) {
            const linkedItem = await tx
              .select({ kind: invoiceItems.kind })
              .from(invoiceItems)
              .where(eq(invoiceItems.id, unit.invoiceItemId))
              .get();
            if (linkedItem?.kind === 'sell') {
              throw new ORPCError('BAD_REQUEST', {
                message: 'این زیرمحصول قبلاً در یک فاکتور دیگر استفاده شده است',
              });
            }
          }

          await tx
            .update(productItems)
            .set({
              invoiceItemId: invItem.id,
              status: 'sold',
            })
            .where(eq(productItems.id, unitId));
        }
      }

      // When buying, create physical units (productItems) for each bought quantity.
      // If item.units is provided, use its serial/description/price for each row.
      if (buyItems.length) {
        const buyInvoiceItems = insertedItems.filter((i) => i.kind === 'buy');
        const unitsToInsert: (typeof productItems.$inferInsert)[] = [];
        const boughtProductIds = Array.from(
          new Set(buyInvoiceItems.flatMap((item) => (item.productId ? [item.productId] : []))),
        );
        const boughtProducts = boughtProductIds.length
          ? await tx.select().from(products).where(inArray(products.id, boughtProductIds))
          : [];
        const boughtProductMap = new Map(boughtProducts.map((product) => [product.id, product]));

        for (const invItem of buyInvoiceItems) {
          const matchingBuy = buyItems.find((b) => b.productId === invItem.productId);
          const product = invItem.productId ? boughtProductMap.get(invItem.productId) : undefined;
          if (!matchingBuy || !product?.hasSubProducts) continue;

          const qty = matchingBuy.qty ?? 0;

          if (matchingBuy.units && matchingBuy.units.length) {
            for (const u of matchingBuy.units) {
              const unitPrice = u.price ?? product.price;
              unitsToInsert.push({
                productId: invItem.productId!,
                serialNumber: u.serialNumber ?? null,
                price: unitPrice,
                boughtPrice: matchingBuy.price,
                partnerPrice: null,
                description: u.description ?? null,
                status: 'in_stock',
                // Link created units to this invoice item so we can
                // reconstruct sub-product metadata when editing.
                invoiceItemId: invItem.id,
                createdAt: new Date(),
                updatedAt: new Date(),
              } as any);
            }
          } else {
            for (let i = 0; i < qty; i++) {
              unitsToInsert.push({
                productId: invItem.productId!,
                serialNumber: null,
                price: product.price,
                boughtPrice: matchingBuy.price,
                partnerPrice: null,
                description: null,
                status: 'in_stock',
                invoiceItemId: invItem.id,
                createdAt: new Date(),
                updatedAt: new Date(),
              } as any);
            }
          }
        }

        if (unitsToInsert.length) {
          await tx.insert(productItems).values(unitsToInsert as any);
        }
      }

      // Repair tool usages: deduct stock and persist lines (previous usages already restored on update)
      if (repairToolItems.length) {
        await applyRepairToolItems(tx, invoiceId, repairToolItems, context.user?.id, costSnapshots);
      }
      // Internal supplier cost lives in a supplier bill, so it is saved with the invoice in this transaction
      if (input.internalCost !== undefined) {
        if (input.internalCost && input.internalCost.amount > 0 && !derivedCost)
          throw new ORPCError('BAD_REQUEST', {
            message: 'هزینه داخلی فقط برای فاکتورهای خدمات و تعمیر جدید ثبت می‌شود',
          });
        await syncJobInternalCost(tx, invoiceId, input.internalCost ?? null, context.user?.id);
      }
      // Derived job cost must reflect the usages just written (and any linked supplier lines)
      await recomputeJobCost(tx, [invoiceId]);

      // Update product stock based on sell / buy (on create: apply new; on update: reverse original then apply new = delta only)
      if (
        sellItems.length ||
        buyItems.length ||
        originalSellMap.size > 0 ||
        originalBuyMap.size > 0
      ) {
        const stockChanges = new Map<number, number>();

        if (isUpdate) {
          // Reverse original sell (add back to stock)
          for (const [productId, qty] of originalSellMap) {
            stockChanges.set(productId, (stockChanges.get(productId) ?? 0) + qty);
          }
          // Apply new sell (subtract from stock) — catalog only
          for (const item of sellItems) {
            if (!isCatalogSellItem(item)) continue;
            stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) - item.qty);
          }
          // Reverse original buy (subtract from stock)
          for (const [productId, qty] of originalBuyMap) {
            stockChanges.set(productId, (stockChanges.get(productId) ?? 0) - qty);
          }
          // Apply new buy (add to stock)
          for (const item of buyItems) {
            stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) + item.qty);
          }
        } else {
          for (const item of sellItems) {
            if (!isCatalogSellItem(item)) continue;
            stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) - item.qty);
          }
          for (const item of buyItems) {
            stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) + item.qty);
          }
        }

        const productIds = Array.from(stockChanges.keys());
        if (productIds.length) {
          const existingProducts = await tx
            .select()
            .from(products)
            .where(inArray(products.id, productIds));

          const productMap = new Map(existingProducts.map((p) => [p.id, p]));

          for (const productId of productIds) {
            const product = productMap.get(productId);
            if (!product) {
              throw new ORPCError('BAD_REQUEST', {
                message: `Product with id ${productId} not found`,
              });
            }

            const delta = stockChanges.get(productId) ?? 0;
            const newQty = product.qty + delta;

            if (newQty < 0) {
              throw new ORPCError('BAD_REQUEST', {
                message: `Resulting stock for product "${product.name}" would be negative`,
              });
            }

            await tx.update(products).set({ qty: newQty }).where(eq(products.id, productId));
          }
        }
      }

      // Update bank balance based on paidAmount and type.
      // For updates, we reverse the original invoice effect and then apply the new effect,
      // so balances stay correct when editing invoices (amount, type, or bank).
      const bankBalanceChanges = new Map<number, number>();

      // Income = positive (add to bank), expense = negative (subtract from bank).
      // Repair: consumable = expense (decrease balance), non-consumable = income (increase balance).
      // Only paid invoices affect bank balance. Draft/canceled never applied to the bank.
      // Reverse previous invoice effect when updating (only if it was actually applied = status was 'paid').
      if (originalInvoice && originalInvoice.status === 'paid' && originalInvoice.bankId != null) {
        const previousRepairConsumable =
          originalInvoice.type === 'repair' ? Boolean(originalInvoice.repairIsConsumable) : false;
        const previousSigned = getInvoiceBalanceEffect({
          type: originalInvoice.type as InvoiceType,
          paidAmount: originalInvoice.paidAmount ?? 0,
          repairIsConsumable: previousRepairConsumable,
        });
        if (previousSigned !== 0) {
          bankBalanceChanges.set(
            originalInvoice.bankId,
            (bankBalanceChanges.get(originalInvoice.bankId) ?? 0) - previousSigned,
          );
        }
      }

      // Apply new invoice effect only when status is 'paid' (draft/canceled must not change bank).
      // For repair, use input.repairIsConsumable first (same request that just saved it).
      if (savedInvoice.status === 'paid' && savedInvoice.bankId != null) {
        const repairConsumable =
          savedInvoice.type === 'repair'
            ? input.repairIsConsumable !== undefined
              ? input.repairIsConsumable
              : Boolean(savedInvoice.repairIsConsumable)
            : false;
        const newSigned = getInvoiceBalanceEffect({
          type: savedInvoice.type as InvoiceType,
          paidAmount: savedInvoice.paidAmount ?? 0,
          repairIsConsumable: repairConsumable,
        });
        if (newSigned !== 0) {
          bankBalanceChanges.set(
            savedInvoice.bankId,
            (bankBalanceChanges.get(savedInvoice.bankId) ?? 0) + newSigned,
          );
        }
      }

      if (bankBalanceChanges.size > 0) {
        const bankIds = Array.from(bankBalanceChanges.keys());
        const existingBanks = await tx.select().from(banks).where(inArray(banks.id, bankIds));

        const bankMap = new Map(existingBanks.map((b) => [b.id, b]));

        for (const bankId of bankIds) {
          const bank = bankMap.get(bankId);
          if (!bank) {
            throw new ORPCError('BAD_REQUEST', { message: `Bank with id ${bankId} not found` });
          }

          const delta = bankBalanceChanges.get(bankId) ?? 0;
          if (delta === 0) continue;

          await tx
            .update(banks)
            .set({ balance: bank.balance + delta })
            .where(eq(banks.id, bankId));
        }
      }

      const items = await tx
        .select()
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, invoiceId));

      await recomputeJobCost(tx, [invoiceId]);
      const currentInvoice = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .get();
      return {
        success: true,
        invoice: currentInvoice ?? savedInvoice,
        items,
      };
    });
  });

const cancelInvoice = requirePermission('page:invoices')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const target = await db
      .select({ type: invoices.type })
      .from(invoices)
      .where(eq(invoices.id, input.id))
      .get();
    if (target?.type === 'buy') return cancelPurchase(db, input.id);

    return db.transaction(async (tx) => {
      const invoice = await tx.select().from(invoices).where(eq(invoices.id, input.id)).get();

      if (!invoice) {
        throw new ORPCError('NOT_FOUND', { message: 'Invoice not found' });
      }

      if (invoice.status === 'canceled') return { success: true, invoice };
      // Restore part stock from repair tool usages, then delete usage rows
      await restoreInvoicePartUsages(tx, input.id);

      const items = await tx
        .select()
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, input.id));

      // Release any product units (sub-products) associated with these invoice items
      if (items.length) {
        const itemIds = items.map((i) => i.id);
        await tx
          .update(productItems)
          .set({
            invoiceItemId: null,
            status: 'in_stock',
          })
          .where(inArray(productItems.invoiceItemId, itemIds));
      }

      // Reverse product stock: sell items add qty back, buy items subtract qty
      const stockChanges = new Map<number, number>();
      for (const item of items) {
        if (item.kind === 'sell' && item.productId != null && item.qty != null) {
          stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) + item.qty);
        } else if (item.kind === 'buy' && item.productId != null && item.qty != null) {
          stockChanges.set(item.productId, (stockChanges.get(item.productId) ?? 0) - item.qty);
        }
      }

      if (stockChanges.size > 0) {
        const productIds = Array.from(stockChanges.keys());
        const existingProducts = await tx
          .select()
          .from(products)
          .where(inArray(products.id, productIds));
        const productMap = new Map(existingProducts.map((p) => [p.id, p]));

        for (const productId of productIds) {
          const product = productMap.get(productId);
          if (!product) continue;
          const delta = stockChanges.get(productId) ?? 0;
          const newQty = product.qty + delta;
          if (newQty < 0) {
            throw new ORPCError('BAD_REQUEST', {
              message: `Cannot cancel: product "${product.name}" stock would become negative (current: ${product.qty}, would subtract: ${-delta})`,
            });
          }
          await tx.update(products).set({ qty: newQty }).where(eq(products.id, productId));
        }
      }

      // Reverse bank balance when canceling only if this invoice was actually applied to the bank (status was 'paid').
      // Draft invoices never affected the bank, so we must not reverse for them.
      const paidAmount = invoice.paidAmount ?? 0;
      if (invoice.status === 'paid' && paidAmount > 0 && invoice.bankId != null) {
        const bank = await tx.select().from(banks).where(eq(banks.id, invoice.bankId)).get();
        if (bank) {
          const wasExpense =
            invoice.type === 'buy' ||
            (invoice.type === 'repair' && Boolean(invoice.repairIsConsumable));
          const sign = wasExpense ? 1 : -1;
          await tx
            .update(banks)
            .set({ balance: bank.balance + sign * paidAmount })
            .where(eq(banks.id, bank.id));
        }
      }

      const [updated] = await tx
        .update(invoices)
        .set({ status: 'canceled' })
        .where(eq(invoices.id, input.id))
        .returning();

      await recomputeJobCost(tx, [input.id]);
      return {
        success: true,
        invoice: updated!,
      };
    });
  });

const TYPE_LABELS: Record<string, string> = {
  sell: 'فروش',
  service: 'سرویس',
  repair: 'تعمیر',
  buy: 'خرید',
};

function formatPrintDate(d: Date | null | undefined) {
  if (!d) return '—';
  return d.toLocaleDateString('fa-IR', { dateStyle: 'medium' });
}

/** Serializable receipt payload for an invoice (used by host-side printing). */
export async function buildInvoicePrintPayload(id: number) {
  const invoice = await db.select().from(invoices).where(eq(invoices.id, id)).get();

  if (!invoice) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Invoice not found',
    });
  }

  let customerName = '—';
  let customerPhone = '—';
  if (invoice.customerId != null) {
    const row = await db
      .select({
        firstName: customers.firstName,
        lastName: customers.lastName,
        phone: customers.phone,
      })
      .from(customers)
      .where(eq(customers.id, invoice.customerId))
      .get();
    if (row) {
      customerName = formatCustomerName(row) || '—';
      customerPhone = row.phone ?? '—';
    }
  }

  const items = await db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoice.id));

  const printItems = items.map((item) => {
    const qty = item.qty ?? 1;
    const price = item.price ?? 0;
    const title =
      item.kind === 'sell' || item.kind === 'buy' || item.kind === 'buy_part'
        ? item.productName?.trim() || item.name?.trim() || '—'
        : item.name?.trim() || '—';
    return {
      title,
      description: item.description?.trim() || null,
      qty,
      price,
      total: item.totalPrice ?? qty * price,
    };
  });

  const itemsTotal = printItems.reduce((sum, i) => sum + i.total, 0);
  const discount = invoice.discount ?? 0;
  const totalPrice = invoice.totalPrice ?? Math.max(0, itemsTotal - discount);
  const paidAmount = invoice.paidAmount ?? 0;

  return {
    id: invoice.id,
    typeLabel: TYPE_LABELS[invoice.type] ?? invoice.type,
    createdDate: formatPrintDate(invoice.createdDate),
    customerName,
    customerPhone,
    description: invoice.description?.trim() || '',
    items: printItems,
    itemsTotal,
    discount,
    totalPrice,
    paidAmount,
    remaining: Math.max(0, totalPrice - paidAmount),
    costAmount: invoice.costAmount ?? null,
  };
}

export type InvoicePrintPayload = Awaited<ReturnType<typeof buildInvoicePrintPayload>>;

/** Serializable print payload for an invoice. */
const getPrintPayload = authMiddleware
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => ({
    success: true as const,
    payload: await buildInvoicePrintPayload(input.id),
  }));

export default {
  getInvoices,
  getInvoice,
  settleInvoice,
  assignStaff,
  createOrUpdateInvoice,
  cancelInvoice,
  getPrintPayload,
};
