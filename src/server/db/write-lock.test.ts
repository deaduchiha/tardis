import { describe, expect, it } from 'bun:test';
import { sql } from 'drizzle-orm';
import { createTestDb } from '@/server/test-utils/test-db';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('write lock', () => {
  it('two overlapping transactions and a plain write all succeed, in order', async () => {
    const { db, cleanup } = await createTestDb();
    await db.run(sql`create table lock_t (n integer)`);
    const job = (n: number) =>
      db.transaction(async (tx) => {
        await tx.run(sql`insert into lock_t values (${n})`);
        await sleep(100);
      });

    const results = await Promise.allSettled([
      job(1),
      job(2),
      (async () => {
        await sleep(20);
        await db.run(sql`insert into lock_t values (3)`);
      })(),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
    const rows = await db.all<{ n: number }>(sql`select n from lock_t order by n`);
    expect(rows.map((r) => r.n)).toEqual([1, 2, 3]);
    cleanup();
  });

  it('a rolled back transaction frees the lock', async () => {
    const { db, cleanup } = await createTestDb();
    await db.run(sql`create table lock_r (n integer)`);
    await db
      .transaction(async (tx) => {
        await tx.run(sql`insert into lock_r values (1)`);
        throw new Error('boom');
      })
      .catch(() => {});
    await db.run(sql`insert into lock_r values (2)`);
    const rows = await db.all<{ n: number }>(sql`select n from lock_r`);
    expect(rows.map((r) => r.n)).toEqual([2]);
    cleanup();
  });
});
