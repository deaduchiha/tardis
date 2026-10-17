import { ORPCError } from '@orpc/server';
import type { SQL } from 'drizzle-orm';
import { and, count, desc, eq, gte, lte } from 'drizzle-orm';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { checks, users } from '@/server/db/schema';

const statusSchema = z.enum(['pending', 'cleared', 'bounced']);

const checkLineSchema = z.object({
  checkDate: z.coerce.date(),
  amount: z.coerce.number().int().min(1, 'مبلغ باید بیشتر از صفر باشد'),
  notes: z.string().trim().max(2000).optional().nullable(),
});

function emptyToNull(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed || null;
}

const listChecks = requirePermission('page:checks')
  .input(
    z.object({
      status: z.enum(['pending', 'cleared', 'bounced', 'all']).optional().default('all'),
      fromDate: z.coerce.date().optional(),
      toDate: z.coerce.date().optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }),
  )
  .handler(async ({ input }) => {
    const conditions: SQL[] = [];
    if (input.status !== 'all') conditions.push(eq(checks.status, input.status));
    if (input.fromDate) conditions.push(gte(checks.checkDate, input.fromDate));
    if (input.toDate) conditions.push(lte(checks.checkDate, input.toDate));

    const whereClause = conditions.length ? and(...conditions) : undefined;

    const totalRow = await db.select({ value: count() }).from(checks).where(whereClause).get();

    const total = Number(totalRow?.value ?? 0);
    const offset = (input.page - 1) * input.pageSize;

    const rows = await db
      .select({
        id: checks.id,
        checkDate: checks.checkDate,
        amount: checks.amount,
        status: checks.status,
        notes: checks.notes,
        createdByUserId: checks.createdByUserId,
        createdByName: users.name,
        createdAt: checks.createdAt,
        updatedAt: checks.updatedAt,
      })
      .from(checks)
      .innerJoin(users, eq(checks.createdByUserId, users.id))
      .where(whereClause)
      .orderBy(desc(checks.checkDate), desc(checks.id))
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

const createManyChecks = requirePermission('page:checks')
  .input(
    z.object({
      checks: z.array(checkLineSchema).min(1, 'حداقل یک چک لازم است'),
    }),
  )
  .handler(async ({ input, context }) => {
    const userId = context.user?.id;
    if (userId == null) {
      throw new ORPCError('UNAUTHORIZED', {
        message: 'Authentication token is required',
      });
    }

    const now = new Date();
    const values = input.checks.map((line) => ({
      checkDate: line.checkDate,
      amount: line.amount,
      status: 'pending' as const,
      notes: emptyToNull(line.notes),
      createdByUserId: userId,
      createdAt: now,
      updatedAt: now,
    }));

    const created = await db.insert(checks).values(values).returning();
    return { success: true as const, checks: created };
  });

const updateCheck = requirePermission('page:checks')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
      checkDate: z.coerce.date(),
      amount: z.coerce.number().int().min(1, 'مبلغ باید بیشتر از صفر باشد'),
      status: statusSchema,
      notes: z.string().trim().max(2000).optional().nullable(),
    }),
  )
  .handler(async ({ input }) => {
    const [updated] = await db
      .update(checks)
      .set({
        checkDate: input.checkDate,
        amount: input.amount,
        status: input.status,
        notes: emptyToNull(input.notes),
      })
      .where(eq(checks.id, input.id))
      .returning();

    if (!updated) {
      throw new ORPCError('NOT_FOUND', {
        message: 'چک یافت نشد',
      });
    }

    return { success: true as const, check: updated };
  });

const deleteCheck = requirePermission('page:checks')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const [deleted] = await db.delete(checks).where(eq(checks.id, input.id)).returning();

    if (!deleted) {
      throw new ORPCError('NOT_FOUND', {
        message: 'چک یافت نشد',
      });
    }

    return { success: true as const, check: deleted };
  });

export default {
  list: listChecks,
  createMany: createManyChecks,
  update: updateCheck,
  delete: deleteCheck,
};
