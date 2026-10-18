import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { employees, invoices, repairRequestItems, repairRequests, users } from '@/server/db/schema';
import { getApiHarness } from '@/server/test-utils/api-harness';
import { payPeriodFor } from '@/server/services/payroll';

const h = await getApiHarness();
const { admin, accountant, technician } = h.clients;
const periodStart = payPeriodFor(new Date()).start;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

async function newEmployee(name = unique('emp'), userId?: number) {
  const created = await admin.employees.create({ firstName: name, lastName: 'تست', userId });
  return created.employee.id;
}

async function newInvoice(values: Partial<typeof invoices.$inferInsert> = {}) {
  const [row] = await h.db
    .insert(invoices)
    .values({
      type: 'service',
      status: 'draft',
      totalPrice: 1_000_000,
      costAmount: 400_000,
      costSource: 'manual',
      bankId: h.bank.id,
      ...values,
    })
    .returning();
  return row!.id;
}

const staffOf = async (id: number) =>
  (await h.db.select().from(invoices).where(eq(invoices.id, id)).get())!.staffId;

describe('assignStaff', () => {
  it('admin and accountant can assign, reassign and clear; technicians cannot', async () => {
    const a = await newEmployee();
    const b = await newEmployee();
    const id = await newInvoice({ status: 'paid', paidAmount: 1_000_000 });

    await admin.invoices.assignStaff({ invoiceIds: [id], staffId: a });
    expect(await staffOf(id)).toBe(a);
    await accountant.invoices.assignStaff({ invoiceIds: [id], staffId: b });
    expect(await staffOf(id)).toBe(b);
    await expect(
      technician.invoices.assignStaff({ invoiceIds: [id], staffId: a }),
    ).rejects.toThrow();
    expect(await staffOf(id)).toBe(b);
    await accountant.invoices.assignStaff({ invoiceIds: [id], staffId: null });
    expect(await staffOf(id)).toBeNull();
  });

  it('changes only the assignment, never status, totals or payments', async () => {
    const a = await newEmployee();
    const id = await newInvoice({ status: 'paid', paidAmount: 1_000_000, totalPrice: 1_000_000 });
    await accountant.invoices.assignStaff({ invoiceIds: [id], staffId: a });
    const row = (await h.db.select().from(invoices).where(eq(invoices.id, id)).get())!;
    expect(row.status).toBe('paid');
    expect(row.paidAmount).toBe(1_000_000);
    expect(row.totalPrice).toBe(1_000_000);
  });

  it('rejects unknown and deactivated employees', async () => {
    const id = await newInvoice();
    const gone = await newEmployee();
    await admin.employees.update({ id: gone, firstName: 'ترک', lastName: 'شده', isActive: false });
    await expect(admin.invoices.assignStaff({ invoiceIds: [id], staffId: gone })).rejects.toThrow();
    await expect(
      admin.invoices.assignStaff({ invoiceIds: [id], staffId: 999_999 }),
    ).rejects.toThrow();
    expect(await staffOf(id)).toBeNull();
  });

  it('skips purchase invoices and refuses when nothing is eligible', async () => {
    const a = await newEmployee();
    const sale = await newInvoice({ type: 'sell' });
    const buy = await newInvoice({ type: 'buy', status: 'posted' });
    await expect(admin.invoices.assignStaff({ invoiceIds: [buy], staffId: a })).rejects.toThrow();
    const result = await admin.invoices.assignStaff({ invoiceIds: [sale, buy], staffId: a });
    expect(result).toMatchObject({ updated: 1, skipped: 1 });
    expect(await staffOf(buy)).toBeNull();
  });
});

describe('staff survives other invoice operations', () => {
  it('settling and canceling keep the assigned staff', async () => {
    const a = await newEmployee();
    const toSettle = await newInvoice({ staffId: a });
    const toCancel = await newInvoice({ staffId: a });
    await accountant.invoices.settleInvoice({ id: toSettle });
    expect(await staffOf(toSettle)).toBe(a);
    await accountant.invoices.cancelInvoice({ id: toCancel });
    expect(await staffOf(toCancel)).toBe(a);
  });

  it('editing an invoice: omitted keeps, null clears, new value sets, inactive is refused', async () => {
    const a = await newEmployee();
    const b = await newEmployee();
    const id = await newInvoice({ staffId: a });
    const save = (extra: { staffId?: number | null }) =>
      accountant.invoices.createOrUpdateInvoice({
        id,
        type: 'service',
        bankId: h.bank.id,
        status: 'draft',
        serviceItems: [{ name: 'سرویس', price: 1_000_000 }],
        ...extra,
      });

    await save({});
    expect(await staffOf(id)).toBe(a);
    await save({ staffId: b });
    expect(await staffOf(id)).toBe(b);
    await save({ staffId: null });
    expect(await staffOf(id)).toBeNull();

    const inactive = await newEmployee();
    await admin.employees.update({ id: inactive, firstName: 'x', lastName: 'y', isActive: false });
    await expect(save({ staffId: inactive })).rejects.toThrow();
  });

  it('an old invoice still saves after its employee is deactivated', async () => {
    const a = await newEmployee();
    const id = await newInvoice({ staffId: a });
    await admin.employees.update({ id: a, firstName: 'ترک', lastName: 'شده', isActive: false });
    await accountant.invoices.createOrUpdateInvoice({
      id,
      type: 'service',
      bankId: h.bank.id,
      status: 'draft',
      staffId: a,
      serviceItems: [{ name: 'سرویس', price: 1_000_000 }],
    });
    expect(await staffOf(id)).toBe(a);
  });
});

describe('invoice list', () => {
  it('shows staff names and can filter invoices without staff', async () => {
    const a = await newEmployee(unique('نام'));
    const withStaff = await newInvoice({ staffId: a });
    const without = await newInvoice();

    const mine = await accountant.invoices.getInvoices({
      page: 1,
      pageSize: 100,
      filters: { staffId: { eq: a } },
    });
    expect(mine.data.map((r) => r.id)).toContain(withStaff);
    expect(mine.data.find((r) => r.id === withStaff)!.staffName).toContain('تست');

    const none = await accountant.invoices.getInvoices({
      page: 1,
      pageSize: 200,
      filters: { staffId: { isNull: true } },
    });
    const ids = none.data.map((r) => r.id);
    expect(ids).toContain(without);
    expect(ids).not.toContain(withStaff);
  });
});

describe('accepting a technician request', () => {
  async function newRequest(createdByUserId: number) {
    const [req] = await h.db
      .insert(repairRequests)
      .values({
        type: 'repair',
        status: 'pending',
        createdByUserId,
        bankId: h.bank.id,
        totalPrice: 500_000,
      })
      .returning();
    await h.db
      .insert(repairRequestItems)
      .values({ repairRequestId: req!.id, name: 'تعمیر', description: 'x', price: 500_000 });
    return req!.id;
  }
  const invoiceOf = async (requestId: number) => {
    const req = (await h.db
      .select()
      .from(repairRequests)
      .where(eq(repairRequests.id, requestId))
      .get())!;
    return req.acceptedInvoiceId!;
  };

  it('uses the linked employee by default, the reviewer’s choice when given, or none', async () => {
    const linked = await newEmployee(unique('linked'), h.people.technician.id);
    const other = await newEmployee();

    const r1 = await newRequest(h.people.technician.id);
    await accountant.repairRequests.accept({ id: r1 });
    expect(await staffOf(await invoiceOf(r1))).toBe(linked);

    const r2 = await newRequest(h.people.technician.id);
    await accountant.repairRequests.accept({ id: r2, staffId: other });
    expect(await staffOf(await invoiceOf(r2))).toBe(other);

    const r3 = await newRequest(h.people.technician.id);
    await accountant.repairRequests.accept({ id: r3, staffId: null });
    expect(await staffOf(await invoiceOf(r3))).toBeNull();
  });

  it('exposes the linked employee so the UI can prefill and warn', async () => {
    const lonely = (
      await h.db
        .insert(users)
        .values({
          name: 'بدون پروفایل',
          phoneNumber: '0999',
          role: 'technician',
          username: unique('t'),
        })
        .returning()
    )[0]!;
    const req = await newRequest(lonely.id);
    const detail = await accountant.repairRequests.get({ id: req });
    expect(detail.request.linkedEmployee).toBeNull();
    await accountant.repairRequests.accept({ id: req });
    expect(await staffOf(await invoiceOf(req))).toBeNull();
  });

  it('refuses an inactive employee as the reviewer’s choice', async () => {
    const gone = await newEmployee();
    await admin.employees.update({ id: gone, firstName: 'x', lastName: 'y', isActive: false });
    const req = await newRequest(h.people.technician.id);
    await expect(accountant.repairRequests.accept({ id: req, staffId: gone })).rejects.toThrow();
    const row = (await h.db.select().from(repairRequests).where(eq(repairRequests.id, req)).get())!;
    expect(row.status).toBe('pending');
  });
});

describe('payroll completeness', () => {
  it('lists paid jobs without staff; assigning removes them and creates commission', async () => {
    const empId = await newEmployee(unique('payroll'));
    await admin.employees.savePlan({
      employeeId: empId,
      baseSalary: 0,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], scope: 'own', percent: 10 }],
    });
    const id = await newInvoice({
      status: 'paid',
      deliveryDate: periodStart,
      totalPrice: 2_000_000,
      costAmount: 1_000_000,
    });
    const day = new Date();
    const rowOf = async () =>
      (await accountant.payroll.monthOverview({ day })).rows.find((r) => r.employee.id === empId)!;

    const before = await accountant.payroll.monthOverview({ day });
    expect(before.unassignedCount).toBeGreaterThanOrEqual(1);
    expect((await accountant.payroll.unassignedInvoices({ day })).data.map((r) => r.id)).toContain(
      id,
    );
    expect((await rowOf()).commissionTotal).toBe(0);

    await accountant.invoices.assignStaff({ invoiceIds: [id], staffId: empId });

    const after = await accountant.payroll.monthOverview({ day });
    expect(after.unassignedCount).toBe(before.unassignedCount - 1);
    expect(
      (await accountant.payroll.unassignedInvoices({ day })).data.map((r) => r.id),
    ).not.toContain(id);
    expect((await rowOf()).commissionTotal).toBe(100_000);
  });
});

it('employee profile keeps its data (sanity: harness shares one DB)', async () => {
  const id = await newEmployee(unique('sanity'));
  expect((await h.db.select().from(employees).where(eq(employees.id, id)).get())!.isActive).toBe(
    true,
  );
});
