import type { AppDb } from './purchases';
import { and, eq, inArray, like, ne, sql } from 'drizzle-orm';
import {
  customers,
  invoiceItems,
  invoicePartUsages,
  invoices,
  partItems,
  parts,
} from '@/server/db/schema';

type Db = AppDb | Parameters<Parameters<AppDb['transaction']>[0]>[0];

export async function getJobCost(database: Db, invoiceId: number) {
  const invoice = await database.select().from(invoices).where(eq(invoices.id, invoiceId)).get();
  if (!invoice || !['repair', 'service'].includes(invoice.type) || invoice.repairIsConsumable)
    return null;
  const partLines = await database
    .select({
      id: invoicePartUsages.id,
      partItemId: invoicePartUsages.partItemId,
      name: parts.name,
      quantity: invoicePartUsages.quantity,
      unitCost: invoicePartUsages.unitCost,
    })
    .from(invoicePartUsages)
    .innerJoin(partItems, eq(partItems.id, invoicePartUsages.partItemId))
    .innerJoin(parts, eq(parts.id, partItems.partId))
    .where(eq(invoicePartUsages.invoiceId, invoiceId));
  const supplierLines = await database
    .select({
      id: invoiceItems.id,
      invoiceId: invoices.id,
      name: invoiceItems.name,
      amount: invoiceItems.totalPrice,
      supplierId: invoices.customerId,
    })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .where(
      and(
        eq(invoiceItems.jobInvoiceId, invoiceId),
        eq(invoiceItems.kind, 'buy_service'),
        eq(invoices.type, 'buy'),
        eq(invoices.status, 'posted'),
      ),
    );
  // The internal cost typed on the job form: its bill is found by the job-cost:<jobId>: request-id prefix
  const internalCost =
    (await database
      .select({
        supplierId: invoices.customerId,
        supplierName: sql<string>`trim(${customers.firstName} || ' ' || ${customers.lastName})`,
        amount: invoiceItems.totalPrice,
        description: invoiceItems.name,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .leftJoin(customers, eq(customers.id, invoices.customerId))
      .where(
        and(
          eq(invoiceItems.jobInvoiceId, invoiceId),
          eq(invoices.type, 'buy'),
          ne(invoices.status, 'canceled'),
          like(invoices.clientRequestId, `job-cost:${invoiceId}:%`),
        ),
      )
      .get()) ?? null;
  const partsCost = partLines.reduce((sum, line) => sum + line.quantity * (line.unitCost ?? 0), 0);
  const outsourcedCost = supplierLines.reduce((sum, line) => sum + line.amount, 0);
  const hasUnknownCost = partLines.some((line) => line.unitCost == null);
  const directCost = hasUnknownCost ? null : partsCost + outsourcedCost;
  // Legacy manual cost remains authoritative; the breakdown is informational only.
  const effectiveCost = invoice.costSource === 'manual' ? invoice.costAmount : directCost;
  return {
    customerTotal: invoice.totalPrice,
    partsCost,
    outsourcedCost,
    directCost,
    effectiveCost,
    grossProfit: effectiveCost == null ? null : invoice.totalPrice - effectiveCost,
    costSource: invoice.costSource,
    hasUnknownCost,
    partLines,
    supplierLines,
    internalCost,
  };
}

export async function recomputeJobCost(database: Db, ids: number[]) {
  for (const id of new Set(ids)) {
    const cost = await getJobCost(database, id);
    if (cost?.costSource === 'derived') {
      await database
        .update(invoices)
        .set({ costAmount: cost.directCost })
        .where(eq(invoices.id, id));
    }
  }
}

/** Supplier services for canceled jobs remain business overhead. */
export async function getSupplierOverhead(database: Db, from?: Date, to?: Date) {
  const rows = await database
    .select({ amount: invoiceItems.totalPrice, jobId: invoiceItems.jobInvoiceId })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .where(
      and(
        eq(invoices.type, 'buy'),
        eq(invoices.status, 'posted'),
        eq(invoiceItems.kind, 'buy_service'),
        from ? sql`${invoices.createdDate} >= ${Math.floor(from.getTime() / 1000)}` : undefined,
        to ? sql`${invoices.createdDate} <= ${Math.floor(to.getTime() / 1000)}` : undefined,
      ),
    );
  const jobIds = rows.flatMap((r) => (r.jobId ? [r.jobId] : []));
  const canceled = jobIds.length
    ? await database
        .select({ id: invoices.id })
        .from(invoices)
        .where(and(inArray(invoices.id, jobIds), eq(invoices.status, 'canceled')))
    : [];
  const canceledIds = new Set(canceled.map((r) => r.id));
  return {
    unlinkedServices: rows.filter((r) => !r.jobId).reduce((s, r) => s + r.amount, 0),
    canceledJobs: rows
      .filter((r) => r.jobId && canceledIds.has(r.jobId))
      .reduce((s, r) => s + r.amount, 0),
  };
}
