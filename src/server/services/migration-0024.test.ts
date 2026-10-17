import { expect, it } from 'bun:test';
import { createTestDbAt } from '@/server/test-utils/test-db';

it('upgrades legacy bills without moving money or changing historical costs and remaining amounts', async () => {
  const { db, cleanup, migrateFully } = await createTestDbAt('0023_purchases');
  try {
    await db.$client.batch(
      [
        "INSERT INTO banks (id,name,balance,createdAt,updatedAt) VALUES (1,'A',12345,1,1)",
        "INSERT INTO invoices (id,type,status,totalPrice,paidAmount,bankId,costAmount,createdDate,createdAt,updatedAt) VALUES (1,'buy','paid',100,40,1,NULL,100,1,1),(2,'buy','draft',100,30,1,NULL,100,1,1),(3,'buy','canceled',100,50,1,NULL,100,1,1),(4,'buy','draft',100,0,1,NULL,100,1,1),(5,'repair','paid',100,100,1,33,100,1,1)",
        'UPDATE invoices SET repairIsConsumable=1 WHERE id=5',
        "INSERT INTO parts (id,name,createdAt,updatedAt) VALUES (1,'part',1,1)",
        'INSERT INTO part_items (id,partId,cost,sellPrice,quantity,totalPrice,sellTotalPrice,createdAt,updatedAt) VALUES (1,1,20,30,3,60,90,1,1)',
        'INSERT INTO invoice_part_usages (invoiceId,partItemId,quantity,unitPrice,totalPrice,createdAt,updatedAt) VALUES (5,1,1,30,30,1,1)',
      ],
      'write',
    );
    const before = await db.$client.execute(
      'SELECT id,paidAmount,totalPrice-paidAmount AS remaining,costAmount FROM invoices ORDER BY id',
    );
    await migrateFully();
    const after = await db.$client.execute(
      'SELECT id,paidAmount,totalPrice-paidAmount AS remaining,costAmount FROM invoices ORDER BY id',
    );
    expect([...after.rows]).toEqual([...before.rows]);
    expect((await db.$client.execute('SELECT balance FROM banks')).rows[0]!.balance).toBe(12345);
    const payments = (
      await db.$client.execute(
        'SELECT invoiceId,amount,bankId,isLegacy,paidAt FROM supplier_payments ORDER BY invoiceId',
      )
    ).rows;
    expect(payments).toHaveLength(2);
    expect(payments[0]).toMatchObject({
      invoiceId: 1,
      amount: 40,
      bankId: 1,
      isLegacy: 1,
      paidAt: 100,
    });
    expect(payments[1]).toMatchObject({ invoiceId: 2, amount: 30, bankId: null, isLegacy: 1 });
    expect(
      (await db.$client.execute('SELECT id,status,costSource FROM invoices ORDER BY id')).rows.map(
        (r) => ({ id: r.id, status: r.status, costSource: r.costSource }),
      ),
    ).toEqual([
      { id: 1, status: 'posted', costSource: 'manual' },
      { id: 2, status: 'posted', costSource: 'manual' },
      { id: 3, status: 'canceled', costSource: 'manual' },
      { id: 4, status: 'posted', costSource: 'manual' },
      { id: 5, status: 'paid', costSource: 'manual' },
    ]);
    expect(
      (await db.$client.execute('SELECT unitCost FROM invoice_part_usages')).rows[0]!.unitCost,
    ).toBe(20);
    expect(
      (
        await db.$client.execute(
          "SELECT value FROM app_settings WHERE key='cost_snapshot_backfilled_at'",
        )
      ).rows,
    ).toHaveLength(1);
  } finally {
    cleanup();
  }
});
