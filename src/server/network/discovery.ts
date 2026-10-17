/**
 * LAN / Wi‑Fi host discovery.
 *
 * Clients find the host with several strategies in parallel, because Wi‑Fi
 * routers often drop or rate-limit broadcast traffic:
 *  A. last known URL
 *  B. host computer name (NetBIOS / LLMNR / mDNS resolution by the OS)
 *  C. UDP broadcast probe + periodic host announcements
 *  D. HTTP `/health` sweep of the local /24 subnet (works when broadcast is blocked)
 *
 * Every candidate is identified by the host's persistent `hostId`.
 * No Electron imports here so it can be unit-tested with `bun test`.
 */
import type { RemoteInfo, Socket } from 'node:dgram';
import type { NetworkInterfaceInfo } from 'node:os';
import { Buffer } from 'node:buffer';
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

export const DISCOVERY_PORT = 4318;
export const DEFAULT_API_PORT = 4317;
export const DISCOVERY_PROBE = 'TARDIS_DISCOVER_V1';
const PRODUCT = 'tardis';

export type DiscoverySource = 'last-url' | 'hostname' | 'broadcast' | 'subnet-scan' | 'manual';

export interface DiscoveredHost {
  hostId: string;
  hostName: string | null;
  url: string;
  address: string;
  port: number;
  version: string | null;
  source: DiscoverySource;
}

export interface DiscoveryAnnouncement {
  product: typeof PRODUCT;
  type: 'reply' | 'announce';
  hostId: string;
  hostName: string;
  apiPort: number;
  version: string;
}

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function ipToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    const v = Number(part);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}

function intToIp(n: number): string {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function isPrivateIpv4(ip: string): boolean {
  const n = ipToInt(ip);
  if (n === null) return false;
  const a = n >>> 24;
  const b = (n >>> 16) & 255;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function lanIpv4Entries(interfaces: Interfaces): NetworkInterfaceInfo[] {
  const result: NetworkInterfaceInfo[] = [];
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      // Skip link-local (no DHCP) addresses
      if (entry.address.startsWith('169.254.')) continue;
      result.push(entry);
    }
  }
  return result;
}

/** Directed broadcast addresses (ip | ~netmask) for each LAN interface, plus 255.255.255.255. */
export function computeBroadcastAddresses(interfaces: Interfaces = networkInterfaces()): string[] {
  const set = new Set<string>(['255.255.255.255']);
  for (const entry of lanIpv4Entries(interfaces)) {
    const ip = ipToInt(entry.address);
    const mask = ipToInt(entry.netmask);
    if (ip === null || mask === null) continue;
    set.add(intToIp((ip | (~mask >>> 0)) >>> 0));
  }
  return [...set];
}

/**
 * Host addresses to sweep: every address in each private interface's subnet,
 * capped to the /24 around the machine's own IP.
 */
export function subnetCandidates(interfaces: Interfaces = networkInterfaces()): string[] {
  const result = new Set<string>();
  const entries = lanIpv4Entries(interfaces).filter((e) => isPrivateIpv4(e.address));

  for (const entry of entries) {
    const ip = ipToInt(entry.address);
    let mask = ipToInt(entry.netmask);
    if (ip === null || mask === null) continue;
    // Cap large networks (/16, /8) to the /24 around our own address
    if (mask < 0xffffff00) mask = 0xffffff00;
    const network = (ip & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    for (let n = network + 1; n < broadcast; n++) result.add(intToIp(n));
  }
  return [...result];
}

export function parseDiscoveryReply(
  buf: Buffer | string,
  rinfo: Pick<RemoteInfo, 'address'>,
): DiscoveredHost | null {
  let data: Partial<DiscoveryAnnouncement>;
  try {
    data = JSON.parse(buf.toString());
  } catch {
    return null;
  }
  if (!data || data.product !== PRODUCT || typeof data.hostId !== 'string' || !data.hostId)
    return null;
  const port =
    typeof data.apiPort === 'number' && data.apiPort > 0 ? data.apiPort : DEFAULT_API_PORT;
  return {
    hostId: data.hostId,
    hostName: typeof data.hostName === 'string' ? data.hostName : null,
    url: `http://${rinfo.address}:${port}`,
    address: rinfo.address,
    port,
    version: typeof data.version === 'string' ? data.version : null,
    source: 'broadcast',
  };
}

/** Parse a `/health` JSON body. Returns null when it isn't a Tardis host. */
export function parseHealthBody(
  body: unknown,
  url: string,
  source: DiscoverySource,
): DiscoveredHost | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.product !== PRODUCT) return null;
  const parsed = new URL(url);
  const port = Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80);
  // Older hosts only expose a per-process serverId; key them by address instead
  const hostId =
    typeof b.hostId === 'string' && b.hostId ? b.hostId : `legacy:${parsed.hostname}:${port}`;
  return {
    hostId,
    hostName: typeof b.hostName === 'string' ? b.hostName : null,
    url: `${parsed.protocol}//${parsed.hostname}:${port}`,
    address: parsed.hostname,
    port,
    version: typeof b.serverVersion === 'string' ? b.serverVersion : null,
    source,
  };
}

export type HostSelection =
  | { ok: true; host: DiscoveredHost }
  | { ok: false; reason: 'none' | 'paired-not-found' | 'ambiguous' };

/** Pick which discovered host a client should use. */
export function selectHost(found: DiscoveredHost[], pairedHostId?: string | null): HostSelection {
  if (pairedHostId) {
    const host = found.find((h) => h.hostId === pairedHostId);
    return host
      ? { ok: true, host }
      : { ok: false, reason: found.length ? 'paired-not-found' : 'none' };
  }
  const unique = dedupeHosts(found);
  if (unique.length === 1) return { ok: true, host: unique[0]! };
  return { ok: false, reason: unique.length === 0 ? 'none' : 'ambiguous' };
}

const SOURCE_PRIORITY: Record<DiscoverySource, number> = {
  manual: 0,
  'last-url': 1,
  broadcast: 2,
  'subnet-scan': 3,
  hostname: 4,
};

/** One entry per hostId, preferring IP-based URLs over hostname URLs. */
export function dedupeHosts(hosts: DiscoveredHost[]): DiscoveredHost[] {
  const map = new Map<string, DiscoveredHost>();
  for (const host of hosts) {
    const existing = map.get(host.hostId);
    if (!existing || SOURCE_PRIORITY[host.source] < SOURCE_PRIORITY[existing.source])
      map.set(host.hostId, host);
  }
  return [...map.values()];
}

// ---------------------------------------------------------------------------
// Host side: UDP responder + announcements
// ---------------------------------------------------------------------------

export interface DiscoveryResponderOptions {
  hostId: string;
  hostName: string;
  apiPort: number;
  version: string;
  port?: number;
  /** Announcement interval in ms (0 disables). */
  announceIntervalMs?: number;
  onError?: (err: unknown) => void;
}

export interface DiscoveryResponder {
  port: number;
  close: () => Promise<void>;
}

export async function startDiscoveryResponder(
  options: DiscoveryResponderOptions,
): Promise<DiscoveryResponder> {
  const port = options.port ?? DISCOVERY_PORT;
  const socket = createSocket({ type: 'udp4', reuseAddr: true });

  const payload = (type: DiscoveryAnnouncement['type']) =>
    Buffer.from(
      JSON.stringify({
        product: PRODUCT,
        type,
        hostId: options.hostId,
        hostName: options.hostName,
        apiPort: options.apiPort,
        version: options.version,
      } satisfies DiscoveryAnnouncement),
    );

  socket.on('message', (msg, rinfo) => {
    if (msg.toString() !== DISCOVERY_PROBE) return;
    socket.send(payload('reply'), rinfo.port, rinfo.address, (err) => {
      if (err) options.onError?.(err);
    });
  });
  socket.on('error', (err) => options.onError?.(err));

  await new Promise<void>((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(port, '0.0.0.0', () => {
      socket.off('error', reject);
      resolve();
    });
  });
  socket.setBroadcast(true);

  let timer: ReturnType<typeof setInterval> | null = null;
  const interval = options.announceIntervalMs ?? 5_000;
  if (interval > 0) {
    const announce = () => {
      for (const addr of computeBroadcastAddresses()) {
        socket.send(payload('announce'), port, addr, () => {
          // Broadcast may be refused on some adapters; ignore
        });
      }
    };
    announce();
    timer = setInterval(announce, interval);
    timer.unref?.();
  }

  return {
    port: (socket.address() as { port: number }).port,
    close: () =>
      new Promise((resolve) => {
        if (timer) clearInterval(timer);
        try {
          socket.close(() => resolve());
        } catch {
          resolve();
        }
      }),
  };
}

// ---------------------------------------------------------------------------
// Client side
// ---------------------------------------------------------------------------

export async function probeHealth(
  url: string,
  options: { timeoutMs?: number; source?: DiscoverySource } = {},
): Promise<DiscoveredHost | null> {
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(options.timeoutMs ?? 2_000),
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    return parseHealthBody(body, url, options.source ?? 'manual');
  } catch {
    return null;
  }
}

export interface BroadcastDiscoveryOptions {
  timeoutMs?: number;
  /** Discovery UDP port on the host. */
  port?: number;
  /** Override probe destinations (defaults to all broadcast addresses). */
  targets?: string[];
  /** Also listen passively for host announcements on `port`. */
  listenForAnnouncements?: boolean;
  onHost?: (host: DiscoveredHost) => void;
  signal?: AbortSignal;
}

/** UDP broadcast probe (layer C). */
export async function discoverHostsByBroadcast(
  options: BroadcastDiscoveryOptions = {},
): Promise<DiscoveredHost[]> {
  const port = options.port ?? DISCOVERY_PORT;
  const timeoutMs = options.timeoutMs ?? 2_000;
  const targets = options.targets ?? computeBroadcastAddresses();
  const found: DiscoveredHost[] = [];
  const sockets: Socket[] = [];

  const handle = (msg: Buffer, rinfo: RemoteInfo) => {
    const host = parseDiscoveryReply(msg, rinfo);
    if (!host || found.some((h) => h.hostId === host.hostId)) return;
    found.push(host);
    options.onHost?.(host);
  };

  const probeSocket = createSocket({ type: 'udp4' });
  sockets.push(probeSocket);
  probeSocket.on('message', handle);
  probeSocket.on('error', () => {});

  try {
    await new Promise<void>((resolve, reject) => {
      probeSocket.once('error', reject);
      probeSocket.bind(0, () => {
        probeSocket.off('error', reject);
        resolve();
      });
    });
    probeSocket.setBroadcast(true);

    if (options.listenForAnnouncements) {
      const listener = createSocket({ type: 'udp4', reuseAddr: true });
      listener.on('message', handle);
      listener.on('error', () => {});
      await new Promise<void>((resolve) => {
        listener.once('error', () => resolve());
        listener.bind(port, '0.0.0.0', () => resolve());
      });
      sockets.push(listener);
    }

    const probe = Buffer.from(DISCOVERY_PROBE);
    const sendAll = () => {
      for (const addr of targets) probeSocket.send(probe, port, addr, () => {});
    };
    // Send a few times: Wi‑Fi drops broadcast packets frequently
    sendAll();
    const resend = setInterval(sendAll, Math.max(200, Math.floor(timeoutMs / 4)));

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      options.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
    clearInterval(resend);
  } catch {
    // Socket errors (no network) → just return what we have
  } finally {
    for (const s of sockets) {
      try {
        s.close();
      } catch {}
    }
  }
  return found;
}

export interface SubnetScanOptions {
  ports?: number[];
  timeoutMs?: number;
  concurrency?: number;
  candidates?: string[];
  onHost?: (host: DiscoveredHost) => void;
  signal?: AbortSignal;
}

/** HTTP `/health` sweep of the local subnet (layer D). */
export async function scanSubnet(options: SubnetScanOptions = {}): Promise<DiscoveredHost[]> {
  const ports = options.ports?.length ? options.ports : [DEFAULT_API_PORT];
  const candidates = options.candidates ?? subnetCandidates();
  const timeoutMs = options.timeoutMs ?? 600;
  const concurrency = options.concurrency ?? 128;
  const queue = candidates.flatMap((ip) => ports.map((port) => `http://${ip}:${port}`));
  const found: DiscoveredHost[] = [];

  const worker = async () => {
    while (queue.length && !options.signal?.aborted) {
      const url = queue.shift()!;
      const host = await probeHealth(url, { timeoutMs, source: 'subnet-scan' });
      if (host && !found.some((h) => h.hostId === host.hostId)) {
        found.push(host);
        options.onHost?.(host);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return found;
}

export interface FindHostsOptions {
  lastUrl?: string | null;
  hostName?: string | null;
  pairedHostId?: string | null;
  apiPorts?: number[];
  discoveryPort?: number;
  /** Overall budget for broadcast listening (subnet scan runs to completion or until paired host found). */
  broadcastTimeoutMs?: number;
  scanTimeoutMs?: number;
  subnetCandidates?: string[];
  broadcastTargets?: string[];
  /** Disable individual layers (mostly for tests). */
  disable?: Partial<Record<'lastUrl' | 'hostname' | 'broadcast' | 'subnet', boolean>>;
}

/**
 * Run all discovery layers in parallel. When `pairedHostId` is set, resolves
 * as soon as that host answers; otherwise waits for all layers.
 */
export async function findHosts(options: FindHostsOptions = {}): Promise<DiscoveredHost[]> {
  const controller = new AbortController();
  const found: DiscoveredHost[] = [];
  const apiPorts = [
    ...new Set([
      ...(options.apiPorts ?? []),
      ...(options.lastUrl ? [Number(safePort(options.lastUrl))].filter(Boolean) : []),
      DEFAULT_API_PORT,
    ]),
  ];

  let resolveEarly: (() => void) | null = null;
  const early = new Promise<void>((resolve) => {
    resolveEarly = resolve;
  });

  const onHost = (host: DiscoveredHost | null) => {
    if (!host) return;
    found.push(host);
    if (options.pairedHostId && host.hostId === options.pairedHostId) {
      controller.abort();
      resolveEarly?.();
    }
  };

  const tasks: Promise<unknown>[] = [];
  const disable = options.disable ?? {};

  if (options.lastUrl && !disable.lastUrl)
    tasks.push(probeHealth(options.lastUrl, { source: 'last-url', timeoutMs: 2_000 }).then(onHost));

  if (options.hostName && !disable.hostname) {
    const names = [options.hostName, `${options.hostName}.local`];
    for (const name of names) {
      for (const port of apiPorts)
        tasks.push(
          probeHealth(`http://${name}:${port}`, { source: 'hostname', timeoutMs: 3_000 }).then(
            onHost,
          ),
        );
    }
  }

  if (!disable.broadcast) {
    tasks.push(
      discoverHostsByBroadcast({
        port: options.discoveryPort,
        timeoutMs: options.broadcastTimeoutMs ?? 2_000,
        targets: options.broadcastTargets,
        listenForAnnouncements: true,
        signal: controller.signal,
        onHost,
      }),
    );
  }

  if (!disable.subnet) {
    tasks.push(
      scanSubnet({
        ports: apiPorts,
        timeoutMs: options.scanTimeoutMs,
        candidates: options.subnetCandidates,
        signal: controller.signal,
        onHost,
      }),
    );
  }

  await Promise.race([Promise.allSettled(tasks), early]);
  controller.abort();
  return dedupeHosts(found);
}

function safePort(url: string): string | null {
  try {
    const u = new URL(url);
    return u.port || null;
  } catch {
    return null;
  }
}
