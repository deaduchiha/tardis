import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, gte, lte } from 'drizzle-orm';
import z from 'zod';
import { isRole } from '@/constants/permissions';
import { deductPartItems, restorePartItems } from '@/server/api/handlers/part-stock';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { partItems, parts, products, users, workshopPartUsages } from '@/server/db/schema';

const lineSchema = z.object({
  partItemId: z.coerce.number().int().min(1),
  quantity: z.coerce.number().int().min(1),
});

function isTechnicianOnly(role: string | null | undefined) {
  return role === 'technician';
}

const listWorkshopUsages = requirePermission('page:workshop-usages')
  .input(
    z.object({
      status: z.enum(['active', 'voided', 'all']).optional().default('all'),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
      fromDate: z.coerce.date().optional(),
      toDate: z.coerce.date().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const role = isRole(context.user?.role) ? context.user.role : null;
    const userId = context.user?.id;
    const conditions: ReturnType<typeof eq>[] = [];

    if (isTechnicianOnly(role) && userId != null)
      conditions.push(eq(workshopPartUsages.usedByUserId, userId));

    if (input.status !== 'all') conditions.push(eq(workshopPartUsages.status, input.status));
    if (input.fromDate) conditions.push(gte(workshopPartUsages.createdAt, input.fromDate));
    if (input.toDate) conditions.push(lte(workshopPartUsages.createdAt, input.toDate));

    const whereClause = conditions.length ? and(...conditions) : undefined;

    const totalRow = await db
      .select({ value: count() })
      .from(workshopPartUsages)
      .where(whereClause)
      .get();

    const total = Number(totalRow?.value ?? 0);
    const offset = (input.page - 1) * input.pageSize;

    const rows = await db
      .select({
        id: workshopPartUsages.id,
        quantity: workshopPartUsages.quantity,
        unitPrice: workshopPartUsages.unitPrice,
        totalPrice: workshopPartUsages.totalPrice,
        notes: workshopPartUsages.notes,
        status: workshopPartUsages.status,
        createdAt: workshopPartUsages.createdAt,
        voidedAt: workshopPartUsages.voidedAt,
        usedByUserId: workshopPartUsages.usedByUserId,
        userName: users.name,
        partItemId: workshopPartUsages.partItemId,
        serial: partItems.serial,
        partId: partItems.partId,
        partName: parts.name,
        productId: workshopPartUsages.productId,
        productName: products.name,
      })
      .from(workshopPartUsages)
      .innerJoin(partItems, eq(workshopPartUsages.partItemId, partItems.id))
      .innerJoin(parts, eq(partItems.partId, parts.id))
      .innerJoin(users, eq(workshopPartUsages.usedByUserId, users.id))
      .leftJoin(products, eq(workshopPartUsages.productId, products.id))
      .where(whereClause)
      .orderBy(desc(workshopPartUsages.createdAt))
      .limit(input.pageSize)
      .offset(offset);

    return {
      success: true as const,
      data: rows,
      pagination: {
        page: input.page,
        pageSize: input.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / input.pageSize)),
      },
    };
  });

const getWorkshopUsage = requirePermission('page:workshop-usages')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const role = isRole(context.user?.role) ? context.user.role : null;
    const row = await db
      .select({
        id: workshopPartUsages.id,
        quantity: workshopPartUsages.quantity,
        unitPrice: workshopPartUsages.unitPrice,
        totalPrice: workshopPartUsages.totalPrice,
        notes: workshopPartUsages.notes,
        status: workshopPartUsages.status,
        createdAt: workshopPartUsages.createdAt,
        voidedAt: workshopPartUsages.voidedAt,
        usedByUserId: workshopPartUsages.usedByUserId,
        userName: users.name,
        partItemId: workshopPartUsages.partItemId,
        serial: partItems.serial,
        partId: partItems.partId,
        partName: parts.name,
        productId: workshopPartUsages.productId,
        productName: products.name,
        voidedByUserId: workshopPartUsages.voidedByUserId,
      })
      .from(workshopPartUsages)
      .innerJoin(partItems, eq(workshopPartUsages.partItemId, partItems.id))
      .innerJoin(parts, eq(partItems.partId, parts.id))
      .innerJoin(users, eq(workshopPartUsages.usedByUserId, users.id))
      .leftJoin(products, eq(workshopPartUsages.productId, products.id))
      .where(eq(workshopPartUsages.id, input.id))
      .get();

    if (!row) {
      throw new ORPCError('NOT_FOUND', {
        message: 'مصرف کارگاه یافت نشد',
      });
    }

    if (isTechnicianOnly(role) && row.usedByUserId !== context.user?.id) {
      throw new ORPCError('FORBIDDEN', {
        message: 'شما دسترسی به این بخش را ندارید',
      });
    }

    return { success: true as const, usage: row };
  });

const createWorkshopUsage = requirePermission('page:workshop-usages:create')
  .input(
    z.object({
      items: z.array(lineSchema).min(1, 'حداقل یک زیرقطعه لازم است'),
      notes: z.string().trim().max(2000).optional().nullable(),
      productId: z.coerce.number().int().min(1).optional().nullable(),
    }),
  )
  .handler(async ({ input, context }) => {
    const userId = context.user?.id;
    if (userId == null) {
      throw new ORPCError('UNAUTHORIZED', {
        message: 'Authentication token is required',
      });
    }

    if (input.productId) {
      const product = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, input.productId))
        .get();
      if (!product) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'محصول یافت نشد',
        });
      }
    }

    const notes = input.notes?.trim() ? input.notes.trim() : null;

    const created = await db.transaction(async (tx) => {
      const rowMap = await deductPartItems(tx, input.items);
      const now = new Date();
      const values = input.items.map((item) => {
        const row = rowMap.get(item.partItemId);
        const unitPrice = row?.sellPrice ?? 0;
        return {
          partItemId: item.partItemId,
          quantity: item.quantity,
          unitPrice,
          unitCost: row!.cost,
          totalPrice: unitPrice * item.quantity,
          usedByUserId: userId,
          notes,
          productId: input.productId ?? null,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        };
      });
      return tx.insert(workshopPartUsages).values(values).returning();
    });

    return { success: true as const, usages: created };
  });

const voidWorkshopUsage = requirePermission('api:workshop-usages:void')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const userId = context.user?.id;
    if (userId == null) {
      throw new ORPCError('UNAUTHORIZED', {
        message: 'Authentication token is required',
      });
    }

    await db.transaction(async (tx) => {
      // Flip the status first and only if still active: a second void finds nothing and stops,
      // so the stock can never be put back twice
      const [usage] = await tx
        .update(workshopPartUsages)
        .set({ status: 'voided', voidedAt: new Date(), voidedByUserId: userId })
        .where(and(eq(workshopPartUsages.id, input.id), eq(workshopPartUsages.status, 'active')))
        .returning();

      if (!usage) {
        const exists = await tx
          .select({ id: workshopPartUsages.id })
          .from(workshopPartUsages)
          .where(eq(workshopPartUsages.id, input.id))
          .get();
        throw exists
          ? new ORPCError('BAD_REQUEST', { message: 'این مصرف قبلاً باطل شده است' })
          : new ORPCError('NOT_FOUND', { message: 'مصرف کارگاه یافت نشد' });
      }

      await restorePartItems(tx, [{ partItemId: usage.partItemId, quantity: usage.quantity }]);
    });

    return { success: true as const };
  });

export default {
  list: listWorkshopUsages,
  get: getWorkshopUsage,
  create: createWorkshopUsage,
  void: voidWorkshopUsage,
};
