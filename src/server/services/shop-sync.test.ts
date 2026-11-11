import { afterEach, describe, expect, it, jest } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import { appSettings, invoices, products, users } from '@/server/db/schema';
import { getApiHarness, TOKENS } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
// Imported after the harness so it sees the test database
const { buildSnapshot, isSafeSyncUrl, pushSnapshot, readShopSyncConfig, startShopSync } =
  await import('./shop-sync');
const shopSync = (await import('@/server/api/handlers/shop-sync')).default;
const as = (role: keyof typeof TOKENS) =>
  createRouterClient(
    { shopSync },
    { context: { reqHeaders: new Headers({ Authorization: `Bearer ${TOKENS[role]}` }) } },
  ).shopSync;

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

describe('link with the online dashboard', () => {
  const realFetch = globalThis.fetch;
  const calls: { url: string; init: RequestInit }[] = [];
  /** Fake tardis-games: answers /api/shop/link like the real endpoint. */
  const site = (linkStatus: number) => {
    calls.length = 0;
    globalThis.fetch = (async (url: URL | string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith('/api/shop/link')) {
        return linkStatus === 200
          ? Response.json({ token: 'k'.repeat(64), linkedAs: 'Owner' })
          : Response.json({ error: 'no' }, { status: linkStatus });
      }
      return Response.json({ ok: true });
    }) as typeof fetch;
  };
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('is for admins only', async () => {
    site(200);
    await expect(as('accountant').status()).rejects.toThrow();
    await expect(as('accountant').link({ phone: '0912', password: 'x' })).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it('refuses a non-admin or wrong login and stores nothing', async () => {
    site(403);
    await expect(as('admin').link({ phone: '09120000000', password: 'p' })).rejects.toThrow(
      'ادمین نیست',
    );
    site(401);
    await expect(as('admin').link({ phone: '09120000000', password: 'p' })).rejects.toThrow(
      'اشتباه',
    );
    expect(await readShopSyncConfig()).toBeNull();
    expect((await as('admin').status()).linked).toBe(false);
  });

  it('links with the issued token, pushes with it, and unlinks', async () => {
    site(200);
    await as('admin').link({ phone: '09120000000', password: 'secret-pass' });
    const linkCall = calls.find((c) => c.url.endsWith('/api/shop/link'))!;
    expect(linkCall.url).toBe('https://games.tardistech.ir/api/shop/link');
    expect(JSON.parse(linkCall.init.body as string)).toEqual({
      phone: '09120000000',
      password: 'secret-pass',
    });

    const status = await as('admin').status();
    expect(status).toMatchObject({ linked: true, linkedAs: 'Owner' });
    expect(JSON.stringify(status)).not.toContain('k'.repeat(64));
    // The password is never kept; only the issued token
    const config = await readShopSyncConfig();
    expect(config).toEqual({
      url: 'https://games.tardistech.ir/api/ingest/shop',
      token: 'k'.repeat(64),
    });
    expect(JSON.stringify(await h.db.select().from(appSettings))).not.toContain('secret-pass');

    await as('admin').unlink({});
    const unlinkCall = calls.find((c) => c.url.endsWith('/api/shop/unlink'))!;
    expect((unlinkCall.init.headers as Record<string, string>).authorization).toBe(
      `Bearer ${'k'.repeat(64)}`,
    );
    expect(await readShopSyncConfig()).toBeNull();
  });

  it('still unlinks locally when the site is offline', async () => {
    site(200);
    await as('admin').link({ phone: '09120000000', password: 'p' });
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await as('admin').unlink({})).toEqual({ revokedOnline: false });
    expect(await readShopSyncConfig()).toBeNull();
  });
});
