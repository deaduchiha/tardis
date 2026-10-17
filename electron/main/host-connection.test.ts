import type { Server } from 'node:http';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';

const userData = fs.mkdtempSync(join(tmpdir(), 'tardis-conn-test-'));
process.env.VITE_APP_NAME ||= 'tardis-test';

mock.module('electron', () => ({
  app: { getPath: () => userData, getVersion: () => '0.0.0-test' },
  BrowserWindow: class {},
  dialog: {},
  nativeImage: {},
}));

// Keep test runs out of the real app.log
mock.module('../../src/server/utils/logger', () => ({
  logInfo: () => {},
  logError: () => {},
  getLogFilePath: () => join(userData, 'app.log'),
  readLogTail: () => ({ path: '', content: '', lineCount: 0 }),
}));

const configFile = join(userData, 'tardis-app-config.json');
const hasPrivateLan = Object.values(networkInterfaces()).some((list) =>
  list?.some(
    (e) =>
      e.family === 'IPv4' &&
      !e.internal &&
      /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(e.address),
  ),
);

let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        product: 'tardis',
        hostId: 'paired-host',
        hostName: null,
        serverVersion: '1.5.0',
      }),
    );
  });
  // Listen on all interfaces so the subnet scan can find us at our LAN IP
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
  port = (server.address() as { port: number }).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(userData, { recursive: true, force: true });
});

function writeConfig(config: Record<string, unknown>) {
  fs.writeFileSync(configFile, JSON.stringify(config));
}

describe('reconnectToHost (main process)', () => {
  it.skipIf(!hasPrivateLan)(
    'rewrites hostUrl when the paired host moved to a new IP',
    async () => {
      // Saved address is dead (TEST-NET); the real host now lives at our LAN IP
      writeConfig({
        mode: 'client',
        hostPort: 4317,
        hostUrl: `http://192.0.2.77:${port}`,
        hostId: 'this-client',
        pairedHostId: 'paired-host',
        setupCompleted: true,
      });
      const { reconnectToHost } = await import('./host-connection');
      const result = await reconnectToHost();

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.changed).toBe(true);
      expect(result.hostUrl).not.toContain('192.0.2.77');
      expect(result.hostUrl).toEndWith(`:${port}`);

      const saved = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      expect(saved.hostUrl).toBe(result.hostUrl);
      expect(saved.pairedHostId).toBe('paired-host');
      expect(saved.lastVerifiedAt).toBeString();
    },
    20_000,
  );

  it('keeps the saved address when the host still answers there', async () => {
    writeConfig({
      mode: 'client',
      hostPort: 4317,
      hostUrl: `http://127.0.0.1:${port}`,
      hostId: 'this-client',
      pairedHostId: 'paired-host',
      setupCompleted: true,
    });
    const { reconnectToHost } = await import('./host-connection');
    const result = await reconnectToHost();
    expect(result).toEqual({ ok: true, changed: false, hostUrl: `http://127.0.0.1:${port}` });
  });

  it('pairs a legacy client (no pairedHostId) on first successful check', async () => {
    writeConfig({ mode: 'client', hostPort: 4317, hostUrl: `http://127.0.0.1:${port}` });
    const { reconnectToHost } = await import('./host-connection');
    await reconnectToHost();
    const saved = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    expect(saved.pairedHostId).toBe('paired-host');
    // Existing installs are treated as already set up and get an identity
    expect(saved.setupCompleted).toBe(true);
    expect(saved.hostId).toBeString();
  });

  it('connectToHost switches a fresh install to client mode', async () => {
    fs.rmSync(configFile, { force: true });
    const { readAppConfig } = await import('./app-config');
    expect(readAppConfig().setupCompleted).toBe(false);

    const { connectToHost } = await import('./host-connection');
    const result = await connectToHost(`127.0.0.1:${port}`);
    expect(result.ok).toBe(true);

    const saved = readAppConfig();
    expect(saved.mode).toBe('client');
    expect(saved.setupCompleted).toBe(true);
    expect(saved.hostUrl).toBe(`http://127.0.0.1:${port}`);
    expect(saved.pairedHostId).toBe('paired-host');
  });

  it('connectToHost reports an unreachable address', async () => {
    const { connectToHost } = await import('./host-connection');
    const result = await connectToHost('http://192.0.2.1:4317');
    expect(result.ok).toBe(false);
  }, 10_000);
});
