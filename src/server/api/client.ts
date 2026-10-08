import type { InferRouterInputs, InferRouterOutputs, RouterClient } from '@orpc/server'
import type { LocalRouter, Router } from '@/server/api/router'
import { createORPCClient } from '@orpc/client'
import { RPCLink as FetchRPCLink } from '@orpc/client/fetch'
import { RPCLink as MessagePortRPCLink } from '@orpc/client/message-port'
import { createTanstackQueryUtils } from '@orpc/tanstack-query'
import { getAuthToken } from '@/lib/auth'

export interface HostHealthResult {
  ok: boolean
  code?: 'EMPTY_URL' | 'INVALID_URL' | 'HTTP_STATUS' | 'NETWORK' | 'OK'
  base?: string | null
  status?: number
  body?: unknown
  error?: string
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
      getAppConfig: () => Promise<{
        mode: 'host' | 'client'
        hostUrl?: string
        hostPort: number
        lastVerifiedAt?: string
        displayName?: string
        logoFileName?: string
      }>
      setAppConfig: (patch: Record<string, unknown>) => Promise<{
        mode: 'host' | 'client'
        hostUrl?: string
        hostPort: number
        lastVerifiedAt?: string
        displayName?: string
        logoFileName?: string
      }>
      getApiBaseUrl: () => Promise<string>
      testHostHealth: (url?: string) => Promise<HostHealthResult>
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

const httpLink = new FetchRPCLink({
  url: async () => `${await resolveApiBaseUrl()}/rpc`,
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
