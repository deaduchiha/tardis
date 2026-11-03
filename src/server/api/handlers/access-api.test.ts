import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  banks,
  currencies,
  customers,
  invoices,
  products,
  repairRequests,
  supplierPayments,
} from '@/server/db/schema';
import { getApiHarness } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
const { admin, accountant, technician } = h.clients;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

describe('role access', () => {
  it('technician cannot read invoice print data', async () => {
    const [inv] = await h.db
      .insert(invoices)
      .values({ type: 'service', status: 'draft' })
      .returning();
    await expect(technician.invoices.getPrintPayload({ id: inv!.id })).rejects.toThrow();
  });

  it('technician sees no buy price on products, accountant does', async () => {
    const [p] = await h.db
      .insert(products)
      .values({
        name: unique('p'),
        category: 'new',
        qty: 1,
        boughtPrice: 800,
        price: 1000,
        lastBoughtPrice: 800,
      })
      .returning();
    const asTech = await technician.products.getProduct({ id: p!.id });
    const asAcc = await accountant.products.getProduct({ id: p!.id });
    expect(asTech.product.boughtPrice).toBe(0);
    expect(asTech.product.lastBoughtPrice).toBeNull();
    expect(asAcc.product.boughtPrice).toBe(800);
  });
});

describe('customer delete', () => {
  it('is refused while the customer has invoices', async () => {
    const [c] = await h.db
      .insert(customers)
      .values({ firstName: 'x', lastName: unique('y'), phone: unique('09') })
      .returning();
    await h.db.insert(invoices).values({ type: 'service', status: 'draft', customerId: c!.id });
    await expect(admin.customers.deleteCustomer({ id: c!.id })).rejects.toThrow(/فاکتور/);
    expect(await h.db.select().from(customers).where(eq(customers.id, c!.id)).get()).toBeTruthy();
  });
});

describe('cancelInvoice', () => {
  it('takes a paid income invoice back out of the bank', async () => {
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('b'), balance: 0 })
      .returning();
    const [inv] = await h.db
      .insert(invoices)
      .values({ type: 'service', status: 'draft', totalPrice: 500_000, bankId: bank!.id })
      .returning();
    await accountant.invoices.settleInvoice({ id: inv!.id });
    const after = await h.db.select().from(banks).where(eq(banks.id, bank!.id)).get();
    expect(after!.balance).toBe(500_000);

    await accountant.invoices.cancelInvoice({ id: inv!.id });
    const back = await h.db.select().from(banks).where(eq(banks.id, bank!.id)).get();
    expect(back!.balance).toBe(0);
    // A second cancel must not move money again
    await accountant.invoices.cancelInvoice({ id: inv!.id });
    expect((await h.db.select().from(banks).where(eq(banks.id, bank!.id)).get())!.balance).toBe(0);
  });
});

describe('deleting rows that are in use', () => {
  it('bank with an invoice gives a clear message and stays', async () => {
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('b'), balance: 0 })
      .returning();
    await h.db.insert(invoices).values({ type: 'service', status: 'draft', bankId: bank!.id });
    await expect(admin.banks.deleteBank({ id: bank!.id })).rejects.toThrow(/قابل حذف نیست/);
    expect(await h.db.select().from(banks).where(eq(banks.id, bank!.id)).get()).toBeTruthy();
  });
});

describe('currency main flag', () => {
  it('an unknown id leaves the current main currency alone', async () => {
    const before = await h.db
      .select()
      .from(currencies)
      .where(eq(currencies.isMainCurrency, true))
      .all();
    const { default: api } = await import('./currencies');
    const { createRouterClient } = await import('@orpc/server');
    const client = createRouterClient(
      { currencies: api },
      { context: { reqHeaders: new Headers({ Authorization: 'Bearer tok-admin' }) } },
    );
    await expect(
      client.currencies.createOrUpdateCurrency({
        id: 999_999,
        currencyId: 'USD',
        price: 1,
        isMainCurrency: true,
      }),
    ).rejects.toThrow();
    const after = await h.db
      .select()
      .from(currencies)
      .where(eq(currencies.isMainCurrency, true))
      .all();
    expect(after.length).toBe(before.length);
  });
});

describe('what a technician must keep', () => {
  it('reads customers and files a repair request for one', async () => {
    const [c] = await h.db
      .insert(customers)
      .values({ firstName: 'مشتری', lastName: unique('t'), phone: unique('09') })
      .returning();
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('b'), balance: 0 })
      .returning();
    expect(
      (await technician.customers.getCustomers({ page: 1, pageSize: 5 } as never)).success,
    ).toBe(true);
    const made = await technician.repairRequests.createOrUpdate({
      type: 'service',
      customerId: c!.id,
      bankId: bank!.id,
      serviceItems: [{ name: 'نصب', price: 1000 }],
    });
    expect(made.request.customerId).toBe(c!.id);
  });

  it('cannot see usage analytics of other users', async () => {
    await expect(technician.parts.getUsageAnalytics({} as never)).rejects.toThrow();
    expect((await admin.parts.getUsageAnalytics({} as never)).success).toBe(true);
  });
});

describe('repair request review', () => {
  it('reject after accept leaves the request accepted', async () => {
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('b'), balance: 0 })
      .returning();
    const made = await technician.repairRequests.createOrUpdate({
      type: 'service',
      bankId: bank!.id,
      serviceItems: [{ name: 'نصب', price: 1000 }],
    });
    const id = made.request.id;
    await accountant.repairRequests.accept({ id });
    await expect(accountant.repairRequests.reject({ id })).rejects.toThrow(/بررسی شده/);
    const row = await h.db.select().from(repairRequests).where(eq(repairRequests.id, id)).get();
    expect(row!.status).toBe('accepted');
  });
});

describe('settling a purchase', () => {
  it('records who paid', async () => {
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('b'), balance: 1_000_000 })
      .returning();
    const [buy] = await h.db
      .insert(invoices)
      .values({ type: 'buy', status: 'posted', totalPrice: 100_000, bankId: bank!.id })
      .returning();
    await accountant.invoices.settleInvoice({ id: buy!.id });
    const pay = await h.db
      .select()
      .from(supplierPayments)
      .where(eq(supplierPayments.invoiceId, buy!.id))
      .get();
    expect(pay!.createdByUserId).toBe(h.people.accountant.id);
  });
});
