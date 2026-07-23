import fs from 'node:fs'
import { extname, join } from 'node:path'
import process from 'node:process'
import { app, dialog, nativeImage } from 'electron'

export type AppMode = 'host' | 'client'

export interface AppConfig {
  mode: AppMode
  /** LAN host base URL for clients, e.g. http://192.168.1.20:4317 */
  hostUrl?: string
  /** Port the host HTTP API listens on */
  hostPort: number
  lastVerifiedAt?: string
  /** UI / window display name (e.g. تاردیس) */
  displayName?: string
  /** Filename under userData/branding/ for custom logo */
  logoFileName?: string
}

export interface BrandingInfo {
  displayName: string
  /** data: URL for <img>, or null to use built-in /logo.svg */
  logoDataUrl: string | null
  hasCustomLogo: boolean
}

export const DEFAULT_HOST_PORT = 4317
export const DEFAULT_DISPLAY_NAME = 'تاردیس'

const DEFAULT_CONFIG: AppConfig = {
  mode: 'host',
  hostPort: DEFAULT_HOST_PORT,
  displayName: DEFAULT_DISPLAY_NAME,
}

const LOGO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
}

function configPath() {
  return join(app.getPath('userData'), 'tardis-app-config.json')
}

export function brandingDir() {
  const dir = join(app.getPath('userData'), 'branding')
  if (!fs.existsSync(dir))
    fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function readAppConfig(): AppConfig {
  try {
    const raw = fs.readFileSync(configPath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<AppConfig>
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      hostPort: typeof parsed.hostPort === 'number' && parsed.hostPort > 0
        ? parsed.hostPort
        : DEFAULT_HOST_PORT,
      mode: parsed.mode === 'client' ? 'client' : 'host',
      displayName: typeof parsed.displayName === 'string' && parsed.displayName.trim()
        ? parsed.displayName.trim()
        : DEFAULT_DISPLAY_NAME,
      logoFileName: typeof parsed.logoFileName === 'string' && parsed.logoFileName
        ? parsed.logoFileName
        : undefined,
    }
  }
  catch {
    return { ...DEFAULT_CONFIG }
  }
}

export function writeAppConfig(next: Partial<AppConfig>): AppConfig {
  const current = readAppConfig()
  const merged: AppConfig = {
    ...current,
    ...next,
    hostPort: next.hostPort && next.hostPort > 0 ? next.hostPort : current.hostPort,
    mode: next.mode === 'client' || next.mode === 'host' ? next.mode : current.mode,
    displayName: next.displayName !== undefined
      ? (next.displayName.trim() || DEFAULT_DISPLAY_NAME)
      : current.displayName,
    logoFileName: next.logoFileName !== undefined
      ? (next.logoFileName || undefined)
      : current.logoFileName,
  }
  // Allow clearing logo with empty string
  if (next.logoFileName === '' || next.logoFileName === null)
    delete merged.logoFileName

  fs.writeFileSync(configPath(), `${JSON.stringify(merged, null, 2)}\n`, 'utf8')
  return readAppConfig()
}

export function getLocalApiBaseUrl(config: AppConfig = readAppConfig()): string {
  if (config.mode === 'client') {
    const url = config.hostUrl?.trim()
    if (!url)
      throw new Error('Host URL is not configured')
    return url.replace(/\/+$/, '')
  }
  return `http://127.0.0.1:${config.hostPort}`
}

export function getLogoFilePath(config: AppConfig = readAppConfig()): string | null {
  if (!config.logoFileName)
    return null
  const path = join(brandingDir(), config.logoFileName)
  return fs.existsSync(path) ? path : null
}

export function getBrandingInfo(): BrandingInfo {
  const config = readAppConfig()
  const logoPath = getLogoFilePath(config)
  let logoDataUrl: string | null = null

  if (logoPath) {
    try {
      const ext = extname(logoPath).toLowerCase()
      const mime = LOGO_MIME[ext] ?? 'application/octet-stream'
      const buf = fs.readFileSync(logoPath)
      logoDataUrl = `data:${mime};base64,${buf.toString('base64')}`
    }
    catch {
      logoDataUrl = null
    }
  }

  return {
    displayName: config.displayName?.trim() || DEFAULT_DISPLAY_NAME,
    logoDataUrl,
    hasCustomLogo: Boolean(logoDataUrl),
  }
}

export async function pickAndSaveLogo(): Promise<AppConfig | { canceled: true }> {
  const result = await dialog.showOpenDialog({
    title: 'انتخاب لوگو',
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'] },
    ],
  })

  if (result.canceled || !result.filePaths[0])
    return { canceled: true }

  const source = result.filePaths[0]!
  const ext = extname(source).toLowerCase() || '.png'
  const destName = `logo${ext}`
  const dest = join(brandingDir(), destName)

  // Remove previous logo files
  for (const file of fs.readdirSync(brandingDir())) {
    if (file.startsWith('logo.'))
      fs.unlinkSync(join(brandingDir(), file))
  }

  fs.copyFileSync(source, dest)
  return writeAppConfig({ logoFileName: destName })
}

export function clearCustomLogo(): AppConfig {
  const dir = brandingDir()
  for (const file of fs.readdirSync(dir)) {
    if (file.startsWith('logo.'))
      fs.unlinkSync(join(dir, file))
  }
  return writeAppConfig({ logoFileName: '' })
}

/** Apply custom PNG/JPEG logo to dock / window when possible. */
export function applyBrandingIcon(win?: Electron.BrowserWindow | null) {
  const logoPath = getLogoFilePath()
  if (!logoPath)
    return

  const ext = extname(logoPath).toLowerCase()
  if (ext === '.svg' || ext === '.gif')
    return

  const image = nativeImage.createFromPath(logoPath)
  if (image.isEmpty())
    return

  if (process.platform === 'darwin')
    app.dock?.setIcon(image)
  win?.setIcon(image)
}
