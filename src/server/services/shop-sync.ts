import { createHash, randomUUID } from 'node:crypto';
import process from 'node:process';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/server/db';
import { appSettings } from '@/server/db/schema';
import { logInfo } from '@/server/utils/logger';
import { buildSnapshot } from './shop-report';

const EVERY_MS = 15 * 60_000;
const DEFAULT_SITE = 'https://games.tardistech.ir';
const LINK_KEY = 'shopSync';
const STATE_KEY = 'shopSyncDelivery';

type SecretStore = {
  check: () => void;
  write: (ref: string, site: string, token: string) => Promise<void>;
  read: (ref: string, site: string) => Promise<string | null>;
  clear: () => Promise<void>;
};
let secrets: SecretStore | undefined;
export function setShopSyncSecrets(store: SecretStore) {
  secrets = store;
}

const linkSchema = z.object({
  site: z.string(),
  linkedAs: z.string(),
  linkedAt: z.number(),
  credentialRef: z.uuid().optional(),
  token: z.string().optional(), // migrated from existing installations
});
type ShopLink = { site: string; linkedAs: string; linkedAt: number };
type Delivery = {
  generation: string;
  revision: number;
  pending?: string;
  successAt?: number;
  retryNotBefore?: number;
  rejectedDigest?: string;
  issue?: 'retry' | 'relink' | 'rejected';
};
const deliverySchema = z.object({
  generation: z.uuid(),
  revision: z.number().int().nonnegative(),
  pending: z.string().optional(),
  successAt: z.number().optional(),
  retryNotBefore: z.number().int().nonnegative().optional(),
  rejectedDigest: z.string().optional(),
  issue: z.enum(['retry', 'relink', 'rejected']).optional(),
});
const serverState = z.object({ generation: z.uuid(), revision: z.number().int().nonnegative() });
const linkedResponse = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  linkedAs: z.string(),
});

function parse(value: string | undefined): unknown {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

async function getSetting(key: string) {
  const row = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .get();
  return parse(row?.value);
}

async function saveSetting(key: string, data: unknown) {
  const value = JSON.stringify(data);
  await db
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value } })
    .run();
}

export const syncSite = () => process.env.TARDIS_SYNC_SITE?.trim() || DEFAULT_SITE;

export function isSafeSyncUrl(raw: string) {
  try {
    const url = new URL(raw);
    return (
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost'))
    );
  } catch {
    return false;
  }
}

export class ShopLinkError extends Error {
  constructor(
    message: string,
    readonly code: 'BAD_REQUEST' | 'FORBIDDEN' = 'BAD_REQUEST',
  ) {
    super(message);
  }
}

function secretStore() {
  if (!secrets) throw new ShopLinkError('ذخیرهٔ امن اتصال در این سیستم در دسترس نیست.');
  return secrets;
}

async function loadLink() {
  const result = linkSchema.safeParse(await getSetting(LINK_KEY));
  return result.success ? result.data : null;
}

async function loadDelivery() {
  const result = deliverySchema.safeParse(await getSetting(STATE_KEY));
  return result.success ? result.data : null;
}

export async function shopSyncStatus() {
  const link = await loadLink();
  const delivery = link ? await loadDelivery() : null;
  return {
    site: link?.site ?? syncSite(),
    linked: !!link,
    linkedAs: link?.linkedAs ?? null,
    linkedAt: link?.linkedAt ?? null,
    successAt: delivery?.successAt ?? null,
    pending: !!delivery?.pending,
    issue: liveIssue ?? delivery?.issue ?? null,
  };
}

async function readToken(link: z.infer<typeof linkSchema>) {
  const store = secretStore();
  try {
    if (link.credentialRef) {
      const token = await store.read(link.credentialRef, link.site);
      if (token) return token;
    }
    if (link.token) {
      const { token, ...metadata } = link;
      const credentialRef = randomUUID();
      await store.write(credentialRef, link.site, token);
      if ((await store.read(credentialRef, link.site)) !== token) {
        throw new Error('Stored credential could not be verified');
      }
      await saveSetting(LINK_KEY, { ...metadata, credentialRef });
      return token;
    }
  } catch {
    throw new ShopLinkError('خواندن کلید امن ممکن نیست. فروشگاه را دوباره متصل کنید.');
  }
  throw new ShopLinkError('کلید اتصال یافت نشد. فروشگاه را دوباره متصل کنید.');
}

class SyncHttpError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter = 0,
  ) {
    super(`HTTP ${status}`);
  }
}

async function request(site: string, path: string, init: RequestInit, fetchImpl = fetch) {
  if (!isSafeSyncUrl(site)) throw new ShopLinkError('آدرس سایت باید https باشد');
  return fetchImpl(new URL(path, site), {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
}

function requireOk(response: Response) {
  if (response.ok) return;
  const header = response.headers.get('retry-after');
  const seconds = Number(header);
  const retryAfter =
    header && Number.isFinite(seconds)
      ? seconds * 1000
      : header
        ? Date.parse(header) - Date.now()
        : 0;
  throw new SyncHttpError(
    response.status,
    Number.isFinite(retryAfter) ? Math.max(0, retryAfter) : 0,
  );
}

const authHeaders = (token: string) => ({
  'content-type': 'application/json',
  authorization: `Bearer ${token}`,
});
const ingest = '/api/ingest/shop';
let busy = false;
let nextAttempt = 0;
let failures = 0;
let respectRetryAfter = false;
let liveIssue: Delivery['issue'] | 'storage';

async function changeLink<T>(work: () => Promise<T>): Promise<T> {
  if (busy) throw new ShopLinkError('همگام‌سازی در حال اجراست. کمی بعد دوباره تلاش کنید.');
  busy = true;
  try {
    return await work();
  } finally {
    busy = false;
  }
}

export async function linkShop(
  phone: string,
  password: string,
  fetchImpl = fetch,
): Promise<ShopLink> {
  const link = await changeLink(async () => {
    const store = secretStore();
    // Check availability before rotating an existing server credential.
    try {
      store.check();
    } catch {
      throw new ShopLinkError('ذخیرهٔ امن اتصال در این سیستم در دسترس نیست.');
    }
    const site = syncSite();
    let response: Response;
    try {
      response = await request(
        site,
        '/api/shop/link',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ phone, password }),
        },
        fetchImpl,
      );
    } catch (error) {
      if (error instanceof ShopLinkError) throw error;
      throw new ShopLinkError('اتصال به سایت برقرار نشد. اینترنت را بررسی کنید.');
    }
    if (response.status === 403) {
      throw new ShopLinkError(
        'برای اتصال، از حساب مدیر وب‌سایت تاردیس گیمز استفاده کنید که شمارهٔ آن مجوز اتصال فروشگاه دارد. اگر حساب شما مدیر است، از مدیر سایت بخواهید مجوز اتصال این شماره را بررسی کند.',
        'FORBIDDEN',
      );
    }
    if (response.status === 429)
      throw new ShopLinkError('تلاش زیاد بود؛ چند دقیقه بعد دوباره امتحان کنید.');
    if (response.status === 400 || response.status === 401)
      throw new ShopLinkError('شماره موبایل یا رمز عبور اشتباه است');
    if (!response.ok) throw new ShopLinkError(`سایت درخواست را نپذیرفت (HTTP ${response.status})`);
    const result = linkedResponse.safeParse(await response.json());
    if (!result.success) throw new ShopLinkError('پاسخ سایت نامعتبر بود');
    const { token, linkedAs } = result.data;
    const metadata = { site, linkedAs, linkedAt: Date.now() };
    const credentialRef = randomUUID();
    try {
      await store.write(credentialRef, site, token);
      if ((await store.read(credentialRef, site)) !== token) {
        throw new Error('Stored credential could not be verified');
      }
    } catch {
      throw new ShopLinkError(
        'ذخیرهٔ کلید امن ممکن نیست. تنظیمات امنیت سیستم را بررسی و دوباره متصل شوید.',
      );
    }
    const value = JSON.stringify({ ...metadata, credentialRef });
    await db.batch([
      db.delete(appSettings).where(eq(appSettings.key, STATE_KEY)),
      db
        .insert(appSettings)
        .values({ key: LINK_KEY, value })
        .onConflictDoUpdate({ target: appSettings.key, set: { value } }),
    ]);
    nextAttempt = 0;
    failures = 0;
    liveIssue = undefined;
    return metadata;
  });
  void runShopSync(fetchImpl);
  return link;
}

export async function unlinkShop(fetchImpl = fetch) {
  return changeLink(async () => {
    const link = await loadLink();
    const token = link ? await readToken(link).catch(() => null) : null;
    await db.batch([
      db.delete(appSettings).where(eq(appSettings.key, LINK_KEY)),
      db.delete(appSettings).where(eq(appSettings.key, STATE_KEY)),
    ]);
    await secrets?.clear().catch(() => logInfo('Shop sync credential cleanup failed'));
    liveIssue = undefined;
    if (!link) return true;
    if (!token) return false;
    try {
      const response = await request(
        link.site,
        '/api/shop/unlink',
        {
          method: 'POST',
          headers: authHeaders(token),
        },
        fetchImpl,
      );
      return response.ok || response.status === 401;
    } catch {
      return false;
    }
  });
}

// Capture time and transport metadata change independently of the report's contents.
function reportDigest(payload: string) {
  const { inventory, sales } = JSON.parse(payload);
  return createHash('sha256').update(JSON.stringify({ inventory, sales })).digest('hex');
}

export async function runShopSync(fetchImpl = fetch, now = Date.now()) {
  if (busy || now < nextAttempt) return;
  busy = true;
  nextAttempt = now + EVERY_MS;
  respectRetryAfter = false;
  let state: Delivery | null = null;
  try {
    const link = await loadLink();
    if (!link) return;
    state = await loadDelivery();
    if (state?.issue === 'relink' || liveIssue === 'relink') return;
    if (state?.retryNotBefore && state.retryNotBefore > now) {
      nextAttempt = state.retryNotBefore;
      respectRetryAfter = true;
      return;
    }
    const token = await readToken(link);
    const headers = authHeaders(token);
    if (!state) {
      const response = await request(link.site, ingest, { method: 'GET', headers }, fetchImpl);
      requireOk(response);
      state = serverState.parse(await response.json());
    }
    const recoveredPending = !!state.pending;
    if (!state.pending) {
      const payload = JSON.stringify({
        ...(await buildSnapshot(now)),
        generation: state.generation,
        revision: state.revision + 1,
      });
      if (state.rejectedDigest === reportDigest(payload)) return;
      state = { ...state, revision: state.revision + 1, pending: payload };
      await saveSetting(STATE_KEY, state);
    }
    const response = await request(
      link.site,
      ingest,
      { method: 'POST', headers, body: state.pending },
      fetchImpl,
    );
    requireOk(response);
    const result = (await response.json()) as {
      revision?: number;
      stored?: boolean;
      reason?: string;
    };
    if (result.revision !== state.revision || (!result.stored && result.reason !== 'duplicate')) {
      throw new Error('Unexpected upload acknowledgement');
    }
    const wasRetry = recoveredPending || state.issue === 'retry' || result.reason === 'duplicate';
    await saveSetting(STATE_KEY, {
      generation: state.generation,
      revision: state.revision,
      successAt: Date.now(),
    });
    liveIssue = undefined;
    failures = 0;
    // Once an ambiguous upload is acknowledged, send current data at the next tick.
    if (wasRetry) nextAttempt = 0;
    logInfo('Shop report delivered');
  } catch (error) {
    const status = error instanceof SyncHttpError ? error.status : 0;
    const retryAfter = error instanceof SyncHttpError ? error.retryAfter : 0;
    const issue =
      status === 401 || status === 403 || status === 409
        ? 'relink'
        : error instanceof ShopLinkError
          ? 'storage'
          : status >= 400 && status < 500 && status !== 408 && status !== 429
            ? 'rejected'
            : 'retry';
    liveIssue = issue;
    if (issue === 'retry') {
      respectRetryAfter = retryAfter > 0;
      const delay = Math.min(EVERY_MS, 10_000 * 2 ** Math.min(failures++, 7));
      nextAttempt = Date.now() + Math.max(retryAfter, delay * (0.5 + Math.random() * 0.5));
    }
    if (state && issue !== 'storage') {
      await saveSetting(STATE_KEY, {
        ...state,
        pending: issue === 'retry' ? state.pending : undefined,
        retryNotBefore: issue === 'retry' && retryAfter > 0 ? Math.ceil(nextAttempt) : undefined,
        rejectedDigest:
          issue === 'rejected' && state.pending
            ? reportDigest(state.pending)
            : state.rejectedDigest,
        issue,
      }).catch(() => {});
    }
    logInfo(`Shop report ${issue} (status ${status})`);
  } finally {
    busy = false;
  }
}

export function startShopSync(isOnline: () => boolean = () => true) {
  let wasOnline = isOnline();
  const run = () => {
    const online = isOnline();
    if (online && !wasOnline && !respectRetryAfter) nextAttempt = 0;
    wasOnline = online;
    if (online) void runShopSync();
  };
  if (wasOnline) void runShopSync();
  const timer = setInterval(run, 5_000);
  return () => clearInterval(timer);
}
