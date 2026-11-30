import { describe, expect, it } from 'bun:test';
import { asc, eq } from 'drizzle-orm';
import { tehranBoundary } from '@/lib/analytics-periods';
import { equalShares, type StaffShare } from '@/lib/invoice-staff';
import {
  invoices,
  invoiceStaff,
  repairRequestItems,
  repairRequests,
  users,
} from '@/server/db/schema';
import { payPeriodFor } from '@/server/services/payroll';
import { getApiHarness } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
const { admin, accountant, technician } = h.clients;
const periodStart = payPeriodFor(new Date()).start;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

async function newEmployee(name = unique('emp'), userId?: number) {
  const created = await admin.employees.create({ firstName: name, lastName: 'تست', userId });
  return created.employee.id;
}

async function newInvoice(
  values: Partial<typeof invoices.$inferInsert> = {},
  staff: StaffShare[] = [],
) {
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
  if (staff.length) {
    await h.db
      .insert(invoiceStaff)
      .values(staff.map((share) => ({ invoiceId: row!.id, ...share })));
  }
  return row!.id;
}

/** [{ employeeId, shareBp }] of an invoice, in insertion order */
const staffOf = async (invoiceId: number): Promise<StaffShare[]> =>
  (
    await h.db
      .select()
      .from(invoiceStaff)
      .where(eq(invoiceStaff.invoiceId, invoiceId))
      .orderBy(asc(invoiceStaff.id))
  ).map((row) => ({ employeeId: row.employeeId, shareBp: row.shareBp }));

const sole = (employeeId: number): StaffShare[] => [{ employeeId, shareBp: 10_000 }];

describe('assignStaff', () => {
  it('admin and accountant can assign, reassign and clear; technicians cannot', async () => {
    const a = await newEmployee();
    const b = await newEmployee();
    const id = await newInvoice({ status: 'paid', paidAmount: 1_000_000 });

    await admin.invoices.assignStaff({ invoiceIds: [id], staff: sole(a) });
    expect(await staffOf(id)).toEqual(sole(a));
    await accountant.invoices.assignStaff({ invoiceIds: [id], staff: sole(b) });
    expect(await staffOf(id)).toEqual(sole(b));
    await expect(
      technician.invoices.assignStaff({ invoiceIds: [id], staff: sole(a) }),
    ).rejects.toThrow();
    expect(await staffOf(id)).toEqual(sole(b));
    await accountant.invoices.assignStaff({ invoiceIds: [id], staff: [] });
    expect(await staffOf(id)).toEqual([]);
  });

  it('a job can be shared by two or more technicians', async () => {
    const [a, b, c] = [await newEmployee(), await newEmployee(), await newEmployee()];
    const id = await newInvoice();
    await accountant.invoices.assignStaff({ invoiceIds: [id], staff: equalShares([a, b]) });
    expect(await staffOf(id)).toEqual([
      { employeeId: a, shareBp: 5000 },
      { employeeId: b, shareBp: 5000 },
    ]);
    // Custom split between three people
    const custom = [
      { employeeId: a, shareBp: 5000 },
      { employeeId: b, shareBp: 3000 },
      { employeeId: c, shareBp: 2000 },
    ];
    await accountant.invoices.assignStaff({ invoiceIds: [id], staff: custom });
    expect(await staffOf(id)).toEqual(custom);
  });

  it('refuses splits that do not add up to 100%, duplicates and non-positive shares', async () => {
    const [a, b] = [await newEmployee(), await newEmployee()];
    const id = await newInvoice({}, sole(a));
    const bad = [
      [
        { employeeId: a, shareBp: 6000 },
        { employeeId: b, shareBp: 3000 },
      ], // 90%
      [
        { employeeId: a, shareBp: 5000 },
        { employeeId: a, shareBp: 5000 },
      ], // same person twice
      [
        { employeeId: a, shareBp: 10_000 },
        { employeeId: b, shareBp: 0 },
      ], // zero share
      [{ employeeId: a, shareBp: 5000 }], // 50%
    ];
    for (const staff of bad) {
      await expect(accountant.invoices.assignStaff({ invoiceIds: [id], staff })).rejects.toThrow();
    }
    // The previous assignment is untouched after every refusal
    expect(await staffOf(id)).toEqual(sole(a));
  });

  it('changes only the assignment, never status, totals or payments', async () => {
    const a = await newEmployee();
    const id = await newInvoice({ status: 'paid', paidAmount: 1_000_000, totalPrice: 1_000_000 });
    await accountant.invoices.assignStaff({ invoiceIds: [id], staff: sole(a) });
    const row = (await h.db.select().from(invoices).where(eq(invoices.id, id)).get())!;
    expect(row.status).toBe('paid');
    expect(row.paidAmount).toBe(1_000_000);
    expect(row.totalPrice).toBe(1_000_000);
  });

  it('rejects unknown and deactivated employees, leaving the invoice unchanged', async () => {
    const id = await newInvoice();
    const gone = await newEmployee();
    await admin.employees.update({ id: gone, firstName: 'ترک', lastName: 'شده', isActive: false });
    await expect(
      admin.invoices.assignStaff({ invoiceIds: [id], staff: sole(gone) }),
    ).rejects.toThrow();
    await expect(
      admin.invoices.assignStaff({ invoiceIds: [id], staff: sole(999_999) }),
    ).rejects.toThrow();
    expect(await staffOf(id)).toEqual([]);
  });

  it('skips purchase invoices and refuses when nothing is eligible', async () => {
    const a = await newEmployee();
    const sale = await newInvoice({ type: 'sell' });
    const buy = await newInvoice({ type: 'buy', status: 'posted' });
    await expect(
      admin.invoices.assignStaff({ invoiceIds: [buy], staff: sole(a) }),
    ).rejects.toThrow();
    const result = await admin.invoices.assignStaff({ invoiceIds: [sale, buy], staff: sole(a) });
    expect(result).toMatchObject({ updated: 1, skipped: 1 });
    expect(await staffOf(buy)).toEqual([]);
  });
});

describe('staff survives other invoice operations', () => {
  it('settling and canceling keep every technician and share', async () => {
    const [a, b] = [await newEmployee(), await newEmployee()];
    const split = equalShares([a, b]);
    const toSettle = await newInvoice({}, split);
    const toCancel = await newInvoice({}, split);
    await accountant.invoices.settleInvoice({ id: toSettle });
    expect(await staffOf(toSettle)).toEqual(split);
    await accountant.invoices.cancelInvoice({ id: toCancel });
    expect(await staffOf(toCancel)).toEqual(split);
  });

  it('editing an invoice: omitted keeps, a list replaces, [] clears, inactive newcomers are refused', async () => {
    const [a, b] = [await newEmployee(), await newEmployee()];
    const id = await newInvoice({}, equalShares([a, b]));
    const save = (extra: { staff?: StaffShare[] }) =>
      accountant.invoices.createOrUpdateInvoice({
        id,
        type: 'service',
        bankId: h.bank.id,
        status: 'draft',
        serviceItems: [{ name: 'سرویس', price: 1_000_000 }],
        ...extra,
      });

    await save({});
    expect(await staffOf(id)).toEqual(equalShares([a, b]));
    await save({ staff: sole(b) });
    expect(await staffOf(id)).toEqual(sole(b));
    await save({ staff: [] });
    expect(await staffOf(id)).toEqual([]);

    const inactive = await newEmployee();
    await admin.employees.update({ id: inactive, firstName: 'x', lastName: 'y', isActive: false });
    await expect(save({ staff: sole(inactive) })).rejects.toThrow();
    await expect(save({ staff: [{ employeeId: a, shareBp: 4000 }] })).rejects.toThrow();
  });

  it('an old invoice still saves after one of its technicians is deactivated', async () => {
    const [a, b] = [await newEmployee(), await newEmployee()];
    const split = equalShares([a, b]);
    const id = await newInvoice({}, split);
    await admin.employees.update({ id: a, firstName: 'ترک', lastName: 'شده', isActive: false });
    await accountant.invoices.createOrUpdateInvoice({
      id,
      type: 'service',
      bankId: h.bank.id,
      status: 'draft',
      staff: split,
      serviceItems: [{ name: 'سرویس', price: 1_000_000 }],
    });
    expect(await staffOf(id)).toEqual(split);
  });
});

describe('invoice list and detail', () => {
  it('filters by inclusive Tehran creation dates before paginating', async () => {
    const search = unique('invoice-created-range');
    const from = tehranBoundary('2026-10-22');
    const to = tehranBoundary('2026-10-22', true);
    const nextDay = tehranBoundary('2026-10-23');
    const first = await newInvoice({
      description: search,
      createdDate: from,
      deliveryDate: nextDay,
    });
    const second = await newInvoice({ description: search, createdDate: to });
    const later = await newInvoice({ description: search, createdDate: nextDay, deliveryDate: to });
    await newInvoice({ description: search, createdDate: new Date(from.getTime() - 1000) });
    await newInvoice({ description: search, createdDate: from, type: 'buy', status: 'posted' });

    const input = { search, excludeTypes: ['buy'] as 'buy'[], pageSize: 1 };
    const filters = { createdDate: { from: from.toISOString(), to: to.toISOString() } };
    const page = await accountant.invoices.getInvoices({ ...input, filters });
    expect(page.pagination.total).toBe(2);
    expect(page.data.map((invoice) => invoice.id)).toEqual([second]);
    const pageTwo = await accountant.invoices.getInvoices({ ...input, filters, page: 2 });
    expect(pageTwo.data.map((invoice) => invoice.id)).toEqual([first]);

    const fromOnly = await accountant.invoices.getInvoices({
      ...input,
      filters: { createdDate: { from: nextDay.toISOString() } },
    });
    expect(fromOnly.data.map((invoice) => invoice.id)).toEqual([later]);
    const toOnly = await accountant.invoices.getInvoices({
      ...input,
      filters: { createdDate: { to: to.toISOString() } },
    });
    expect(toOnly.pagination.total).toBe(3);
  });

  it('list and detail show every technician with names and shares; unassigned filter works', async () => {
    const [a, b] = [await newEmployee(unique('الف')), await newEmployee(unique('ب'))];
    const shared = await newInvoice({}, equalShares([a, b]));
    const alone = await newInvoice({}, sole(a));
    const nobody = await newInvoice();

    const list = await accountant.invoices.getInvoices({ page: 1, pageSize: 200 });
    const row = list.data.find((r) => r.id === shared)!;
    expect(row.staff.map((s) => s.employeeId)).toEqual([a, b]);
    expect(row.staff.map((s) => s.shareBp)).toEqual([5000, 5000]);
    expect(row.staff[0]!.name).toContain('تست');
    expect(list.data.find((r) => r.id === nobody)!.staff).toEqual([]);

    const detail = await accountant.invoices.getInvoice({ id: shared });
    expect(detail.invoice.staff).toHaveLength(2);

    const unassigned = await accountant.invoices.getInvoices({
      page: 1,
      pageSize: 200,
      unassigned: true,
    });
    const ids = unassigned.data.map((r) => r.id);
    expect(ids).toContain(nobody);
    expect(ids).not.toContain(shared);
    expect(ids).not.toContain(alone);
  });

  it('excludeTypes hides purchases from the list, alone or combined with unassigned', async () => {
    const service = await newInvoice();
    const purchase = await newInvoice({ type: 'buy', status: 'posted', costAmount: null });

    const all = (await accountant.invoices.getInvoices({ page: 1, pageSize: 200 })).data;
    expect(all.map((r) => r.id)).toContain(purchase);

    const noBuy = await accountant.invoices.getInvoices({
      page: 1,
      pageSize: 200,
      excludeTypes: ['buy'],
    });
    expect(noBuy.data.every((r) => r.type !== 'buy')).toBe(true);
    expect(noBuy.data.map((r) => r.id)).toContain(service);

    const unassignedNoBuy = await accountant.invoices.getInvoices({
      page: 1,
      pageSize: 200,
      unassigned: true,
      excludeTypes: ['buy'],
    });
    const ids = unassignedNoBuy.data.map((r) => r.id);
    expect(ids).toContain(service);
    expect(ids).not.toContain(purchase);

    // JobPicker query from purchase line items (service/repair allocation)
    const jobs = await accountant.invoices.getInvoices({
      page: 1,
      pageSize: 30,
      sort: { field: 'id', direction: 'desc' },
      search: '',
      filters: {
        type: { in: ['service', 'repair'] },
        status: { ne: 'canceled' },
        repairIsConsumable: { eq: false },
      },
    });
    expect(jobs.data.map((r) => r.id)).toContain(service);
    expect(jobs.data.map((r) => r.id)).not.toContain(purchase);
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
  const invoiceOf = async (requestId: number) =>
    (await h.db.select().from(repairRequests).where(eq(repairRequests.id, requestId)).get())!
      .acceptedInvoiceId!;

  it('defaults to the linked employee, or takes the reviewer’s split between several people', async () => {
    const linked = await newEmployee(unique('linked'), h.people.technician.id);
    const [other, third] = [await newEmployee(), await newEmployee()];

    const r1 = await newRequest(h.people.technician.id);
    await accountant.repairRequests.accept({ id: r1 });
    expect(await staffOf(await invoiceOf(r1))).toEqual(sole(linked));

    const r2 = await newRequest(h.people.technician.id);
    await accountant.repairRequests.accept({ id: r2, staff: equalShares([linked, other]) });
    expect(await staffOf(await invoiceOf(r2))).toEqual(equalShares([linked, other]));

    const r3 = await newRequest(h.people.technician.id);
    await accountant.repairRequests.accept({ id: r3, staff: sole(third) });
    expect(await staffOf(await invoiceOf(r3))).toEqual(sole(third));

    const r4 = await newRequest(h.people.technician.id);
    await accountant.repairRequests.accept({ id: r4, staff: [] });
    expect(await staffOf(await invoiceOf(r4))).toEqual([]);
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
    expect(await staffOf(await invoiceOf(req))).toEqual([]);
  });

  it('refuses an inactive employee or a split that is not 100%, leaving the request pending', async () => {
    const [gone, ok] = [await newEmployee(), await newEmployee()];
    await admin.employees.update({ id: gone, firstName: 'x', lastName: 'y', isActive: false });
    const req = await newRequest(h.people.technician.id);
    await expect(
      accountant.repairRequests.accept({ id: req, staff: sole(gone) }),
    ).rejects.toThrow();
    await expect(
      accountant.repairRequests.accept({ id: req, staff: [{ employeeId: ok, shareBp: 7000 }] }),
    ).rejects.toThrow();
    const row = (await h.db.select().from(repairRequests).where(eq(repairRequests.id, req)).get())!;
    expect(row.status).toBe('pending');
    expect(row.acceptedInvoiceId).toBeNull();
  });
});

describe('payroll with shared jobs', () => {
  async function employeeWithRule(label: string, percent = 10) {
    const id = await newEmployee(unique(label));
    await admin.employees.savePlan({
      employeeId: id,
      baseSalary: 0,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], percent }],
    });
    return id;
  }
  const day = new Date();
  const rowOf = async (employeeId: number) =>
    (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === employeeId,
    )!;

  it('lists paid jobs without staff; assigning removes them and creates commission', async () => {
    const empId = await employeeWithRule('payroll');
    const id = await newInvoice({
      status: 'paid',
      deliveryDate: periodStart,
      totalPrice: 2_000_000,
      costAmount: 1_000_000,
    });
    const before = await accountant.payroll.monthOverview({ day });
    expect(before.unassignedCount).toBeGreaterThanOrEqual(1);
    expect((await accountant.payroll.unassignedInvoices({ day })).data.map((r) => r.id)).toContain(
      id,
    );
    expect((await rowOf(empId)).commissionTotal).toBe(0);

    await accountant.invoices.assignStaff({ invoiceIds: [id], staff: sole(empId) });

    const after = await accountant.payroll.monthOverview({ day });
    expect(after.unassignedCount).toBe(before.unassignedCount - 1);
    expect(
      (await accountant.payroll.unassignedInvoices({ day })).data.map((r) => r.id),
    ).not.toContain(id);
    expect((await rowOf(empId)).commissionTotal).toBe(100_000);
  });

  it('two technicians on one job each earn commission on their share only', async () => {
    const [a, b] = [await employeeWithRule('shareA'), await employeeWithRule('shareB')];
    // profit 2,000,000 split 60/40; both have a 10% rule
    const id = await newInvoice({
      status: 'paid',
      deliveryDate: periodStart,
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    await accountant.invoices.assignStaff({
      invoiceIds: [id],
      staff: [
        { employeeId: a, shareBp: 6000 },
        { employeeId: b, shareBp: 4000 },
      ],
    });
    expect((await rowOf(a)).commissionTotal).toBe(120_000); // 10% of 1,200,000
    expect((await rowOf(b)).commissionTotal).toBe(80_000); // 10% of 800,000
    // Together exactly what one owner would earn (10% of 2,000,000): never more
    expect((await rowOf(a)).commissionTotal + (await rowOf(b)).commissionTotal).toBe(200_000);
  });

  it('the payslip records each technician’s share for audit and detail', async () => {
    const [a, b] = [await employeeWithRule('auditA'), await employeeWithRule('auditB')];
    const id = await newInvoice({
      status: 'paid',
      deliveryDate: periodStart,
      totalPrice: 3_000_000,
      costAmount: 1_000_000,
    });
    await accountant.invoices.assignStaff({ invoiceIds: [id], staff: equalShares([a, b]) });
    await admin.payroll.generateDrafts({ day, employeeIds: [a] });
    const payslipId = (await rowOf(a)).payslipId!;
    const slip = await accountant.payroll.get({ id: payslipId });
    const line = slip.lines[0]!.invoices.find((row) => row.invoiceId === id)!;
    expect(line.shareBp).toBe(5000);
    expect(line.profit).toBe(1_000_000);
    expect(slip.payslip.commissionTotal).toBe(100_000);
  });
});
