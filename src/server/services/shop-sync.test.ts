import fixture from '../../../docs/shop-report-v2.example.json';
import { beforeEach, describe, expect, it } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import { appSettings, invoices, products } from '@/server/db/schema';
import { getApiHarness, TOKENS } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
const { buildSnapshot } = await import('./shop-report');
const { linkShop, runShopSync, setShopSyncSecrets, shopSyncStatus, unlinkShop } =
  await import('./shop-sync');
const shopSync = (await import('@/server/api/handlers/shop-sync')).default;

const { generation } = fixture;
const token = 'a'.repeat(64);
const now = fixture.generatedAt;

beforeEach(() => {
  setShopSyncSecrets({
    check() {},
    async write() {},
    async read() {
      return token;
    },
    async clear() {},
  });
});

describe('shop reports', () => {
  it('groups completed sales across the Tehran Saturday boundary and shares minimal inventory', async () => {
    await h.db.insert(invoices).values([
      { type: 'sell', status: 'paid', totalPrice: 90000, createdDate: new Date(now - 3600000) },
      { type: 'sell', status: 'posted', totalPrice: 40000, createdDate: new Date(now) },
      { type: 'sell', status: 'draft', totalPrice: 100000, createdDate: new Date(now) },
      { type: 'buy', status: 'posted', totalPrice: 500000, createdDate: new Date(now) },
    ]);
    await h.db
      .insert(products)
      .values({ name: 'Test cable', category: 'accessory', qty: 2, price: 800000 });
    const report = await buildSnapshot(now);
    expect(report.sales.daily).toHaveLength(100);
    expect(
      report.sales.daily
        .slice(-fixture.sales.daily.length)
        .map(({ date, total }) => ({ date, total })),
    ).toEqual(fixture.sales.daily);
    expect(report.sales.weekly.map(({ date, total }) => ({ date, total }))).toEqual(
      fixture.sales.weekly,
    );
    expect(report.sales.daily.slice(-2).map(({ invoiceCount }) => invoiceCount)).toEqual([1, 1]);
    expect(report.inventory.lowStock).toContainEqual({
      id: expect.any(Number),
      name: 'Test cable',
      qty: 2,
    });
    expect(JSON.stringify(report)).not.toContain('800000');
  });

  it('prevents LAN clients from forwarding website passwords', async () => {
    const remote = createRouterClient(
      { shopSync },
      {
        context: {
          reqHeaders: new Headers({
            Authorization: `Bearer ${TOKENS.admin}`,
            'x-tardis-remote': '192.168.1.8',
          }),
        },
      },
    );
    await expect(
      remote.shopSync.link({ phone: '09120000001', password: 'fake' }),
    ).rejects.toThrow();
  });

  it('preserves the website permission denial and leaves shop settings unchanged', async () => {
    const before = await h.db.select().from(appSettings);
    const denied = Object.assign(async () => new Response(null, { status: 403 }), {
      preconnect: fetch.preconnect,
    });
    await expect(linkShop('09120000001', 'test-password', denied)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: expect.stringContaining('حساب مدیر وب‌سایت'),
    });
    expect(await h.db.select().from(appSettings)).toEqual(before);
  });

  it('persists pending bytes after an interrupted upload and clears them after duplicate acknowledgement', async () => {
    const uploads: string[] = [];
    const fake = (async (url: URL, init: RequestInit) => {
      if (url.pathname.endsWith('/link')) return Response.json({ token, linkedAs: 'Owner' });
      if (url.pathname.endsWith('/unlink')) return Response.json({});
      if (init.method === 'GET') return Response.json({ generation, revision: 0 });
      uploads.push(String(init.body));
      if (uploads.length === 1) throw new Error('Connection dropped after commit');
      return Response.json({ stored: false, reason: 'duplicate', revision: 1 });
    }) as typeof fetch;
    await linkShop('09120000001', 'test-password', fake);
    for (let i = 0; i < 100 && (await shopSyncStatus()).issue !== 'retry'; i++) {
      await Bun.sleep(5);
    }
    expect((await shopSyncStatus()).pending).toBe(true);
    expect(JSON.stringify(await h.db.select().from(appSettings))).not.toContain(token);
    await runShopSync(fake, Date.now() + 60_000);
    expect(uploads).toHaveLength(2);
    expect(uploads[0]).toBe(uploads[1]);
    expect(await shopSyncStatus()).toMatchObject({
      pending: false,
      issue: null,
      successAt: expect.any(Number),
    });
    expect(await unlinkShop(fake)).toBe(true);
  });
  it('suppresses repeated uploads of rejected content until the report changes', async () => {
    const uploads: string[] = [];
    const fake = (async (url: URL, init: RequestInit) => {
      if (url.pathname.endsWith('/link')) return Response.json({ token, linkedAs: 'Owner' });
      if (url.pathname.endsWith('/unlink')) return Response.json({});
      if (init.method === 'GET') return Response.json({ generation, revision: 0 });
      uploads.push(String(init.body));
      if (uploads.length === 1) return new Response(null, { status: 422 });
      return Response.json({ stored: true, revision: JSON.parse(uploads.at(-1)!).revision });
    }) as typeof fetch;
    await linkShop('09120000001', 'test-password', fake);
    for (let i = 0; i < 100 && (await shopSyncStatus()).issue !== 'rejected'; i++) {
      await Bun.sleep(5);
    }
    const future = Date.now() + 16 * 60_000;
    await runShopSync(fake, future);
    expect(uploads).toHaveLength(1);
    await h.db
      .insert(products)
      .values({ name: 'New stock', category: 'new', qty: 10, price: 10000 });
    await runShopSync(fake, future + 16 * 60_000);
    expect(uploads).toHaveLength(2);
    expect(await shopSyncStatus()).toMatchObject({ issue: null, pending: false });
    expect(await unlinkShop(fake)).toBe(true);
  });
});
