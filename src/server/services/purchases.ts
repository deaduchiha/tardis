import type { LibSQLDatabase } from 'drizzle-orm/libsql/driver-core';
import type * as schema from '@/server/db/schema';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, gte, inArray, like, lte, ne, or, sql } from 'drizzle-orm';
import z from 'zod';
import { purchaseTotals, TOTALS_ERROR_MESSAGES } from '@/lib/purchases/totals';
import { applyPurchase, reversePurchase } from '@/lib/purchases/weighted-cost';
import {
  banks,
  customers,
  invoiceItems,
  invoicePartUsages,
  invoices,
  partItems,
  parts,
  productItems,
  products,
  repairRequestToolItems,
  supplierPayments,
  workshopPartUsages,
} from '@/server/db/schema';
import { recomputeJobCost } from './job-cost';

export type AppDb = LibSQLDatabase<typeof schema>;
type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];
type Db = AppDb | Tx;
const money = z.coerce.number().int().min(0).max(1_000_000_000_000);
const id = z.coerce.number().int().positive();
const qty = z.coerce.number().int().min(1).max(100_000);
const requestId = z.string().trim().min(8).max(100);
const productLine = z
  .object({
    type: z.literal('product').default('product'),
    id: id.optional(),
    productId: id,
    qty,
    unitCost: money,
    newSellPrice: money.nullable().optional(),
    serials: z.array(z.string().trim().min(1).max(100)).max(100_000).optional(),
  })
  .strict();
const partLine = z
  .object({
    type: z.literal('part'),
    id: id.optional(),
    partId: id,
    qty,
    unitCost: money,
    sellPrice: money.default(0),
    serial: z.string().trim().min(1).max(100).nullable().optional(),
  })
  .strict();
const serviceLine = z
  .object({
    type: z.literal('service'),
    id: id.optional(),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000).optional(),
    amount: money,
    jobInvoiceId: id.nullable().optional(),
  })
  .strict();
export const purchaseLineSchema = z.union([productLine, partLine, serviceLine]);
export const paymentInputSchema = z.object({
  id,
  kind: z.enum(['payment', 'refund']).default('payment'),
  amount: money.positive(),
  bankId: id,
  paidAt: z.coerce.date().default(() => new Date()),
  reference: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
  clientRequestId: requestId,
});
export const purchaseInputSchema = z
  .object({
    id: id.optional(),
    supplierId: id.nullable().optional(),
    bankId: id.nullable().optional(),
    clientRequestId: requestId.optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    post: z.boolean().default(true),
    createdDate: z.coerce.date().optional(),
    description: z.string().trim().max(1000).optional(),
    discount: money.default(0),
    initialPayment: paymentInputSchema.omit({ id: true, kind: true }).optional(),
    lines: z.array(purchaseLineSchema).min(1, 'حداقل یک ردیف کالا لازم است').max(500),
  })
  .strict();
export type PurchaseInput = z.input<typeof purchaseInputSchema>;
export type PurchaseLineInput = z.infer<typeof purchaseLineSchema>;
function bad(message: string): never {
  throw new ORPCError('BAD_REQUEST', { message });
}
async function loadProducts(tx: Db, ids: number[]) {
  const unique = [...new Set(ids)];
  const rows = unique.length
    ? await tx.select().from(products).where(inArray(products.id, unique))
    : [];
  return new Map(rows.map((r) => [r.id, r]));
}
async function adjustBank(tx: Db, bankId: number | null | undefined, delta: number) {
  if (!delta) return;
  if (!bankId) bad('حساب بانکی مشخص نشده است');
  const result = await tx
    .update(banks)
    .set({ balance: sql`${banks.balance} + ${delta}` })
    .where(eq(banks.id, bankId))
    .returning({ id: banks.id });
  if (!result.length) bad('حساب بانکی پیدا نشد');
}
async function loadPurchase(tx: Db, purchaseId: number) {
  const invoice = await tx.select().from(invoices).where(eq(invoices.id, purchaseId)).get();
  if (!invoice || invoice.type !== 'buy')
    throw new ORPCError('NOT_FOUND', { message: 'خرید پیدا نشد' });
  const lines = await tx
    .select()
    .from(invoiceItems)
    .where(eq(invoiceItems.invoiceId, purchaseId))
    .orderBy(asc(invoiceItems.id));
  const units = lines.length
    ? await tx
        .select()
        .from(productItems)
        .where(
          inArray(
            productItems.invoiceItemId,
            lines.map((l) => l.id),
          ),
        )
    : [];
  return { invoice, lines, units };
}
async function refreshLastBought(tx: Db, productIds: number[]) {
  for (const productId of new Set(productIds)) {
    const last = await tx
      .select({ price: invoiceItems.price, date: invoices.createdDate })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(
        and(
          eq(invoiceItems.productId, productId),
          eq(invoiceItems.kind, 'buy'),
          eq(invoices.type, 'buy'),
          eq(invoices.status, 'posted'),
        ),
      )
      .orderBy(desc(invoices.createdDate), desc(invoiceItems.id))
      .limit(1)
      .get();
    await tx
      .update(products)
      .set({ lastBoughtPrice: last?.price ?? null, lastBoughtAt: last?.date ?? null })
      .where(eq(products.id, productId));
  }
}
export async function recomputeBillPaid(tx: Db, purchaseId: number) {
  const [r] = await tx
    .select({
      paid: sql<number>`coalesce(sum(case when ${supplierPayments.kind} = 'refund' then -${supplierPayments.amount} else ${supplierPayments.amount} end), 0)`,
    })
    .from(supplierPayments)
    .where(and(eq(supplierPayments.invoiceId, purchaseId), eq(supplierPayments.status, 'active')));
  const [invoice] = await tx
    .update(invoices)
    .set({ paidAmount: Number(r?.paid ?? 0), revision: sql`${invoices.revision} + 1` })
    .where(eq(invoices.id, purchaseId))
    .returning();
  return invoice!;
}
async function recordPaymentTx(tx: Db, input: z.infer<typeof paymentInputSchema>, userId?: number) {
  const { invoice } = await loadPurchase(tx, input.id);
  const duplicate = await tx
    .select()
    .from(supplierPayments)
    .where(eq(supplierPayments.clientRequestId, input.clientRequestId))
    .get();
  if (duplicate) {
    if (
      duplicate.invoiceId !== input.id ||
      duplicate.amount !== input.amount ||
      duplicate.bankId !== input.bankId ||
      duplicate.kind !== input.kind
    )
      bad('شناسه درخواست پرداخت قبلاً با اطلاعات متفاوت استفاده شده است');
    return { success: true as const, invoice, remaining: invoice.totalPrice - invoice.paidAmount };
  }
  if (input.amount <= 0 || !Number.isSafeInteger(input.amount))
    bad('مبلغ پرداخت باید بیشتر از صفر باشد');
  if (invoice.status !== 'posted') bad('پرداخت فقط برای خرید ثبت نهایی شده مجاز است');
  if (
    input.kind === 'refund'
      ? input.amount > invoice.paidAmount
      : input.amount > invoice.totalPrice - invoice.paidAmount
  )
    bad(
      input.kind === 'refund'
        ? 'مبلغ استرداد بیشتر از پرداخت خالص است'
        : 'مبلغ پرداختی بیشتر از مانده است',
    );
  await adjustBank(tx, input.bankId, (input.kind === 'refund' ? 1 : -1) * input.amount);
  await tx.insert(supplierPayments).values({
    invoiceId: input.id,
    kind: input.kind,
    amount: input.amount,
    bankId: input.bankId,
    paidAt: input.paidAt,
    reference: input.reference,
    notes: input.notes,
    clientRequestId: input.clientRequestId,
    createdByUserId: userId ?? null,
  });
  const updated = await recomputeBillPaid(tx, input.id);
  return {
    success: true as const,
    invoice: updated,
    remaining: updated.totalPrice - updated.paidAmount,
  };
}
export async function recordPayment(
  database: AppDb,
  raw: z.input<typeof paymentInputSchema>,
  userId?: number,
) {
  const input = paymentInputSchema.parse(raw);
  return database.transaction((tx) => recordPaymentTx(tx, input, userId));
}
export async function listPayments(database: Db, invoiceId: number) {
  await loadPurchase(database, invoiceId);
  return database
    .select({ payment: supplierPayments, bankName: banks.name })
    .from(supplierPayments)
    .leftJoin(banks, eq(banks.id, supplierPayments.bankId))
    .where(eq(supplierPayments.invoiceId, invoiceId))
    .orderBy(desc(supplierPayments.paidAt), desc(supplierPayments.id));
}
export async function voidPayment(database: AppDb, paymentId: number, userId?: number) {
  return database.transaction(async (tx) => {
    const payment = await tx
      .select()
      .from(supplierPayments)
      .where(eq(supplierPayments.id, paymentId))
      .get();
    if (!payment) throw new ORPCError('NOT_FOUND', { message: 'پرداخت پیدا نشد' });
    if (payment.status === 'voided') return { success: true as const };
    const { invoice } = await loadPurchase(tx, payment.invoiceId);
    const nextPaid =
      invoice.paidAmount + (payment.kind === 'refund' ? payment.amount : -payment.amount);
    if (nextPaid < 0 || nextPaid > invoice.totalPrice || invoice.status !== 'posted')
      bad('ابطال این پرداخت مانده نامعتبر ایجاد می‌کند؛ ابتدا پرداخت‌های وابسته را اصلاح کنید');
    if (payment.bankId != null)
      await adjustBank(tx, payment.bankId, (payment.kind === 'refund' ? -1 : 1) * payment.amount);
    await tx
      .update(supplierPayments)
      .set({ status: 'voided', voidedAt: new Date(), voidedByUserId: userId ?? null })
      .where(eq(supplierPayments.id, paymentId));
    await recomputeBillPaid(tx, payment.invoiceId);
    return { success: true as const };
  });
}
function serialKey(serials: string[]) {
  return serials
    .map((s) => s.toUpperCase())
    .sort()
    .join('\n');
}
function unchanged(
  old: typeof invoiceItems.$inferSelect,
  line: PurchaseLineInput,
  units: (typeof productItems.$inferSelect)[],
) {
  if (line.type === 'product') {
    return (
      old.kind === 'buy' &&
      old.productId === line.productId &&
      old.qty === line.qty &&
      old.price === line.unitCost &&
      serialKey(
        units
          .filter((u) => u.invoiceItemId === old.id)
          .flatMap((u) => (u.serialNumber ? [u.serialNumber] : [])),
      ) === serialKey(line.serials ?? [])
    );
  }
  if (line.type === 'part')
    return (
      old.kind === 'buy_part' &&
      old.partId === line.partId &&
      (parseLineMeta(old.description).serial ?? null) === (line.serial ?? null) &&
      (parseLineMeta(old.description).sellPrice ?? 0) === line.sellPrice &&
      old.qty === line.qty &&
      old.price === line.unitCost
    );
  return (
    old.kind === 'buy_service' &&
    old.name === line.name &&
    (old.description ?? '') === (line.description ?? '') &&
    old.totalPrice === line.amount &&
    old.jobInvoiceId === (line.jobInvoiceId ?? null)
  );
}
async function reverseLine(tx: Db, line: typeof invoiceItems.$inferSelect) {
  if (line.kind === 'buy' && line.productId) {
    const product = (await loadProducts(tx, [line.productId])).get(line.productId);
    if (!product) bad('کالا پیدا نشد');
    const units = await tx
      .select()
      .from(productItems)
      .where(eq(productItems.invoiceItemId, line.id));
    if (
      product.hasSubProducts &&
      (units.length !== line.qty || units.some((u) => u.status !== 'in_stock'))
    )
      bad(`بخشی از واحدهای «${product.name}» فروخته یا رزرو شده است`);
    if (product.qty < line.qty) bad(`موجودی «${product.name}» برای برگرداندن خرید کافی نیست`);
    const next = reversePurchase(
      { onHand: product.qty, avgCost: product.boughtPrice },
      { qty: line.qty, unitCost: line.price },
    );
    await tx
      .update(products)
      .set({ qty: next.onHand, boughtPrice: next.avgCost })
      .where(eq(products.id, product.id));
    await tx.delete(productItems).where(eq(productItems.invoiceItemId, line.id));
  }
  if (line.kind === 'buy_part') {
    const lot = await tx
      .select()
      .from(partItems)
      .where(eq(partItems.sourceInvoiceItemId, line.id))
      .get();
    if (!lot || lot.quantity !== line.qty) bad('قطعه این خرید قبلاً مصرف یا تغییر داده شده است');
    const usages = await Promise.all([
      tx
        .select({ id: invoicePartUsages.id })
        .from(invoicePartUsages)
        .where(eq(invoicePartUsages.partItemId, lot.id))
        .limit(1),
      tx
        .select({ id: workshopPartUsages.id })
        .from(workshopPartUsages)
        .where(eq(workshopPartUsages.partItemId, lot.id))
        .limit(1),
      tx
        .select({ id: repairRequestToolItems.id })
        .from(repairRequestToolItems)
        .where(eq(repairRequestToolItems.partItemId, lot.id))
        .limit(1),
    ]);
    if (usages.some((r) => r.length)) bad('قطعه این خرید سابقه مصرف یا درخواست دارد');
    await tx.update(invoiceItems).set({ partItemId: null }).where(eq(invoiceItems.id, line.id));
    await tx.delete(partItems).where(eq(partItems.id, lot.id));
  }
}
/** Runs inside the caller's transaction, so other writes (e.g. a service invoice) can commit with it. */
export async function savePurchaseTx(tx: Db, rawInput: PurchaseInput, userId?: number) {
  const input = purchaseInputSchema.parse(rawInput);
  if (!input.id && input.clientRequestId) {
    const duplicate = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.clientRequestId, input.clientRequestId))
      .get();
    if (duplicate) {
      const p = await getPurchase(tx, duplicate.id);
      return {
        id: p.id,
        totals: {
          subtotal: p.totalPrice + p.discount,
          total: p.totalPrice,
          discount: p.discount,
          paid: p.paidAmount,
          remaining: p.remaining,
          status: p.status,
        },
      };
    }
  }
  const existing = input.id ? await loadPurchase(tx, input.id) : null;
  if (existing?.invoice.status === 'canceled') bad('خرید لغوشده قابل ویرایش نیست');
  if (existing && input.expectedRevision !== existing.invoice.revision)
    throw new ORPCError('CONFLICT', { message: 'خرید تغییر کرده است؛ صفحه را تازه کنید' });
  if (existing && input.initialPayment) bad('پرداخت‌ها را از بخش تاریخچه ثبت کنید');
  if (existing?.invoice.status === 'posted' && !input.post)
    bad('خرید ثبت نهایی شده به پیش‌نویس برنمی‌گردد');
  const lineIds = input.lines.flatMap((l) => (l.id ? [l.id] : []));
  if (
    lineIds.length !== new Set(lineIds).size ||
    lineIds.some((id) => !existing?.lines.some((l) => l.id === id))
  )
    bad('شناسه ردیف خرید معتبر نیست');
  const paid = existing?.invoice.paidAmount ?? input.initialPayment?.amount ?? 0;
  const totalsResult = purchaseTotals(
    input.lines.map((l) => (l.type === 'service' ? { qty: 1, unitCost: l.amount } : l)),
    input.discount,
    paid,
  );
  if (!totalsResult.ok) bad(TOTALS_ERROR_MESSAGES[totalsResult.error]);
  const totals = totalsResult.totals;
  if (![totals.subtotal, totals.total].every(Number.isSafeInteger))
    bad('جمع خرید بیشتر از محدوده مجاز است');
  if (!input.post && input.initialPayment) bad('پیش‌نویس قابل پرداخت نیست');
  if (
    input.bankId &&
    !(await tx.select({ id: banks.id }).from(banks).where(eq(banks.id, input.bankId)).get())
  )
    bad('حساب بانکی پیدا نشد');
  if (
    input.supplierId &&
    !(await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, input.supplierId))
      .get())
  )
    bad('تأمین‌کننده پیدا نشد');
  const productIds = input.lines.flatMap((l) => (l.type === 'product' ? [l.productId] : []));
  const productMap = await loadProducts(tx, productIds);
  const allSerials: string[] = [];
  for (const [lineIndex, line] of input.lines.entries()) {
    const oldLine = line.id
      ? existing?.lines.find((l) => l.id === line.id)
      : existing?.lines[lineIndex];
    const same = oldLine && unchanged(oldLine, line, existing!.units);
    if (line.type === 'product') {
      const product = productMap.get(line.productId);
      if (!product) bad('کالا پیدا نشد');
      if (!product.hasSubProducts && line.serials?.length) bad('این کالا سریالی نیست');
      if (!same && line.serials?.length && line.serials.length !== line.qty)
        bad('تعداد سریال‌ها با تعداد برابر نیست');
      allSerials.push(...(line.serials ?? []).map((s) => s.toUpperCase()));
    } else if (line.type === 'part') {
      if (!(await tx.select({ id: parts.id }).from(parts).where(eq(parts.id, line.partId)).get()))
        bad('قطعه پیدا نشد');
      if (line.serial && line.qty !== 1) bad('قطعه سریالی باید تعداد یک داشته باشد');
    } else if (line.jobInvoiceId) {
      const job = await tx.select().from(invoices).where(eq(invoices.id, line.jobInvoiceId)).get();
      const previouslyLinked = existing?.lines.some((l) => l.jobInvoiceId === line.jobInvoiceId);
      if (
        !job ||
        !['service', 'repair'].includes(job.type) ||
        job.repairIsConsumable ||
        (job.status === 'canceled' && !previouslyLinked)
      )
        bad('فاکتور انتخاب‌شده برای تخصیص هزینه معتبر نیست');
    }
  }
  if (new Set(allSerials).size !== allSerials.length) bad('سریال تکراری در فرم');
  const status = input.post ? 'posted' : 'draft';
  const header = {
    type: 'buy',
    customerId: input.supplierId ?? null,
    bankId: existing?.invoice.bankId ?? input.bankId ?? input.initialPayment?.bankId ?? null,
    createdDate: input.createdDate ?? existing?.invoice.createdDate ?? new Date(),
    description: input.description || null,
    discount: totals.discount,
    totalPrice: totals.total,
    status,
    costAmount: null,
    postedAt: input.post ? (existing?.invoice.postedAt ?? new Date()) : null,
    revision: (existing?.invoice.revision ?? -1) + 1,
  };
  let invoiceId: number;
  if (existing) {
    await tx.update(invoices).set(header).where(eq(invoices.id, existing.invoice.id));
    invoiceId = existing.invoice.id;
  } else {
    const [created] = await tx
      .insert(invoices)
      .values({ ...header, clientRequestId: input.clientRequestId ?? crypto.randomUUID() })
      .returning();
    invoiceId = created!.id;
  }
  const keep = new Map<number, typeof invoiceItems.$inferSelect>();
  input.lines.forEach((line, i) => {
    const old = line.id ? existing?.lines.find((l) => l.id === line.id) : existing?.lines[i];
    if (old && unchanged(old, line, existing!.units) && existing!.invoice.status === status)
      keep.set(i, old);
  });
  for (const old of existing?.lines ?? []) {
    if ([...keep.values()].some((l) => l.id === old.id)) continue;
    if (existing!.invoice.status === 'posted') await reverseLine(tx, old);
    await tx.delete(invoiceItems).where(eq(invoiceItems.id, old.id));
  }
  for (const [i, line] of input.lines.entries()) {
    if (keep.has(i)) continue;
    if (line.type === 'product') {
      const product = (await loadProducts(tx, [line.productId])).get(line.productId)!;
      if (input.post && line.serials?.length) {
        const taken = await tx
          .select({ id: productItems.id })
          .from(productItems)
          .where(
            inArray(
              sql`upper(${productItems.serialNumber})`,
              line.serials.map((s) => s.toUpperCase()),
            ),
          )
          .limit(1);
        if (taken.length) bad('این سریال قبلاً ثبت شده است');
      }
      const [item] = await tx
        .insert(invoiceItems)
        .values({
          invoiceId,
          kind: 'buy',
          productId: product.id,
          productName: product.name,
          qty: line.qty,
          price: line.unitCost,
          totalPrice: line.qty * line.unitCost,
          // Draft serials are retained until posting; no physical units exist yet.
          description: JSON.stringify({
            serials: line.serials ?? [],
            newSellPrice: line.newSellPrice ?? null,
          }),
        })
        .returning();
      if (input.post) {
        const next = applyPurchase(
          { onHand: product.qty, avgCost: product.boughtPrice },
          { qty: line.qty, unitCost: line.unitCost },
        );
        await tx
          .update(products)
          .set({ qty: next.onHand, boughtPrice: next.avgCost })
          .where(eq(products.id, product.id));
        if (product.hasSubProducts) {
          await tx.insert(productItems).values(
            Array.from({ length: line.qty }, (_, n) => ({
              productId: product.id,
              serialNumber: line.serials?.[n] ?? null,
              price: line.newSellPrice ?? product.price,
              boughtPrice: line.unitCost,
              status: 'in_stock',
              invoiceItemId: item!.id,
            })),
          );
        }
      }
    } else if (line.type === 'part') {
      const part = await tx.select().from(parts).where(eq(parts.id, line.partId)).get();
      const [item] = await tx
        .insert(invoiceItems)
        .values({
          invoiceId,
          kind: 'buy_part',
          partId: line.partId,
          productName: part!.name,
          qty: line.qty,
          price: line.unitCost,
          totalPrice: line.qty * line.unitCost,
          description: JSON.stringify({ sellPrice: line.sellPrice, serial: line.serial ?? null }),
        })
        .returning();
      if (input.post) {
        const [lot] = await tx
          .insert(partItems)
          .values({
            partId: line.partId,
            sourceInvoiceItemId: item!.id,
            serial: line.serial ?? null,
            quantity: line.qty,
            cost: line.unitCost,
            sellPrice: line.sellPrice,
            totalPrice: line.qty * line.unitCost,
            sellTotalPrice: line.qty * line.sellPrice,
          })
          .returning();
        await tx
          .update(invoiceItems)
          .set({ partItemId: lot!.id })
          .where(eq(invoiceItems.id, item!.id));
      }
    } else {
      await tx.insert(invoiceItems).values({
        invoiceId,
        kind: 'buy_service',
        name: line.name,
        description: line.description,
        qty: 1,
        price: line.amount,
        totalPrice: line.amount,
        jobInvoiceId: line.jobInvoiceId ?? null,
      });
    }
  }
  for (const line of input.lines) {
    if (input.post && line.type === 'product' && line.newSellPrice != null)
      await tx
        .update(products)
        .set({ price: line.newSellPrice })
        .where(eq(products.id, line.productId));
  }
  if (input.initialPayment)
    await recordPaymentTx(tx, { ...input.initialPayment, id: invoiceId, kind: 'payment' }, userId);
  await refreshLastBought(tx, [
    ...productIds,
    ...(existing?.lines.flatMap((l) => (l.productId ? [l.productId] : [])) ?? []),
  ]);
  await recomputeJobCost(tx, [
    ...input.lines.flatMap((l) => (l.type === 'service' && l.jobInvoiceId ? [l.jobInvoiceId] : [])),
    ...(existing?.lines.flatMap((l) => (l.jobInvoiceId ? [l.jobInvoiceId] : [])) ?? []),
  ]);
  return { id: invoiceId, totals: { ...totals, status } };
}

export async function savePurchase(database: AppDb, rawInput: PurchaseInput, userId?: number) {
  return database.transaction((tx) => savePurchaseTx(tx, rawInput, userId));
}

export async function cancelPurchaseTx(tx: Db, purchaseId: number) {
  const existing = await loadPurchase(tx, purchaseId);
  if (existing.invoice.status === 'canceled') bad('این خرید قبلاً لغو شده است');
  if (existing.invoice.paidAmount !== 0) bad('ابتدا پرداخت‌ها را مسترد یا باطل کنید');
  if (existing.invoice.status === 'posted') {
    for (const line of existing.lines) await reverseLine(tx, line);
  }
  await tx
    .update(invoices)
    .set({ status: 'canceled', revision: sql`${invoices.revision} + 1` })
    .where(eq(invoices.id, purchaseId));
  await refreshLastBought(
    tx,
    existing.lines.flatMap((l) => (l.productId ? [l.productId] : [])),
  );
  await recomputeJobCost(
    tx,
    existing.lines.flatMap((l) => (l.jobInvoiceId ? [l.jobInvoiceId] : [])),
  );
  return { success: true as const };
}

export async function cancelPurchase(database: AppDb, purchaseId: number) {
  return database.transaction((tx) => cancelPurchaseTx(tx, purchaseId));
}

/**
 * Keeps one posted supplier bill per job for the cost typed on its service/repair invoice.
 * The bill is found by a `job-cost:<jobId>:` request-id prefix, so manual bills for the same job are untouched.
 * `cost` null or 0 cancels the active bill (refused by cancelPurchaseTx while payments exist).
 */
export async function syncJobInternalCost(
  tx: Db,
  jobId: number,
  cost: { supplierId?: number | null; amount: number; description?: string } | null,
  userId?: number,
) {
  const active = await tx
    .select({ id: invoices.id, revision: invoices.revision })
    .from(invoices)
    .where(
      and(
        eq(invoices.type, 'buy'),
        ne(invoices.status, 'canceled'),
        like(invoices.clientRequestId, `job-cost:${jobId}:%`),
      ),
    )
    .get();
  if (!cost || cost.amount === 0) {
    if (active) await cancelPurchaseTx(tx, active.id);
    return;
  }
  const line = {
    type: 'service' as const,
    name: cost.description?.trim() || 'هزینه تأمین‌کننده',
    amount: cost.amount,
    jobInvoiceId: jobId,
  };
  const supplierId = cost.supplierId ?? null;
  if (active) {
    await savePurchaseTx(
      tx,
      { id: active.id, expectedRevision: active.revision, supplierId, post: true, lines: [line] },
      userId,
    );
    return;
  }
  // New random key on every new bill: a canceled bill keeps its key and must not be deduped back
  await savePurchaseTx(
    tx,
    {
      supplierId,
      post: true,
      clientRequestId: `job-cost:${jobId}:${crypto.randomUUID()}`,
      lines: [line],
    },
    userId,
  );
}

export const payPurchaseSchema = paymentInputSchema
  .omit({ amount: true, bankId: true, clientRequestId: true })
  .extend({
    amount: money.positive().optional(),
    bankId: id.optional(),
    clientRequestId: requestId.optional(),
  });
export async function payPurchase(
  database: AppDb,
  rawInput: z.input<typeof payPurchaseSchema>,
  userId?: number,
) {
  const input = payPurchaseSchema.parse(rawInput);
  return database.transaction(async (tx) => {
    const { invoice } = await loadPurchase(tx, input.id);
    return recordPaymentTx(
      tx,
      {
        ...input,
        amount: input.amount ?? invoice.totalPrice - invoice.paidAmount,
        bankId: input.bankId ?? invoice.bankId ?? bad('حساب بانکی مشخص نشده است'),
        clientRequestId: input.clientRequestId ?? crypto.randomUUID(),
      },
      userId,
    );
  });
}
export const listPurchasesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z
    .enum(['all', 'unpaid', 'partial', 'paid', 'canceled', 'draft', 'posted'])
    .default('all'),
  lineType: z.enum(['product', 'part', 'service']).optional(),
  supplierId: z.coerce.number().int().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z
    .object({
      field: z.enum(['createdDate', 'totalPrice', 'remaining', 'id']).default('createdDate'),
      direction: z.enum(['asc', 'desc']).default('desc'),
    })
    .default({ field: 'createdDate', direction: 'desc' }),
});

const remainingExpr = sql<number>`(${invoices.totalPrice} - ${invoices.paidAmount})`;

export async function listPurchases(database: Db, rawInput: z.input<typeof listPurchasesSchema>) {
  const input = listPurchasesSchema.parse(rawInput);
  const conditions = [eq(invoices.type, 'buy')];

  if (input.lineType)
    conditions.push(
      sql`exists (select 1 from invoice_items li where li.invoiceId = ${invoices.id} and li.kind = ${input.lineType === 'product' ? 'buy' : input.lineType === 'part' ? 'buy_part' : 'buy_service'})`,
    );
  if (input.status === 'draft' || input.status === 'posted')
    conditions.push(eq(invoices.status, input.status));
  else if (input.status === 'partial')
    conditions.push(
      eq(invoices.status, 'posted'),
      sql`${invoices.paidAmount} > 0`,
      sql`${remainingExpr} > 0`,
    );
  else if (input.status === 'canceled') conditions.push(eq(invoices.status, 'canceled'));
  else if (input.status === 'unpaid')
    conditions.push(eq(invoices.status, 'posted'), sql`${remainingExpr} > 0`);
  else if (input.status === 'paid')
    conditions.push(eq(invoices.status, 'posted'), sql`${remainingExpr} <= 0`);

  if (input.supplierId) conditions.push(eq(invoices.customerId, input.supplierId));
  if (input.from) conditions.push(gte(invoices.createdDate, input.from));
  if (input.to) conditions.push(lte(invoices.createdDate, input.to));
  if (input.search) {
    const q = `%${input.search}%`;
    const asNumber = Number(input.search.replace(/^#/, ''));
    conditions.push(
      or(
        like(invoices.description, q),
        like(customers.firstName, q),
        like(customers.lastName, q),
        like(sql`${customers.firstName} || ' ' || ${customers.lastName}`, q),
        sql`exists (select 1 from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoices.id} and (${invoiceItems.productName} like ${q} or ${invoiceItems.name} like ${q}))`,
        ...(Number.isInteger(asNumber) && asNumber > 0 ? [eq(invoices.id, asNumber)] : []),
      )!,
    );
  }

  const where = and(...conditions);
  const orderColumn =
    input.sort.field === 'remaining'
      ? remainingExpr
      : input.sort.field === 'totalPrice'
        ? invoices.totalPrice
        : input.sort.field === 'id'
          ? invoices.id
          : invoices.createdDate;
  const order = input.sort.direction === 'asc' ? asc(orderColumn) : desc(orderColumn);

  const [aggregate] = await database
    .select({
      count: sql<number>`count(*)`,
      total: sql<number>`coalesce(sum(case when ${invoices.status} = 'posted' then ${invoices.totalPrice} else 0 end), 0)`,
      remaining: sql<number>`coalesce(sum(case when ${invoices.status} = 'posted' then ${remainingExpr} else 0 end), 0)`,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(where);

  const rows = await database
    .select({
      id: invoices.id,
      createdDate: invoices.createdDate,
      status: invoices.status,
      totalPrice: invoices.totalPrice,
      paidAmount: invoices.paidAmount,
      discount: invoices.discount,
      description: invoices.description,
      bankId: invoices.bankId,
      supplierId: invoices.customerId,
      supplierFirstName: customers.firstName,
      supplierLastName: customers.lastName,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(where)
    .orderBy(order, desc(invoices.id))
    .limit(input.pageSize)
    .offset((input.page - 1) * input.pageSize);

  const ids = rows.map((r) => r.id);
  const lineRows = ids.length
    ? await database
        .select({
          invoiceId: invoiceItems.invoiceId,
          productName: sql<string>`coalesce(${invoiceItems.productName}, ${invoiceItems.name})`,
          qty: invoiceItems.qty,
        })
        .from(invoiceItems)
        .where(inArray(invoiceItems.invoiceId, ids))
        .orderBy(asc(invoiceItems.id))
    : [];

  const total = Number(aggregate?.count ?? 0);
  return {
    items: rows.map((r) => {
      const lines = lineRows.filter((l) => l.invoiceId === r.id);
      return {
        id: r.id,
        paymentStatus:
          r.paidAmount >= r.totalPrice ? 'paid' : r.paidAmount > 0 ? 'partial' : 'unpaid',
        createdDate: r.createdDate,
        status: r.status as 'draft' | 'posted' | 'canceled',
        totalPrice: r.totalPrice,
        paidAmount: r.paidAmount,
        remaining: r.status !== 'posted' ? 0 : Math.max(0, r.totalPrice - r.paidAmount),
        discount: r.discount,
        description: r.description,
        bankId: r.bankId,
        supplier: r.supplierId
          ? {
              id: r.supplierId,
              name: `${r.supplierFirstName ?? ''} ${r.supplierLastName ?? ''}`.trim(),
            }
          : null,
        lineCount: lines.length,
        totalQty: lines.reduce((s, l) => s + l.qty, 0),
        itemsSummary:
          lines
            .slice(0, 3)
            .map((l) => l.productName ?? '—')
            .join('، ') + (lines.length > 3 ? ` و ${lines.length - 3} قلم دیگر` : ''),
      };
    }),
    totals: { amount: Number(aggregate?.total ?? 0), remaining: Number(aggregate?.remaining ?? 0) },
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / input.pageSize)),
    },
  };
}

export async function getPurchase(database: Db, id: number) {
  const { invoice, lines, units } = await loadPurchase(database, id);
  const supplier = invoice.customerId
    ? await database.select().from(customers).where(eq(customers.id, invoice.customerId)).get()
    : null;
  const productMap = await loadProducts(database, lines.map((l) => l.productId!).filter(Boolean));
  const bank = invoice.bankId
    ? await database.select().from(banks).where(eq(banks.id, invoice.bankId)).get()
    : null;

  return {
    id: invoice.id,
    revision: invoice.revision,
    postedAt: invoice.postedAt,
    paymentStatus:
      invoice.paidAmount >= invoice.totalPrice
        ? 'paid'
        : invoice.paidAmount > 0
          ? 'partial'
          : 'unpaid',
    payments: await listPayments(database, id),
    createdDate: invoice.createdDate,
    status: invoice.status as 'draft' | 'posted' | 'canceled',
    description: invoice.description,
    discount: invoice.discount,
    totalPrice: invoice.totalPrice,
    paidAmount: invoice.paidAmount,
    remaining:
      invoice.status !== 'posted' ? 0 : Math.max(0, invoice.totalPrice - invoice.paidAmount),
    bank: bank ? { id: bank.id, name: bank.name } : null,
    supplier: supplier
      ? {
          id: supplier.id,
          name: `${supplier.firstName} ${supplier.lastName}`.trim(),
          phone: supplier.phone,
        }
      : null,
    lines: lines.map((line) => {
      const product = line.productId ? productMap.get(line.productId) : undefined;
      const meta = line.kind === 'buy_service' ? {} : parseLineMeta(line.description);
      return {
        type: (line.kind === 'buy_part'
          ? 'part'
          : line.kind === 'buy_service'
            ? 'service'
            : 'product') as 'part' | 'service' | 'product',
        partId: line.partId,
        partItemId: line.partItemId,
        jobInvoiceId: line.jobInvoiceId,
        name: line.name,
        description: line.kind === 'buy_service' ? line.description : null,
        serials: meta.serials ?? [],
        newSellPrice: meta.newSellPrice ?? null,
        sellPrice: meta.sellPrice ?? 0,
        serial: meta.serial ?? null,
        id: line.id,
        productId: line.productId!,
        productName: line.productName ?? line.name ?? product?.name ?? '—',
        hasSubProducts: product?.hasSubProducts ?? false,
        currentSellPrice: product?.price ?? null,
        qty: line.qty,
        unitCost: line.price,
        total: line.totalPrice,
        units: units
          .filter((u) => u.invoiceItemId === line.id)
          .map((u) => ({
            id: u.id,
            serialNumber: u.serialNumber,
            status: u.status,
            price: u.price,
          })),
      };
    }),
  };
}

/** Latest non-canceled purchase from a supplier — for "repeat last purchase". */
export async function lastPurchaseForSupplier(database: Db, supplierId: number) {
  const last = await database
    .select({ id: invoices.id })
    .from(invoices)
    .where(
      and(
        eq(invoices.type, 'buy'),
        eq(invoices.customerId, supplierId),
        eq(invoices.status, 'posted'),
      ),
    )
    .orderBy(desc(invoices.createdDate), desc(invoices.id))
    .limit(1)
    .get();
  return last ? getPurchase(database, last.id) : null;
}

/** Cost hints for the buy form's product rows. */
export async function productCostInfo(database: Db, productIds: number[]) {
  if (!productIds.length) return [];
  const rows = await database
    .select()
    .from(products)
    .where(inArray(products.id, [...new Set(productIds)]));
  return rows.map((p) => ({
    productId: p.id,
    name: p.name,
    hasSubProducts: p.hasSubProducts,
    onHand: p.qty,
    avgCost: p.boughtPrice,
    lastBoughtPrice: p.lastBoughtPrice,
    lastBoughtAt: p.lastBoughtAt,
    sellPrice: p.price,
  }));
}

export const purchaseSummarySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export async function purchaseSummary(
  database: Db,
  rawInput: z.input<typeof purchaseSummarySchema> = {},
) {
  const input = purchaseSummarySchema.parse(rawInput);
  const conditions = [eq(invoices.type, 'buy'), eq(invoices.status, 'posted')];
  if (input.from) conditions.push(gte(invoices.createdDate, input.from));
  if (input.to) conditions.push(lte(invoices.createdDate, input.to));
  const where = and(...conditions);

  const [totals] = await database
    .select({
      count: sql<number>`count(*)`,
      amount: sql<number>`coalesce(sum(${invoices.totalPrice}), 0)`,
      paid: sql<number>`coalesce(sum(${invoices.paidAmount}), 0)`,
    })
    .from(invoices)
    .where(where);

  const topProducts = await database
    .select({
      productId: invoiceItems.productId,
      name: sql<string>`max(${invoiceItems.productName})`,
      qty: sql<number>`sum(${invoiceItems.qty})`,
      amount: sql<number>`sum(${invoiceItems.totalPrice})`,
      avgUnitCost: sql<number>`cast(round(sum(${invoiceItems.totalPrice}) * 1.0 / sum(${invoiceItems.qty})) as integer)`,
    })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .where(and(where, eq(invoiceItems.kind, 'buy')))
    .groupBy(invoiceItems.productId)
    .orderBy(desc(sql`sum(${invoiceItems.totalPrice})`))
    .limit(10);

  const bySupplier = await database
    .select({
      supplierId: invoices.customerId,
      name: sql<string>`coalesce(max(${customers.firstName} || ' ' || ${customers.lastName}), 'بدون تأمین‌کننده')`,
      count: sql<number>`count(*)`,
      amount: sql<number>`sum(${invoices.totalPrice})`,
      remaining: sql<number>`sum(${remainingExpr})`,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(where)
    .groupBy(invoices.customerId)
    .orderBy(desc(sql`sum(${invoices.totalPrice})`))
    .limit(10);

  // createdDate is stored as unix seconds; days are grouped into Jalali months on the client
  const byDay = await database
    .select({
      day: sql<string>`strftime('%Y-%m-%d', ${invoices.createdDate}, 'unixepoch', 'localtime')`,
      amount: sql<number>`sum(${invoices.totalPrice})`,
      count: sql<number>`count(*)`,
    })
    .from(invoices)
    .where(where)
    .groupBy(sql`1`)
    .orderBy(sql`1`);

  // Stock value right now (not period-bound): at cost vs at sell price
  const [simpleStock] = await database
    .select({
      atCost: sql<number>`coalesce(sum(${products.qty} * ${products.boughtPrice}), 0)`,
      atSell: sql<number>`coalesce(sum(${products.qty} * ${products.price}), 0)`,
    })
    .from(products)
    .where(and(eq(products.hasSubProducts, false), sql`${products.qty} > 0`));
  const [unitStock] = await database
    .select({
      atCost: sql<number>`coalesce(sum(${productItems.boughtPrice}), 0)`,
      atSell: sql<number>`coalesce(sum(${productItems.price}), 0)`,
    })
    .from(productItems)
    .leftJoin(invoiceItems, eq(invoiceItems.id, productItems.invoiceItemId))
    .where(
      and(
        eq(productItems.status, 'in_stock'),
        or(sql`${productItems.invoiceItemId} is null`, ne(invoiceItems.kind, 'sell')),
      ),
    );

  const byKind = await database
    .select({
      kind: invoiceItems.kind,
      amount: sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`,
    })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .where(where)
    .groupBy(invoiceItems.kind);
  const [cash] = await database
    .select({
      amount: sql<number>`coalesce(sum(case when ${supplierPayments.kind} = 'refund' then -${supplierPayments.amount} else ${supplierPayments.amount} end), 0)`,
    })
    .from(supplierPayments)
    .where(
      and(
        eq(supplierPayments.status, 'active'),
        sql`${supplierPayments.bankId} is not null`,
        input.from ? gte(supplierPayments.paidAt, input.from) : undefined,
        input.to ? lte(supplierPayments.paidAt, input.to) : undefined,
      ),
    );
  const [partStock] = await database
    .select({
      atCost: sql<number>`coalesce(sum(${partItems.quantity} * ${partItems.cost}), 0)`,
      atSell: sql<number>`coalesce(sum(${partItems.quantity} * ${partItems.sellPrice}), 0)`,
    })
    .from(partItems);
  const amount = Number(totals?.amount ?? 0);
  const paid = Number(totals?.paid ?? 0);
  return {
    count: Number(totals?.count ?? 0),
    amount,
    paid,
    payable: Math.max(0, amount - paid),
    cashPaid: Number(cash?.amount ?? 0),
    byKind: byKind.map((r) => ({ kind: r.kind, amount: Number(r.amount) })),
    topProducts: topProducts.map((p) => ({
      ...p,
      qty: Number(p.qty),
      amount: Number(p.amount),
      avgUnitCost: Number(p.avgUnitCost),
    })),
    bySupplier: bySupplier.map((s) => ({
      ...s,
      count: Number(s.count),
      amount: Number(s.amount),
      remaining: Number(s.remaining),
    })),
    byDay: byDay.map((d) => ({ ...d, amount: Number(d.amount), count: Number(d.count) })),
    stockValue: {
      atCost:
        Number(simpleStock?.atCost ?? 0) +
        Number(unitStock?.atCost ?? 0) +
        Number(partStock?.atCost ?? 0),
      atSell:
        Number(simpleStock?.atSell ?? 0) +
        Number(unitStock?.atSell ?? 0) +
        Number(partStock?.atSell ?? 0),
    },
  };
}

function parseLineMeta(value: string | null): {
  serials?: string[];
  newSellPrice?: number | null;
  sellPrice?: number;
  serial?: string | null;
} {
  try {
    return value ? JSON.parse(value) : {};
  } catch {
    return {};
  }
}

export async function postPurchase(database: AppDb, purchaseId: number, expectedRevision: number) {
  const p = await getPurchase(database, purchaseId);
  if (p.status !== 'draft') bad('فقط پیش‌نویس قابل ثبت نهایی است');
  return savePurchase(database, {
    id: p.id,
    expectedRevision,
    post: true,
    supplierId: p.supplier?.id,
    description: p.description ?? undefined,
    createdDate: p.createdDate,
    discount: p.discount,
    lines: p.lines.map((l) =>
      l.type === 'product'
        ? {
            type: 'product',
            productId: l.productId,
            qty: l.qty,
            unitCost: l.unitCost,
            serials: l.serials,
            newSellPrice: l.newSellPrice,
          }
        : l.type === 'part'
          ? {
              type: 'part',
              partId: l.partId!,
              qty: l.qty,
              unitCost: l.unitCost,
              sellPrice: l.sellPrice,
              serial: l.serial,
            }
          : {
              type: 'service',
              name: l.name!,
              amount: l.total,
              description: l.description ?? undefined,
              jobInvoiceId: l.jobInvoiceId,
            },
    ),
  });
}
