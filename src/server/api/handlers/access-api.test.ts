import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { banks, customers, invoices, products } from '@/server/db/schema';
import { getApiHarness } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
const { admin, accountant, technician } = h.clients;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

describe('role access', () => {
  it('technician cannot read invoices print data or customers', async () => {
    const [inv] = await h.db
      .insert(invoices)
      .values({ type: 'service', status: 'draft' })
      .returning();
    await expect(technician.invoices.getPrintPayload({ id: inv!.id })).rejects.toThrow();
    await expect(technician.customers.getCustomer({ id: 1 })).rejects.toThrow();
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
