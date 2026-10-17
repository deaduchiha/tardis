/** Read a SQLite backup, migrate a disposable copy, and compare financial invariants. */
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/libsql/node';
import { migrate } from 'drizzle-orm/libsql/migrator';

const backup = process.argv[2];
if (!backup)
  throw new Error('Usage: bun scripts/verify-supplier-bill-migration.ts /path/to/backup.db');
const dir = fs.mkdtempSync(join(tmpdir(), 'supplier-bill-migration-'));
const copy = join(dir, 'copy.db');
fs.copyFileSync(resolve(backup), copy);
const database = drizzle({ connection: { url: `file:${copy}` } });
try {
  const snapshot = async () => ({
    banks: (await database.$client.execute('SELECT id,balance FROM banks ORDER BY id')).rows.map(
      (r) => ({ id: r.id, balance: r.balance }),
    ),
    bills: (
      await database.$client.execute(
        "SELECT id,paidAmount,totalPrice-paidAmount AS remaining FROM invoices WHERE type='buy' ORDER BY id",
      )
    ).rows.map((r) => ({ id: r.id, paidAmount: r.paidAmount, remaining: r.remaining })),
    manualCosts: (
      await database.$client.execute(
        "SELECT id,costAmount FROM invoices WHERE type!='buy' ORDER BY id",
      )
    ).rows.map((r) => ({ id: r.id, costAmount: r.costAmount })),
  });
  const before = await snapshot();
  const diagnostic = await database.$client.execute(
    "SELECT type,status,count(*) AS count,coalesce(sum(paidAmount),0) AS amount FROM invoices WHERE (type='buy' AND status='draft' AND paidAmount>0) OR (type='repair' AND repairIsConsumable=1) GROUP BY type,status",
  );
  console.log(
    'Legacy diagnostic:',
    diagnostic.rows.map((r) => ({ ...r })),
  );
  await migrate(database, { migrationsFolder: resolve('src/server/db/migrations') });
  const after = await snapshot();
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw new Error('Migration changed a bank balance, bill remainder, or historical manual cost');
  const mismatch = await database.$client.execute(
    "SELECT i.id FROM invoices i WHERE i.type='buy' AND i.status='posted' AND i.paidAmount != coalesce((SELECT sum(CASE WHEN p.kind='refund' THEN -p.amount ELSE p.amount END) FROM supplier_payments p WHERE p.invoiceId=i.id AND p.status='active'),0)",
  );
  if (mismatch.rows.length) throw new Error('Payment cache mismatch after migration');
  console.log(
    `Verified ${before.banks.length} bank balances, ${before.bills.length} bills, and ${before.manualCosts.length} historical customer/expense costs. Source backup unchanged.`,
  );
} finally {
  database.$client.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
