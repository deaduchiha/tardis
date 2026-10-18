import type { AppDb } from './purchases';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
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
  commissionAmount,
  computeCommission,
  finalizePayslip,
  generatePayslipDraft,
  payPayslip,
  payPeriodFor,
  previewPayslip,
  updatePayslipAdjustments,
  voidPayslip,
  voidPayslipPayment,
  type CommissionInvoice,
  type CommissionRuleInput,
} from './payroll';

// Rules as the client described them.
const BAHMAN_RULES: CommissionRuleInput[] = [
  { id: 1, label: 'پورسانت سرویس', invoiceTypes: ['service'], scope: 'own', rateBp: 5000 },
  { id: 2, label: 'پورسانت فروش', invoiceTypes: ['sell'], scope: 'own', rateBp: 3000 },
];
const AMIR_RULES: CommissionRuleInput[] = [
  {
    id: 3,
    label: 'پورسانت نصب و تعمیر',
    invoiceTypes: ['service', 'repair'],
    scope: 'own',
    rateBp: 1000,
  },
];

const invoice = (
  over: Partial<CommissionInvoice> & Pick<CommissionInvoice, 'id' | 'type'>,
): CommissionInvoice => ({
  staffId: 1,
  totalPrice: 0,
  costAmount: 0,
  repairIsConsumable: false,
  ...over,
});

describe('commissionAmount', () => {
  it('floors the percentage and never goes negative', () => {
    expect(commissionAmount(1_000_001, 5000)).toBe(500_000);
    expect(commissionAmount(-400_000, 5000)).toBe(0);
    expect(commissionAmount(0, 1000)).toBe(0);
  });
});

describe('computeCommission', () => {
  it('applies Bahman’s service 50% and sales 30% on his own invoices only', () => {
    const result = computeCommission({
      employeeId: 1,
      rules: BAHMAN_RULES,
      invoices: [
        invoice({ id: 10, type: 'service', totalPrice: 2_000_000, costAmount: 1_000_000 }), // profit 1M
        invoice({ id: 11, type: 'service', staffId: 2, totalPrice: 9_000_000, costAmount: 0 }), // someone else
        invoice({ id: 12, type: 'sell', totalPrice: 5_000_000, costAmount: 3_000_000 }), // profit 2M
      ],
    });
    expect(result.lines[0]!.amount).toBe(500_000);
    expect(result.lines[1]!.amount).toBe(600_000);
    expect(result.commissionTotal).toBe(1_100_000);
    expect(result.lines[0]!.invoiceCount).toBe(1);
  });

  it('applies Amir’s 10% to installation (service) and repair jobs together', () => {
    const result = computeCommission({
      employeeId: 1,
      rules: AMIR_RULES,
      invoices: [
        invoice({ id: 20, type: 'service', totalPrice: 3_000_000, costAmount: 1_000_000 }), // 2M
        invoice({ id: 21, type: 'repair', totalPrice: 1_000_000, costAmount: 500_000 }), // 0.5M
        invoice({ id: 22, type: 'sell', totalPrice: 9_000_000, costAmount: 1_000_000 }), // not in rule
      ],
    });
    expect(result.lines[0]!.basisAmount).toBe(2_500_000);
    expect(result.commissionTotal).toBe(250_000);
  });

  it('excludes consumable repairs and reports unknown-cost invoices', () => {
    const result = computeCommission({
      employeeId: 1,
      rules: AMIR_RULES,
      invoices: [
        invoice({
          id: 30,
          type: 'repair',
          repairIsConsumable: true,
          totalPrice: 1_000_000,
          costAmount: 0,
        }),
        invoice({ id: 31, type: 'service', totalPrice: 1_000_000, costAmount: null }),
      ],
    });
    expect(result.commissionTotal).toBe(0);
    expect(result.unknownCostInvoiceIds).toEqual([31]);
  });

  it('gives no commission on a net loss', () => {
    const result = computeCommission({
      employeeId: 1,
      rules: BAHMAN_RULES,
      invoices: [
        invoice({ id: 40, type: 'service', totalPrice: 1_000_000, costAmount: 3_000_000 }),
      ],
    });
    expect(result.commissionTotal).toBe(0);
  });

  it('scope "all" counts invoices assigned to other staff', () => {
    const result = computeCommission({
      employeeId: 1,
      rules: [{ id: 5, label: 'استخر', invoiceTypes: ['sell'], scope: 'all', rateBp: 1000 }],
      invoices: [
        invoice({ id: 50, type: 'sell', staffId: 2, totalPrice: 2_000_000, costAmount: 1_000_000 }),
      ],
    });
    expect(result.commissionTotal).toBe(100_000);
  });
});

describe('payPeriodFor', () => {
  it('returns a [start, end) window that contains the date and spans a whole Jalali month', () => {
    const day = new Date(2026, 5, 15);
    const { periodKey, start, end } = payPeriodFor(day);
    expect(periodKey).toMatch(/^\d{4}-\d{2}$/);
    expect(start <= day && day < end).toBe(true);
    const days = (end.getTime() - start.getTime()) / 86_400_000;
    expect(days >= 29 && days <= 31).toBe(true);
  });
});

describe('payroll persistence', () => {
  let db: AppDb;
  let cleanup: () => void;
  let bankId: number;
  let employeeId: number;
  let userId: number;
  const today = new Date();

  beforeEach(async () => {
    ({ db, cleanup } = await createTestDb());
    userId = (
      await db
        .insert(users)
        .values({ name: 'مدیر', phoneNumber: '0900', role: 'admin' })
        .returning()
    )[0]!.id;
    bankId = (await db.insert(banks).values({ name: 'ملی', balance: 50_000_000 }).returning())[0]!
      .id;
    employeeId = (
      await db.insert(employees).values({ firstName: 'امیر', lastName: 'تست' }).returning()
    )[0]!.id;
    const period = payPeriodFor(today);
    const planId = (
      await db
        .insert(salaryPlans)
        .values({ employeeId, baseSalary: 15_000_000, effectiveFrom: '0000-00' })
        .returning()
    )[0]!.id;
    await db.insert(commissionRules).values({
      planId,
      label: 'پورسانت نصب و تعمیر',
      invoiceTypes: JSON.stringify(['service', 'repair']),
      scope: 'own',
      rateBp: 1000,
    });
    await db.insert(invoices).values({
      type: 'service',
      status: 'paid',
      staffId: employeeId,
      totalPrice: 5_000_000,
      costAmount: 1_000_000,
      deliveryDate: period.start,
    });
  });

  afterEach(() => cleanup());

  it('builds a draft with a snapshot of commission, then finalizes and pays it from the bank', async () => {
    const { payslipId, preview } = await generatePayslipDraft(db, employeeId, today);
    expect(preview.commission.commissionTotal).toBe(400_000);

    await updatePayslipAdjustments(db, payslipId, { bonus: 100_000, deductions: 50_000 });
    await finalizePayslip(db, payslipId, userId);

    const slip = (await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!;
    expect(slip.status).toBe('finalized');
    expect(slip.netAmount).toBe(15_000_000 + 400_000 + 100_000 - 50_000);

    await payPayslip(db, {
      payslipId,
      amount: slip.netAmount,
      bankId,
      method: 'bank_transfer',
      paidAt: today,
      clientRequestId: 'pay-req-0001',
      userId,
    });
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      50_000_000 - slip.netAmount,
    );
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'paid',
    );
  });

  it('is idempotent on clientRequestId', async () => {
    const { payslipId } = await generatePayslipDraft(db, employeeId, today);
    await finalizePayslip(db, payslipId, userId);
    const input = {
      payslipId,
      amount: 1_000_000,
      bankId,
      method: 'cash' as const,
      paidAt: today,
      clientRequestId: 'pay-req-dup-1',
      userId,
    };
    await payPayslip(db, input);
    const again = await payPayslip(db, input);
    expect(again.duplicate).toBe(true);
    expect(await db.select().from(payslipPayments).all()).toHaveLength(1);
  });

  it('restores the bank balance when a payment is voided', async () => {
    const { payslipId } = await generatePayslipDraft(db, employeeId, today);
    await finalizePayslip(db, payslipId, userId);
    const { paymentId } = await payPayslip(db, {
      payslipId,
      amount: 2_000_000,
      bankId,
      method: 'bank_transfer',
      paidAt: today,
      clientRequestId: 'pay-req-void-1',
      userId,
    });
    await voidPayslipPayment(db, paymentId, userId);
    expect((await db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance).toBe(
      50_000_000,
    );
    expect((await db.select().from(payslips).where(eq(payslips.id, payslipId)).get())!.status).toBe(
      'finalized',
    );
  });

  it('refuses to pay more than the net amount', async () => {
    const { payslipId } = await generatePayslipDraft(db, employeeId, today);
    await finalizePayslip(db, payslipId, userId);
    await expect(
      payPayslip(db, {
        payslipId,
        amount: 999_999_999,
        bankId,
        method: 'cash',
        paidAt: today,
        clientRequestId: 'pay-req-too-big',
        userId,
      }),
    ).rejects.toThrow();
  });

  it('does not rebuild a finalized payslip and blocks voiding with active payments', async () => {
    const { payslipId } = await generatePayslipDraft(db, employeeId, today);
    await finalizePayslip(db, payslipId, userId);
    await expect(generatePayslipDraft(db, employeeId, today)).rejects.toThrow();
    await payPayslip(db, {
      payslipId,
      amount: 1_000_000,
      bankId,
      method: 'cash',
      paidAt: today,
      clientRequestId: 'pay-req-block-void',
      userId,
    });
    await expect(voidPayslip(db, payslipId, userId)).rejects.toThrow();
  });

  it('uses the latest plan effective on or before the period', async () => {
    await db.insert(salaryPlans).values({
      employeeId,
      baseSalary: 99_000_000,
      effectiveFrom: '9999-12',
    });
    const preview = await previewPayslip(db, employeeId, today);
    expect(preview.baseSalary).toBe(15_000_000);
  });
});
