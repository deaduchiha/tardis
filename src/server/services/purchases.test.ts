import type { AppDb, PurchaseInput } from './purchases';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  banks,
  customers,
  invoiceItems,
  invoices,
  productItems,
  products,
} from '@/server/db/schema';
import { createTestDb } from '@/server/test-utils/test-db';
import {
  cancelPurchase,
  getPurchase,
  lastPurchaseForSupplier,
  listPurchases,
  payPurchase,
  productCostInfo,
  purchaseInputSchema,
  purchaseSummary,
  savePurchase as savePurchaseCommand,
  voidPayment,
} from './purchases';

let db: AppDb;
let cleanup: () => void;
let bankId: number;
let bank2Id: number;
let supplierId: number;
let cableId: number; // simple product
let phoneId: number; // serial product

beforeEach(async () => {
  ({ db, cleanup } = await createTestDb());
  bankId = (await db.insert(banks).values({ name: 'ملت', balance: 10_000_000 }).returning())[0]!.id;
  bank2Id = (await db.insert(banks).values({ name: 'صادرات', balance: 5_000_000 }).returning())[0]!
    .id;
  supplierId = (
    await db
      .insert(customers)
      .values({ firstName: 'پخش', lastName: 'البرز', isSupplier: true })
      .returning()
  )[0]!.id;
  cableId = (
    await db
      .insert(products)
      .values({
        name: 'کابل',
        category: 'accessory',
        qty: 10,
        boughtPrice: 100_000,
        price: 150_000,
      })
      .returning()
  )[0]!.id;
  phoneId = (
    await db
      .insert(products)
      .values({
        name: 'گوشی',
        category: 'new',
        hasSubProducts: true,
        qty: 0,
        boughtPrice: 0,
        price: 9_000_000,
      })
      .returning()
  )[0]!.id;
});

afterEach(() => cleanup());

const product = async (id: number) =>
  (await db.select().from(products).where(eq(products.id, id)).get())!;
const bankBalance = async (id = bankId) =>
  (await db.select().from(banks).where(eq(banks.id, id)).get())!.balance;
const units = (id = phoneId) =>
  db.select().from(productItems).where(eq(productItems.productId, id));

function buy(overrides: Partial<PurchaseInput> & { paidAmount?: number } = {}): PurchaseInput {
  const { paidAmount, ...fields } = overrides;
  return {
    supplierId,
    bankId,
    lines: [{ productId: cableId, qty: 10, unitCost: 120_000 }],
    ...fields,
    ...(paidAmount
      ? { initialPayment: { amount: paidAmount, bankId, clientRequestId: crypto.randomUUID() } }
      : {}),
  };
}

async function savePurchase(database: AppDb, input: PurchaseInput) {
  const current = input.id ? await getPurchase(database, Number(input.id)) : null;
  return savePurchaseCommand(database, { ...input, expectedRevision: current?.revision });
}

async function expectError(promise: Promise<unknown>, text: string) {
  const err = await promise.then(
    () => null,
    (e: Error) => e,
  );
  expect(err).not.toBeNull();
  expect(err!.message).toContain(text);
}

describe('savePurchase — create', () => {
  it('adds stock, updates weighted cost and last price, moves no money when unpaid', async () => {
    const { id, totals } = await savePurchase(db, buy());
    const p = await product(cableId);
    expect(p.qty).toBe(20);
    expect(p.boughtPrice).toBe(110_000); // (10×100k + 10×120k) / 20
    expect(p.lastBoughtPrice).toBe(120_000);
    expect(p.lastBoughtAt).toBeInstanceOf(Date);
    expect(totals).toMatchObject({ total: 1_200_000, remaining: 1_200_000, status: 'posted' });
    expect(await bankBalance()).toBe(10_000_000);

    const saved = await getPurchase(db, id);
    expect(saved.supplier?.name).toBe('پخش البرز');
    expect(saved.lines).toHaveLength(1);
    expect(saved.lines[0]).toMatchObject({
      productName: 'کابل',
      qty: 10,
      unitCost: 120_000,
      total: 1_200_000,
    });
  });

  it('takes the paid amount from the bank and applies discount', async () => {
    const { totals } = await savePurchase(db, buy({ discount: 200_000, paidAmount: 600_000 }));
    expect(totals).toMatchObject({
      subtotal: 1_200_000,
      total: 1_000_000,
      paid: 600_000,
      remaining: 400_000,
      status: 'posted',
    });
    expect(await bankBalance()).toBe(9_400_000);
  });

  it('updates the sell price when given', async () => {
    await savePurchase(
      db,
      buy({ lines: [{ productId: cableId, qty: 1, unitCost: 130_000, newSellPrice: 199_000 }] }),
    );
    expect((await product(cableId)).price).toBe(199_000);
  });

  it('creates one unit per serial with cost and sell price', async () => {
    const { id } = await savePurchase(
      db,
      buy({
        lines: [
          {
            productId: phoneId,
            qty: 3,
            unitCost: 8_000_000,
            newSellPrice: 9_500_000,
            serials: ['A1', 'A2', 'A3'],
          },
        ],
      }),
    );
    const rows = await units();
    expect(rows.map((u) => u.serialNumber).sort()).toEqual(['A1', 'A2', 'A3']);
    expect(
      rows.every(
        (u) => u.boughtPrice === 8_000_000 && u.price === 9_500_000 && u.status === 'in_stock',
      ),
    ).toBe(true);
    expect(await product(phoneId)).toMatchObject({
      qty: 3,
      boughtPrice: 8_000_000,
      price: 9_500_000,
    });
    const saved = await getPurchase(db, id);
    expect(saved.lines[0]!.units).toHaveLength(3);
  });

  it('creates units without serials when none are given', async () => {
    await savePurchase(db, buy({ lines: [{ productId: phoneId, qty: 2, unitCost: 8_000_000 }] }));
    const rows = await units();
    expect(rows).toHaveLength(2);
    expect(rows.every((u) => u.serialNumber === null)).toBe(true);
  });

  it('handles two lines of the same product independently', async () => {
    const { id } = await savePurchase(
      db,
      buy({
        lines: [
          { productId: phoneId, qty: 1, unitCost: 7_000_000, serials: ['X1'] },
          { productId: phoneId, qty: 2, unitCost: 8_000_000, serials: ['X2', 'X3'] },
        ],
      }),
    );
    const rows = await units();
    const cost = Object.fromEntries(rows.map((u) => [u.serialNumber, u.boughtPrice]));
    expect(cost).toEqual({ X1: 7_000_000, X2: 8_000_000, X3: 8_000_000 });
    expect((await product(phoneId)).boughtPrice).toBe(7_666_667);
    const saved = await getPurchase(db, id);
    expect(saved.lines.map((l) => l.units.length)).toEqual([1, 2]);
  });
});

describe('savePurchase — validation', () => {
  it('rejects overpayment and excessive discount', async () => {
    await expectError(savePurchase(db, buy({ paidAmount: 1_200_001 })), 'مبلغ پرداختی');
    await expectError(savePurchase(db, buy({ discount: 1_200_001 })), 'تخفیف');
  });

  it('rejects serial count mismatch, serials on simple products and duplicates', async () => {
    await expectError(
      savePurchase(
        db,
        buy({ lines: [{ productId: phoneId, qty: 2, unitCost: 1, serials: ['A'] }] }),
      ),
      'تعداد سریال',
    );
    await expectError(
      savePurchase(
        db,
        buy({ lines: [{ productId: cableId, qty: 1, unitCost: 1, serials: ['A'] }] }),
      ),
      'سریالی نیست',
    );
    await expectError(
      savePurchase(
        db,
        buy({ lines: [{ productId: phoneId, qty: 2, unitCost: 1, serials: ['A', 'a'] }] }),
      ),
      'سریال تکراری',
    );
  });

  it('rejects a serial already in stock', async () => {
    await savePurchase(
      db,
      buy({ lines: [{ productId: phoneId, qty: 1, unitCost: 1, serials: ['DUP'] }] }),
    );
    await expectError(
      savePurchase(
        db,
        buy({ lines: [{ productId: phoneId, qty: 1, unitCost: 1, serials: ['dup'] }] }),
      ),
      'قبلاً ثبت',
    );
  });

  it('rejects unknown bank, supplier and product, and empty lines', async () => {
    await expectError(savePurchase(db, buy({ bankId: 999 })), 'حساب بانکی');
    await expectError(savePurchase(db, buy({ supplierId: 999 })), 'تأمین‌کننده');
    await expectError(
      savePurchase(db, buy({ lines: [{ productId: 999, qty: 1, unitCost: 1 }] })),
      'کالا پیدا نشد',
    );
    await expectError(savePurchase(db, buy({ lines: [] })), 'حداقل یک ردیف');
  });

  it('rolls back everything when a save fails midway', async () => {
    const { id } = await savePurchase(
      db,
      buy({
        paidAmount: 300_000,
        lines: [
          { productId: cableId, qty: 5, unitCost: 120_000 },
          { productId: phoneId, qty: 1, unitCost: 8_000_000, serials: ['R1'] },
        ],
      }),
    );
    // R1 gets sold, so reversing the 2nd line fails after the bank and the 1st line were already reverted
    await db
      .update(productItems)
      .set({ status: 'sold' })
      .where(eq(productItems.serialNumber, 'R1'));
    const before = {
      cable: await product(cableId),
      bank: await bankBalance(),
      items: await db.select().from(invoiceItems),
    };

    await expectError(
      savePurchase(db, buy({ id, lines: [{ productId: cableId, qty: 1, unitCost: 400_000 }] })),
      'فروخته',
    );

    expect(await product(cableId)).toEqual(before.cable);
    expect(await bankBalance()).toBe(before.bank);
    expect(await db.select().from(invoiceItems)).toEqual(before.items);
  });
});

describe('savePurchase — edit', () => {
  it('applies only the delta to stock and recomputes cost', async () => {
    const { id } = await savePurchase(db, buy());
    await savePurchase(db, buy({ id, lines: [{ productId: cableId, qty: 5, unitCost: 120_000 }] }));
    const p = await product(cableId);
    expect(p.qty).toBe(15);
    expect(p.boughtPrice).toBe(106_667); // (10×100k + 5×120k) / 15
  });

  it('moves stock between products when a line changes product', async () => {
    const { id } = await savePurchase(db, buy());
    await savePurchase(
      db,
      buy({ id, lines: [{ productId: phoneId, qty: 1, unitCost: 8_000_000, serials: ['Z1'] }] }),
    );
    expect(await product(cableId)).toMatchObject({
      qty: 10,
      boughtPrice: 100_000,
      lastBoughtPrice: null,
    });
    expect((await product(phoneId)).qty).toBe(1);
  });

  it('re-saving the same serials does not duplicate units or hit the unique constraint', async () => {
    const lines = [{ productId: phoneId, qty: 2, unitCost: 8_000_000, serials: ['S1', 'S2'] }];
    const { id } = await savePurchase(db, buy({ lines }));
    await savePurchase(db, buy({ id, lines: [{ ...lines[0]!, unitCost: 7_500_000 }] }));
    const rows = await units();
    expect(rows).toHaveLength(2);
    expect(rows.every((u) => u.boughtPrice === 7_500_000)).toBe(true);
    expect(await product(phoneId)).toMatchObject({ qty: 2, boughtPrice: 7_500_000 });
  });

  it('editing a bill leaves existing payments and bank balances unchanged', async () => {
    const { id } = await savePurchase(db, buy({ paidAmount: 1_000_000 }));
    await savePurchase(db, buy({ id, bankId: bank2Id, description: 'edited' }));
    expect(await bankBalance()).toBe(9_000_000);
    expect(await bankBalance(bank2Id)).toBe(5_000_000);
    expect((await getPurchase(db, id)).paidAmount).toBe(1_000_000);
  });

  it('header-only edit keeps units intact even after one was sold', async () => {
    const { id } = await savePurchase(
      db,
      buy({ lines: [{ productId: phoneId, qty: 2, unitCost: 8_000_000, serials: ['K1', 'K2'] }] }),
    );
    // Simulate a sale of K1: the unit moves to a sell line
    const [sell] = await db
      .insert(invoices)
      .values({ type: 'sell', status: 'paid', totalPrice: 1, paidAmount: 1, bankId })
      .returning();
    const [sellLine] = await db
      .insert(invoiceItems)
      .values({
        invoiceId: sell!.id,
        kind: 'sell',
        productId: phoneId,
        qty: 1,
        price: 1,
        totalPrice: 1,
      })
      .returning();
    await db
      .update(productItems)
      .set({ status: 'sold', invoiceItemId: sellLine!.id })
      .where(eq(productItems.serialNumber, 'K1'));
    await db.update(products).set({ qty: 1 }).where(eq(products.id, phoneId));

    const current = await getPurchase(db, id);
    await savePurchase(
      db,
      buy({
        id,
        description: 'یادداشت جدید',
        lines: current.lines.map((l) => ({
          productId: l.productId,
          qty: l.qty,
          unitCost: l.unitCost,
          serials: l.units.map((u) => u.serialNumber!),
        })),
      }),
    );
    expect((await getPurchase(db, id)).description).toBe('یادداشت جدید');
    expect((await units()).map((u) => u.serialNumber).sort()).toEqual(['K1', 'K2']);

    // …but changing the lines is refused
    await expectError(
      savePurchase(
        db,
        buy({ id, lines: [{ productId: phoneId, qty: 1, unitCost: 1, serials: ['K2'] }] }),
      ),
      'فروخته',
    );
  });

  it('refuses to edit a canceled purchase', async () => {
    const { id } = await savePurchase(db, buy());
    await cancelPurchase(db, id);
    await expectError(savePurchase(db, buy({ id })), 'لغوشده');
  });
});

describe('cancelPurchase', () => {
  it('restores stock, cost, bank and last price and deletes units', async () => {
    const { id } = await savePurchase(
      db,
      buy({
        paidAmount: 500_000,
        lines: [
          { productId: cableId, qty: 10, unitCost: 120_000 },
          { productId: phoneId, qty: 2, unitCost: 8_000_000, serials: ['C1', 'C2'] },
        ],
      }),
    );
    await expectError(cancelPurchase(db, id), 'پرداخت');
    const payment = (await getPurchase(db, id)).payments[0]!.payment;
    await voidPayment(db, payment.id);
    await cancelPurchase(db, id);
    expect(await product(cableId)).toMatchObject({
      qty: 10,
      boughtPrice: 100_000,
      lastBoughtPrice: null,
    });
    expect((await product(phoneId)).qty).toBe(0);
    expect(await units()).toHaveLength(0);
    expect(await bankBalance()).toBe(10_000_000);
    expect((await getPurchase(db, id)).status).toBe('canceled');
    await expectError(cancelPurchase(db, id), 'قبلاً لغو');
  });

  it('refuses when the bought stock was already sold', async () => {
    const { id } = await savePurchase(
      db,
      buy({ lines: [{ productId: cableId, qty: 10, unitCost: 120_000 }] }),
    );
    await db.update(products).set({ qty: 5 }).where(eq(products.id, cableId)); // 15 sold
    await expectError(cancelPurchase(db, id), 'موجودی');
    expect((await getPurchase(db, id)).status).toBe('posted');
  });
});

describe('payPurchase', () => {
  it('supports partial then full payment', async () => {
    const { id } = await savePurchase(db, buy());
    const first = await payPurchase(db, { id, amount: 200_000, bankId: bank2Id });
    expect(first.remaining).toBe(1_000_000);
    expect(await bankBalance(bank2Id)).toBe(4_800_000);
    const second = await payPurchase(db, { id, bankId: bank2Id });
    expect(second.remaining).toBe(0);
    expect(await bankBalance(bank2Id)).toBe(3_800_000);
    expect(await getPurchase(db, id)).toMatchObject({
      paidAmount: 1_200_000,
      remaining: 0,
      status: 'posted',
    });
  });

  it('validates amount, bank and state', async () => {
    const { id } = await savePurchase(db, buy({ paidAmount: 100 }));
    await expectError(payPurchase(db, { id, amount: 2_000_000 }), 'بیشتر از مانده');
    await payPurchase(db, { id, amount: 1, bankId: bank2Id });
    await payPurchase(db, { id });
    await expectError(payPurchase(db, { id }), 'مبلغ');
  });
});

describe('queries', () => {
  it('lists with filters, search, totals and pagination', async () => {
    const other = (
      await db
        .insert(customers)
        .values({ firstName: 'تکنو', lastName: 'پارس', isSupplier: true })
        .returning()
    )[0]!.id;
    const a = await savePurchase(db, buy({ paidAmount: 1_200_000 }));
    const b = await savePurchase(
      db,
      buy({ supplierId: other, lines: [{ productId: phoneId, qty: 1, unitCost: 8_000_000 }] }),
    );
    const c = await savePurchase(db, buy({ description: 'سفارش فوری' }));
    await cancelPurchase(db, c.id);

    const all = await listPurchases(db, {});
    expect(all.pagination.total).toBe(3);
    expect(all.totals).toEqual({ amount: 9_200_000, remaining: 8_000_000 });

    expect((await listPurchases(db, { status: 'unpaid' })).items.map((i) => i.id)).toEqual([b.id]);
    expect((await listPurchases(db, { status: 'paid' })).items.map((i) => i.id)).toEqual([a.id]);
    expect((await listPurchases(db, { status: 'canceled' })).items.map((i) => i.id)).toEqual([
      c.id,
    ]);
    expect((await listPurchases(db, { supplierId: other })).items.map((i) => i.id)).toEqual([b.id]);
    expect((await listPurchases(db, { search: 'گوشی' })).items.map((i) => i.id)).toEqual([b.id]);
    expect((await listPurchases(db, { search: 'پارس' })).items.map((i) => i.id)).toEqual([b.id]);
    expect((await listPurchases(db, { search: 'فوری' })).items.map((i) => i.id)).toEqual([c.id]);
    expect((await listPurchases(db, { search: `#${a.id}` })).items.map((i) => i.id)).toContain(
      a.id,
    );

    const page2 = await listPurchases(db, { page: 2, pageSize: 2 });
    expect(page2.items).toHaveLength(1);
    expect(page2.pagination.totalPages).toBe(2);

    const row = all.items.find((i) => i.id === b.id)!;
    expect(row).toMatchObject({
      supplier: { id: other, name: 'تکنو پارس' },
      itemsSummary: 'گوشی',
      lineCount: 1,
      totalQty: 1,
      remaining: 8_000_000,
    });
    expect(
      (await listPurchases(db, { sort: { field: 'totalPrice', direction: 'asc' } })).items[0]!
        .totalPrice,
    ).toBe(1_200_000);
  });

  it('finds the last purchase of a supplier', async () => {
    await savePurchase(db, buy({ createdDate: new Date('2026-01-01') }));
    const latest = await savePurchase(
      db,
      buy({
        createdDate: new Date('2026-03-01'),
        lines: [{ productId: cableId, qty: 3, unitCost: 90_000 }],
      }),
    );
    expect((await lastPurchaseForSupplier(db, supplierId))?.id).toBe(latest.id);
    expect(await lastPurchaseForSupplier(db, 999)).toBeNull();
  });

  it('returns cost hints for products', async () => {
    await savePurchase(db, buy());
    const [info] = await productCostInfo(db, [cableId]);
    expect(info).toMatchObject({
      onHand: 20,
      avgCost: 110_000,
      lastBoughtPrice: 120_000,
      sellPrice: 150_000,
    });
  });

  it('summarizes purchases and stock value at cost vs sell price', async () => {
    await savePurchase(db, buy({ paidAmount: 200_000, createdDate: new Date(2026, 1, 10, 12) }));
    await savePurchase(
      db,
      buy({
        createdDate: new Date(2026, 2, 5, 12),
        lines: [{ productId: phoneId, qty: 2, unitCost: 8_000_000, serials: ['P1', 'P2'] }],
      }),
    );
    const canceled = await savePurchase(db, buy({ createdDate: new Date('2026-03-06') }));
    await cancelPurchase(db, canceled.id);

    const s = await purchaseSummary(db);
    expect(s).toMatchObject({ count: 2, amount: 17_200_000, paid: 200_000, payable: 17_000_000 });
    expect(s.topProducts[0]).toMatchObject({
      name: 'گوشی',
      qty: 2,
      amount: 16_000_000,
      avgUnitCost: 8_000_000,
    });
    expect(s.bySupplier[0]).toMatchObject({
      supplierId,
      count: 2,
      amount: 17_200_000,
      remaining: 17_000_000,
    });
    expect(s.byDay).toEqual([
      { day: '2026-02-10', amount: 1_200_000, count: 1 },
      { day: '2026-03-05', amount: 16_000_000, count: 1 },
    ]);
    // cable: 20 × 110k cost / 20 × 150k sell; phones: 2 × 8M cost / 2 × 9M sell
    expect(s.stockValue).toEqual({
      atCost: 2_200_000 + 16_000_000,
      atSell: 3_000_000 + 18_000_000,
    });

    const march = await purchaseSummary(db, {
      from: new Date('2026-03-01'),
      to: new Date('2026-03-31'),
    });
    expect(march.count).toBe(1);
  });

  it('saves an unbanked credit purchase with bankId: null without validation error', async () => {
    const p = await savePurchase(
      db,
      buy({
        bankId: null,
        lines: [{ productId: cableId, qty: 5, unitCost: 100_000 }],
      }),
    );
    expect(p.id).toBeGreaterThan(0);
    const loaded = await getPurchase(db, p.id);
    expect(loaded.bank).toBeNull();
    expect(loaded.paidAmount).toBe(0);
    expect(loaded.remaining).toBe(500_000);
  });

  it('validates purchaseInputSchema accepts null bankId', () => {
    const input = {
      supplierId,
      bankId: null,
      createdDate: new Date(),
      lines: [{ type: 'product' as const, productId: cableId, qty: 1, unitCost: 50_000 }],
    };
    const parsed = purchaseInputSchema.parse(input);
    expect(parsed.bankId).toBeNull();
    expect(parsed.lines).toHaveLength(1);
  });
});
