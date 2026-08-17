import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getAppConfig: () => ipcRenderer.invoke('app-config:get'),
  setAppConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke('app-config:set', patch),
  getApiBaseUrl: () => ipcRenderer.invoke('app-config:get-api-base-url'),
  testHostHealth: (url?: string) => ipcRenderer.invoke('app-config:test-health', url),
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
})

window.addEventListener('message', (event) => {
  if (event.data === 'start-orpc-client') {
    const [serverPort] = event.ports
    if (serverPort)
      ipcRenderer.postMessage('start-orpc-server', null, [serverPort])
  }
})
