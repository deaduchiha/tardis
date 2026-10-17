import type { Server } from 'node:http';
import type { NetworkInterfaceInfo } from 'node:os';
import type { DiscoveredHost } from './discovery';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it } from 'bun:test';
import {
  computeBroadcastAddresses,
  dedupeHosts,
  discoverHostsByBroadcast,
  findHosts,
  parseDiscoveryReply,
  parseHealthBody,
  probeHealth,
  scanSubnet,
  selectHost,
  startDiscoveryResponder,
  subnetCandidates,
} from './discovery';

function iface(address: string, netmask: string, internal = false): NetworkInterfaceInfo {
  return {
    address,
    netmask,
    family: 'IPv4',
    mac: '00:00:00:00:00:00',
    internal,
    cidr: null,
  };
}

function host(
  hostId: string,
  source: DiscoveredHost['source'] = 'broadcast',
  address = '192.168.1.5',
): DiscoveredHost {
  return {
    hostId,
    hostName: null,
    url: `http://${address}:4317`,
    address,
    port: 4317,
    version: '1.0.0',
    source,
  };
}

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

/** Minimal stand-in for the host API `/health`. */
async function startFakeHost(
  body: Record<string, unknown>,
): Promise<{ port: number; server: Server }> {
  const server = createServer((req, res) => {
    if (req.url === '/health') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return { port: (server.address() as { port: number }).port, server };
}

async function freeUdpPort(): Promise<number> {
  const { createSocket } = await import('node:dgram');
  const s = createSocket('udp4');
  await new Promise<void>((resolve) => s.bind(0, '127.0.0.1', resolve));
  const { port } = s.address();
  await new Promise<void>((resolve) => s.close(() => resolve()));
  return port;
}

describe('computeBroadcastAddresses', () => {
  it('includes limited broadcast and per-interface directed broadcast', () => {
    const result = computeBroadcastAddresses({
      wifi: [iface('192.168.1.37', '255.255.255.0')],
      eth: [iface('10.0.5.9', '255.255.0.0')],
      lo: [iface('127.0.0.1', '255.0.0.0', true)],
    });
    expect(result).toContain('255.255.255.255');
    expect(result).toContain('192.168.1.255');
    expect(result).toContain('10.0.255.255');
    expect(result).not.toContain('127.255.255.255');
  });
});

describe('subnetCandidates', () => {
  it('returns every host address of a /24', () => {
    const result = subnetCandidates({ wifi: [iface('192.168.1.37', '255.255.255.0')] });
    expect(result.length).toBe(254);
    expect(result).toContain('192.168.1.37');
    expect(result).not.toContain('192.168.1.0');
    expect(result).not.toContain('192.168.1.255');
    expect(result).toContain('192.168.1.1');
    expect(result).toContain('192.168.1.254');
  });

  it('caps large subnets to the /24 around own IP', () => {
    const result = subnetCandidates({ eth: [iface('10.0.5.9', '255.255.0.0')] });
    expect(result.length).toBe(254);
    expect(result.every((ip) => ip.startsWith('10.0.5.'))).toBe(true);
  });

  it('ignores public, link-local and loopback interfaces', () => {
    const result = subnetCandidates({
      a: [iface('8.8.8.8', '255.255.255.0')],
      b: [iface('169.254.3.4', '255.255.0.0')],
      lo: [iface('127.0.0.1', '255.0.0.0', true)],
    });
    expect(result).toEqual([]);
  });
});

describe('parseDiscoveryReply', () => {
  it('parses a valid reply into a URL from the sender address', () => {
    const msg = JSON.stringify({
      product: 'tardis',
      type: 'reply',
      hostId: 'abc',
      hostName: 'SHOP-PC',
      apiPort: 5000,
      version: '1.4.3',
    });
    const result = parseDiscoveryReply(Buffer.from(msg), { address: '192.168.1.50' });
    expect(result).toMatchObject({
      hostId: 'abc',
      hostName: 'SHOP-PC',
      url: 'http://192.168.1.50:5000',
      port: 5000,
    });
  });

  it('rejects other products and invalid JSON', () => {
    expect(
      parseDiscoveryReply(Buffer.from('{"product":"other","hostId":"x"}'), { address: '1.1.1.1' }),
    ).toBeNull();
    expect(parseDiscoveryReply(Buffer.from('not json'), { address: '1.1.1.1' })).toBeNull();
    expect(
      parseDiscoveryReply(Buffer.from('{"product":"tardis"}'), { address: '1.1.1.1' }),
    ).toBeNull();
  });
});

describe('parseHealthBody', () => {
  it('uses hostId when present', () => {
    const h = parseHealthBody(
      { product: 'tardis', hostId: 'h1', hostName: 'PC', serverVersion: '1.5.0' },
      'http://192.168.1.2:4317',
      'subnet-scan',
    );
    expect(h).toMatchObject({ hostId: 'h1', url: 'http://192.168.1.2:4317', version: '1.5.0' });
  });

  it('falls back to a legacy id for older hosts', () => {
    const h = parseHealthBody(
      { product: 'tardis', serverId: 'random' },
      'http://192.168.1.2:4317',
      'last-url',
    );
    expect(h?.hostId).toBe('legacy:192.168.1.2:4317');
  });

  it('rejects non-tardis responses', () => {
    expect(parseHealthBody({ ok: true }, 'http://192.168.1.2:4317', 'manual')).toBeNull();
    expect(parseHealthBody(null, 'http://192.168.1.2:4317', 'manual')).toBeNull();
  });
});

describe('selectHost', () => {
  it('picks the paired host among several', () => {
    const result = selectHost([host('a'), host('b', 'broadcast', '192.168.1.9')], 'b');
    expect(result.ok && result.host.hostId).toBe('b');
  });

  it('reports paired-not-found when another host answers', () => {
    expect(selectHost([host('a')], 'b')).toEqual({ ok: false, reason: 'paired-not-found' });
  });

  it('picks the only host when not paired', () => {
    const result = selectHost([host('a'), host('a', 'subnet-scan')]);
    expect(result.ok && result.host.hostId).toBe('a');
  });

  it('refuses to guess between multiple unpaired hosts', () => {
    expect(selectHost([host('a'), host('b')])).toEqual({ ok: false, reason: 'ambiguous' });
  });

  it('reports none when nothing found', () => {
    expect(selectHost([])).toEqual({ ok: false, reason: 'none' });
    expect(selectHost([], 'a')).toEqual({ ok: false, reason: 'none' });
  });
});

describe('dedupeHosts', () => {
  it('prefers IP-based sources over hostname', () => {
    const result = dedupeHosts([
      host('a', 'hostname', 'shop-pc'),
      host('a', 'subnet-scan', '192.168.1.7'),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.address).toBe('192.168.1.7');
  });
});

describe('UDP broadcast discovery (real sockets)', () => {
  it('finds a responder via probe', async () => {
    const port = await freeUdpPort();
    const responder = await startDiscoveryResponder({
      hostId: 'host-123',
      hostName: 'TEST-HOST',
      apiPort: 4317,
      version: '9.9.9',
      port,
      announceIntervalMs: 0,
    });
    cleanups.push(() => responder.close());

    const found = await discoverHostsByBroadcast({ port, targets: ['127.0.0.1'], timeoutMs: 500 });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      hostId: 'host-123',
      hostName: 'TEST-HOST',
      url: 'http://127.0.0.1:4317',
      version: '9.9.9',
    });
  });

  it('returns empty when nobody answers', async () => {
    const port = await freeUdpPort();
    const found = await discoverHostsByBroadcast({ port, targets: ['127.0.0.1'], timeoutMs: 300 });
    expect(found).toEqual([]);
  });
});

describe('subnet scan (simulates Wi‑Fi with broadcast blocked)', () => {
  it('finds the host over HTTP with no UDP responder', async () => {
    const { port } = await startFakeHost({
      product: 'tardis',
      hostId: 'wifi-host',
      hostName: 'SHOP',
      serverVersion: '1.5.0',
    });
    const started = Date.now();
    const found = await scanSubnet({
      ports: [port],
      // 127.0.0.1 is the real host; the others are unroutable/dead addresses
      candidates: ['127.0.0.2', '127.0.0.1', '192.0.2.1', '192.0.2.2'],
      timeoutMs: 400,
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      hostId: 'wifi-host',
      url: `http://127.0.0.1:${port}`,
      source: 'subnet-scan',
    });
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it('ignores non-tardis HTTP servers', async () => {
    const { port } = await startFakeHost({ ok: true });
    const found = await scanSubnet({ ports: [port], candidates: ['127.0.0.1'], timeoutMs: 400 });
    expect(found).toEqual([]);
  });
});

describe('probeHealth', () => {
  it('times out quickly on a dead address', async () => {
    const started = Date.now();
    const result = await probeHealth('http://192.0.2.1:4317', { timeoutMs: 300 });
    expect(result).toBeNull();
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

describe('findHosts — IP change scenario', () => {
  it('recovers the paired host after its IP changed (stale lastUrl)', async () => {
    const { port } = await startFakeHost({
      product: 'tardis',
      hostId: 'paired-host',
      serverVersion: '1.5.0',
    });
    const found = await findHosts({
      lastUrl: 'http://192.0.2.10:4317', // old, now-dead address
      pairedHostId: 'paired-host',
      apiPorts: [port],
      subnetCandidates: ['192.0.2.20', '127.0.0.1'],
      scanTimeoutMs: 400,
      disable: { broadcast: true, hostname: true },
    });
    const sel = selectHost(found, 'paired-host');
    expect(sel.ok && sel.host.url).toBe(`http://127.0.0.1:${port}`);
  });

  it('finds a host via UDP and HTTP together, deduped', async () => {
    const { port: apiPort } = await startFakeHost({
      product: 'tardis',
      hostId: 'combo',
      serverVersion: '1.5.0',
    });
    const udpPort = await freeUdpPort();
    const responder = await startDiscoveryResponder({
      hostId: 'combo',
      hostName: 'X',
      apiPort,
      version: '1.5.0',
      port: udpPort,
      announceIntervalMs: 0,
    });
    cleanups.push(() => responder.close());

    const found = await findHosts({
      apiPorts: [apiPort],
      discoveryPort: udpPort,
      broadcastTargets: ['127.0.0.1'],
      broadcastTimeoutMs: 400,
      subnetCandidates: ['127.0.0.1'],
      scanTimeoutMs: 400,
      disable: { hostname: true },
    });
    // A real Tardis host on this machine (default port) may also show up
    const combo = found.filter((h) => h.hostId === 'combo');
    expect(combo).toHaveLength(1);
    expect(found.filter((h) => h.url === combo[0]!.url)).toHaveLength(1);
  });

  it('finds a host by computer name', async () => {
    const { port } = await startFakeHost({
      product: 'tardis',
      hostId: 'named',
      serverVersion: '1.5.0',
    });
    const found = await findHosts({
      hostName: 'localhost',
      apiPorts: [port],
      disable: { broadcast: true, subnet: true },
    });
    expect(found.map((h) => h.hostId)).toContain('named');
  });
});
