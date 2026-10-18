import { describe, expect, it } from 'bun:test';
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
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], scope: 'own', percent: 50 }],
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
  it('draft payslip lists paid jobs whose cost is unknown', async () => {
    const { admin, accountant } = await clients();
    const emp = await admin.employees.create({ firstName: 'هزینه', lastName: 'ناشناس' });
    await admin.employees.savePlan({
      employeeId: emp.employee.id,
      baseSalary: 1_000_000,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], scope: 'own', percent: 10 }],
    });
    const day = new Date();
    const { payPeriodFor } = await import('@/server/services/payroll');
    const [unknown] = await testDb.db
      .insert(invoices)
      .values({
        type: 'service',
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
  });
});
