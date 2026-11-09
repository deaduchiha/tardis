import fs from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { asc } from 'drizzle-orm';
import { computeInventoryValue, computeSummary } from '@/server/api/handlers/analytics';
import { db } from '@/server/db';
import { products, users } from '@/server/db/schema';
import { logError, logInfo } from '@/server/utils/logger';
import { getDataDir } from '@/server/utils/platform-dir';

/** Rolling windows (days) shown online. */
const RANGES = [7, 30, 90];
const DAY_MS = 24 * 60 * 60 * 1000;
const EVERY_MS = 15 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 30 * 1000;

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

/** Env vars win; otherwise `shop-sync.json` {url, token} in the app data folder (owner-only). */
export function readShopSyncConfig(): ShopSyncConfig | null {
  const url = process.env.TARDIS_SYNC_URL?.trim();
  const token = process.env.TARDIS_SYNC_TOKEN?.trim();
  if (url && token) return { url, token };
  try {
    const f = JSON.parse(fs.readFileSync(join(getDataDir(), 'shop-sync.json'), 'utf8')) as Partial<
      Record<'url' | 'token', unknown>
    >;
    if (typeof f.url === 'string' && typeof f.token === 'string' && f.url && f.token) {
      return { url: f.url.trim(), token: f.token.trim() };
    }
  } catch {
    // not configured
  }
  return null;
}

/** Push now and then. Never throws: the shop must work offline. Returns a stop function. */
export function startShopSync(read = readShopSyncConfig, push = pushSnapshot) {
  let busy = false;
  const run = async () => {
    const config = read();
    if (!config || busy) return;
    busy = true;
    try {
      await push(config);
      logInfo('Shop sync ok');
    } catch (err) {
      logError('Shop sync failed', err);
    } finally {
      busy = false;
    }
  };
  const first = setTimeout(run, FIRST_RUN_DELAY_MS);
  const timer = setInterval(run, EVERY_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
