import type { AppDb } from './purchases';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { and, eq, like } from 'drizzle-orm';
import { banks, invoices } from '@/server/db/schema';
import { createTestDb } from '@/server/test-utils/test-db';
import { getJobCost } from './job-cost';
import { recordPayment, savePurchase, syncJobInternalCost } from './purchases';

let db: AppDb;
let cleanup: () => void;
let bankId: number;
let jobId: number;
beforeEach(async () => {
  ({ db, cleanup } = await createTestDb());
  bankId = (await db.insert(banks).values({ name: 'A', balance: 10000 }).returning())[0]!.id;
  jobId = (
    await db
      .insert(invoices)
      .values({ type: 'service', totalPrice: 2000, costSource: 'derived', costAmount: 0 })
      .returning()
  )[0]!.id;
});
afterEach(() => cleanup());

const sync = (cost: Parameters<typeof syncJobInternalCost>[2]) =>
  db.transaction((tx) => syncJobInternalCost(tx, jobId, cost));
const activeBills = () =>
  db
    .select()
    .from(invoices)
    .where(and(eq(invoices.type, 'buy'), like(invoices.clientRequestId, `job-cost:${jobId}:%`)));
const statusesOf = async () => (await activeBills()).map((b) => b.status);

describe('internal job cost', () => {
  it('creates one posted supplier bill linked to the job, and counts it as outsourced cost', async () => {
    await sync({ supplierId: null, amount: 600, description: 'رنگ‌کاری' });
    expect(await statusesOf()).toEqual(['posted']);
    expect(await getJobCost(db, jobId)).toMatchObject({ outsourcedCost: 600, directCost: 600 });
    expect((await getJobCost(db, jobId))!.internalCost).toMatchObject({ amount: 600 });
  });

  it('updates the same bill instead of creating another one', async () => {
    await sync({ amount: 600 });
    await sync({ amount: 800 });
    expect(await statusesOf()).toEqual(['posted']);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(800);
  });

  it('clearing the cost cancels the bill and removes it from the job', async () => {
    await sync({ amount: 600 });
    await sync(null);
    expect(await statusesOf()).toEqual(['canceled']);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(0);
  });

  it('creates a fresh bill when the cost is entered again after clearing', async () => {
    await sync({ amount: 600 });
    await sync({ amount: 0 });
    await sync({ amount: 450 });
    expect((await statusesOf()).sort()).toEqual(['canceled', 'posted']);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(450);
  });

  it('refuses to change or clear a cost that already has payments', async () => {
    await sync({ amount: 600 });
    const bill = (await activeBills())[0]!;
    await recordPayment(db, {
      id: bill.id,
      amount: 300,
      bankId,
      clientRequestId: crypto.randomUUID(),
    });
    await expect(sync({ amount: 100 })).rejects.toThrow();
    await expect(sync(null)).rejects.toThrow();
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(600);
  });

  it('leaves manual supplier bills on the same job untouched', async () => {
    await savePurchase(db, {
      lines: [{ type: 'service', name: 'manual work', amount: 250, jobInvoiceId: jobId }],
    });
    await sync({ amount: 600 });
    await sync(null);
    expect((await getJobCost(db, jobId))!.outsourcedCost).toBe(250);
  });
});
