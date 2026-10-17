import type { AppUpdateStatus } from '../shared/update-types'
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getAppConfig: () => ipcRenderer.invoke('app-config:get'),
  setAppConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke('app-config:set', patch),
  getApiBaseUrl: () => ipcRenderer.invoke('app-config:get-api-base-url'),
  testHostHealth: (url?: string) => ipcRenderer.invoke('app-config:test-health', url),
  discoverHosts: () => ipcRenderer.invoke('app-config:discover-hosts'),
  reconnectHost: () => ipcRenderer.invoke('app-config:reconnect'),
  connectHost: (url: string) => ipcRenderer.invoke('app-config:connect-host', url),
  setupAsHost: () => ipcRenderer.invoke('app-config:setup-as-host'),
  restartApp: () => ipcRenderer.invoke('app-config:restart'),
  getAppVersion: () => ipcRenderer.invoke('app-config:get-app-version') as Promise<string>,
  getNetworkDiagnostics: () => ipcRenderer.invoke('app-config:get-network-diagnostics'),
  logClientError: (payload: {
    message?: string
    apiBaseUrl?: string
    context?: string
  }) => ipcRenderer.invoke('app-config:log-client-error', payload),
  getBranding: () => ipcRenderer.invoke('app-config:get-branding'),
  pickLogo: () => ipcRenderer.invoke('app-config:pick-logo'),
  clearLogo: () => ipcRenderer.invoke('app-config:clear-logo'),
  getUpdateStatus: () => ipcRenderer.invoke('app-update:get-status') as Promise<AppUpdateStatus>,
  getUpdateAuthState: () => ipcRenderer.invoke('app-update:get-auth-state') as Promise<{
    configured: boolean
    source: 'env' | 'file' | 'none'
  }>,
  setGithubUpdateToken: (token: string | null) => ipcRenderer.invoke('app-update:set-github-token', token) as Promise<{
    configured: boolean
    source: 'env' | 'file' | 'none'
  }>,
  checkForUpdates: () => ipcRenderer.invoke('app-update:check') as Promise<AppUpdateStatus>,
  installUpdate: () => ipcRenderer.invoke('app-update:install') as Promise<{ ok: boolean, error?: string }>,
  onUpdateStatus: (callback: (status: AppUpdateStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: AppUpdateStatus) => {
      callback(status)
    }
    ipcRenderer.on('app-update:status', listener)
    return () => {
      ipcRenderer.removeListener('app-update:status', listener)
    }
  },
})

window.addEventListener('message', (event) => {
  if (event.data === 'start-orpc-client') {
    const [serverPort] = event.ports
    if (serverPort)
      ipcRenderer.postMessage('start-orpc-server', null, [serverPort])
  }
})
