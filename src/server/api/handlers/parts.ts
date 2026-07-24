import { ORPCError } from '@orpc/server'
import { and, count, desc, eq, inArray, like, ne, sql } from 'drizzle-orm'
import z from 'zod'
import { authMiddleware } from '@/server/api/middleware'
import { db } from '@/server/db'
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query'
import { partItems, parts } from '@/server/db/schema'

async function aggregatesForPartIds(partIds: number[]) {
  if (partIds.length === 0) {
    return new Map<number, {
      itemCount: number
      totalQuantity: number
      sumPrice: number
      sumSellPrice: number
    }>()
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
    .groupBy(partItems.partId)

  return new Map(rows.map(r => [r.partId, {
    itemCount: Number(r.itemCount) || 0,
    totalQuantity: Number(r.totalQuantity) || 0,
    sumPrice: Number(r.sumPrice) || 0,
    sumSellPrice: Number(r.sumSellPrice) || 0,
  }]))
}

const getParts = authMiddleware
  .input(listQueryInputSchema(parts))
  .handler(async ({ input }) => {
    const { items, pagination } = await runListQuery({
      table: parts,
      input,
      searchColumns: ['name'],
      defaultSort: { field: 'id', direction: 'desc' },
    })

    const aggregates = await aggregatesForPartIds(items.map(p => p.id))

    const data = items.map(p => ({
      ...p,
      itemCount: aggregates.get(p.id)?.itemCount ?? 0,
      totalQuantity: aggregates.get(p.id)?.totalQuantity ?? 0,
      sumPrice: aggregates.get(p.id)?.sumPrice ?? 0,
      sumSellPrice: aggregates.get(p.id)?.sumSellPrice ?? 0,
    }))

    return {
      success: true,
      data,
      pagination,
    }
  })

const getPart = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1),
  }))
  .handler(async ({ input }) => {
    const part = await db
      .select()
      .from(parts)
      .where(eq(parts.id, input.id))
      .get()

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      })
    }

    const aggregates = await aggregatesForPartIds([part.id])
    const agg = aggregates.get(part.id) ?? {
      itemCount: 0,
      totalQuantity: 0,
      sumPrice: 0,
      sumSellPrice: 0,
    }

    return {
      success: true,
      part: {
        ...part,
        itemCount: agg.itemCount,
        totalQuantity: agg.totalQuantity,
        sumPrice: agg.sumPrice,
        sumSellPrice: agg.sumSellPrice,
      },
    }
  })

const createOrUpdatePart = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1).optional(),
    name: z.string().trim().min(1, 'نام قطعه الزامی است'),
  }))
  .handler(async ({ input }) => {
    if (input.id) {
      const [part] = await db
        .update(parts)
        .set({ name: input.name })
        .where(eq(parts.id, input.id))
        .returning()

      if (!part) {
        throw new ORPCError('NOT_FOUND', {
          message: 'قطعه یافت نشد',
        })
      }

      return { success: true, part }
    }

    const [part] = await db
      .insert(parts)
      .values({ name: input.name })
      .returning()

    return { success: true, part }
  })

const deletePart = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1),
  }))
  .handler(async ({ input }) => {
    const [part] = await db
      .delete(parts)
      .where(eq(parts.id, input.id))
      .returning()

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      })
    }

    return { success: true, part }
  })

const getPartItems = authMiddleware
  .input(z.object({
    partId: z.coerce.number().int().min(1),
    search: z.string().trim().min(1).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(10),
  }))
  .handler(async ({ input }) => {
    const part = await db
      .select({ id: parts.id })
      .from(parts)
      .where(eq(parts.id, input.partId))
      .get()

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      })
    }

    const searchTerm = input.search?.trim()
    const whereClause = searchTerm
      ? and(
          eq(partItems.partId, input.partId),
          like(partItems.serial, `%${searchTerm}%`),
        )
      : eq(partItems.partId, input.partId)

    const totalRow = await db
      .select({ value: count() })
      .from(partItems)
      .where(whereClause)
      .get()

    const total = Number(totalRow?.value ?? 0)
    const offset = (input.page - 1) * input.pageSize

    const items = await db
      .select()
      .from(partItems)
      .where(whereClause)
      .orderBy(desc(partItems.id))
      .limit(input.pageSize)
      .offset(offset)
      .all()

    return {
      success: true,
      items,
      pagination: {
        page: input.page,
        pageSize: input.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / input.pageSize)),
      },
    }
  })

const createOrUpdatePartItem = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1).optional(),
    partId: z.coerce.number().int().min(1),
    serial: z.string().trim().optional().nullable(),
    cost: z.coerce.number().int().min(0, 'قیمت خرید نمی‌تواند منفی باشد'),
    sellPrice: z.coerce.number().int().min(0, 'قیمت فروش نمی‌تواند منفی باشد'),
    quantity: z.coerce.number().int().min(1, 'تعداد باید حداقل ۱ باشد'),
  }))
  .handler(async ({ input }) => {
    const part = await db
      .select({ id: parts.id })
      .from(parts)
      .where(eq(parts.id, input.partId))
      .get()

    if (!part) {
      throw new ORPCError('NOT_FOUND', {
        message: 'قطعه یافت نشد',
      })
    }

    const serial = input.serial?.trim() ? input.serial.trim() : null
    const totalPrice = input.cost * input.quantity
    const sellTotalPrice = input.sellPrice * input.quantity

    if (serial) {
      const taken = await db
        .select({ id: partItems.id })
        .from(partItems)
        .where(
          input.id
            ? and(eq(partItems.serial, serial), ne(partItems.id, input.id))
            : eq(partItems.serial, serial),
        )
        .get()

      if (taken) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'این شماره سریال قبلاً ثبت شده است',
        })
      }
    }

    if (input.id) {
      const existing = await db
        .select()
        .from(partItems)
        .where(eq(partItems.id, input.id))
        .get()

      if (!existing || existing.partId !== input.partId) {
        throw new ORPCError('NOT_FOUND', {
          message: 'زیرقطعه یافت نشد',
        })
      }

      const [item] = await db
        .update(partItems)
        .set({
          serial,
          cost: input.cost,
          sellPrice: input.sellPrice,
          quantity: input.quantity,
          totalPrice,
          sellTotalPrice,
        })
        .where(eq(partItems.id, input.id))
        .returning()

      return { success: true, item }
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
      .returning()

    return { success: true, item }
  })

const deletePartItem = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1),
  }))
  .handler(async ({ input }) => {
    const [item] = await db
      .delete(partItems)
      .where(eq(partItems.id, input.id))
      .returning()

    if (!item) {
      throw new ORPCError('NOT_FOUND', {
        message: 'زیرقطعه یافت نشد',
      })
    }

    return { success: true, item }
  })

export default {
  getParts,
  getPart,
  createOrUpdatePart,
  deletePart,
  getPartItems,
  createOrUpdatePartItem,
  deletePartItem,
}
