import type { InferRouterInputs, InferRouterOutputs, RouterClient } from '@orpc/server'
import type { LocalRouter, Router } from '@/server/api/router'
import { createORPCClient } from '@orpc/client'
import { RPCLink as FetchRPCLink } from '@orpc/client/fetch'
import { RPCLink as MessagePortRPCLink } from '@orpc/client/message-port'
import { createTanstackQueryUtils } from '@orpc/tanstack-query'
import { getAuthToken } from '@/lib/auth'
import { isLikelyNetworkError } from '@/lib/network-error'

export interface HostHealthResult {
  ok: boolean
  code?: 'EMPTY_URL' | 'INVALID_URL' | 'HTTP_STATUS' | 'NETWORK' | 'OK'
  base?: string | null
  status?: number
  body?: unknown
  error?: string
}

export type DiscoverySource = 'last-url' | 'hostname' | 'broadcast' | 'subnet-scan' | 'manual'

export interface DiscoveredHost {
  hostId: string
  hostName: string | null
  url: string
  address: string
  port: number
  version: string | null
  source: DiscoverySource
}

export type ReconnectResult
  = | { ok: true, changed: boolean, hostUrl: string | null }
    | { ok: false, reason: 'none' | 'paired-not-found' | 'ambiguous' | 'verify-failed', found: DiscoveredHost[] }

export type ConnectHostResult
  = | { ok: true, host: DiscoveredHost, modeChanged: boolean }
    | { ok: false, error: string }

export interface AppConfigView {
  mode: 'host' | 'client'
  hostUrl?: string
  hostPort: number
  lastVerifiedAt?: string
  displayName?: string
  logoFileName?: string
  hostId: string
  pairedHostId?: string
  pairedHostName?: string
  setupCompleted: boolean
}

export interface NetworkDiagnostics {
  mode: 'host' | 'client'
  hostPort: number
  hostUrl: string | null
  listenHost: string
  lanAddresses: string[]
  clientUrls: string[]
  resolvedBaseUrl: string | null
  resolveError: string | null
  firewallCommand: string
  platform: string
  health: HostHealthResult
  logPath: string
  recentLog: string
}

export type AppUpdateStatus
  = | { status: 'idle' }
    | { status: 'disabled', reason: string }
    | { status: 'checking' }
    | { status: 'available', version: string }
    | { status: 'not-available', version: string }
    | { status: 'downloading', percent: number, version?: string }
    | { status: 'downloaded', version: string }
    | { status: 'error', message: string }

export type UpdateAuthState
  = | { configured: true, source: 'env' | 'file' }
    | { configured: false, source: 'none' }

declare global {
  interface Window {
    electronAPI?: {
      isElectron: boolean
      getAppConfig: () => Promise<AppConfigView>
      setAppConfig: (patch: Record<string, unknown>) => Promise<AppConfigView>
      getApiBaseUrl: () => Promise<string>
      testHostHealth: (url?: string) => Promise<HostHealthResult>
      discoverHosts: () => Promise<DiscoveredHost[]>
      reconnectHost: () => Promise<ReconnectResult>
      connectHost: (url: string) => Promise<ConnectHostResult>
      setupAsHost: () => Promise<{ ok: true }>
      restartApp: () => Promise<{ ok: true }>
      getAppVersion: () => Promise<string>
      getNetworkDiagnostics: () => Promise<NetworkDiagnostics>
      logClientError: (payload: {
        message?: string
        apiBaseUrl?: string
        context?: string
      }) => Promise<{ ok: boolean }>
      getBranding: () => Promise<{
        displayName: string
        logoDataUrl: string | null
        hasCustomLogo: boolean
      }>
      pickLogo: () => Promise<
        | { canceled: true }
        | {
          mode: 'host' | 'client'
          hostUrl?: string
          hostPort: number
          displayName?: string
          logoFileName?: string
        }
      >
      clearLogo: () => Promise<{
        mode: 'host' | 'client'
        hostUrl?: string
        hostPort: number
        displayName?: string
        logoFileName?: string
      }>
      getUpdateStatus: () => Promise<AppUpdateStatus>
      getUpdateAuthState: () => Promise<UpdateAuthState>
      setGithubUpdateToken: (token: string | null) => Promise<UpdateAuthState>
      checkForUpdates: () => Promise<AppUpdateStatus>
      installUpdate: () => Promise<{ ok: boolean, error?: string }>
      onUpdateStatus: (callback: (status: AppUpdateStatus) => void) => () => void
    }
  }
}

let cachedBaseUrl: string | null = null

export async function resolveApiBaseUrl(): Promise<string> {
  if (cachedBaseUrl)
    return cachedBaseUrl
  if (window.electronAPI?.getApiBaseUrl) {
    cachedBaseUrl = await window.electronAPI.getApiBaseUrl()
    return cachedBaseUrl
  }
  cachedBaseUrl = 'http://127.0.0.1:4317'
  return cachedBaseUrl
}

export function clearApiBaseUrlCache() {
  cachedBaseUrl = null
}

/**
 * On a network failure (host IP changed, Wi‑Fi blip) ask the main process to
 * find the host again, then retry the request once against the new address.
 */
async function fetchWithReconnect(request: Request): Promise<Response> {
  const retryCopy = request.clone()
  try {
    return await fetch(request)
  }
  catch (err) {
    if (request.signal.aborted || !window.electronAPI?.reconnectHost || !isLikelyNetworkError(err))
      throw err
    const result = await window.electronAPI.reconnectHost().catch(() => null)
    if (!result?.ok)
      throw err
    const oldBase = cachedBaseUrl
    clearApiBaseUrlCache()
    const newBase = await resolveApiBaseUrl()
    const url = oldBase && newBase && retryCopy.url.startsWith(oldBase)
      ? newBase + retryCopy.url.slice(oldBase.length)
      : retryCopy.url
    const hasBody = retryCopy.method !== 'GET' && retryCopy.method !== 'HEAD'
    return fetch(url, {
      method: retryCopy.method,
      headers: retryCopy.headers,
      body: hasBody ? await retryCopy.arrayBuffer() : undefined,
      signal: retryCopy.signal,
    })
  }
}

const httpLink = new FetchRPCLink({
  url: async () => `${await resolveApiBaseUrl()}/rpc`,
  fetch: request => fetchWithReconnect(request),
  headers: () => {
    const token = getAuthToken()
    return token ? { Authorization: `Bearer ${token}` } : {}
  },
})

export const api: RouterClient<Router> = createORPCClient(httpLink)
export const apiClient = createTanstackQueryUtils(api)

/** Local Electron message-port client for printers / local print only. */
const { port1: clientPort, port2: serverPort } = new MessageChannel()
window.postMessage('start-orpc-client', '*', [serverPort])

const localLink = new MessagePortRPCLink({
  port: clientPort,
})
clientPort.start()

export const localApi: RouterClient<LocalRouter> = createORPCClient(localLink)
export const localApiClient = createTanstackQueryUtils(localApi)

export type ApiClientInputs = InferRouterInputs<Router>
export type ApiClientOutputs = InferRouterOutputs<Router>
