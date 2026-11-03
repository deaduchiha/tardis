import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { invoiceItems, invoices, partItems, parts } from '@/server/db/schema';
import { getApiHarness } from '@/server/test-utils/api-harness';
import { deductPartItems, restorePartItems } from './part-stock';

const h = await getApiHarness();
const { admin, technician } = h.clients;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

async function newLot(quantity: number, extra: Partial<typeof partItems.$inferInsert> = {}) {
  const [part] = await h.db
    .insert(parts)
    .values({ name: unique('part') })
    .returning();
  const [lot] = await h.db
    .insert(partItems)
    .values({
      partId: part!.id,
      cost: 10,
      sellPrice: 25,
      quantity,
      totalPrice: 10 * quantity,
      sellTotalPrice: 25 * quantity,
      ...extra,
    })
    .returning();
  return lot!;
}
const lotOf = async (id: number) =>
  (await h.db.select().from(partItems).where(eq(partItems.id, id)).get())!;

describe('part stock', () => {
  it('refuses to take more than is in stock and changes nothing', async () => {
    const lot = await newLot(2);
    await expect(
      h.db.transaction((tx) => deductPartItems(tx, [{ partItemId: lot.id, quantity: 3 }])),
    ).rejects.toThrow(/موجودی کافی/);
    expect((await lotOf(lot.id)).quantity).toBe(2);
  });

  it('deduct then restore returns to the start, with totals following the quantity', async () => {
    const lot = await newLot(5);
    await h.db.transaction((tx) => deductPartItems(tx, [{ partItemId: lot.id, quantity: 2 }]));
    const after = await lotOf(lot.id);
    expect(after.quantity).toBe(3);
    expect(after.totalPrice).toBe(30);
    expect(after.sellTotalPrice).toBe(75);

    await h.db.transaction((tx) => restorePartItems(tx, [{ partItemId: lot.id, quantity: 2 }]));
    const back = await lotOf(lot.id);
    expect(back.quantity).toBe(5);
    expect(back.totalPrice).toBe(50);
  });

  it('the same lot listed twice is checked against the total, not each line', async () => {
    const lot = await newLot(3);
    await expect(
      h.db.transaction((tx) =>
        deductPartItems(tx, [
          { partItemId: lot.id, quantity: 2 },
          { partItemId: lot.id, quantity: 2 },
        ]),
      ),
    ).rejects.toThrow(/موجودی کافی/);
    expect((await lotOf(lot.id)).quantity).toBe(3);
  });
});

describe('lots bought from a supplier', () => {
  async function purchasedLot() {
    const [bill] = await h.db
      .insert(invoices)
      .values({ type: 'buy', status: 'posted' })
      .returning();
    const [line] = await h.db
      .insert(invoiceItems)
      .values({ invoiceId: bill!.id, kind: 'buy_part', qty: 4, price: 10, totalPrice: 40 })
      .returning();
    return newLot(4, { sourceInvoiceItemId: line!.id });
  }

  it('cost, quantity and delete are locked; the sell price can still change', async () => {
    const lot = await purchasedLot();
    const base = {
      id: lot.id,
      partId: lot.partId,
      serial: null,
      cost: 10,
      sellPrice: 25,
      quantity: 4,
    };

    await expect(admin.parts.createOrUpdatePartItem({ ...base, cost: 99 })).rejects.toThrow(/خرید/);
    await expect(admin.parts.createOrUpdatePartItem({ ...base, quantity: 9 })).rejects.toThrow();
    await expect(admin.parts.deletePartItem({ id: lot.id })).rejects.toThrow(/لغو/);
    await expect(admin.parts.deletePart({ id: lot.partId })).rejects.toThrow(/تأمین‌کننده/);

    await admin.parts.createOrUpdatePartItem({ ...base, sellPrice: 40 });
    const updated = await lotOf(lot.id);
    expect(updated.sellPrice).toBe(40);
    expect(updated.cost).toBe(10);
    expect(updated.quantity).toBe(4);
  });

  it('a technician may edit their own hand-entered lots', async () => {
    const lot = await newLot(2);
    const res = await technician.parts.createOrUpdatePartItem({
      id: lot.id,
      partId: lot.partId,
      serial: null,
      cost: 12,
      sellPrice: 30,
      quantity: 2,
    });
    expect(res.item!.cost).toBe(12);
  });
});
