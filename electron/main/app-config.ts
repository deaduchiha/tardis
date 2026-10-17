import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { hostname } from 'node:os';
import { extname, join } from 'node:path';
import process from 'node:process';
import { app, dialog, nativeImage } from 'electron';
import { listLanIpv4Addresses } from '@/server/network';
import { DISCOVERY_PORT } from '@/server/network/discovery';

export type AppMode = 'host' | 'client';

export type HostHealthCode = 'EMPTY_URL' | 'INVALID_URL' | 'HTTP_STATUS' | 'NETWORK' | 'OK';

export interface AppConfig {
  mode: AppMode;
  /** LAN host base URL for clients, e.g. http://192.168.1.20:4317 */
  hostUrl?: string;
  /** Port the host HTTP API listens on */
  hostPort: number;
  lastVerifiedAt?: string;
  /** UI / window display name (e.g. تاردیس) */
  displayName?: string;
  /** Filename under userData/branding/ for custom logo */
  logoFileName?: string;
  /** Persistent identity of this machine when it acts as host (survives IP changes) */
  hostId: string;
  /** Client: `hostId` of the host this client belongs to */
  pairedHostId?: string;
  /** Client: host computer name, used to find it again by name */
  pairedHostName?: string;
  /** False until the first-run setup screen chose host or client */
  setupCompleted: boolean;
}

export interface BrandingInfo {
  displayName: string;
  /** data: URL for <img>, or null to use built-in /logo.svg */
  logoDataUrl: string | null;
  hasCustomLogo: boolean;
}

export const DEFAULT_HOST_PORT = 4317;
export const DEFAULT_DISPLAY_NAME = 'تاردیس';

const DEFAULT_CONFIG: Omit<AppConfig, 'hostId'> = {
  mode: 'host',
  hostPort: DEFAULT_HOST_PORT,
  displayName: DEFAULT_DISPLAY_NAME,
  setupCompleted: false,
};

const LOGO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
};

/**
 * Normalize common LAN host URL mistakes into `http://host:port`.
 * Returns null when empty after trim.
 */
export function normalizeHostUrl(raw: string | undefined | null): string | null {
  let value = (raw ?? '').trim();
  if (!value) return null;

  value = value.replace(/\/+$/, '');

  // http:192.168.1.1:4317 → http://192.168.1.1:4317
  if (/^https?:[^/]/i.test(value)) value = value.replace(/^(https?):/i, '$1://');

  // 192.168.1.1:4317 or hostname:4317 → http://...
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `http://${value}`;

  return value.replace(/\/+$/, '');
}

export function validateHostUrl(raw: string | undefined | null):
  | {
      ok: true;
      url: string;
    }
  | {
      ok: false;
      code: 'EMPTY_URL' | 'INVALID_URL';
      error: string;
    } {
  const normalized = normalizeHostUrl(raw);
  if (!normalized) {
    return {
      ok: false,
      code: 'EMPTY_URL',
      error: 'آدرس میزبان خالی است. مثال: http://192.168.1.20:4317',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      ok: false,
      code: 'INVALID_URL',
      error: `آدرس میزبان نامعتبر است: ${normalized}`,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'INVALID_URL',
      error: 'فقط http یا https مجاز است (روی شبکه محلی معمولاً http).',
    };
  }

  if (!parsed.hostname) {
    return {
      ok: false,
      code: 'INVALID_URL',
      error: `آدرس میزبان نامعتبر است: ${normalized}`,
    };
  }

  const port = parsed.port ? `:${parsed.port}` : '';
  return {
    ok: true,
    url: `${parsed.protocol}//${parsed.hostname}${port}`,
  };
}

export function windowsFirewallAllowCommand(port: number): string {
  return [
    `netsh advfirewall firewall add rule name="Tardis Host API" dir=in action=allow protocol=TCP localport=${port} profile=any`,
    `netsh advfirewall firewall add rule name="Tardis Discovery" dir=in action=allow protocol=UDP localport=${DISCOVERY_PORT} profile=any`,
  ].join(' && ');
}

export function getMachineName(): string {
  try {
    return hostname();
  } catch {
    return '';
  }
}

function configPath() {
  return join(app.getPath('userData'), 'tardis-app-config.json');
}

export function brandingDir() {
  const dir = join(app.getPath('userData'), 'branding');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function parseConfigFile(): Partial<AppConfig> | null {
  try {
    return JSON.parse(fs.readFileSync(configPath(), 'utf8')) as Partial<AppConfig>;
  } catch {
    return null;
  }
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function readAppConfig(): AppConfig {
  const parsed = parseConfigFile();
  if (!parsed) {
    // First run: give this machine a stable identity right away
    const fresh: AppConfig = { ...DEFAULT_CONFIG, hostId: randomUUID() };
    persist(fresh);
    return fresh;
  }

  const hostUrlRaw = typeof parsed.hostUrl === 'string' ? parsed.hostUrl : undefined;
  const normalizedHost = hostUrlRaw ? (normalizeHostUrl(hostUrlRaw) ?? undefined) : undefined;
  const config: AppConfig = {
    ...DEFAULT_CONFIG,
    ...parsed,
    hostUrl: normalizedHost,
    hostPort:
      typeof parsed.hostPort === 'number' && parsed.hostPort > 0
        ? parsed.hostPort
        : DEFAULT_HOST_PORT,
    mode: parsed.mode === 'client' ? 'client' : 'host',
    displayName:
      typeof parsed.displayName === 'string' && parsed.displayName.trim()
        ? parsed.displayName.trim()
        : DEFAULT_DISPLAY_NAME,
    logoFileName:
      typeof parsed.logoFileName === 'string' && parsed.logoFileName
        ? parsed.logoFileName
        : undefined,
    hostId: optionalString(parsed.hostId) ?? randomUUID(),
    pairedHostId: optionalString(parsed.pairedHostId),
    pairedHostName: optionalString(parsed.pairedHostName),
    // Installs from before the setup screen existed are already configured
    setupCompleted: parsed.setupCompleted !== false,
  };

  if (!parsed.hostId || parsed.setupCompleted === undefined) persist(config);
  return config;
}

function persist(config: AppConfig) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(configPath(), `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  } catch {
    // Read-only profile; identity will be regenerated next time
  }
}

export function writeAppConfig(next: Partial<AppConfig>): AppConfig {
  const current = readAppConfig();

  let nextHostUrl = current.hostUrl;
  if (next.hostUrl !== undefined) {
    if (next.hostUrl.trim() === '') {
      nextHostUrl = undefined;
    } else {
      const validated = validateHostUrl(next.hostUrl);
      if (!validated.ok) throw new Error(validated.error);
      nextHostUrl = validated.url;
    }
  }

  const merged: AppConfig = {
    ...current,
    ...next,
    hostUrl: nextHostUrl,
    hostPort: next.hostPort && next.hostPort > 0 ? next.hostPort : current.hostPort,
    mode: next.mode === 'client' || next.mode === 'host' ? next.mode : current.mode,
    displayName:
      next.displayName !== undefined
        ? next.displayName.trim() || DEFAULT_DISPLAY_NAME
        : current.displayName,
    logoFileName:
      next.logoFileName !== undefined ? next.logoFileName || undefined : current.logoFileName,
    // Identity is never changed from outside
    hostId: current.hostId,
  };
  if (next.logoFileName === '' || next.logoFileName === null) delete merged.logoFileName;
  if (nextHostUrl === undefined) delete merged.hostUrl;

  for (const key of ['pairedHostId', 'pairedHostName'] as const) {
    if (merged[key] === '' || merged[key] === null) delete merged[key];
  }

  fs.writeFileSync(configPath(), `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  return readAppConfig();
}

export function getLocalApiBaseUrl(config: AppConfig = readAppConfig()): string {
  if (config.mode === 'client') {
    const validated = validateHostUrl(config.hostUrl);
    if (!validated.ok) throw new Error(validated.error);
    return validated.url;
  }
  return `http://127.0.0.1:${config.hostPort}`;
}

export function getNetworkDiagnosticsSnapshot() {
  const config = readAppConfig();
  const lanAddresses = listLanIpv4Addresses();
  let resolvedBaseUrl: string | null = null;
  let resolveError: string | null = null;
  try {
    resolvedBaseUrl = getLocalApiBaseUrl(config);
  } catch (err) {
    resolveError = err instanceof Error ? err.message : String(err);
  }

  return {
    mode: config.mode,
    hostPort: config.hostPort,
    hostUrl: config.hostUrl ?? null,
    listenHost: '0.0.0.0',
    lanAddresses,
    clientUrls: lanAddresses.map((ip) => `http://${ip}:${config.hostPort}`),
    resolvedBaseUrl,
    resolveError,
    firewallCommand: windowsFirewallAllowCommand(config.hostPort),
    platform: process.platform,
  };
}

export function getLogoFilePath(config: AppConfig = readAppConfig()): string | null {
  if (!config.logoFileName) return null;
  const path = join(brandingDir(), config.logoFileName);
  return fs.existsSync(path) ? path : null;
}

export function getBrandingInfo(): BrandingInfo {
  const config = readAppConfig();
  const logoPath = getLogoFilePath(config);
  let logoDataUrl: string | null = null;

  if (logoPath) {
    try {
      const ext = extname(logoPath).toLowerCase();
      const mime = LOGO_MIME[ext] ?? 'application/octet-stream';
      const buf = fs.readFileSync(logoPath);
      logoDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      logoDataUrl = null;
    }
  }

  return {
    displayName: config.displayName?.trim() || DEFAULT_DISPLAY_NAME,
    logoDataUrl,
    hasCustomLogo: Boolean(logoDataUrl),
  };
}

export async function pickAndSaveLogo(): Promise<AppConfig | { canceled: true }> {
  const result = await dialog.showOpenDialog({
    title: 'انتخاب لوگو',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'] }],
  });

  if (result.canceled || !result.filePaths[0]) return { canceled: true };

  const source = result.filePaths[0]!;
  const ext = extname(source).toLowerCase() || '.png';
  const destName = `logo${ext}`;
  const dest = join(brandingDir(), destName);

  for (const file of fs.readdirSync(brandingDir())) {
    if (file.startsWith('logo.')) fs.unlinkSync(join(brandingDir(), file));
  }

  fs.copyFileSync(source, dest);
  return writeAppConfig({ logoFileName: destName });
}

export function clearCustomLogo(): AppConfig {
  const dir = brandingDir();
  for (const file of fs.readdirSync(dir)) {
    if (file.startsWith('logo.')) fs.unlinkSync(join(dir, file));
  }
  return writeAppConfig({ logoFileName: '' });
}

/** Apply custom PNG/JPEG logo to dock / window when possible. */
export function applyBrandingIcon(win?: Electron.BrowserWindow | null) {
  const logoPath = getLogoFilePath();
  if (!logoPath) return;

  const ext = extname(logoPath).toLowerCase();
  if (ext === '.svg' || ext === '.gif') return;

  const image = nativeImage.createFromPath(logoPath);
  if (image.isEmpty()) return;

  if (process.platform === 'darwin') app.dock?.setIcon(image);
  win?.setIcon(image);
}
