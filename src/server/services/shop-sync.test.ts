import { describe, expect, it, jest } from 'bun:test';
import { invoices, products, users } from '@/server/db/schema';
import { getApiHarness } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
// Imported after the harness so it sees the test database
const { buildSnapshot, isSafeSyncUrl, pushSnapshot, startShopSync } = await import('./shop-sync');

const NOW = Date.parse('2026-11-09T12:00:00Z');
const config = { url: 'https://games.example.com/api/ingest/shop', token: 't'.repeat(40) };

async function seed() {
  await h.db.insert(users).values({
    name: 'علی',
    username: 'ali-sync',
    password: 'SECRET-HASH',
    phoneNumber: '09120000000',
    role: 'accountant',
  });
  await h.db.insert(products).values({
    name: 'کابل-sync',
    category: 'accessory',
    qty: 7,
    boughtPrice: 111_111,
    price: 5000,
  });
  await h.db.insert(invoices).values({
    type: 'sell',
    status: 'paid',
    totalPrice: 90_000,
    paidAmount: 90_000,
    costAmount: 50_000,
    createdDate: new Date(NOW - 2 * 24 * 60 * 60 * 1000),
  });
}

describe('buildSnapshot', () => {
  it('has users, product quantities and analytics, and leaks no secrets', async () => {
    await seed();
    const snap = await buildSnapshot(NOW);
    const json = JSON.stringify(snap);

    expect(snap.version).toBe(1);
    expect(snap.generatedAt).toBe(NOW);
    expect(snap.users.find((u) => u.username === 'ali-sync')).toEqual({
      id: expect.any(Number),
      name: 'علی',
      username: 'ali-sync',
      role: 'accountant',
    });
    expect(snap.products.find((p) => p.name === 'کابل-sync')).toMatchObject({
      qty: 7,
      price: 5000,
    });

    // Secrets, contact data and purchase costs are not part of the payload
    expect(json).not.toContain('SECRET-HASH');
    expect(json).not.toContain('09120000000');
    expect(json).not.toContain('111111');

    expect(Object.keys(snap.analytics.ranges)).toEqual(['7', '30', '90']);
    const week = snap.analytics.ranges['7'] as { summary: Record<string, number> };
    expect(week.summary.totalRevenue).toBeGreaterThanOrEqual(90_000);
    expect(snap.analytics.inventory.total).toBeGreaterThan(0);
  });

  it('keeps old invoices out of the 7 day window', async () => {
    await h.db.insert(invoices).values({
      type: 'sell',
      status: 'paid',
      totalPrice: 7_000_000,
      paidAmount: 7_000_000,
      costAmount: 1,
      createdDate: new Date(NOW - 60 * 24 * 60 * 60 * 1000),
    });
    const snap = await buildSnapshot(NOW);
    const ranges = snap.analytics.ranges as Record<string, { summary: Record<string, number> }>;
    expect(ranges['7']!.summary.totalRevenue).toBeLessThan(7_000_000);
    expect(ranges['90']!.summary.totalRevenue).toBeGreaterThanOrEqual(7_000_000);
  });
});

describe('pushSnapshot', () => {
  it('posts the snapshot with the bearer token', async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    await pushSnapshot(config, fake, NOW);
    expect(seen!.url).toBe(config.url);
    expect(seen!.init.method).toBe('POST');
    expect((seen!.init.headers as Record<string, string>).authorization).toBe(
      `Bearer ${config.token}`,
    );
    expect(JSON.parse(seen!.init.body as string).generatedAt).toBe(NOW);
  });

  it('throws on a rejected push, and never sends the token over plain http', async () => {
    const reject = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch;
    await expect(pushSnapshot(config, reject)).rejects.toThrow('HTTP 401');

    let called = false;
    const spy = (async () => ((called = true), new Response('{}'))) as unknown as typeof fetch;
    await expect(
      pushSnapshot({ ...config, url: 'http://games.example.com/x' }, spy),
    ).rejects.toThrow('https');
    expect(called).toBe(false);
  });

  it('accepts https and localhost only', () => {
    expect(isSafeSyncUrl('https://a.com/x')).toBe(true);
    expect(isSafeSyncUrl('http://localhost:3005/x')).toBe(true);
    expect(isSafeSyncUrl('http://a.com/x')).toBe(false);
    expect(isSafeSyncUrl('not a url')).toBe(false);
  });
});

describe('startShopSync', () => {
  it('stays quiet when unconfigured, survives failures and stops on request', async () => {
    jest.useFakeTimers();
    try {
      let pushes = 0;
      const failing = async () => {
        pushes++;
        throw new Error('offline');
      };

      const idle = startShopSync(() => null, failing);
      jest.advanceTimersByTime(60_000);
      expect(pushes).toBe(0);
      idle();

      const stop = startShopSync(() => config, failing);
      jest.advanceTimersByTime(31_000);
      await Promise.resolve();
      await Promise.resolve();
      expect(pushes).toBe(1);
      jest.advanceTimersByTime(15 * 60 * 1000);
      await Promise.resolve();
      await Promise.resolve();
      expect(pushes).toBe(2);
      stop();
      jest.advanceTimersByTime(60 * 60 * 1000);
      expect(pushes).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
