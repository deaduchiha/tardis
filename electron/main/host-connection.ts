import type { DiscoveredHost } from '@/server/network/discovery';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { findHosts, probeHealth, selectHost } from '@/server/network/discovery';
import { logError, logInfo } from '@/server/utils/logger';
import { readAppConfig, validateHostUrl, writeAppConfig } from './app-config';

export type ReconnectResult =
  | { ok: true; changed: boolean; hostUrl: string | null }
  | {
      ok: false;
      reason: 'none' | 'paired-not-found' | 'ambiguous' | 'verify-failed';
      found: DiscoveredHost[];
    };

export type ConnectResult =
  | { ok: true; host: DiscoveredHost; modeChanged: boolean }
  | { ok: false; error: string };

function isLegacyId(hostId: string) {
  return hostId.startsWith('legacy:');
}

function portOf(url?: string) {
  if (!url) return [];
  try {
    const port = Number(new URL(url).port);
    return port > 0 ? [port] : [];
  } catch {
    return [];
  }
}

/** Remember which host this client belongs to and where it currently is. */
function rememberHost(
  host: DiscoveredHost,
  extra: { mode?: 'client'; setupCompleted?: boolean } = {},
) {
  return writeAppConfig({
    ...extra,
    hostUrl: host.url,
    // Legacy hosts have no stable id; don't pin to an address-derived one
    pairedHostId: isLegacyId(host.hostId) ? '' : host.hostId,
    pairedHostName: host.hostName ?? '',
    lastVerifiedAt: new Date().toISOString(),
  });
}

async function doReconnect(): Promise<ReconnectResult> {
  const config = readAppConfig();
  if (config.mode !== 'client') return { ok: true, changed: false, hostUrl: null };

  // Fast path: saved address still answers and is the same host
  if (config.hostUrl) {
    const current = await probeHealth(config.hostUrl, { timeoutMs: 2_500, source: 'last-url' });
    if (current && (!config.pairedHostId || current.hostId === config.pairedHostId)) {
      if (!config.pairedHostId || config.pairedHostName !== (current.hostName ?? undefined))
        rememberHost({ ...current, url: config.hostUrl });
      return { ok: true, changed: false, hostUrl: config.hostUrl };
    }
  }

  logInfo('Host unreachable at saved address — searching network', {
    hostUrl: config.hostUrl ?? null,
    pairedHostId: config.pairedHostId ?? null,
    pairedHostName: config.pairedHostName ?? null,
  });

  const found = await findHosts({
    hostName: config.pairedHostName,
    pairedHostId: config.pairedHostId,
    apiPorts: portOf(config.hostUrl),
  });
  const selection = selectHost(found, config.pairedHostId);
  if (!selection.ok) {
    logError('Host discovery found no usable host', {
      reason: selection.reason,
      found: found.map((h) => ({ id: h.hostId, url: h.url, source: h.source })),
    });
    return { ok: false, reason: selection.reason, found };
  }

  // Broadcast replies are unauthenticated hints; confirm over HTTP
  const probed = await probeHealth(selection.host.url, {
    timeoutMs: 3_000,
    source: selection.host.source,
  });
  if (!probed || probed.hostId !== selection.host.hostId)
    return { ok: false, reason: 'verify-failed', found };
  const verified = await withIpAddress(probed);

  rememberHost(verified);
  const changed = verified.url !== config.hostUrl;
  logInfo('Reconnected to host', {
    from: config.hostUrl ?? null,
    to: verified.url,
    via: selection.host.source,
    changed,
  });
  return { ok: true, changed, hostUrl: verified.url };
}

/** Store an IP URL rather than a computer name (name lookups can be slow on Windows). */
async function withIpAddress(host: DiscoveredHost): Promise<DiscoveredHost> {
  if (isIP(host.address)) return host;
  try {
    const { address } = await lookup(host.address, { family: 4 });
    const url = `http://${address}:${host.port}`;
    const confirmed = await probeHealth(url, { timeoutMs: 2_000, source: host.source });
    return confirmed?.hostId === host.hostId
      ? { ...confirmed, hostName: host.hostName ?? confirmed.hostName }
      : host;
  } catch {
    return host;
  }
}

let inflight: Promise<ReconnectResult> | null = null;

/** Find the paired host again (e.g. after its IP changed). Concurrent calls share one search. */
export function reconnectToHost(): Promise<ReconnectResult> {
  if (!inflight) {
    inflight = doReconnect()
      .catch((err): ReconnectResult => {
        logError('Reconnect failed', err);
        return { ok: false, reason: 'none', found: [] };
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** List every Tardis host reachable on the network (setup / connection screens). */
export async function discoverAllHosts(): Promise<DiscoveredHost[]> {
  const config = readAppConfig();
  const found = await findHosts({
    lastUrl: config.mode === 'client' ? config.hostUrl : null,
    hostName: config.pairedHostName,
    apiPorts: [...portOf(config.hostUrl), config.hostPort],
  });
  // Never offer this machine's own host to itself
  return found.filter((h) => h.hostId !== config.hostId);
}

/** Switch this machine to client mode, bound to the host at `url`. */
export async function connectToHost(url: string): Promise<ConnectResult> {
  const validated = validateHostUrl(url);
  if (!validated.ok) return { ok: false, error: validated.error };

  const probed = await probeHealth(validated.url, { timeoutMs: 4_000, source: 'manual' });
  const host = probed && (await withIpAddress(probed));
  if (!host) return { ok: false, error: `سرور تاردیس در آدرس ${validated.url} پاسخ نداد.` };

  const config = readAppConfig();
  if (host.hostId === config.hostId)
    return { ok: false, error: 'این آدرس مربوط به همین سیستم است.' };

  rememberHost(host, { mode: 'client', setupCompleted: true });
  logInfo('Connected to host', { url: host.url, hostId: host.hostId, previousMode: config.mode });
  return { ok: true, host, modeChanged: config.mode !== 'client' };
}
