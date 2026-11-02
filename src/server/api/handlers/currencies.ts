import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import z from 'zod';
import { allowedCurrencies } from '@/constants/currencies';
import { getLatestPricesFromTJGU } from '@/lib/get-currencies-price';
import { requirePermission } from '@/server/api/middleware';
import { deleteUnlessInUse } from '@/server/utils/fk-guard';
import { db } from '@/server/db';
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query';
import { currencies } from '@/server/db/schema';

const getMainCurrency = requirePermission('api:currencies').handler(async () => {
  const mainCurrency = await db
    .select()
    .from(currencies)
    .where(eq(currencies.isMainCurrency, true))
    .get();
  return mainCurrency!;
});

const getCurrencies = requirePermission('api:currencies')
  .input(listQueryInputSchema(currencies))
  .handler(async ({ input }) => {
    const { items, pagination } = await runListQuery({
      table: currencies,
      input,
      searchColumns: ['name'],
      defaultSort: { field: 'id', direction: 'desc' },
    });

    return {
      success: true,
      data: items,
      pagination,
    };
  });

const getCurrency = requirePermission('api:currencies')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const currency = await db.select().from(currencies).where(eq(currencies.id, input.id)).get();

    if (!currency) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Currency not found',
      });
    }

    return {
      success: true,
      currency,
    };
  });

const createOrUpdateCurrency = requirePermission('api:currencies')
  .input(
    z.object({
      id: z.coerce.number().int().min(1).optional(),
      currencyId: z.enum(Object.keys(allowedCurrencies) as (keyof typeof allowedCurrencies)[]),
      price: z.number(),
      isMainCurrency: z.boolean().default(false),
    }),
  )
  .handler(async ({ input }) => {
    // Enforce phone uniqueness before write (if provided)
    const selectedCurrency = allowedCurrencies[input.currencyId]!;

    // Clearing the old main flag and saving the new row must succeed or fail together
    const currency = await db.transaction(async (tx) => {
      if (input.id) {
        const existing = await tx
          .select({ id: currencies.id })
          .from(currencies)
          .where(eq(currencies.id, input.id))
          .get();
        if (!existing) throw new ORPCError('NOT_FOUND', { message: 'Currency not found' });
      }
      if (input.isMainCurrency) await tx.update(currencies).set({ isMainCurrency: false });
      if (input.id) {
        const [updated] = await tx
          .update(currencies)
          .set(input)
          .where(eq(currencies.id, input.id))
          .returning();
        return updated;
      }
      const [created] = await tx
        .insert(currencies)
        .values({ ...input, ...selectedCurrency })
        .returning();
      return created;
    });

    if (!currency) {
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'Failed to create currency',
      });
    }

    return {
      success: true,
      currency,
    };
  });

const deleteCurrency = requirePermission('api:currencies')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const [currency] = await deleteUnlessInUse(
      () => db.delete(currencies).where(eq(currencies.id, input.id)).returning(),
      'این ارز در حال استفاده است و قابل حذف نیست',
    );

    if (!currency) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Currency not found',
      });
    }

    return {
      success: true,
      currency,
    };
  });

async function fetchLatestCurrencies() {
  return getLatestPricesFromTJGU();
}

const getLatestCurrencies = requirePermission('api:currencies').handler(async () => {
  return fetchLatestCurrencies();
});

const updateCurrenciesFromTGJU = requirePermission('api:currencies').handler(async () => {
  const prices = await fetchLatestCurrencies();

  // prices keys are USD, EUR, AED, IRT, matching allowedCurrencies keys
  const updatePromises = Object.entries(prices).map(async ([code, priceValue]) => {
    // skip unknown codes defensively
    if (!(code in allowedCurrencies)) return;

    const currencyMeta = allowedCurrencies[code as keyof typeof allowedCurrencies];

    // ensure numeric (prices are numbers already, but keep typescript happy)
    const price = Number(priceValue);

    await db
      .update(currencies)
      .set({ price })
      .where(
        and(eq(currencies.name, currencyMeta.name), eq(currencies.symbol, currencyMeta.symbol)),
      );
  });

  await Promise.all(updatePromises);

  return {
    success: true,
    prices,
  };
});

export default {
  getMainCurrency,
  getCurrencies,
  getCurrency,
  createOrUpdateCurrency,
  deleteCurrency,
  getLatestCurrencies,
  updateCurrenciesFromTGJU,
};
