import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import {
  cancelPurchase,
  listPayments,
  recordPayment,
  paymentInputSchema,
  voidPayment,
  postPurchase,
  getPurchase,
  lastPurchaseForSupplier,
  listPurchases,
  listPurchasesSchema,
  payPurchase,
  payPurchaseSchema,
  productCostInfo,
  purchaseInputSchema,
  purchaseSummary,
  purchaseSummarySchema,
  savePurchase,
} from '@/server/services/purchases';
import { logInfo } from '@/server/utils/logger';

const guarded = requirePermission('page:purchases');
const idInput = z.object({ id: z.coerce.number().int().min(1) });

const list = guarded.input(listPurchasesSchema).handler(({ input }) => listPurchases(db, input));

const get = guarded.input(idInput).handler(({ input }) => getPurchase(db, input.id));

const save = guarded.input(purchaseInputSchema).handler(async ({ input, context }) => {
  const result = await savePurchase(db, input, context.user?.id);
  logInfo('purchases.save', {
    id: result.id,
    edit: !!input.id,
    by: context.user?.username ?? null,
    total: result.totals.total,
  });
  return result;
});

const cancel = guarded.input(idInput).handler(async ({ input, context }) => {
  const result = await cancelPurchase(db, input.id);
  logInfo('purchases.cancel', { id: input.id, by: context.user?.username ?? null });
  return result;
});

const pay = guarded.input(payPurchaseSchema).handler(async ({ input, context }) => {
  const result = await payPurchase(db, input, context.user?.id);
  logInfo('purchases.pay', {
    id: input.id,
    amount: input.amount ?? 'remaining',
    by: context.user?.username ?? null,
  });
  return result;
});

const lastForSupplier = guarded
  .input(z.object({ supplierId: z.coerce.number().int().min(1) }))
  .handler(({ input }) => lastPurchaseForSupplier(db, input.supplierId));

const costInfo = guarded
  .input(z.object({ productIds: z.array(z.coerce.number().int().min(1)).max(500) }))
  .handler(({ input }) => productCostInfo(db, input.productIds));

const summary = guarded
  .input(purchaseSummarySchema)
  .handler(({ input }) => purchaseSummary(db, input));

export default {
  post: guarded
    .input(
      z.object({
        id: z.number().int().positive(),
        expectedRevision: z.number().int().nonnegative(),
      }),
    )
    .handler(({ input }) => postPurchase(db, input.id, input.expectedRevision)),
  payments: {
    list: guarded.input(idInput).handler(({ input }) => listPayments(db, input.id)),
    record: guarded
      .input(paymentInputSchema)
      .handler(({ input, context }) => recordPayment(db, input, context.user?.id)),
    void: requirePermission('api:purchases:void-payment')
      .input(idInput)
      .handler(({ input, context }) => voidPayment(db, input.id, context.user?.id)),
  },
  list,
  get,
  save,
  cancel,
  pay,
  lastForSupplier,
  costInfo,
  summary,
};
