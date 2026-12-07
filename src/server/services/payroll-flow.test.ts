import type { AppDb } from './purchases';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type StaffShare } from '@/lib/invoice-staff';
import { createInvoiceFromRequestPayload } from '@/server/api/handlers/invoice-repair';
import {
  banks,
  commissionRules,
  employees,
  invoices,
  invoiceStaff,
  payslipLineInvoices,
  payslipPayments,
  payslips,
  salaryPlans,
  users,
} from '@/server/db/schema';
import { createTestDb } from '@/server/test-utils/test-db';
import {
  assertNotOnFinalizedPayslip,
  comparePayslipWithPreview,
  finalizePayslip,
  generatePayslipDraft,
  payPayslip,
  payPayslipBatch,
  payPeriodFor,
  previewPayslip,
  recalculatePayslip,
  reopenPayslips,
  voidPayslip,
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

async function insertPaidInvoice(
  values: Partial<typeof invoices.$inferInsert> & { type: string; staff?: StaffShare[] },
) {
  const { staff = [], ...invoiceValues } = values;
  const [row] = await db
    .insert(invoices)
    .values({ status: 'paid', deliveryDate: inPeriod, totalPrice: 0, ...invoiceValues })
    .returning();
  if (staff.length) {
    await db.insert(invoiceStaff).values(staff.map((share) => ({ invoiceId: row!.id, ...share })));
  }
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
      staff: [{ employeeId: bahmanId, shareBp: 10000 }],
      totalPrice: 2_000_000,
      costAmount: 1_000_000,
    });
    await insertPaidInvoice({
      type: 'sell',
      staff: [{ employeeId: bahmanId, shareBp: 10000 }],
      totalPrice: 5_000_000,
      costAmount: 3_000_000,
    });
    // Amir: install (service) profit 2,000,000 → 10% = 200,000
    await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    // Someone else's invoice must not count for Bahman or Amir
    await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: elhamId, shareBp: 10000 }],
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
    const links = await db.select().from(invoiceStaff).where(eq(invoiceStaff.invoiceId, repair.id));
    expect(links).toEqual([expect.objectContaining({ employeeId: amirId, shareBp: 10000 })]);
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
      staff: [{ employeeId: amirId, shareBp: 10000 }],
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

  it('a job done by two technicians splits the profit, never doubling the payout', async () => {
    // One service, profit 2,000,000, shared 50/50 by Bahman (50% rule) and Amir (10% rule)
    await insertPaidInvoice({
      type: 'service',
      staff: [
        { employeeId: bahmanId, shareBp: 5000 },
        { employeeId: amirId, shareBp: 5000 },
      ],
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    const bahman = await previewPayslip(db, bahmanId, now);
    const amir = await previewPayslip(db, amirId, now);
    // Each technician's rule applies to their own half of the profit (1,000,000)
    expect(bahman.commission.lines[0]!.basisAmount).toBe(1_000_000);
    expect(bahman.commission.commissionTotal).toBe(500_000);
    expect(amir.commission.lines[0]!.basisAmount).toBe(1_000_000);
    expect(amir.commission.commissionTotal).toBe(100_000);
    expect(amir.commission.lines[0]!.invoices[0]!.shareBp).toBe(5000);
  });

  it('stores each technician’s share on the payslip for audit', async () => {
    const invoiceId = await insertPaidInvoice({
      type: 'service',
      staff: [
        { employeeId: amirId, shareBp: 6000 },
        { employeeId: bahmanId, shareBp: 4000 },
      ],
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    const { payslipId } = await generatePayslipDraft(db, amirId, now);
    const rows = await db.select().from(payslipLineInvoices).all();
    expect(rows.filter((row) => row.invoiceId === invoiceId)).toEqual([
      expect.objectContaining({ shareBp: 6000, profit: 1_200_000 }),
    ]);
    expect(payslipId).toBeGreaterThan(0);
  });

  it('a new plan from a later month does not change an earlier month', async () => {
    await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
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

describe('reopen finalized payroll', () => {
  it('preserves adjustments and identity, clears finalization and allows recalculation', async () => {
    const { payslipId } = await generatePayslipDraft(db, elhamId, now);
    await updatePayslipAdjustments(db, payslipId, {
      bonus: 1000,
      bonusNote: 'پاداش',
      deductions: 500,
      deductionNote: 'کسورات',
    });
    await finalizePayslip(db, payslipId, adminId);
    const before = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    expect(await reopenPayslips(db, { id: payslipId })).toEqual({ count: 1, skipped: [] });
    const reopened = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    expect(reopened).toMatchObject({
      status: 'draft',
      finalizedAt: null,
      finalizedByUserId: null,
      formNumber: before.formNumber,
      netAmount: before.netAmount,
      bonus: 1000,
      bonusNote: 'پاداش',
      deductions: 500,
      deductionNote: 'کسورات',
    });
    await db
      .update(salaryPlans)
      .set({ baseSalary: 20_000_000 })
      .where(eq(salaryPlans.employeeId, elhamId));
    expect((await generatePayslipDraft(db, elhamId, now)).payslipId).toBe(payslipId);
    expect(
      (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.netAmount,
    ).toBe(20_000_500);
    await finalizePayslip(db, payslipId, adminId);
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'finalized',
    );
  });

  it('blocks partial and full payments and allows reopening after payment reversal', async () => {
    const { payslipId } = await generatePayslipDraft(db, elhamId, now);
    await finalizePayslip(db, payslipId, adminId);
    const payment = await payPayslip(db, {
      payslipId,
      amount: 1_000_000,
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      userId: adminId,
      clientRequestId: 'reopen-partial',
    });
    await expect(reopenPayslips(db, { id: payslipId })).rejects.toThrow('پرداخت فعال');
    const rest = await payPayslip(db, {
      payslipId,
      amount: 14_000_000,
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      userId: adminId,
      clientRequestId: 'reopen-rest',
    });
    await expect(reopenPayslips(db, { id: payslipId })).rejects.toThrow('پرداخت فعال');
    await voidPayslipPayment(db, payment.paymentId, adminId);
    await voidPayslipPayment(db, rest.paymentId, adminId);
    await reopenPayslips(db, { id: payslipId });
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      100_000_000,
    );
    expect(await db.select().from(payslipPayments)).toHaveLength(2);
  });

  it('limits a batch to the month, skips payments and includes automatically paid zero slips', async () => {
    const first = await generatePayslipDraft(db, elhamId, now);
    const second = await generatePayslipDraft(db, bahmanId, now);
    await db.update(salaryPlans).set({ baseSalary: 0 }).where(eq(salaryPlans.employeeId, amirId));
    const zero = await generatePayslipDraft(db, amirId, now);
    for (const id of [first.payslipId, second.payslipId, zero.payslipId])
      await finalizePayslip(db, id, adminId);
    await payPayslip(db, {
      payslipId: second.payslipId,
      amount: 100,
      bankId,
      method: 'cash',
      paidAt: now,
      userId: adminId,
      clientRequestId: 'reopen-batch-payment',
    });
    const other = await generatePayslipDraft(
      db,
      elhamId,
      new Date(periodStart.getTime() - 86400000),
    );
    await finalizePayslip(db, other.payslipId, adminId);
    const result = await reopenPayslips(db, { day: now });
    expect(result.count).toBe(2);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]!.id).toBe(second.payslipId);
    const status = async (id: number) =>
      (await db.select().from(payslips).where(eq(payslips.id, id)).get())!.status;
    expect(await status(first.payslipId)).toBe('draft');
    expect(await status(zero.payslipId)).toBe('draft');
    expect(await status(second.payslipId)).toBe('finalized');
    expect(await status(other.payslipId)).toBe('finalized');
    expect((await reopenPayslips(db, { day: now })).count).toBe(0);
    await expect(reopenPayslips(db, { id: first.payslipId })).rejects.toThrow('فقط فیش');
    await voidPayslip(db, first.payslipId, adminId);
    await expect(reopenPayslips(db, { id: first.payslipId })).rejects.toThrow('فقط فیش');
    await expect(reopenPayslips(db, { id: 999999 })).rejects.toThrow('یافت نشد');
  });
});

describe('multi-stage batch payments and optional bonus payouts', () => {
  it('pays a payslip in multiple stages across banks, dates and notes atomically and rolls back on overflow', async () => {
    const secondBankId = (
      await db.insert(banks).values({ name: 'ملت', balance: 40_000_000 }).returning()
    )[0]!.id;
    const { payslipId } = await generatePayslipDraft(db, elhamId, now);
    await finalizePayslip(db, payslipId, adminId);

    // Rollback check: total salary exceeds netAmount (15_000_000)
    await expect(
      payPayslipBatch(db, {
        payslipId,
        userId: adminId,
        payments: [
          {
            amount: 10_000_000,
            bankId,
            method: 'bank_transfer',
            paidAt: now,
            notes: 'مرحله اول',
            clientRequestId: 'batch-overflow-1',
          },
          {
            amount: 6_000_000,
            bankId: secondBankId,
            method: 'cash',
            paidAt: now,
            notes: 'مرحله دوم',
            clientRequestId: 'batch-overflow-2',
          },
        ],
      }),
    ).rejects.toThrow('مانده فیش');
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      100_000_000,
    );
    expect((await db.select().from(banks).where(eq(banks.id, secondBankId)).get())!.balance).toBe(
      40_000_000,
    );
    expect(await db.select().from(payslipPayments)).toHaveLength(0);

    // Valid multi-stage batch: 2 salary stages + 1 optional bonus across two banks and three dates
    const d1 = new Date(now.getTime() - 2 * 86_400_000);
    const d2 = new Date(now.getTime() - 86_400_000);
    const d3 = now;
    const batch = await payPayslipBatch(db, {
      payslipId,
      userId: adminId,
      payments: [
        {
          amount: 5_000_000,
          kind: 'salary',
          bankId,
          method: 'bank_transfer',
          paidAt: d1,
          notes: 'مرحله اول',
          reference: 'REF-1',
          clientRequestId: 'batch-ok-1',
        },
        {
          amount: 10_000_000,
          kind: 'salary',
          bankId: secondBankId,
          method: 'cash',
          paidAt: d2,
          notes: 'تسویه نهایی',
          clientRequestId: 'batch-ok-2',
        },
        {
          amount: 1_500_000,
          kind: 'bonus',
          bankId,
          method: 'bank_transfer',
          paidAt: d3,
          notes: 'پاداش عملکرد',
          clientRequestId: 'batch-ok-3',
        },
      ],
    });
    expect(batch.createdCount).toBe(3);
    expect(batch.duplicateCount).toBe(0);
    expect(batch.salaryPaidTotal).toBe(15_000_000);
    expect(batch.remainingAmount).toBe(0);
    expect(batch.status).toBe('paid');

    // Idempotent retry does not deduct again
    const retry = await payPayslipBatch(db, {
      payslipId,
      userId: adminId,
      payments: [
        {
          amount: 5_000_000,
          kind: 'salary',
          bankId,
          method: 'bank_transfer',
          paidAt: d1,
          clientRequestId: 'batch-ok-1',
        },
      ],
    });
    expect(retry.createdCount).toBe(0);
    expect(retry.duplicateCount).toBe(1);

    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      100_000_000 - 6_500_000,
    );
    expect((await db.select().from(banks).where(eq(banks.id, secondBankId)).get())!.balance).toBe(
      40_000_000 - 10_000_000,
    );
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'paid',
    );
  });

  it('allows optional bonus payouts on finalized or paid slips and keeps salary settlement accurate on void', async () => {
    const { payslipId } = await generatePayslipDraft(db, elhamId, now);
    await finalizePayslip(db, payslipId, adminId);

    // Bonus while finalized does NOT mark salary as paid
    const bonusWhileFinalized = await payPayslip(db, {
      payslipId,
      amount: 1_000_000,
      kind: 'bonus',
      bankId,
      method: 'cash',
      paidAt: now,
      notes: 'پاداش انگیزشی',
      clientRequestId: 'bonus-flow-1',
      userId: adminId,
    });
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'finalized',
    );
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      99_000_000,
    );

    // Full salary still payable (bonus didn't eat into netAmount)
    await payPayslip(db, {
      payslipId,
      amount: 15_000_000,
      kind: 'salary',
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      notes: 'تسویه کامل حقوق',
      clientRequestId: 'bonus-flow-2',
      userId: adminId,
    });
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'paid',
    );

    // Optional bonus after slip is already paid
    const bonusAfterPaid = await payPayslip(db, {
      payslipId,
      amount: 2_000_000,
      kind: 'bonus',
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      notes: 'پاداش پایان ماه',
      clientRequestId: 'bonus-flow-3',
      userId: adminId,
    });
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      82_000_000,
    );

    // Reopening is blocked while any active bonus payment exists
    await expect(reopenPayslips(db, { id: payslipId })).rejects.toThrow('پرداخت فعال');

    // Voiding a bonus payment restores bank balance and keeps paid salary slip 'paid'
    await voidPayslipPayment(db, bonusAfterPaid.paymentId, adminId);
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      84_000_000,
    );
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'paid',
    );
    expect(bonusWhileFinalized.paymentId).toBeGreaterThan(0);
  });
});

describe('recalculating finalized/paid payslips when new invoices arrive', () => {
  it('recalculates a finalized payslip with an active partial payment without voiding the payment and locks new invoices', async () => {
    const firstInvId = await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 4_000_000,
      costAmount: 0,
    });
    const { payslipId } = await generatePayslipDraft(db, amirId, now);
    await updatePayslipAdjustments(db, payslipId, {
      bonus: 500_000,
      bonusNote: 'پاداش',
      deductions: 100_000,
      deductionNote: 'کسورات',
    });
    await finalizePayslip(db, payslipId, adminId);

    const { paymentId } = await payPayslip(db, {
      payslipId,
      amount: 10_000_000,
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      clientRequestId: 'recalc-partial-1',
      userId: adminId,
    });

    const newInv1 = await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 2_000_000,
      costAmount: 0,
    });
    const newInv2 = await insertPaidInvoice({
      type: 'repair',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 1_500_000,
      costAmount: 500_000,
    });

    const result = await recalculatePayslip(db, payslipId);
    expect(result.status).toBe('finalized');
    expect(result.commissionDelta).toBe(300_000);
    expect(result.netAmount).toBe(15_000_000 + 700_000 + 500_000 - 100_000);

    const updatedSlip = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    expect(updatedSlip.status).toBe('finalized');
    expect(updatedSlip.commissionTotal).toBe(700_000);
    expect(updatedSlip.netAmount).toBe(16_100_000);
    expect(updatedSlip.bonus).toBe(500_000);
    expect(updatedSlip.deductions).toBe(100_000);

    const activePayments = (await db.select().from(payslipPayments)).filter(
      (p) => p.payslipId === payslipId && p.status === 'active',
    );
    expect(activePayments).toHaveLength(1);
    expect(activePayments[0]!.id).toBe(paymentId);
    expect(activePayments[0]!.amount).toBe(10_000_000);

    const lineInvIds = (await db.select().from(payslipLineInvoices)).map((r) => r.invoiceId);
    expect(lineInvIds.sort((a, b) => a - b)).toEqual(
      [firstInvId, newInv1, newInv2].sort((a, b) => a - b),
    );
    await expect(assertNotOnFinalizedPayslip(db, [newInv1])).rejects.toThrow();
    await expect(assertNotOnFinalizedPayslip(db, [newInv2])).rejects.toThrow();
  });

  it('reopens a paid payslip to finalized when new commission increases its netAmount', async () => {
    await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 1_000_000,
      costAmount: 0,
    });
    const { payslipId } = await generatePayslipDraft(db, amirId, now);
    await finalizePayslip(db, payslipId, adminId);

    await payPayslip(db, {
      payslipId,
      amount: 15_100_000,
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      clientRequestId: 'recalc-paid-1',
      userId: adminId,
    });
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'paid',
    );

    await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 5_000_000,
      costAmount: 0,
    });

    const result = await recalculatePayslip(db, payslipId);
    expect(result.status).toBe('finalized');
    expect(result.netAmount).toBe(15_600_000);
    const slip = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    expect(slip.status).toBe('finalized');
    expect(slip.commissionTotal).toBe(600_000);
  });

  it('refuses recalculation when new netAmount drops below already paid salary and rolls back', async () => {
    const invId = await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 10_000_000,
      costAmount: 0,
    });
    const { payslipId } = await generatePayslipDraft(db, amirId, now);
    await finalizePayslip(db, payslipId, adminId);

    await payPayslip(db, {
      payslipId,
      amount: 16_000_000,
      bankId,
      method: 'bank_transfer',
      paidAt: now,
      clientRequestId: 'recalc-under-paid-1',
      userId: adminId,
    });

    // Simulate invoice no longer counting (e.g. status changed in DB directly or plan lowered)
    await db.update(invoices).set({ status: 'draft' }).where(eq(invoices.id, invId));

    await expect(recalculatePayslip(db, payslipId)).rejects.toThrow('کمتر از مبلغ حقوق پرداخت‌شده');

    const slipAfter = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    expect(slipAfter.netAmount).toBe(16_000_000);
    expect(slipAfter.commissionTotal).toBe(1_000_000);
    expect(await db.select().from(payslipLineInvoices)).toHaveLength(1);
  });

  it('refuses recalculating a finalized payslip when a new sell invoice has unknown cost', async () => {
    const { payslipId } = await generatePayslipDraft(db, bahmanId, now);
    await finalizePayslip(db, payslipId, adminId);

    await insertPaidInvoice({
      type: 'sell',
      staff: [{ employeeId: bahmanId, shareBp: 10000 }],
      totalPrice: 5_000_000,
      costAmount: null,
      costSource: 'manual',
    });

    await expect(recalculatePayslip(db, payslipId)).rejects.toThrow('ثبت نشده');
  });

  it('comparePayslipWithPreview detects added (even zero-profit) and removed invoices and clears when synced', async () => {
    const inv1 = await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 2_000_000,
      costAmount: 0,
    });
    const { payslipId } = await generatePayslipDraft(db, amirId, now);
    const slip = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    const savedRows = await db.select().from(payslipLineInvoices);

    // In sync initially
    const synced = comparePayslipWithPreview(
      slip,
      savedRows,
      await previewPayslip(db, amirId, now),
    );
    expect(synced.isOutdated).toBe(false);
    expect(synced.addedInvoiceIds).toEqual([]);
    expect(synced.removedInvoiceIds).toEqual([]);

    // Zero-profit invoice still marks the slip outdated
    const zeroInv = await insertPaidInvoice({
      type: 'service',
      staff: [{ employeeId: amirId, shareBp: 10000 }],
      totalPrice: 1_000_000,
      costAmount: 1_000_000,
    });
    const addedSync = comparePayslipWithPreview(
      slip,
      savedRows,
      await previewPayslip(db, amirId, now),
    );
    expect(addedSync.isOutdated).toBe(true);
    expect(addedSync.addedInvoiceIds).toEqual([zeroInv]);
    expect(addedSync.commissionDelta).toBe(0);

    // Removed invoice detection
    await db.update(invoices).set({ status: 'canceled' }).where(eq(invoices.id, inv1));
    const removedSync = comparePayslipWithPreview(
      slip,
      savedRows,
      await previewPayslip(db, amirId, now),
    );
    expect(removedSync.isOutdated).toBe(true);
    expect(removedSync.removedInvoiceIds).toEqual([inv1]);
    expect(removedSync.addedInvoiceIds).toEqual([zeroInv]);
  });
});
