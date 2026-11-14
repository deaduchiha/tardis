import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { equalShares } from '@/lib/invoice-staff';
import {
  banks,
  invoices,
  invoiceStaff,
  repairRequestItems,
  repairRequests,
  supplierPayments,
} from '@/server/db/schema';
import { payPeriodFor } from '@/server/services/payroll';
import { getApiHarness } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
const { admin, accountant, technician } = h.clients;
const periodStart = payPeriodFor(new Date()).start;
const day = new Date();

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

async function newBank(balance = 1_000_000) {
  return (
    await h.db
      .insert(banks)
      .values({ name: unique('bank'), balance })
      .returning()
  )[0]!.id;
}
const balanceOf = async (bankId: number) =>
  (await h.db.select().from(banks).where(eq(banks.id, bankId)).get())!.balance;
const invoiceOf = async (id: number) =>
  (await h.db.select().from(invoices).where(eq(invoices.id, id)).get())!;

async function newInvoice(values: Partial<typeof invoices.$inferInsert> = {}) {
  const [row] = await h.db
    .insert(invoices)
    .values({
      type: 'service',
      status: 'draft',
      totalPrice: 1_000_000,
      costAmount: 400_000,
      costSource: 'manual',
      ...values,
    })
    .returning();
  return row!.id;
}

describe('settleInvoice — income invoices', () => {
  for (const type of ['sell', 'service', 'repair'] as const) {
    it(`${type}: pays in full, stamps the delivery date and credits the bank once`, async () => {
      const bankId = await newBank(0);
      const id = await newInvoice({ type, bankId });
      const result = await accountant.invoices.settleInvoice({ id });
      expect(result.invoice.status).toBe('paid');
      const row = await invoiceOf(id);
      expect(row.paidAmount).toBe(1_000_000);
      expect(row.deliveryDate).not.toBeNull();
      expect(await balanceOf(bankId)).toBe(1_000_000);
    });
  }

  it('uses the delivery date the caller gives', async () => {
    const bankId = await newBank();
    const id = await newInvoice({ bankId });
    const when = new Date('2026-03-01T10:00:00Z');
    await accountant.invoices.settleInvoice({ id, deliveryDate: when });
    expect((await invoiceOf(id)).deliveryDate?.getTime()).toBe(when.getTime());
  });

  it('without a bank it is refused in Persian and nothing changes', async () => {
    const id = await newInvoice({ bankId: null });
    await expect(accountant.invoices.settleInvoice({ id })).rejects.toThrow(/[؀-ۿ]/);
    const row = await invoiceOf(id);
    expect(row.status).toBe('draft');
    expect(row.paidAmount).toBe(0);
    expect(row.deliveryDate).toBeNull();
  });

  it('settling twice never credits the bank twice or moves the delivery date', async () => {
    const bankId = await newBank(0);
    const id = await newInvoice({ bankId });
    const first = new Date('2026-02-01T10:00:00Z');
    await accountant.invoices.settleInvoice({ id, deliveryDate: first });
    await accountant.invoices.settleInvoice({ id, deliveryDate: new Date('2026-09-01T10:00:00Z') });
    expect(await balanceOf(bankId)).toBe(1_000_000);
    // Moving the delivery date would silently move commission to another month
    expect((await invoiceOf(id)).deliveryDate?.getTime()).toBe(first.getTime());
  });

  it('cancelling a settled invoice takes back exactly what settling added', async () => {
    for (const repairIsConsumable of [false, true]) {
      const bankId = await newBank(5_000_000);
      const id = await newInvoice({ type: 'repair', bankId, repairIsConsumable });
      await accountant.invoices.settleInvoice({ id });
      expect(await balanceOf(bankId)).toBe(repairIsConsumable ? 4_000_000 : 6_000_000);
      await accountant.invoices.cancelInvoice({ id });
      expect(await balanceOf(bankId)).toBe(5_000_000);
    }
  });

  it('a canceled invoice cannot be settled', async () => {
    const bankId = await newBank();
    const id = await newInvoice({ bankId, status: 'canceled' });
    await expect(accountant.invoices.settleInvoice({ id })).rejects.toThrow();
    expect((await invoiceOf(id)).status).toBe('canceled');
    expect(await balanceOf(bankId)).toBe(1_000_000);
  });

  it('an unknown invoice is a Persian not-found error', async () => {
    await expect(accountant.invoices.settleInvoice({ id: 9_999_999 })).rejects.toThrow(/[؀-ۿ]/);
  });

  it('technicians cannot settle invoices', async () => {
    const bankId = await newBank();
    const id = await newInvoice({ bankId });
    await expect(technician.invoices.settleInvoice({ id })).rejects.toThrow();
    expect((await invoiceOf(id)).status).toBe('draft');
  });
});

describe('settleInvoice — purchases', () => {
  async function newPurchase(values: Partial<typeof invoices.$inferInsert> = {}) {
    return newInvoice({
      type: 'buy',
      status: 'posted',
      totalPrice: 500_000,
      paidAmount: 0,
      costAmount: null,
      ...values,
    });
  }

  it('posted purchase with a bank is paid in full from that bank', async () => {
    const bankId = await newBank(2_000_000);
    const id = await newPurchase({ bankId });
    await accountant.invoices.settleInvoice({ id });
    expect((await invoiceOf(id)).paidAmount).toBe(500_000);
    expect(await balanceOf(bankId)).toBe(1_500_000);
  });

  it('a partly paid purchase only pays what is left', async () => {
    const bankId = await newBank(2_000_000);
    const id = await newPurchase({ bankId, paidAmount: 200_000 });
    // The earlier part payment exists as a payment row, as it does for a real bill
    await h.db.insert(supplierPayments).values({
      invoiceId: id,
      kind: 'payment',
      amount: 200_000,
      paidAt: new Date(),
      bankId,
      clientRequestId: unique('earlier-payment'),
    });
    await accountant.invoices.settleInvoice({ id });
    expect(await balanceOf(bankId)).toBe(1_700_000);
    expect((await invoiceOf(id)).paidAmount).toBe(500_000);
  });

  it('a purchase with no bank is refused with a clear Persian message and moves no money', async () => {
    const bankId = await newBank(2_000_000);
    const id = await newPurchase({ bankId: null });
    const attempt = accountant.invoices.settleInvoice({ id });
    await expect(attempt).rejects.toThrow(/[؀-ۿ]/);
    expect((await invoiceOf(id)).paidAmount).toBe(0);
    expect(
      await h.db.select().from(supplierPayments).where(eq(supplierPayments.invoiceId, id)),
    ).toHaveLength(0);
    expect(await balanceOf(bankId)).toBe(2_000_000);
  });

  it('paying through the purchases screen with an explicit bank works when the bill has none', async () => {
    const bankId = await newBank(2_000_000);
    const id = await newPurchase({ bankId: null });
    await accountant.purchases.pay({ id, bankId });
    expect((await invoiceOf(id)).paidAmount).toBe(500_000);
    expect(await balanceOf(bankId)).toBe(1_500_000);
  });

  it('paying a bank-less purchase without choosing a bank is refused and moves no money', async () => {
    const id = await newPurchase({ bankId: null });
    await expect(accountant.purchases.pay({ id })).rejects.toThrow();
    expect((await invoiceOf(id)).paidAmount).toBe(0);
  });
});

describe('settling interacts correctly with payroll', () => {
  async function employeeWithRule(label: string) {
    const created = await admin.employees.create({ firstName: unique(label), lastName: 'تست' });
    await admin.employees.savePlan({
      employeeId: created.employee.id,
      baseSalary: 0,
      effectiveFrom: '1400-01',
      rules: [{ label: 'سرویس', invoiceTypes: ['service'], percent: 10 }],
    });
    return created.employee.id;
  }
  const commissionOf = async (employeeId: number) =>
    (await accountant.payroll.monthOverview({ day })).rows.find(
      (r) => r.employee.id === employeeId,
    )!.commissionTotal;

  it('a settled job counts toward payroll for each technician on it', async () => {
    const [a, b] = [await employeeWithRule('settleA'), await employeeWithRule('settleB')];
    const bankId = await newBank(0);
    const id = await newInvoice({ bankId, totalPrice: 3_000_000, costAmount: 1_000_000 });
    await h.db
      .insert(invoiceStaff)
      .values(equalShares([a, b]).map((s) => ({ invoiceId: id, ...s })));

    expect(await commissionOf(a)).toBe(0); // not paid yet
    await accountant.invoices.settleInvoice({ id });
    expect(await commissionOf(a)).toBe(100_000); // 10% of half of 2,000,000
    expect(await commissionOf(b)).toBe(100_000);
  });

  it('editing a paid invoice in the form keeps its delivery date, so payroll does not lose it', async () => {
    const a = await employeeWithRule('editPaid');
    const bankId = await newBank(0);
    const id = await newInvoice({
      bankId,
      status: 'paid',
      paidAmount: 1_000_000,
      deliveryDate: periodStart,
    });
    await h.db.insert(invoiceStaff).values({ invoiceId: id, employeeId: a, shareBp: 10_000 });
    expect(await commissionOf(a)).toBe(60_000);

    // Same shape as invoice-form.tsx: it never sends a status
    await accountant.invoices.createOrUpdateInvoice({
      id,
      type: 'service',
      bankId,
      paidAmount: 1_000_000,
      // The form always resubmits the manual cost of an older invoice
      costAmount: 400_000,
      serviceItems: [{ name: 'سرویس', price: 1_000_000 }],
    });
    expect((await invoiceOf(id)).status).toBe('paid');
    expect(await balanceOf(bankId)).toBe(0); // no money moved by an edit that changes no amount
    expect((await invoiceOf(id)).deliveryDate?.getTime()).toBe(periodStart.getTime());
    expect(await commissionOf(a)).toBe(60_000);
  });

  it('an invoice created directly as paid gets a delivery date, so payroll counts it', async () => {
    const a = await employeeWithRule('createPaid');
    const bankId = await newBank(0);
    const created = await accountant.invoices.createOrUpdateInvoice({
      type: 'service',
      bankId,
      status: 'paid',
      paidAmount: 2_000_000,
      serviceItems: [{ name: 'سرویس', price: 2_000_000 }],
      staff: [{ employeeId: a, shareBp: 10_000 }],
    });
    const id = (created as { invoice: { id: number } }).invoice.id;
    expect((await invoiceOf(id)).deliveryDate).not.toBeNull();
    // A new service derives its cost from parts and supplier bills (none here): profit 2,000,000
    expect(await commissionOf(a)).toBe(200_000);
  });
  it('an older paid invoice with no delivery date still counts in the month it was created', async () => {
    const a = await employeeWithRule('legacy');
    const id = await newInvoice({
      status: 'paid',
      paidAmount: 1_000_000,
      deliveryDate: null,
      createdDate: periodStart,
    });
    await h.db.insert(invoiceStaff).values({ invoiceId: id, employeeId: a, shareBp: 10_000 });
    expect(await commissionOf(a)).toBe(60_000);
    // And it is not reported as "unassigned" once it has a technician
    const unassigned = await accountant.payroll.unassignedInvoices({ day });
    expect(unassigned.data.map((row) => row.id)).not.toContain(id);
  });

  it('whole journey: technician request → accepted with a split → settled → both are paid commission', async () => {
    const [a, b] = [await employeeWithRule('journeyA'), await employeeWithRule('journeyB')];
    const bankId = await newBank(0);
    const [request] = await h.db
      .insert(repairRequests)
      .values({
        type: 'service',
        status: 'pending',
        createdByUserId: h.people.technician.id,
        bankId,
        totalPrice: 4_000_000,
      })
      .returning();
    await h.db
      .insert(repairRequestItems)
      .values({ repairRequestId: request!.id, name: 'نصب', description: '', price: 4_000_000 });

    await accountant.repairRequests.accept({ id: request!.id, staff: equalShares([a, b]) });
    const accepted = (await h.db
      .select()
      .from(repairRequests)
      .where(eq(repairRequests.id, request!.id))
      .get())!;
    const invoiceId = accepted.acceptedInvoiceId!;
    expect(await commissionOf(a)).toBe(0); // still a draft

    await accountant.invoices.settleInvoice({ id: invoiceId });
    // Profit 4,000,000 (no parts), each technician has half and a 10% rule
    expect(await commissionOf(a)).toBe(200_000);
    expect(await commissionOf(b)).toBe(200_000);
    expect(await balanceOf(bankId)).toBe(4_000_000);
  });
});
