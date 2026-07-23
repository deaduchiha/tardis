import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getAppConfig: () => ipcRenderer.invoke('app-config:get'),
  setAppConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke('app-config:set', patch),
  getApiBaseUrl: () => ipcRenderer.invoke('app-config:get-api-base-url'),
  testHostHealth: (url?: string) => ipcRenderer.invoke('app-config:test-health', url),
})

window.addEventListener('message', (event) => {
  if (event.data === 'start-orpc-client') {
    const [serverPort] = event.ports
    if (serverPort)
      ipcRenderer.postMessage('start-orpc-server', null, [serverPort])
  }
})
