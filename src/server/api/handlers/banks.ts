import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query';
import { banks } from '@/server/db/schema';
import { deleteUnlessInUse } from '@/server/utils/fk-guard';

/** Technicians pick a bank on repair requests but never see the shop's money. */
function hideBalance<T extends { balance: number }>(role: string | undefined, bank: T) {
  return role === 'technician'
    ? { ...bank, balance: null }
    : { ...bank, balance: bank.balance as number | null };
}

const getBanks = requirePermission('api:banks:read')
  .input(listQueryInputSchema(banks))
  .handler(async ({ input, context }) => {
    const { items, pagination } = await runListQuery({
      table: banks,
      input,
      searchColumns: ['name', 'cardNumber'],
      defaultSort: { field: 'id', direction: 'desc' },
    });

    return {
      success: true,
      data: items.map((bank) => hideBalance(context.user?.role, bank)),
      pagination,
    };
  });

const getBank = requirePermission('api:banks:read')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const bank = await db.select().from(banks).where(eq(banks.id, input.id)).get();

    if (!bank) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Bank not found',
      });
    }

    return {
      success: true,
      bank: hideBalance(context.user?.role, bank),
    };
  });

const createOrUpdateBank = requirePermission('api:banks:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1).optional(),
      name: z.string().trim().min(1),
      cardNumber: z.string().trim().min(1),
      balance: z.coerce.number().int().min(0).default(0),
    }),
  )
  .handler(async ({ input }) => {
    if (input.id) {
      const [bank] = await db
        .update(banks)
        .set({
          name: input.name,
          cardNumber: input.cardNumber,
          balance: input.balance,
        })
        .where(eq(banks.id, input.id))
        .returning();

      if (!bank) {
        throw new ORPCError('NOT_FOUND', {
          message: 'Bank not found',
        });
      }

      return {
        success: true,
        bank,
      };
    }

    const [bank] = await db
      .insert(banks)
      .values({
        name: input.name,
        cardNumber: input.cardNumber,
        balance: input.balance,
      })
      .returning();

    if (!bank) {
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'Failed to create bank',
      });
    }

    return {
      success: true,
      bank,
    };
  });

const deleteBank = requirePermission('api:banks:write')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const [bank] = await deleteUnlessInUse(
      () => db.delete(banks).where(eq(banks.id, input.id)).returning(),
      'این بانک در فاکتور یا تراکنش استفاده شده و قابل حذف نیست',
    );

    if (!bank) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Bank not found',
      });
    }

    return {
      success: true,
      bank,
    };
  });

export default {
  getBanks,
  getBank,
  createOrUpdateBank,
  deleteBank,
};
