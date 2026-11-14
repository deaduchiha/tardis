import { ORPCError } from '@orpc/server';
import { eq, inArray } from 'drizzle-orm';
import type { InvoiceType } from '@/server/api/handlers/invoice-balance';
import { getInvoiceBalanceEffect } from '@/server/api/handlers/invoice-balance';
import { restoreInvoicePartUsages } from '@/server/api/handlers/invoice-repair';
import type { db as appDb } from '@/server/db';
import { banks, invoiceItems, invoices, productItems, products } from '@/server/db/schema';
import { recomputeJobCost } from '@/server/services/job-cost';
import { assertNotOnFinalizedPayslip } from '@/server/services/payroll';

/** Cancels a non-purchase invoice: gives back stock and sub-product units and reverses the bank effect. */
export function cancelInvoiceById(database: typeof appDb, id: number) {
  return database.transaction(async (tx) => {
    const invoice = await tx.select().from(invoices).where(eq(invoices.id, id)).get();

    if (!invoice) {
      throw new ORPCError('NOT_FOUND', { message: 'Invoice not found' });
    }

    if (invoice.status === 'canceled') return { success: true, invoice };
    await assertNotOnFinalizedPayslip(tx, [id]);
    // Restore part stock from repair tool usages, then delete usage rows
    await restoreInvoicePartUsages(tx, id);

    const items = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, id));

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
    if (invoice.status === 'paid' && invoice.bankId != null) {
      // Same rule saving used, so cancelling undoes exactly what was applied
      const applied = getInvoiceBalanceEffect({
        type: invoice.type as InvoiceType,
        paidAmount: invoice.paidAmount ?? 0,
        repairIsConsumable: invoice.repairIsConsumable,
      });
      const bank = await tx.select().from(banks).where(eq(banks.id, invoice.bankId)).get();
      if (bank && applied !== 0) {
        await tx
          .update(banks)
          .set({ balance: bank.balance - applied })
          .where(eq(banks.id, bank.id));
      }
    }

    const [updated] = await tx
      .update(invoices)
      .set({ status: 'canceled' })
      .where(eq(invoices.id, id))
      .returning();

    await recomputeJobCost(tx, [id]);
    return {
      success: true,
      invoice: updated!,
    };
  });
}
