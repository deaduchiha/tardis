import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { banks, invoices, invoiceStaff } from '@/server/db/schema';
import { getApiHarness } from '@/server/test-utils/api-harness';

const harness = await getApiHarness();
const testDb = { db: harness.db };
const clients = async () => ({
  admin: harness.clients.admin,
  accountant: harness.clients.accountant,
});

describe('employees and payroll API (real procedures, test DB)', () => {
  it('admin creates an employee, saves a plan and lists it', async () => {
    const { admin } = await clients();
    const created = await admin.employees.create({
      firstName: 'بهمن',
      lastName: 'تست',
      nationalId: '',
    });
    expect(created.employee.id).toBeGreaterThan(0);
    const saved = await admin.employees.savePlan({
      employeeId: created.employee.id,
      baseSalary: 5_000_000,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], percent: 50 }],
    });
    expect(saved.planId).toBeGreaterThan(0);
    const detail = await admin.employees.get({ id: created.employee.id });
    expect(detail.plans[0]!.rules[0]!.percent).toBe(50);
    const list = await admin.employees.list({ includeInactive: false });
    expect(list.data.some((e) => e.id === created.employee.id)).toBe(true);
  });

  it('accountant cannot manage staff (page:staff is admin/sudo only)', async () => {
    const { accountant } = await clients();
    await expect(accountant.employees.list({ includeInactive: false })).rejects.toThrow();
  });

  it('deactivating an employee hides them from the active list', async () => {
    const { admin } = await clients();
    const created = await admin.employees.create({ firstName: 'ترک', lastName: 'شده' });
    await admin.employees.update({
      id: created.employee.id,
      firstName: 'ترک',
      lastName: 'شده',
      isActive: false,
    });
    const active = await admin.employees.list({ includeInactive: false });
    expect(active.data.some((e) => e.id === created.employee.id)).toBe(false);
    const all = await admin.employees.list({ includeInactive: true });
    expect(all.data.some((e) => e.id === created.employee.id)).toBe(true);
  });

  it('full payslip lifecycle through the procedures', async () => {
    const { admin, accountant } = await clients();
    const emp = await admin.employees.create({ firstName: 'امیر', lastName: 'تست' });
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 15_000_000,
      effectiveFrom: '1400-01',
      rules: [],
    });
    const day = new Date();

    const overview = await accountant.payroll.monthOverview({ day });
    const row = overview.rows.find((r) => r.employee.id === emp.employee.id)!;
    expect(row.netAmount).toBe(15_000_000);
    expect(row.status).toBe('none');

    const gen = await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    expect(gen.results[0]!.ok).toBe(true);
    const payslipId = (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === emp.employee.id,
    )!.payslipId!;

    await admin.payroll.updateAdjustments({
      id: payslipId,
      bonus: 1_000_000,
      bonusNote: 'عیدی',
      deductions: 500_000,
      deductionNote: 'تأخیر',
    });
    await admin.payroll.finalize({ id: payslipId });

    const bank = (await testDb.db.select().from(banks).get())!;
    await accountant.payroll.pay({
      payslipId,
      amount: 15_500_000,
      bankId: bank.id,
      method: 'bank_transfer',
      paidAt: new Date(),
      clientRequestId: 'api-pay-0001',
    });
    const slip = await accountant.payroll.get({ id: payslipId });
    expect(slip.payslip.status).toBe('paid');
    expect(slip.payslip.netAmount).toBe(15_500_000);
    const after = (await testDb.db.select().from(banks).get())!;
    expect(after.balance).toBe(bank.balance - 15_500_000);

    // Accountant may pay but not void (api:payroll:void is admin/sudo)
    await expect(accountant.payroll.void({ id: payslipId })).rejects.toThrow();
    await expect(
      accountant.payroll.voidPayment({ paymentId: slip.payments[0]!.id }),
    ).rejects.toThrow();
    // Admin can void the payment: money returns and the payslip reopens
    await admin.payroll.voidPayment({ paymentId: slip.payments[0]!.id });
    expect((await admin.payroll.get({ id: payslipId })).payslip.status).toBe('finalized');
    expect((await testDb.db.select().from(banks).get())!.balance).toBe(bank.balance);
  });

  it('pay is idempotent on clientRequestId through the API', async () => {
    const { admin, accountant } = await clients();
    const emp = await admin.employees.create({ firstName: 'تکرار', lastName: 'پرداخت' });
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 1_000_000,
      effectiveFrom: '1400-01',
      rules: [],
    });
    const day = new Date();
    await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    const payslipId = (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === emp.employee.id,
    )!.payslipId!;
    await admin.payroll.finalize({ id: payslipId });
    const bank = (await testDb.db.select().from(banks).get())!;
    const input = {
      payslipId,
      amount: 400_000,
      bankId: bank.id,
      method: 'cash' as const,
      paidAt: new Date(),
      clientRequestId: 'api-dup-0001',
    };
    const first = await accountant.payroll.pay(input);
    const second = await accountant.payroll.pay(input);
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect((await testDb.db.select().from(banks).get())!.balance).toBe(bank.balance - 400_000);
  });
  it('allows editing and deleting a plan while only a draft payslip exists', async () => {
    const { admin, accountant } = await clients();
    const emp = await admin.employees.create({ firstName: 'ویرایش', lastName: 'پیش‌نویس' });
    const saved = await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 10_000_000,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], percent: 10 }],
    });
    const day = new Date();
    await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    const before = await admin.employees.get({ id: emp.employee.id });
    expect(before.plans[0]!.isLocked).toBe(false);
    expect(before.plans[0]!.hasDraftPayslips).toBe(true);

    const updated = await admin.employees.savePlan({
      employeeId: emp.employee.id,
      planId: saved.planId,
      baseSalary: 12_000_000,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], percent: 20 }],
    });
    expect(updated.planId).toBeGreaterThan(0);
    const afterEdit = await admin.employees.get({ id: emp.employee.id });
    expect(afterEdit.plans).toHaveLength(1);
    expect(afterEdit.plans[0]!.baseSalary).toBe(12_000_000);
    expect(afterEdit.plans[0]!.rules[0]!.percent).toBe(20);

    const payslipId = (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === emp.employee.id,
    )!.payslipId!;
    expect((await accountant.payroll.get({ id: payslipId })).payslip.baseSalary).toBe(12_000_000);

    // Duplicate month plan can be deleted while still draft-only
    const extra = await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 1,
      effectiveFrom: '1399-01',
      rules: [],
    });
    await admin.employees.deletePlan({ id: extra.planId });
    expect((await admin.employees.get({ id: emp.employee.id })).plans).toHaveLength(1);
  });

  it('refuses to edit or delete a plan once a payslip is finalized', async () => {
    const { admin } = await clients();
    const emp = await admin.employees.create({ firstName: 'قفل', lastName: 'نهایی' });
    const saved = await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 8_000_000,
      effectiveFrom: '1400-01',
      rules: [],
    });
    const day = new Date();
    await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    const payslipId = (await admin.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === emp.employee.id,
    )!.payslipId!;
    await admin.payroll.finalize({ id: payslipId });

    const locked = await admin.employees.get({ id: emp.employee.id });
    expect(locked.plans[0]!.isLocked).toBe(true);

    await expect(
      admin.employees.savePlan({
        employeeId: emp.employee.id,
        planId: saved.planId,
        baseSalary: 9_000_000,
        effectiveFrom: '1400-01',
        rules: [],
      }),
    ).rejects.toThrow(/فیش نهایی/);
    await expect(admin.employees.deletePlan({ id: saved.planId })).rejects.toThrow(/فیش نهایی/);
  });

  it('draft payslip lists paid sales whose cost is unknown, and blocks finalizing', async () => {
    const { admin, accountant } = await clients();
    const emp = await admin.employees.create({ firstName: 'هزینه', lastName: 'ناشناس' });
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 1_000_000,
      effectiveFrom: '1400-01',
      rules: [{ label: 'فروش', invoiceTypes: ['sell'], percent: 10 }],
    });
    const day = new Date();
    const { payPeriodFor } = await import('@/server/services/payroll');
    const [unknown] = await testDb.db
      .insert(invoices)
      .values({
        type: 'sell',
        status: 'paid',
        totalPrice: 2_000_000,
        costAmount: null,
        costSource: 'manual',
        deliveryDate: payPeriodFor(day).start,
      })
      .returning();
    await testDb.db
      .insert(invoiceStaff)
      .values({ invoiceId: unknown!.id, employeeId: emp.employee.id, shareBp: 10000 });
    await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    const payslipId = (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === emp.employee.id,
    )!.payslipId!;
    const slip = await accountant.payroll.get({ id: payslipId });
    expect(slip.unknownCostInvoiceIds).toEqual([unknown!.id]);
    await expect(admin.payroll.finalize({ id: payslipId })).rejects.toThrow();
    // Entering the cost unblocks it (and keeps the shared test DB clean for later tests)
    await testDb.db.update(invoices).set({ costAmount: 0 }).where(eq(invoices.id, unknown!.id));
    await admin.payroll.finalize({ id: payslipId });
  });

  it('saveAndFinalize updates adjustments and finalizes in one step', async () => {
    const { admin, accountant } = await clients();
    const emp = await admin.employees.create({ firstName: 'ذخیره', lastName: 'نهایی' });
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 6_000_000,
      effectiveFrom: '1400-01',
      rules: [],
    });
    const day = new Date();
    await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    const payslipId = (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === emp.employee.id,
    )!.payslipId!;

    await admin.payroll.saveAndFinalize({
      id: payslipId,
      bonus: 500_000,
      bonusNote: 'پاداش فروش',
      deductions: 200_000,
      deductionNote: 'کسر غیبت',
    });

    const slip = await accountant.payroll.get({ id: payslipId });
    expect(slip.payslip.status).toBe('finalized');
    expect(slip.payslip.bonus).toBe(500_000);
    expect(slip.payslip.deductions).toBe(200_000);
    expect(slip.payslip.netAmount).toBe(6_300_000);
  });

  it('rejects two commission rules on the same invoice type', async () => {
    const { admin } = await clients();
    const emp = await admin.employees.create({ firstName: 'قانون', lastName: 'تکراری' });
    await expect(
      admin.employees.savePlan({
        employeeId: emp.employee.id,
        baseSalary: 1_000_000,
        effectiveFrom: '1400-01',
        rules: [
          { label: 'الف', invoiceTypes: ['service'], percent: 10 },
          { label: 'ب', invoiceTypes: ['service', 'repair'], percent: 5 },
        ],
      }),
    ).rejects.toThrow();
  });

  it('locks commission invoices until the payslip returns to draft', async () => {
    const { admin } = await clients();
    const emp = await admin.employees.create({ firstName: 'قفل', lastName: 'فاکتور' });
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 1_000_000,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], percent: 10 }],
    });
    const day = new Date();
    const { payPeriodFor } = await import('@/server/services/payroll');
    const [job] = await testDb.db
      .insert(invoices)
      .values({
        type: 'service',
        status: 'paid',
        totalPrice: 1_000_000,
        costAmount: null,
        costSource: 'manual',
        deliveryDate: payPeriodFor(day).start,
      })
      .returning();
    await testDb.db
      .insert(invoiceStaff)
      .values({ invoiceId: job!.id, employeeId: emp.employee.id, shareBp: 10000 });
    const [{ payslipId }] = (
      await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] })
    ).results as { payslipId: number }[];
    await admin.payroll.finalize({ id: payslipId });
    const slip = await admin.payroll.get({ id: payslipId });
    // Empty service cost counts as 0: 10% of the full price
    expect(slip.payslip.commissionTotal).toBe(100_000);
    await expect(
      admin.invoices.assignStaff({ invoiceIds: [job!.id], staff: [] }),
    ).rejects.toThrow();
    await admin.payroll.reopen({ id: payslipId });
    await admin.invoices.assignStaff({ invoiceIds: [job!.id], staff: [] });
    await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    const refreshed = await admin.payroll.get({ id: payslipId });
    expect(refreshed.payslip.status).toBe('draft');
    expect(refreshed.payslip.commissionTotal).toBe(0);
    expect(refreshed.payslip.netAmount).toBe(1_000_000);
  });

  it('finalizeAll finalizes all draft payslips for the month in one batch', async () => {
    const { admin, accountant } = await clients();
    const emp1 = await admin.employees.create({ firstName: 'گروهی', lastName: 'یک' });
    const emp2 = await admin.employees.create({ firstName: 'گروهی', lastName: 'دو' });
    await admin.employees.savePlan({
      employeeId: emp1.employee.id,
      baseSalary: 4_000_000,
      effectiveFrom: '1400-01',
      rules: [],
    });
    await admin.employees.savePlan({
      employeeId: emp2.employee.id,
      baseSalary: 5_000_000,
      effectiveFrom: '1400-01',
      rules: [],
    });

    const day = new Date();
    await admin.payroll.generateDrafts({ day, employeeIds: [emp1.employee.id, emp2.employee.id] });

    const before = await accountant.payroll.monthOverview({ day });
    const r1Before = before.rows.find((r) => r.employee.id === emp1.employee.id)!;
    const r2Before = before.rows.find((r) => r.employee.id === emp2.employee.id)!;
    expect(r1Before.status).toBe('draft');
    expect(r2Before.status).toBe('draft');

    const result = await admin.payroll.finalizeAll({ day });
    expect(result.count).toBeGreaterThanOrEqual(2);

    const after = await accountant.payroll.monthOverview({ day });
    const r1After = after.rows.find((r) => r.employee.id === emp1.employee.id)!;
    const r2After = after.rows.find((r) => r.employee.id === emp2.employee.id)!;
    expect(r1After.status).toBe('finalized');
    expect(r2After.status).toBe('finalized');
  });

  it('generateDrafts preserves already finalized payslips without reporting errors', async () => {
    const { admin, accountant } = await clients();
    const emp = await admin.employees.create({ firstName: 'فیش', lastName: 'نهایی‌شده' });
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 7_000_000,
      effectiveFrom: '1400-01',
      rules: [],
    });
    const day = new Date();
    await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    const payslipId = (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === emp.employee.id,
    )!.payslipId!;
    await admin.payroll.finalize({ id: payslipId });

    // Running generateDrafts again should safely keep the finalized slip without error
    const res = await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
    expect(res.results[0]!.ok).toBe(true);
    expect(res.results[0]!.payslipId).toBe(payslipId);

    const slip = await accountant.payroll.get({ id: payslipId });
    expect(slip.payslip.status).toBe('finalized');
  });
});

it('reopen endpoints require payroll void permission and support single and monthly reopening', async () => {
  const { admin, accountant } = await clients();
  const day = new Date('2030-06-15T12:00:00Z');
  const emp = await admin.employees.create({ firstName: 'بازگشت', lastName: 'تست' });
  await admin.employees.savePlan({
    employeeId: emp.employee.id,
    baseSalary: 1000,
    effectiveFrom: '1400-01',
    rules: [],
  });
  const gen = await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
  const id = gen.results[0]!.payslipId!;
  await admin.payroll.finalize({ id });
  await expect(accountant.payroll.reopen({ id })).rejects.toThrow();
  await expect(accountant.payroll.reopenAll({ day })).rejects.toThrow();
  expect((await admin.payroll.reopen({ id })).count).toBe(1);
  expect((await admin.payroll.get({ id })).payslip.status).toBe('draft');
  await admin.payroll.finalize({ id });
  expect((await admin.payroll.reopenAll({ day })).count).toBe(1);
  expect((await admin.payroll.get({ id })).payslip.status).toBe('draft');
});

it('supports payBatch, chronological payment stages with notes/dates, bonus payouts, and print payload', async () => {
  const { admin, accountant } = await clients();
  const day = new Date('2031-05-10T12:00:00Z');
  const emp = await admin.employees.create({ firstName: 'مراحل', lastName: 'چندگانه' });
  await admin.employees.savePlan({
    employeeId: emp.employee.id,
    baseSalary: 12_000_000,
    effectiveFrom: '1400-01',
    rules: [],
  });

  const gen = await admin.payroll.generateDrafts({ day, employeeIds: [emp.employee.id] });
  const payslipId = gen.results[0]!.payslipId!;
  await admin.payroll.finalize({ id: payslipId });

  const bankBefore = (await testDb.db.select().from(banks).get())!;
  const d1 = new Date('2031-05-05T10:00:00Z');
  const d2 = new Date('2031-05-12T10:00:00Z');
  const d3 = new Date('2031-05-15T10:00:00Z');

  // Record 2 salary stages + 1 optional bonus atomically as accountant
  const batchRes = await accountant.payroll.payBatch({
    payslipId,
    payments: [
      {
        amount: 5_000_000,
        kind: 'salary',
        bankId: bankBefore.id,
        method: 'bank_transfer',
        paidAt: d2,
        notes: 'قسط دوم',
        reference: 'TR-2',
        clientRequestId: 'api-batch-stage-2',
      },
      {
        amount: 4_000_000,
        kind: 'salary',
        bankId: bankBefore.id,
        method: 'cash',
        paidAt: d1,
        notes: 'علی‌الحساب اول',
        clientRequestId: 'api-batch-stage-1',
      },
      {
        amount: 1_000_000,
        kind: 'bonus',
        bankId: bankBefore.id,
        method: 'bank_transfer',
        paidAt: d3,
        notes: 'پاداش فروش',
        clientRequestId: 'api-batch-bonus-1',
      },
    ],
  });
  expect(batchRes.createdCount).toBe(3);
  expect(batchRes.salaryPaidTotal).toBe(9_000_000);
  expect(batchRes.remainingAmount).toBe(3_000_000);
  expect(batchRes.status).toBe('finalized');

  const bankAfterBatch = (await testDb.db
    .select()
    .from(banks)
    .where(eq(banks.id, bankBefore.id))
    .get())!;
  expect(bankAfterBatch.balance).toBe(bankBefore.balance - 10_000_000);

  // Check chronological ordering (d1 -> d2 -> d3) and notes/kind in payroll.get
  const slip = await accountant.payroll.get({ id: payslipId });
  expect(slip.payments).toHaveLength(3);
  expect(slip.payments.map((p) => p.notes)).toEqual(['علی‌الحساب اول', 'قسط دوم', 'پاداش فروش']);
  expect(slip.payments.map((p) => p.kind)).toEqual(['salary', 'salary', 'bonus']);

  // Check monthOverview aggregates
  const overview = await accountant.payroll.monthOverview({ day });
  const row = overview.rows.find((r) => r.employee.id === emp.employee.id)!;
  expect(row.paidAmount).toBe(9_000_000);
  expect(row.bonusPaidAmount).toBe(1_000_000);
  expect(row.totalPaidAmount).toBe(10_000_000);
  expect(row.remainingAmount).toBe(3_000_000);
  expect(row.paymentCount).toBe(3);
  expect(row.salaryPaymentCount).toBe(2);
  expect(row.bonusPaymentCount).toBe(1);
  expect(new Date(row.lastPaidAt!).getTime()).toBe(d3.getTime());

  // Check thermal print payload includes all stages, bonus, and remaining
  const { buildPayslipPrintPayload } = await import('@/server/api/handlers/payroll');
  const printPayload = await buildPayslipPrintPayload(payslipId);
  expect(printPayload.paymentMethodLabel).toBe('چندمرحله‌ای');
  expect(printPayload.paidSalaryTotal).toBe(9_000_000);
  expect(printPayload.paidBonusTotal).toBe(1_000_000);
  expect(printPayload.remainingAmount).toBe(3_000_000);
  expect(printPayload.payments).toHaveLength(3);
  expect(printPayload.payments[0]).toMatchObject({
    stage: 1,
    kind: 'salary',
    amount: 4_000_000,
    note: 'علی‌الحساب اول',
  });
  expect(printPayload.payments[1]).toMatchObject({
    stage: 2,
    kind: 'salary',
    amount: 5_000_000,
    note: 'قسط دوم',
    reference: 'TR-2',
  });
  expect(printPayload.payments[2]).toMatchObject({
    stage: null,
    kind: 'bonus',
    amount: 1_000_000,
    note: 'پاداش فروش',
  });
});

it('surfaces outdated finalized/paid payslips, reports skippedOutdatedCount, and recalculates single or batch', async () => {
  const { admin, accountant } = await clients();
  const { payPeriodFor } = await import('@/server/services/payroll');
  const day = new Date('2032-05-10T12:00:00Z');
  const period = payPeriodFor(day);

  const emp1 = await admin.employees.create({ firstName: 'تاردیس', lastName: 'تکنولوژی تست' });
  const emp2 = await admin.employees.create({ firstName: 'بهمن', lastName: 'تست تسویه' });
  for (const emp of [emp1, emp2]) {
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 10_000_000,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], percent: 10 }],
    });
  }

  const insertJob = async (employeeId: number, totalPrice: number) => {
    const [inv] = await testDb.db
      .insert(invoices)
      .values({
        type: 'service',
        status: 'paid',
        totalPrice,
        costAmount: 0,
        deliveryDate: period.start,
      })
      .returning();
    await testDb.db.insert(invoiceStaff).values({ invoiceId: inv!.id, employeeId, shareBp: 10000 });
    return inv!.id;
  };

  await insertJob(emp1.employee.id, 4_000_000);
  await insertJob(emp2.employee.id, 2_000_000);

  await admin.payroll.generateDrafts({ day, employeeIds: [emp1.employee.id, emp2.employee.id] });
  const initOverview = await accountant.payroll.monthOverview({ day });
  const slip1Id = initOverview.rows.find((r) => r.employee.id === emp1.employee.id)!.payslipId!;
  const slip2Id = initOverview.rows.find((r) => r.employee.id === emp2.employee.id)!.payslipId!;

  await admin.payroll.finalize({ id: slip1Id });
  await admin.payroll.finalize({ id: slip2Id });

  const bank = (await testDb.db.select().from(banks).get())!;
  // Partial payment on slip1 (stays finalized), full payment on slip2 (becomes paid)
  await accountant.payroll.pay({
    payslipId: slip1Id,
    amount: 5_000_000,
    bankId: bank.id,
    method: 'bank_transfer',
    paidAt: day,
    clientRequestId: 'outdated-api-pay-1',
  });
  await accountant.payroll.pay({
    payslipId: slip2Id,
    amount: 10_200_000,
    bankId: bank.id,
    method: 'bank_transfer',
    paidAt: day,
    clientRequestId: 'outdated-api-pay-2',
  });

  // New paid invoices arrive after finalization
  const newInv1a = await insertJob(emp1.employee.id, 3_000_000);
  const newInv1b = await insertJob(emp1.employee.id, 2_000_000);
  const newInv2 = await insertJob(emp2.employee.id, 5_000_000);

  const overview = await accountant.payroll.monthOverview({ day });
  expect(overview.outdatedCount).toBeGreaterThanOrEqual(2);
  expect(overview.outdatedFinalizedCount).toBeGreaterThanOrEqual(2);
  expect(overview.outdatedPaidCount).toBeGreaterThanOrEqual(1);

  const row1 = overview.rows.find((r) => r.employee.id === emp1.employee.id)!;
  expect(row1.isOutdated).toBe(true);
  expect(row1.addedInvoiceCount).toBe(2);
  expect(row1.commissionDelta).toBe(500_000);
  expect(row1.liveNetAmount).toBe(10_900_000);

  const detail1 = await accountant.payroll.get({ id: slip1Id });
  expect(detail1.sync?.isOutdated).toBe(true);
  expect(detail1.sync?.addedInvoiceIds).toEqual([newInv1a, newInv1b]);
  expect(detail1.sync?.commissionDelta).toBe(500_000);

  // generateDrafts keeps finalized slips intact and surfaces skippedOutdatedCount
  const genAgain = await admin.payroll.generateDrafts({
    day,
    employeeIds: [emp1.employee.id, emp2.employee.id],
  });
  expect(genAgain.skippedOutdatedCount).toBe(2);

  // Recalculate single finalized slip (slip1)
  const recalcSingle = await accountant.payroll.recalculate({ id: slip1Id });
  expect(recalcSingle.status).toBe('finalized');
  expect(recalcSingle.netAmount).toBe(10_900_000);
  const detail1After = await accountant.payroll.get({ id: slip1Id });
  expect(detail1After.sync?.isOutdated).toBe(false);
  expect(detail1After.payslip.commissionTotal).toBe(900_000);
  expect(detail1After.payments).toHaveLength(1);

  // Batch recalculate with includePaid: false skips paid slip2
  const batchSkipPaid = await accountant.payroll.recalculateOutdated({ day, includePaid: false });
  expect(batchSkipPaid.results.some((r) => r.payslipId === slip2Id)).toBe(false);
  expect((await accountant.payroll.get({ id: slip2Id })).sync?.isOutdated).toBe(true);

  // Batch recalculate with includePaid: true updates paid slip2 and reopens it to finalized
  const batchWithPaid = await accountant.payroll.recalculateOutdated({ day, includePaid: true });
  expect(batchWithPaid.updatedCount).toBeGreaterThanOrEqual(1);
  const detail2After = await accountant.payroll.get({ id: slip2Id });
  expect(detail2After.sync?.isOutdated).toBe(false);
  expect(detail2After.payslip.status).toBe('finalized');
  expect(detail2After.payslip.netAmount).toBe(10_700_000);
  expect(detail2After.lines[0]!.invoices.map((i) => i.invoiceId)).toContain(newInv2);
});
