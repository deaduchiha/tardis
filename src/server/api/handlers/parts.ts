import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, gte, inArray, like, lte, ne, or, sql } from 'drizzle-orm';
import z from 'zod';
import { authMiddleware, requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query';
import {
  invoiceItems,
  invoicePartUsages,
  partItems,
  parts,
  users,
  workshopPartUsages,
} from '@/server/db/schema';

async function aggregatesForPartIds(partIds: number[]) {
  if (partIds.length === 0) {
    return new Map<
      number,
      {
        itemCount: number;
        totalQuantity: number;
        sumPrice: number;
        sumSellPrice: number;
      }
    >();
  }

  const rows = await db
    .select({
      partId: partItems.partId,
      itemCount: sql<number>`coalesce(count(${partItems.id}), 0)`.as('itemCount'),
      totalQuantity: sql<number>`coalesce(sum(${partItems.quantity}), 0)`.as('totalQuantity'),
      sumPrice: sql<number>`coalesce(sum(${partItems.totalPrice}), 0)`.as('sumPrice'),
      sumSellPrice: sql<number>`coalesce(sum(${partItems.sellTotalPrice}), 0)`.as('sumSellPrice'),
    })
    .from(partItems)
    .where(inArray(partItems.partId, partIds))
    .groupBy(partItems.partId);

  return new Map(
    rows.map((r) => [
      r.partId,
      {
        itemCount: Number(r.itemCount) || 0,
        totalQuantity: Number(r.totalQuantity) || 0,
        sumPrice: Number(r.sumPrice) || 0,
        sumSellPrice: Number(r.sumSellPrice) || 0,
      },
    ]),
  );
}

const getParts = authMiddleware.input(listQueryInputSchema(parts)).handler(async ({ input }) => {
  const { items, pagination } = await runListQuery({
    table: parts,
    input,
    searchColumns: ['name'],
    defaultSort: { field: 'id', direction: 'desc' },
  });

  const aggregates = await aggregatesForPartIds(items.map((p) => p.id));

  const data = items.map((p) => ({
    ...p,
    itemCount: aggregates.get(p.id)?.itemCount ?? 0,
    totalQuantity: aggregates.get(p.id)?.totalQuantity ?? 0,
    sumPrice: aggregates.get(p.id)?.sumPrice ?? 0,
    sumSellPrice: aggregates.get(p.id)?.sumSellPrice ?? 0,
  }));

  return {
    success: true,
    data,
    pagination,
  };
});

const getPart = authMiddleware
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const part = await db.select().from(parts).where(eq(parts.id, input.id)).get();

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      });
    }

    const aggregates = await aggregatesForPartIds([part.id]);
    const agg = aggregates.get(part.id) ?? {
      itemCount: 0,
      totalQuantity: 0,
      sumPrice: 0,
      sumSellPrice: 0,
    };

    return {
      success: true,
      part: {
        ...part,
        itemCount: agg.itemCount,
        totalQuantity: agg.totalQuantity,
        sumPrice: agg.sumPrice,
        sumSellPrice: agg.sumSellPrice,
      },
    };
  });

const createOrUpdatePart = requirePermission('page:parts:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1).optional(),
      name: z.string().trim().min(1, 'نام قطعه الزامی است'),
    }),
  )
  .handler(async ({ input }) => {
    if (input.id) {
      const [part] = await db
        .update(parts)
        .set({ name: input.name })
        .where(eq(parts.id, input.id))
        .returning();

      if (!part) {
        throw new ORPCError('NOT_FOUND', {
          message: 'قطعه یافت نشد',
        });
      }

      return { success: true, part };
    }

    const [part] = await db.insert(parts).values({ name: input.name }).returning();

    return { success: true, part };
  });

const deletePart = requirePermission('page:parts:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const purchasedLot = await db
      .select()
      .from(partItems)
      .where(and(eq(partItems.partId, input.id), sql`${partItems.sourceInvoiceItemId} is not null`))
      .limit(1);
    if (purchasedLot.length)
      throw new ORPCError('BAD_REQUEST', { message: 'این قطعه به خرید تأمین‌کننده مرتبط است' });
    const [part] = await db.delete(parts).where(eq(parts.id, input.id)).returning();

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      });
    }

    return { success: true, part };
  });

const getPartItems = authMiddleware
  .input(
    z.object({
      partId: z.coerce.number().int().min(1),
      search: z
        .string()
        .trim()
        .transform((s) => s || undefined)
        .optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(10),
    }),
  )
  .handler(async ({ input }) => {
    const part = await db
      .select({ id: parts.id })
      .from(parts)
      .where(eq(parts.id, input.partId))
      .get();

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      });
    }

    const searchTerm = input.search?.trim();
    const whereClause = searchTerm
      ? and(eq(partItems.partId, input.partId), like(partItems.serial, `%${searchTerm}%`))
      : eq(partItems.partId, input.partId);

    const totalRow = await db.select({ value: count() }).from(partItems).where(whereClause).get();

    const total = Number(totalRow?.value ?? 0);
    const offset = (input.page - 1) * input.pageSize;

    const items = await db
      .select()
      .from(partItems)
      .where(whereClause)
      .orderBy(desc(partItems.id))
      .limit(input.pageSize)
      .offset(offset)
      .all();

    const sourceIds = items.flatMap((i) => (i.sourceInvoiceItemId ? [i.sourceInvoiceItemId] : []));
    const sources = sourceIds.length
      ? await db
          .select({ id: invoiceItems.id, invoiceId: invoiceItems.invoiceId })
          .from(invoiceItems)
          .where(inArray(invoiceItems.id, sourceIds))
      : [];
    const sourceMap = new Map(sources.map((i) => [i.id, i.invoiceId]));
    return {
      success: true,
      items: items.map((i) => ({
        ...i,
        sourceInvoiceId: i.sourceInvoiceItemId
          ? (sourceMap.get(i.sourceInvoiceItemId) ?? null)
          : null,
      })),
      pagination: {
        page: input.page,
        pageSize: input.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / input.pageSize)),
      },
    };
  });

const createOrUpdatePartItem = requirePermission('page:parts:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1).optional(),
      partId: z.coerce.number().int().min(1),
      serial: z.string().trim().optional().nullable(),
      cost: z.coerce.number().int().min(0, 'قیمت خرید نمی‌تواند منفی باشد'),
      sellPrice: z.coerce.number().int().min(0, 'قیمت فروش نمی‌تواند منفی باشد'),
      quantity: z.coerce.number().int().min(0, 'تعداد نمی‌تواند منفی باشد'),
    }),
  )
  .handler(async ({ input }) => {
    const part = await db
      .select({ id: parts.id })
      .from(parts)
      .where(eq(parts.id, input.partId))
      .get();

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      });
    }

    if (!input.id && input.quantity < 1)
      throw new ORPCError('BAD_REQUEST', { message: 'تعداد باید حداقل ۱ باشد' });
    const serial = input.serial?.trim() ? input.serial.trim() : null;
    const totalPrice = input.cost * input.quantity;
    const sellTotalPrice = input.sellPrice * input.quantity;

    if (serial) {
      const taken = await db
        .select({ id: partItems.id })
        .from(partItems)
        .where(
          input.id
            ? and(eq(partItems.serial, serial), ne(partItems.id, input.id))
            : eq(partItems.serial, serial),
        )
        .get();

      if (taken) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'این شماره سریال قبلاً ثبت شده است',
        });
      }
    }

    if (input.id) {
      const id = input.id;
      // Read and write in one transaction so stock used in between is not overwritten
      return db.transaction(async (tx) => {
        const existing = await tx.select().from(partItems).where(eq(partItems.id, id)).get();

        if (!existing || existing.partId !== input.partId) {
          throw new ORPCError('NOT_FOUND', {
            message: 'زیرقطعه یافت نشد',
          });
        }

        if (
          existing.sourceInvoiceItemId &&
          (input.cost !== existing.cost ||
            input.quantity !== existing.quantity ||
            input.partId !== existing.partId ||
            serial !== existing.serial)
        )
          throw new ORPCError('BAD_REQUEST', {
            message: 'موجودی و بهای خرید این قطعه از خرید تأمین‌کننده مدیریت می‌شود',
          });
        const [item] = await tx
          .update(partItems)
          .set({
            serial,
            cost: input.cost,
            sellPrice: input.sellPrice,
            quantity: input.quantity,
            totalPrice,
            sellTotalPrice,
          })
          .where(eq(partItems.id, id))
          .returning();

        return { success: true, item };
      });
    }

    const [item] = await db
      .insert(partItems)
      .values({
        partId: input.partId,
        serial,
        cost: input.cost,
        sellPrice: input.sellPrice,
        quantity: input.quantity,
        totalPrice,
        sellTotalPrice,
      })
      .returning();

    return { success: true, item };
  });

const deletePartItem = requirePermission('page:parts:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const lot = await db.select().from(partItems).where(eq(partItems.id, input.id)).get();
    if (lot?.sourceInvoiceItemId)
      throw new ORPCError('BAD_REQUEST', {
        message: 'قطعه خریداری شده را از خرید مربوطه لغو کنید',
      });

    const [item] = await db.delete(partItems).where(eq(partItems.id, input.id)).returning();

    if (!item) {
      throw new ORPCError('NOT_FOUND', {
        message: 'زیرقطعه یافت نشد',
      });
    }

    return { success: true, item };
  });

/** Searchable sub-tool list for repair invoice picker (includes zero-qty when in includePartItemIds). */
const getPartItemsForPicker = authMiddleware
  .input(
    z.object({
      search: z
        .string()
        .trim()
        .transform((s) => s || undefined)
        .optional(),
      /** Always include these ids even if quantity is 0 (edit mode). */
      includePartItemIds: z.array(z.coerce.number().int().min(1)).max(50).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(30),
    }),
  )
  .handler(async ({ input }) => {
    const includeIds = input.includePartItemIds?.filter(Boolean) ?? [];
    const searchTerm = input.search?.trim();

    const availableCondition = sql`${partItems.quantity} > 0`;
    const includeCondition = includeIds.length ? inArray(partItems.id, includeIds) : undefined;

    const stockCondition = includeCondition
      ? or(availableCondition, includeCondition)
      : availableCondition;

    const searchCondition = searchTerm
      ? or(like(parts.name, `%${searchTerm}%`), like(partItems.serial, `%${searchTerm}%`))
      : undefined;

    const whereClause = searchCondition ? and(stockCondition, searchCondition) : stockCondition;

    const rows = await db
      .select({
        id: partItems.id,
        partId: partItems.partId,
        partName: parts.name,
        serial: partItems.serial,
        sellPrice: partItems.sellPrice,
        cost: partItems.cost,
        availableQty: partItems.quantity,
      })
      .from(partItems)
      .innerJoin(parts, eq(partItems.partId, parts.id))
      .where(whereClause)
      .orderBy(desc(partItems.id))
      .limit(input.limit);

    return {
      success: true,
      items: rows.map((r) => ({
        ...r,
        partLabel: r.serial ? `${r.partName} — ${r.serial}` : r.partName,
      })),
    };
  });

type UsageSource = 'invoice' | 'workshop';

// Every user's usage with buy cost and profit: owners and admins only
const getUsageAnalytics = requirePermission('page:technician-monitor')
  .input(
    z.object({
      fromDate: z.coerce.date().optional(),
      toDate: z.coerce.date().optional(),
      userId: z.coerce.number().int().min(1).optional(),
      partId: z.coerce.number().int().min(1).optional(),
      source: z.enum(['invoice', 'workshop', 'all']).optional().default('all'),
      recentLimit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  )
  .handler(async ({ input }) => {
    const invoiceConds: ReturnType<typeof eq>[] = [];
    if (input.fromDate) invoiceConds.push(gte(invoicePartUsages.createdAt, input.fromDate));
    if (input.toDate) invoiceConds.push(lte(invoicePartUsages.createdAt, input.toDate));
    if (input.userId) invoiceConds.push(eq(invoicePartUsages.usedByUserId, input.userId));
    if (input.partId) invoiceConds.push(eq(partItems.partId, input.partId));

    const workshopConds = [eq(workshopPartUsages.status, 'active')];
    if (input.fromDate) workshopConds.push(gte(workshopPartUsages.createdAt, input.fromDate));
    if (input.toDate) workshopConds.push(lte(workshopPartUsages.createdAt, input.toDate));
    if (input.userId) workshopConds.push(eq(workshopPartUsages.usedByUserId, input.userId));
    if (input.partId) workshopConds.push(eq(partItems.partId, input.partId));

    const includeInvoice = input.source === 'all' || input.source === 'invoice';
    const includeWorkshop = input.source === 'all' || input.source === 'workshop';

    const [invoiceRows, workshopRows] = await Promise.all([
      includeInvoice
        ? db
            .select({
              id: invoicePartUsages.id,
              invoiceId: invoicePartUsages.invoiceId,
              quantity: invoicePartUsages.quantity,
              unitPrice: invoicePartUsages.unitPrice,
              totalPrice: invoicePartUsages.totalPrice,
              createdAt: invoicePartUsages.createdAt,
              usedByUserId: invoicePartUsages.usedByUserId,
              userName: users.name,
              partItemId: invoicePartUsages.partItemId,
              serial: partItems.serial,
              cost: invoicePartUsages.unitCost,
              partId: partItems.partId,
              partName: parts.name,
            })
            .from(invoicePartUsages)
            .innerJoin(partItems, eq(invoicePartUsages.partItemId, partItems.id))
            .innerJoin(parts, eq(partItems.partId, parts.id))
            .leftJoin(users, eq(invoicePartUsages.usedByUserId, users.id))
            .where(invoiceConds.length ? and(...invoiceConds) : undefined)
        : Promise.resolve([]),
      includeWorkshop
        ? db
            .select({
              id: workshopPartUsages.id,
              quantity: workshopPartUsages.quantity,
              unitPrice: workshopPartUsages.unitPrice,
              totalPrice: workshopPartUsages.totalPrice,
              createdAt: workshopPartUsages.createdAt,
              usedByUserId: workshopPartUsages.usedByUserId,
              userName: users.name,
              partItemId: workshopPartUsages.partItemId,
              serial: partItems.serial,
              cost: workshopPartUsages.unitCost,
              partId: partItems.partId,
              partName: parts.name,
            })
            .from(workshopPartUsages)
            .innerJoin(partItems, eq(workshopPartUsages.partItemId, partItems.id))
            .innerJoin(parts, eq(partItems.partId, parts.id))
            .leftJoin(users, eq(workshopPartUsages.usedByUserId, users.id))
            .where(and(...workshopConds))
        : Promise.resolve([]),
    ]);

    const lines = [
      ...invoiceRows.map((row) => ({
        ...row,
        source: 'invoice' as UsageSource,
        invoiceId: row.invoiceId as number | null,
      })),
      ...workshopRows.map((row) => ({
        ...row,
        source: 'workshop' as UsageSource,
        invoiceId: null as number | null,
      })),
    ].sort((a, b) => {
      const ta = a.createdAt?.getTime() ?? 0;
      const tb = b.createdAt?.getTime() ?? 0;
      return tb - ta;
    });

    let usagesCount = 0;
    let qtySum = 0;
    let buyCostSum = 0;
    let sellRevenueSum = 0;

    const byUserMap = new Map<
      number | null,
      {
        userId: number | null;
        userName: string;
        usagesCount: number;
        qtySum: number;
        buyCostSum: number;
        sellRevenueSum: number;
      }
    >();

    const byPartMap = new Map<
      string,
      {
        partId: number;
        partItemId: number;
        partName: string;
        serial: string | null;
        usagesCount: number;
        qtySum: number;
        buyCostSum: number;
        sellRevenueSum: number;
      }
    >();

    for (const line of lines) {
      const qty = line.quantity ?? 0;
      const sellTotal = line.totalPrice ?? 0;
      const buyTotal = (line.cost ?? 0) * qty;

      usagesCount += 1;
      qtySum += qty;
      buyCostSum += buyTotal;
      sellRevenueSum += sellTotal;

      const userKey = line.usedByUserId ?? null;
      const userRow = byUserMap.get(userKey) ?? {
        userId: userKey,
        userName: line.userName ?? 'نامشخص',
        usagesCount: 0,
        qtySum: 0,
        buyCostSum: 0,
        sellRevenueSum: 0,
      };
      userRow.usagesCount += 1;
      userRow.qtySum += qty;
      userRow.buyCostSum += buyTotal;
      userRow.sellRevenueSum += sellTotal;
      byUserMap.set(userKey, userRow);

      const partKey = `${line.partItemId}`;
      const partRow = byPartMap.get(partKey) ?? {
        partId: line.partId,
        partItemId: line.partItemId,
        partName: line.partName,
        serial: line.serial,
        usagesCount: 0,
        qtySum: 0,
        buyCostSum: 0,
        sellRevenueSum: 0,
      };
      partRow.usagesCount += 1;
      partRow.qtySum += qty;
      partRow.buyCostSum += buyTotal;
      partRow.sellRevenueSum += sellTotal;
      byPartMap.set(partKey, partRow);
    }

    const margin = sellRevenueSum - buyCostSum;

    const byUser = Array.from(byUserMap.values())
      .map((r) => ({ ...r, margin: r.sellRevenueSum - r.buyCostSum }))
      .sort((a, b) => b.qtySum - a.qtySum);

    const byPart = Array.from(byPartMap.values())
      .map((r) => ({ ...r, margin: r.sellRevenueSum - r.buyCostSum }))
      .sort((a, b) => b.qtySum - a.qtySum);

    const recent = lines.slice(0, input.recentLimit).map((line) => ({
      id: line.id,
      source: line.source,
      invoiceId: line.invoiceId,
      userId: line.usedByUserId,
      userName: line.userName ?? 'نامشخص',
      partId: line.partId,
      partName: line.partName,
      serial: line.serial,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      totalPrice: line.totalPrice,
      buyCost: (line.cost ?? 0) * (line.quantity ?? 0),
      createdAt: line.createdAt,
    }));

    const [filterUsers, filterParts] = await Promise.all([
      db.select({ id: users.id, name: users.name }).from(users).orderBy(users.name),
      db.select({ id: parts.id, name: parts.name }).from(parts).orderBy(parts.name),
    ]);

    return {
      success: true,
      kpis: {
        usagesCount,
        qtySum,
        buyCostSum,
        sellRevenueSum,
        margin,
      },
      byUser,
      byPart,
      recent,
      filterOptions: {
        users: filterUsers,
        parts: filterParts,
      },
    };
  });

export default {
  getParts,
  getPart,
  createOrUpdatePart,
  deletePart,
  getPartItems,
  createOrUpdatePartItem,
  deletePartItem,
  getPartItemsForPicker,
  getUsageAnalytics,
};
