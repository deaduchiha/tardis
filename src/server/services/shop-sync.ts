import process from 'node:process';
import { asc, eq } from 'drizzle-orm';
import { computeInventoryValue, computeSummary } from '@/server/api/handlers/analytics';
import { db } from '@/server/db';
import { appSettings, products, users } from '@/server/db/schema';
import { logError, logInfo } from '@/server/utils/logger';

/** Rolling windows (days) shown online. */
const RANGES = [7, 30, 90];
const DAY_MS = 24 * 60 * 60 * 1000;
const EVERY_MS = 15 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 30 * 1000;
const DEFAULT_SITE = 'https://games.tardistech.ir';

export interface ShopSyncConfig {
  /** Full ingest URL, e.g. https://games.example.com/api/ingest/shop */
  url: string;
  token: string;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const numbers = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, num(v)]));

/**
 * Read-only copy of what the owner wants to see online. Whitelisted fields only: no passwords,
 * phone numbers, customer names or costs per product ever leave the shop PC.
 */
export async function buildSnapshot(now = Date.now()) {
  const [userRows, productRows, inventory] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, username: users.username, role: users.role })
      .from(users)
      .orderBy(asc(users.id)),
    db
      .select({
        id: products.id,
        name: products.name,
        category: products.category,
        qty: products.qty,
        price: products.price,
      })
      .from(products)
      .orderBy(asc(products.name))
      .limit(20000),
    computeInventoryValue({}),
  ]);

  const ranges: Record<string, unknown> = {};
  for (const days of RANGES) {
    const r = await computeSummary({
      fromDate: new Date(now - days * DAY_MS),
      toDate: new Date(now),
    });
    ranges[String(days)] = {
      summary: numbers(r.summary),
      byType: r.byType.map((g) => ({ ...numbers(g), type: g.type })),
      byDay: r.byDay.map((g) => ({ ...numbers(g), date: g.date })),
    };
  }

  return {
    version: 1 as const,
    generatedAt: now,
    users: userRows,
    products: productRows,
    analytics: {
      ranges,
      inventory: {
        total: num(inventory.total),
        totalCost: num(inventory.totalCost),
        byCategory: numbers(inventory.byCategory),
        lowStock: inventory.lowStock.slice(0, 50),
      },
    },
  };
}

/** The token travels in a header, so it may only go over HTTPS (or to this PC itself). */
export function isSafeSyncUrl(raw: string) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === 'localhost');
  } catch {
    return false;
  }
}

export async function pushSnapshot(
  config: ShopSyncConfig,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
) {
  if (!isSafeSyncUrl(config.url)) throw new Error('Sync URL must be https');
  const res = await fetchImpl(config.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${config.token}` },
    body: JSON.stringify(await buildSnapshot(now)),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Sync rejected: HTTP ${res.status}`);
}

export interface ShopLink {
  /** tardis-games origin the shop is linked to */
  site: string;
  token: string;
  linkedAs: string;
  linkedAt: number;
}

const LINK_KEY = 'shopSync';
/** Dev override, e.g. http://localhost:3000 for a local tardis-games. */
export const syncSite = () => process.env.TARDIS_SYNC_SITE?.trim() || DEFAULT_SITE;

export async function readShopLink(): Promise<ShopLink | null> {
  const row = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, LINK_KEY))
    .get();
  try {
    const link = row && (JSON.parse(row.value) as ShopLink);
    return link && typeof link.token === 'string' && typeof link.site === 'string' ? link : null;
  } catch {
    return null;
  }
}

export async function readShopSyncConfig(): Promise<ShopSyncConfig | null> {
  const link = await readShopLink();
  return link && { url: new URL('/api/ingest/shop', link.site).toString(), token: link.token };
}

/** Thrown with a message the admin can read (Persian UI). */
export class ShopLinkError extends Error {}

/**
 * Sign in to tardis-games with an admin account; the site answers with this shop's sync token.
 * The password is only forwarded, never stored.
 */
export async function linkShop(
  phone: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ShopLink> {
  const site = syncSite();
  if (!isSafeSyncUrl(site)) throw new ShopLinkError('آدرس سایت باید https باشد');
  let res: Response;
  try {
    res = await fetchImpl(new URL('/api/shop/link', site), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone, password }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ShopLinkError('اتصال به سایت برقرار نشد. اینترنت را بررسی کنید.');
  }
  if (res.status === 403) throw new ShopLinkError('این حساب در سایت ادمین نیست');
  if (res.status === 429) throw new ShopLinkError('تلاش زیاد بود؛ چند دقیقه بعد دوباره امتحان کنید');
  if (res.status === 400 || res.status === 401) {
    throw new ShopLinkError('شماره موبایل یا رمز عبور اشتباه است');
  }
  if (!res.ok) throw new ShopLinkError(`سایت درخواست را نپذیرفت (HTTP ${res.status})`);
  const body = (await res.json()) as { token?: unknown; linkedAs?: unknown };
  if (typeof body.token !== 'string' || body.token.length < 32) {
    throw new ShopLinkError('پاسخ سایت نامعتبر بود');
  }
  const link: ShopLink = {
    site,
    token: body.token,
    linkedAs: typeof body.linkedAs === 'string' ? body.linkedAs : '',
    linkedAt: Date.now(),
  };
  const value = JSON.stringify(link);
  await db
    .insert(appSettings)
    .values({ key: LINK_KEY, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value } })
    .run();
  lastSync = null;
  void runShopSync();
  return link;
}

/** Forget the link here and revoke the token online. Returns false when the site could not be told. */
export async function unlinkShop(fetchImpl: typeof fetch = fetch) {
  const link = await readShopLink();
  await db.delete(appSettings).where(eq(appSettings.key, LINK_KEY)).run();
  lastSync = null;
  if (!link) return true;
  try {
    const res = await fetchImpl(new URL('/api/shop/unlink', link.site), {
      method: 'POST',
      headers: { authorization: `Bearer ${link.token}` },
      signal: AbortSignal.timeout(20_000),
    });
    // 401: already revoked or replaced online
    return res.ok || res.status === 401;
  } catch {
    return false;
  }
}

type ReadConfig = () => ShopSyncConfig | null | Promise<ShopSyncConfig | null>;

let busy = false;
let lastSync: { at: number; ok: boolean } | null = null;
export const lastShopSync = () => lastSync;

/** One push if linked. Never throws: the shop must work offline. */
export async function runShopSync(read: ReadConfig = readShopSyncConfig, push = pushSnapshot) {
  if (busy) return;
  busy = true;
  try {
    const config = await read();
    if (!config) return;
    try {
      await push(config);
      lastSync = { at: Date.now(), ok: true };
      logInfo('Shop sync ok');
    } catch (err) {
      lastSync = { at: Date.now(), ok: false };
      logError('Shop sync failed', err);
    }
  } catch (err) {
    logError('Shop sync failed', err);
  } finally {
    busy = false;
  }
}

/** Push now and then. Returns a stop function. */
export function startShopSync(read: ReadConfig = readShopSyncConfig, push = pushSnapshot) {
  const run = () => runShopSync(read, push);
  const first = setTimeout(run, FIRST_RUN_DELAY_MS);
  const timer = setInterval(run, EVERY_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
