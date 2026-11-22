import { initializeCustomerClub } from '@/server/services/sms-host';
import type { AppConfig } from './app-config';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { electronApp, is, optimizer } from '@electron-toolkit/utils';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeImage,
  powerMonitor,
  powerSaveBlocker,
  shell,
} from 'electron';
import icon from '@/public/icon.png?asset';
import { setBrandingNameProvider } from '@/server/api/handlers/print-settings';
import { vacuumInto } from '@/server/api/handlers/backup';
import { initializeDb } from '@/server/db';
import { startNetworkServer } from '@/server/network';
import { DISCOVERY_PORT, startDiscoveryResponder } from '@/server/network/discovery';
import { recordAutoBackupResult } from '@/server/utils/auto-backup-status';
import { resolveAutoBackupDir } from '@/server/utils/auto-backup-dir';
import { runAutoBackup } from '@/server/services/auto-backup';
import { initializeShopSync } from '@/server/services/shop-sync-host';
import { getDbPaths } from '@/server/utils/platform-dir';
import { getLogFilePath, logError, logInfo, readLogTail } from '@/server/utils/logger';
import {
  applyBrandingIcon,
  clearCustomLogo,
  getBrandingInfo,
  getLocalApiBaseUrl,
  getMachineName,
  getNetworkDiagnosticsSnapshot,
  pickAndSaveLogo,
  readAppConfig,
  validateHostUrl,
  windowsFirewallAllowCommand,
  writeAppConfig,
} from './app-config';
import { setupAutoUpdater } from './auto-update';
import { connectToHost, discoverAllHosts, reconnectToHost } from './host-connection';

const execFileAsync = promisify(execFile);

let mainWindow: BrowserWindow | null;
let networkClose: (() => Promise<void>) | null = null;
let discoveryClose: (() => Promise<void>) | null = null;

function applyAppIcon() {
  // Prefer sudo-configured branding logo when it's a raster image
  applyBrandingIcon(mainWindow);

  const branding = getBrandingInfo();
  mainWindow?.setTitle(branding.displayName);

  const image = nativeImage.createFromPath(icon);
  if (image.isEmpty()) return;

  if (branding.hasCustomLogo) return;

  if (process.platform === 'darwin') app.dock?.setIcon(image);
}

function createWindow() {
  const branding = getBrandingInfo();
  const image = nativeImage.createFromPath(icon);

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 770,
    show: false,
    autoHideMenuBar: true,
    title: branding.displayName,
    ...(image.isEmpty() ? {} : { icon: image }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Never open new windows in-app; hand web links to the system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalWebUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  // The renderer is a hash-routed SPA, so any real navigation is unexpected
  mainWindow.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    if (isExternalWebUrl(url)) void shell.openExternal(url);
  });

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}#/dashboard`);
  } else {
    void mainWindow.loadFile(join(import.meta.dirname, '../renderer/index.html'), {
      hash: '/dashboard',
    });
  }
}

function isExternalWebUrl(url: string) {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

const FIREWALL_RULES = [
  { name: 'Tardis Host API', protocol: 'TCP', port: (apiPort: number) => apiPort },
  { name: 'Tardis Discovery', protocol: 'UDP', port: () => DISCOVERY_PORT },
] as const;

/**
 * Allow inbound API + discovery on every network profile. Wi‑Fi networks are
 * often classified as "Public" by Windows, so `profile=any` matters. The NSIS
 * installer adds the same rules with admin rights; this is a best-effort retry.
 */
async function ensureWindowsFirewallRule(port: number) {
  if (process.platform !== 'win32') return { attempted: false as const };

  const command = windowsFirewallAllowCommand(port);
  try {
    for (const rule of FIREWALL_RULES) {
      await execFileAsync(
        'netsh',
        ['advfirewall', 'firewall', 'delete', 'rule', `name=${rule.name}`],
        { windowsHide: true, timeout: 15_000 },
      ).catch(() => {});
      await execFileAsync(
        'netsh',
        [
          'advfirewall',
          'firewall',
          'add',
          'rule',
          `name=${rule.name}`,
          'dir=in',
          'action=allow',
          `protocol=${rule.protocol}`,
          `localport=${rule.port(port)}`,
          'profile=any',
        ],
        { windowsHide: true, timeout: 15_000 },
      );
    }
    logInfo('Windows firewall rules ensured', { port, command });
    return { attempted: true as const, ok: true as const, command };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    logError('Windows firewall rule failed (may need admin)', { port, command, detail });
    return { attempted: true as const, ok: false as const, command, error: detail };
  }
}

async function testHostHealth(url?: string) {
  const config = readAppConfig();
  const rawBase =
    url?.trim() || (config.mode === 'client' ? config.hostUrl : getLocalApiBaseUrl(config)) || '';

  const validated = validateHostUrl(rawBase);
  if (!validated.ok) {
    const result = {
      ok: false as const,
      code: validated.code,
      base: rawBase || null,
      error: validated.error,
    };
    logError('Host health check failed', result);
    return result;
  }

  const base = validated.url;
  try {
    const res = await fetch(`${base}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(4_000),
    });
    const body = await res.json().catch(() => null);
    if (res.ok) {
      const result = {
        ok: true as const,
        code: 'OK' as const,
        base,
        status: res.status,
        body,
      };
      return result;
    }

    const result = {
      ok: false as const,
      code: 'HTTP_STATUS' as const,
      base,
      status: res.status,
      body,
      error: `HTTP ${res.status}`,
    };
    logError('Host health check failed', result);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const result = {
      ok: false as const,
      code: 'NETWORK' as const,
      base,
      error: message,
    };
    logError('Host health check failed', result);
    return result;
  }
}

// A second instance would fight over the API/discovery ports and the DB
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(bootstrap);
}

const AUTO_BACKUP_CHECK_MS = 3 * 60 * 60 * 1000;

/** Daily copy into the folder the owner picked (read each time, so a new pick applies). */
async function autoBackup() {
  const dbPath = getDbPaths();
  if (!fs.existsSync(dbPath)) return;
  try {
    // null means today's copy already exists, which is also fine
    await runAutoBackup(resolveAutoBackupDir().dir, basename(dbPath), vacuumInto);
    recordAutoBackupResult({ ok: true });
  } catch (err) {
    logError('Auto backup failed', err);
    recordAutoBackupResult({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function bootstrap() {
  electronApp.setAppUserModelId('com.nikzad-softwares.tardis');

  const config = readAppConfig();

  if (!config.setupCompleted) {
    logInfo('First run — waiting for setup screen', { hostId: config.hostId });
  } else if (config.mode === 'host') {
    // Receipts printed for every PC use the host's branding name
    setBrandingNameProvider(() => getBrandingInfo().displayName);
    try {
      // Copy first: a bad upgrade must not be the only copy of the day
      await autoBackup();
      await initializeDb();
      const network = await startNetworkServer({
        port: config.hostPort,
        hostId: config.hostId,
        hostName: getMachineName(),
      });
      networkClose = network.close;
      logInfo('Host mode ready', {
        port: network.port,
        hostId: config.hostId,
        lanAddresses: network.lanAddresses,
      });
      await ensureWindowsFirewallRule(network.port);
      // Read-only copy for the online dashboard; does nothing until an admin links it in Settings
      initializeShopSync();
      await initializeCustomerClub();
      // The host stays on for weeks; it does nothing until the newest copy is a day old
      setInterval(() => void autoBackup(), AUTO_BACKUP_CHECK_MS);
      // Keep the host reachable for Wi‑Fi clients
      powerSaveBlocker.start('prevent-app-suspension');
    } catch (err) {
      logError('Failed to start host mode', err);
      dialog.showErrorBox(
        'Tardis',
        'راه‌اندازی دیتابیس ناموفق بود. اطلاعات شما دست‌نخورده است و پشتیبان امروز گرفته شده. لطفاً با پشتیبانی تماس بگیرید.\n\n' +
          (err instanceof Error ? err.message : String(err)),
      );
    }

    try {
      const discovery = await startDiscoveryResponder({
        hostId: config.hostId,
        hostName: getMachineName(),
        apiPort: config.hostPort,
        version: app.getVersion(),
        onError: (err) => logError('Discovery responder error', err),
      });
      discoveryClose = discovery.close;
      logInfo('Discovery responder listening', { port: discovery.port });
    } catch (err) {
      // Clients still find the host via subnet scan
      logError('Failed to start discovery responder', err);
    }
  } else {
    logInfo('Client mode — skipping local DB init', { hostUrl: config.hostUrl });
    // Find the host early (its IP may have changed while we were off)
    void reconnectToHost();
  }

  powerMonitor.on('resume', () => {
    if (readAppConfig().mode === 'client') void reconnectToHost();
  });

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  ipcMain.handle('app-config:get', () => readAppConfig());
  ipcMain.handle('app-config:set', (_event, patch: Partial<AppConfig>) => {
    const next = writeAppConfig(patch);
    if (patch.displayName !== undefined) mainWindow?.setTitle(getBrandingInfo().displayName);
    return next;
  });
  ipcMain.handle('app-config:get-api-base-url', () => {
    try {
      return getLocalApiBaseUrl();
    } catch (err) {
      logError('getApiBaseUrl failed', err);
      return '';
    }
  });
  ipcMain.handle('app-config:test-health', (_event, url?: string) => testHostHealth(url));
  ipcMain.handle('app-config:discover-hosts', () => discoverAllHosts());
  ipcMain.handle('app-config:reconnect', () => reconnectToHost());
  ipcMain.handle('app-config:connect-host', async (_event, url: string) => {
    const result = await connectToHost(url);
    // A running host server/DB must be shut down → restart into client mode
    if (result.ok && networkClose) setTimeout(relaunch, 300);
    return result;
  });
  ipcMain.handle('app-config:setup-as-host', () => {
    writeAppConfig({ mode: 'host', setupCompleted: true });
    setTimeout(relaunch, 300);
    return { ok: true as const };
  });
  ipcMain.handle('app-config:restart', () => {
    setTimeout(relaunch, 300);
    return { ok: true as const };
  });
  ipcMain.handle('app-config:get-app-version', () => app.getVersion());
  ipcMain.handle('app-config:get-network-diagnostics', async () => {
    const snapshot = getNetworkDiagnosticsSnapshot();
    const health = await testHostHealth(
      snapshot.mode === 'client'
        ? (snapshot.hostUrl ?? undefined)
        : `http://127.0.0.1:${snapshot.hostPort}`,
    );
    const logs = readLogTail(80);
    return {
      ...snapshot,
      health,
      logPath: getLogFilePath(),
      recentLog: logs.content,
    };
  });
  ipcMain.handle(
    'app-config:log-client-error',
    (
      _event,
      payload: {
        message?: string;
        apiBaseUrl?: string;
        context?: string;
        stack?: string;
      },
    ) => {
      logError('Client network error', {
        context: payload?.context ?? 'renderer',
        apiBaseUrl: payload?.apiBaseUrl ?? null,
        message: payload?.message ?? 'unknown',
        stack: payload?.stack,
      });
      return { ok: true as const };
    },
  );
  ipcMain.handle('app-config:get-branding', () => getBrandingInfo());
  ipcMain.handle('app-config:pick-logo', async () => {
    const result = await pickAndSaveLogo();
    if (!('canceled' in result)) applyAppIcon();
    return result;
  });
  ipcMain.handle('app-config:clear-logo', () => {
    const config = clearCustomLogo();
    applyAppIcon();
    return config;
  });

  createWindow();
  applyAppIcon();
  setupAutoUpdater(() => mainWindow);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      applyAppIcon();
    }
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Release the API port and discovery socket before exiting (bounded, so quit never hangs)
let cleanupStarted = false;
app.on('before-quit', (event) => {
  if (cleanupStarted || (!networkClose && !discoveryClose)) return;
  event.preventDefault();
  cleanupStarted = true;
  const timeout = new Promise((resolve) => setTimeout(resolve, 3_000));
  void Promise.race([Promise.allSettled([networkClose?.(), discoveryClose?.()]), timeout]).finally(
    () => app.quit(),
  );
});

function relaunch() {
  app.relaunch();
  app.quit();
}
