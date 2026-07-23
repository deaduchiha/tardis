import fs from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'

export type AppMode = 'host' | 'client'

export interface AppConfig {
  mode: AppMode
  /** LAN host base URL for clients, e.g. http://192.168.1.20:4317 */
  hostUrl?: string
  /** Port the host HTTP API listens on */
  hostPort: number
  lastVerifiedAt?: string
}

export const DEFAULT_HOST_PORT = 4317

const DEFAULT_CONFIG: AppConfig = {
  mode: 'host',
  hostPort: DEFAULT_HOST_PORT,
}

function configPath() {
  return join(app.getPath('userData'), 'tardis-app-config.json')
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
  }
  fs.writeFileSync(configPath(), `${JSON.stringify(merged, null, 2)}\n`, 'utf8')
  return merged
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
