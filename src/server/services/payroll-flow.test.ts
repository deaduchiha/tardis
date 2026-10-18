import type { AppDb } from './purchases';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createInvoiceFromRequestPayload } from '@/server/api/handlers/invoice-repair';
import {
  banks,
  commissionRules,
  employees,
  invoices,
  payslipPayments,
  payslips,
  salaryPlans,
  users,
} from '@/server/db/schema';
import { createTestDb } from '@/server/test-utils/test-db';
import {
  finalizePayslip,
  generatePayslipDraft,
  payPayslip,
  payPeriodFor,
  previewPayslip,
  updatePayslipAdjustments,
  voidPayslipPayment,
} from './payroll';

/**
 * End-to-end on a real migrated SQLite DB: the client's three staff cases
 * (Elham fixed-only, Bahman 50% service + 30% sales, Amir 10% install+repair).
 */
let db: AppDb;
let cleanup: () => void;
let adminId: number;
let bankId: number;
let elhamId: number;
let bahmanId: number;
let amirId: number;
let amirUserId: number;
const now = new Date();
const { start: periodStart } = payPeriodFor(now);
const inPeriod = new Date(periodStart.getTime() + 2 * 86_400_000);

async function insertPaidInvoice(values: Partial<typeof invoices.$inferInsert> & { type: string }) {
  const [row] = await db
    .insert(invoices)
    .values({ status: 'paid', deliveryDate: inPeriod, totalPrice: 0, ...values })
    .returning();
  return row!.id;
}

beforeEach(async () => {
  ({ db, cleanup } = await createTestDb());
  adminId = (
    await db.insert(users).values({ name: 'مدیر', phoneNumber: '0912', role: 'admin' }).returning()
  )[0]!.id;
  amirUserId = (
    await db
      .insert(users)
      .values({ name: 'امیر', phoneNumber: '0913', role: 'technician' })
      .returning()
  )[0]!.id;
  bankId = (await db.insert(banks).values({ name: 'ملی', balance: 100_000_000 }).returning())[0]!
    .id;
  elhamId = (
    await db.insert(employees).values({ firstName: 'الهام', lastName: '' }).returning()
  )[0]!.id;
  bahmanId = (
    await db.insert(employees).values({ firstName: 'بهمن', lastName: '' }).returning()
  )[0]!.id;
  amirId = (
    await db
      .insert(employees)
      .values({ firstName: 'امیر', lastName: '', userId: amirUserId })
      .returning()
  )[0]!.id;

  const plan = async (employeeId: number, baseSalary: number, effectiveFrom = '1400-01') =>
    (await db.insert(salaryPlans).values({ employeeId, baseSalary, effectiveFrom }).returning())[0]!
      .id;
  await plan(elhamId, 15_000_000);
  const bahmanPlan = await plan(bahmanId, 5_000_000);
  await db.insert(commissionRules).values([
    {
      planId: bahmanPlan,
      label: 'سرویس',
      invoiceTypes: JSON.stringify(['service']),
      scope: 'own',
      rateBp: 5000,
      sortOrder: 0,
    },
    {
      planId: bahmanPlan,
      label: 'فروش',
      invoiceTypes: JSON.stringify(['sell']),
      scope: 'own',
      rateBp: 3000,
      sortOrder: 1,
    },
  ]);
  const amirPlan = await plan(amirId, 15_000_000);
  await db.insert(commissionRules).values({
    planId: amirPlan,
    label: 'نصب و تعمیر',
    invoiceTypes: JSON.stringify(['service', 'repair']),
    scope: 'own',
    rateBp: 1000,
  });
});

afterEach(() => cleanup());

describe('payroll end to end', () => {
  it('computes the client’s three cases from paid invoices', async () => {
    // Bahman: service profit 1,000,000 → 50% = 500,000; sales profit 2,000,000 → 30% = 600,000
    await insertPaidInvoice({
      type: 'service',
      staffId: bahmanId,
      totalPrice: 2_000_000,
      costAmount: 1_000_000,
    });
    await insertPaidInvoice({
      type: 'sell',
      staffId: bahmanId,
      totalPrice: 5_000_000,
      costAmount: 3_000_000,
    });
    // Amir: install (service) profit 2,000,000 → 10% = 200,000
    await insertPaidInvoice({
      type: 'service',
      staffId: amirId,
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    // Someone else's invoice must not count for Bahman or Amir
    await insertPaidInvoice({
      type: 'service',
      staffId: elhamId,
      totalPrice: 9_000_000,
      costAmount: 0,
    });

    expect((await previewPayslip(db, elhamId, now)).commission.commissionTotal).toBe(0);
    expect((await previewPayslip(db, elhamId, now)).netAmount).toBe(15_000_000);
    expect((await previewPayslip(db, bahmanId, now)).commission.commissionTotal).toBe(1_100_000);
    expect((await previewPayslip(db, bahmanId, now)).netAmount).toBe(6_100_000);
    expect((await previewPayslip(db, amirId, now)).commission.commissionTotal).toBe(200_000);
  });

  it('counts a technician’s accepted repair via the linked staff profile', async () => {
    await db.transaction(async (tx) => {
      await createInvoiceFromRequestPayload(
        tx,
        {
          type: 'repair',
          discount: 0,
          paidAmount: 0,
          bankId,
          items: [{ name: 'تعمیر صفحه', description: 'x', price: 4_000_000 }],
        },
        amirUserId,
      );
    });
    const repair = (await db.select().from(invoices).where(eq(invoices.type, 'repair')).get())!;
    expect(repair.staffId).toBe(amirId);
    // Mark it paid in this period; its cost is unknown (no parts), so it is flagged, not counted
    await db
      .update(invoices)
      .set({ status: 'paid', deliveryDate: inPeriod, costAmount: 1_000_000, costSource: 'manual' })
      .where(eq(invoices.id, repair.id));
    const preview = await previewPayslip(db, amirId, now);
    expect(preview.commission.commissionTotal).toBe(300_000);
  });

  it('draft → adjustments → finalize → partial pay → void keeps the bank correct', async () => {
    await insertPaidInvoice({
      type: 'service',
      staffId: amirId,
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    const { payslipId, preview } = await generatePayslipDraft(db, amirId, now);
    expect(preview.netAmount).toBe(15_200_000);

    await updatePayslipAdjustments(db, payslipId, {
      bonus: 500_000,
      bonusNote: 'عیدی',
      deductions: 200_000,
    });
    const draft = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    expect(draft.netAmount).toBe(15_500_000);

    await finalizePayslip(db, payslipId, adminId);
    // Editing a finalized payslip is refused
    await expect(
      updatePayslipAdjustments(db, payslipId, { bonus: 0, deductions: 0 }),
    ).rejects.toThrow();

    const first = await payPayslip(db, {
      payslipId,
      amount: 10_000_000,
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      clientRequestId: 'flow-pay-1-aaaa',
      userId: adminId,
    });
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      90_000_000,
    );
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'finalized',
    );

    await payPayslip(db, {
      payslipId,
      amount: 5_500_000,
      bankId,
      method: 'cash',
      paidAt: now,
      clientRequestId: 'flow-pay-2-bbbb',
      userId: adminId,
    });
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'paid',
    );
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      84_500_000,
    );

    await voidPayslipPayment(db, first.paymentId, adminId);
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      94_500_000,
    );
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'finalized',
    );
    expect(
      (await db.select().from(payslipPayments).all()).filter((p) => p.status === 'active'),
    ).toHaveLength(1);
  });

  it('a new plan from a later month does not change an earlier month', async () => {
    await insertPaidInvoice({
      type: 'service',
      staffId: amirId,
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    const before = await previewPayslip(db, amirId, now);
    // Raise Amir's salary from a month after the current one
    const nextMonth = new Date(
      periodStart.getFullYear(),
      periodStart.getMonth(),
      periodStart.getDate() + 40,
    );
    const { periodKey: nextKey } = payPeriodFor(nextMonth);
    await db
      .insert(salaryPlans)
      .values({ employeeId: amirId, baseSalary: 20_000_000, effectiveFrom: nextKey });
    const after = await previewPayslip(db, amirId, now);
    expect(after.baseSalary).toBe(before.baseSalary);
    expect((await previewPayslip(db, amirId, nextMonth)).baseSalary).toBe(20_000_000);
  });
});
