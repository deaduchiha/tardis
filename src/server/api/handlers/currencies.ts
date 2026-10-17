import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import z from 'zod';
import { allowedCurrencies } from '@/constants/currencies';
import { getLatestPricesFromTJGU } from '@/lib/get-currencies-price';
import { requirePermission } from '@/server/api/middleware';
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

    // Update path
    if (input.id) {
      if (input.isMainCurrency) {
        // set all other currencies as not main
        await db.update(currencies).set({ isMainCurrency: false });
      }
      const [currency] = await db
        .update(currencies)
        .set(input)
        .where(eq(currencies.id, input.id))
        .returning();

      if (!currency) {
        throw new ORPCError('NOT_FOUND', {
          message: 'Currency not found',
        });
      }

      return {
        success: true,
        currency,
      };
    }

    if (input.isMainCurrency) {
      // set all other currencies as not main
      await db.update(currencies).set({ isMainCurrency: false });
    }

    // Create path
    const [currency] = await db
      .insert(currencies)
      .values({ ...input, ...selectedCurrency })
      .returning();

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
    const [currency] = await db.delete(currencies).where(eq(currencies.id, input.id)).returning();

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
