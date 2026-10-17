import type { AppDb, PurchaseInput } from './purchases';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { banks, invoices, partItems, parts, products, supplierPayments } from '@/server/db/schema';
import {
  applyRepairToolItems,
  createInvoiceFromRequestPayload,
  restoreInvoicePartUsages,
} from '@/server/api/handlers/invoice-repair';
import { createTestDb } from '@/server/test-utils/test-db';
import { getJobCost, getSupplierOverhead, recomputeJobCost } from './job-cost';
import {
  cancelPurchase,
  getPurchase,
  listPurchases,
  payPurchase,
  postPurchase,
  recordPayment,
  savePurchase,
  voidPayment,
} from './purchases';

let db: AppDb;
let cleanup: () => void;
let bankId: number;
let otherBank: number;
let partId: number;
let productId: number;
let jobId: number;
beforeEach(async () => {
  ({ db, cleanup } = await createTestDb());
  bankId = (await db.insert(banks).values({ name: 'A', balance: 10000 }).returning())[0]!.id;
  otherBank = (await db.insert(banks).values({ name: 'B', balance: 10000 }).returning())[0]!.id;
  partId = (await db.insert(parts).values({ name: 'battery' }).returning())[0]!.id;
  productId = (
    await db
      .insert(products)
      .values({ name: 'phone', category: 'new', price: 100, qty: 0 })
      .returning()
  )[0]!.id;
  jobId = (
    await db
      .insert(invoices)
      .values({ type: 'repair', totalPrice: 2000, costSource: 'derived', costAmount: 0 })
      .returning()
  )[0]!.id;
});
afterEach(() => cleanup());
const balance = async (id = bankId) =>
  (await db.select().from(banks).where(eq(banks.id, id)).get())!.balance;
const service = (
  amount = 600,
  jobInvoiceId: number | null = jobId,
): PurchaseInput['lines'][number] => ({
  type: 'service',
  name: 'outsourced work',
  amount,
  jobInvoiceId,
});
const create = (overrides: Partial<PurchaseInput> = {}) =>
  savePurchase(db, { lines: [service()], ...overrides });
const payment = (id: number, amount: number, overrides = {}) =>
  recordPayment(db, { id, amount, bankId, clientRequestId: crypto.randomUUID(), ...overrides });

describe('supplier bill lifecycle', () => {
  it('receives product and part inventory only when posted; service never changes inventory', async () => {
    const { id } = await create({
      post: false,
      lines: [
        { type: 'product', productId, qty: 2, unitCost: 80 },
        { type: 'part', partId, qty: 2, unitCost: 200, sellPrice: 300 },
        service(),
      ],
    });
    expect(await db.select().from(partItems)).toHaveLength(0);
    expect((await db.select().from(products).get())!.qty).toBe(0);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(0);
    await expect(payment(id, 10)).rejects.toThrow('ثبت نهایی');
    await postPurchase(db, id, 0);
    const lot = (await db.select().from(partItems).get())!;
    expect(lot).toMatchObject({ cost: 200, quantity: 2 });
    expect(lot.sourceInvoiceItemId).toBeGreaterThan(0);
    expect((await db.select().from(products).get())!.qty).toBe(2);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(600);
    await cancelPurchase(db, id);
    expect(await db.select().from(partItems)).toHaveLength(0);
    expect((await db.select().from(products).get())!.qty).toBe(0);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(0);
  });
  it('preserves draft serials and prices across posting', async () => {
    await db.update(products).set({ hasSubProducts: true }).where(eq(products.id, productId));
    const { id } = await create({
      post: false,
      lines: [
        { type: 'product', productId, qty: 1, unitCost: 80, newSellPrice: 120, serials: ['ABC'] },
      ],
    });
    await postPurchase(db, id, 0);
    const p = await getPurchase(db, id);
    expect(p.lines[0]!.units[0]).toMatchObject({ serialNumber: 'ABC', price: 120 });
  });
  it('refuses a used part lot reversal and rolls back other inventory changes', async () => {
    const { id } = await create({
      lines: [
        { type: 'product', productId, qty: 2, unitCost: 80 },
        { type: 'part', partId, qty: 2, unitCost: 200 },
      ],
    });
    const lot = (await db.select().from(partItems).get())!;
    await db.transaction((tx) =>
      applyRepairToolItems(tx, jobId, [{ partItemId: lot.id, quantity: 1, unitPrice: 300 }], null),
    );
    await expect(cancelPurchase(db, id)).rejects.toThrow('مصرف');
    expect((await db.select().from(products).get())!.qty).toBe(2);
    expect((await getPurchase(db, id)).status).toBe('posted');
  });
  it('deduplicates bill creation and detects stale edits including intervening payments', async () => {
    const clientRequestId = crypto.randomUUID();
    const first = await create({ clientRequestId });
    const duplicate = await create({ clientRequestId });
    expect(first.id).toBe(duplicate.id);
    expect(await db.select().from(invoices).where(eq(invoices.type, 'buy'))).toHaveLength(1);
    await payment(first.id, 10);
    await expect(create({ id: first.id, expectedRevision: 0 })).rejects.toThrow('تغییر');
    const current = await getPurchase(db, first.id);
    await expect(
      create({ id: first.id, expectedRevision: current.revision, lines: [service(5)] }),
    ).rejects.toThrow('پرداختی');
  });
  it('allows service edits without reversing consumed inventory on unchanged part lines', async () => {
    const lines: PurchaseInput['lines'] = [
      { type: 'part', partId, qty: 2, unitCost: 200 },
      service(),
    ];
    const { id } = await create({ lines });
    const lot = (await db.select().from(partItems).get())!;
    await db.transaction((tx) =>
      applyRepairToolItems(tx, jobId, [{ partItemId: lot.id, quantity: 1, unitPrice: 300 }], null),
    );
    await create({ id, expectedRevision: 0, lines: [lines[0]!, service(650)] });
    expect((await db.select().from(partItems).get())!.id).toBe(lot.id);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(650);
  });
  it('validates job targets and refuses job links on stocked lines', async () => {
    for (const values of [
      { type: 'sell' },
      { type: 'repair', repairIsConsumable: true },
      { type: 'service', status: 'canceled' },
    ]) {
      const target = (await db.insert(invoices).values(values).returning())[0]!;
      await expect(create({ lines: [service(10, target.id)] })).rejects.toThrow('معتبر');
    }
    await expect(
      create({
        lines: [{ type: 'part', partId, qty: 1, unitCost: 1, jobInvoiceId: jobId } as never],
      }),
    ).rejects.toThrow();
    await expect(create({ lines: [service(10, 9999)] })).rejects.toThrow('معتبر');
  });
  it('filters drafts separately from posted unpaid, partial and paid bills', async () => {
    await create({ post: false });
    const { id } = await create();
    await payment(id, 100);
    expect((await listPurchases(db, { status: 'partial' })).items.map((i) => i.id)).toEqual([id]);
    expect((await listPurchases(db, { status: 'draft' })).items).toHaveLength(1);
  });
});

describe('supplier payments', () => {
  it('tracks payments from multiple banks, refunds and voids without double bank movements', async () => {
    const { id } = await create();
    const request = { id, amount: 200, bankId, clientRequestId: crypto.randomUUID() };
    await recordPayment(db, request);
    await recordPayment(db, request);
    await payment(id, 300, { bankId: otherBank });
    expect(await balance()).toBe(9800);
    expect(await balance(otherBank)).toBe(9700);
    expect((await getPurchase(db, id)).paidAmount).toBe(500);
    await expect(cancelPurchase(db, id)).rejects.toThrow('پرداخت');
    await payment(id, 100, { kind: 'refund', bankId: otherBank });
    expect(await balance(otherBank)).toBe(9800);
    const p = await getPurchase(db, id);
    const refund = p.payments.find((p) => p.payment.kind === 'refund')!.payment;
    await voidPayment(db, refund.id);
    await voidPayment(db, refund.id);
    expect(await balance(otherBank)).toBe(9700);
    expect((await getPurchase(db, id)).paidAmount).toBe(500);
    expect(await db.select().from(supplierPayments)).toHaveLength(3);
    expect((await getJobCost(db, jobId))!.grossProfit).toBe(1400);
  });
  it('rejects overpayment, excessive refunds, and voids that would make net paid negative', async () => {
    const { id } = await create();
    await expect(payment(id, 601)).rejects.toThrow('مانده');
    await payment(id, 200);
    await expect(payment(id, 201, { kind: 'refund' })).rejects.toThrow('استرداد');
    await payment(id, 100, { kind: 'refund' });
    const p = await getPurchase(db, id);
    const original = p.payments.find((r) => r.payment.kind === 'payment')!.payment;
    await expect(voidPayment(db, original.id)).rejects.toThrow('نامعتبر');
    expect(await balance()).toBe(9900);
  });
  it('rejects reusing a payment request key for different financial data', async () => {
    const { id } = await create();
    const clientRequestId = crypto.randomUUID();
    await payment(id, 10, { clientRequestId });
    await expect(payment(id, 11, { clientRequestId })).rejects.toThrow('متفاوت');
  });
  it('rolls back the payment on an invalid bank and rejects zero settlement', async () => {
    const { id } = await create();
    await expect(payment(id, 10, { bankId: 999 })).rejects.toThrow('بانکی');
    expect((await getPurchase(db, id)).payments).toHaveLength(0);
    await payPurchase(db, { id, bankId });
    await expect(payPurchase(db, { id, bankId })).rejects.toThrow('مبلغ');
  });
});

describe('job cost snapshots', () => {
  it('counts parts on consumption, not purchase, and allocates services across jobs', async () => {
    const otherJob = (
      await db
        .insert(invoices)
        .values({ type: 'service', costSource: 'derived', totalPrice: 1000 })
        .returning()
    )[0]!;
    await create({
      lines: [
        { type: 'part', partId, qty: 2, unitCost: 200 },
        service(600),
        service(300, otherJob.id),
      ],
    });
    expect((await getJobCost(db, jobId))!.partsCost).toBe(0);
    const lot = (await db.select().from(partItems).get())!;
    await db.transaction(async (tx) => {
      await applyRepairToolItems(
        tx,
        jobId,
        [{ partItemId: lot.id, quantity: 2, unitPrice: 300 }],
        null,
      );
      await recomputeJobCost(tx, [jobId]);
    });
    expect(await getJobCost(db, jobId)).toMatchObject({
      partsCost: 400,
      outsourcedCost: 600,
      directCost: 1000,
      grossProfit: 1000,
    });
    expect((await db.select().from(invoices).where(eq(invoices.id, jobId)).get())!.costAmount).toBe(
      1000,
    );
    expect((await getJobCost(db, otherJob.id))!.directCost).toBe(300);
    await db.update(partItems).set({ cost: 999 }).where(eq(partItems.id, lot.id));
    const preserved = await db.transaction(async (tx) => {
      const snapshots = await restoreInvoicePartUsages(tx, jobId);
      await applyRepairToolItems(
        tx,
        jobId,
        [{ partItemId: lot.id, quantity: 1, unitPrice: 300 }],
        null,
        snapshots,
      );
      await recomputeJobCost(tx, [jobId]);
      return getJobCost(tx, jobId);
    });
    expect(preserved!.partsCost).toBe(200);
  });
  it('keeps legacy manual profit authoritative and moves canceled job supplier costs to overhead', async () => {
    await db
      .update(invoices)
      .set({ costSource: 'manual', costAmount: 750 })
      .where(eq(invoices.id, jobId));
    await create();
    expect(await getJobCost(db, jobId)).toMatchObject({
      effectiveCost: 750,
      grossProfit: 1250,
      outsourcedCost: 600,
    });
    await db.update(invoices).set({ status: 'canceled' }).where(eq(invoices.id, jobId));
    await create({ lines: [service(100, null)] });
    expect(await getSupplierOverhead(db)).toEqual({ unlinkedServices: 100, canceledJobs: 600 });
  });
});

it('voids an external legacy payment without inventing a bank movement', async () => {
  const { id } = await create();
  const [legacy] = await db
    .insert(supplierPayments)
    .values({
      invoiceId: id,
      kind: 'payment',
      amount: 100,
      paidAt: new Date(),
      bankId: null,
      isLegacy: true,
      clientRequestId: crypto.randomUUID(),
    })
    .returning();
  await db.update(invoices).set({ paidAmount: 100 }).where(eq(invoices.id, id));
  await voidPayment(db, legacy!.id);
  expect(await balance()).toBe(10000);
  expect((await getPurchase(db, id)).paidAmount).toBe(0);
  await cancelPurchase(db, id);
});

it('rejects new consumable expense invoices through the repair-request acceptance helper', async () => {
  await expect(
    db.transaction((tx) =>
      createInvoiceFromRequestPayload(
        tx,
        {
          type: 'repair',
          bankId,
          repairIsConsumable: true,
          items: [{ name: 'legacy expense', price: 100 }],
        },
        null,
      ),
    ),
  ).rejects.toThrow('تأمین‌کننده');
  expect(await db.select().from(invoices)).toHaveLength(1);
  expect(await balance()).toBe(10000);
});
