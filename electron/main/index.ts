/* eslint-disable node/prefer-global/process */
import type { AppConfig } from './app-config'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { onError, ORPCError, ValidationError } from '@orpc/server'
import { RPCHandler } from '@orpc/server/message-port'
import { RequestHeadersPlugin } from '@orpc/server/plugins'
import { app, BrowserWindow, ipcMain, nativeImage, shell } from 'electron'
import z from 'zod'
import icon from '@/public/icon.png?asset'
import { localRouter } from '@/server/api/router'
import { initializeDb } from '@/server/db'
import { startNetworkServer } from '@/server/network'
import { getLogFilePath, logError, logInfo, readLogTail } from '@/server/utils/logger'
import {
  applyBrandingIcon,
  clearCustomLogo,
  getBrandingInfo,
  getLocalApiBaseUrl,
  getNetworkDiagnosticsSnapshot,
  pickAndSaveLogo,
  readAppConfig,
  validateHostUrl,
  windowsFirewallAllowCommand,
  writeAppConfig,
} from './app-config'

const execFileAsync = promisify(execFile)

const localHandler = new RPCHandler(localRouter, {
  plugins: [
    new RequestHeadersPlugin(),
  ],
  clientInterceptors: [
    onError((error) => {
      if (
        error instanceof ORPCError
        && error.code === 'BAD_REQUEST'
        && error.cause instanceof ValidationError
      ) {
        const zodError = new z.ZodError(error.cause.issues as z.core.$ZodIssue[])
        throw new ORPCError('INPUT_VALIDATION_FAILED', {
          status: 422,
          message: z.prettifyError(zodError),
          data: z.flattenError(zodError),
          cause: error.cause,
        })
      }
    }),
  ],
  interceptors: [
    onError((error) => {
      const message = error instanceof Error ? error.message : String(error)
      const cause = error instanceof ORPCError && error.cause instanceof Error
        ? error.cause.message
        : undefined
      logError('ORPC Local Server Error:', message, cause ? `cause=${cause}` : '')
    }),
  ],
})

let mainWindow: BrowserWindow | null
let networkClose: (() => Promise<void>) | null = null

function applyAppIcon() {
  // Prefer sudo-configured branding logo when it's a raster image
  applyBrandingIcon(mainWindow)

  const branding = getBrandingInfo()
  mainWindow?.setTitle(branding.displayName)

  const image = nativeImage.createFromPath(icon)
  if (image.isEmpty())
    return

  if (branding.hasCustomLogo)
    return

  if (process.platform === 'darwin')
    app.dock?.setIcon(image)
}

function createWindow() {
  const branding = getBrandingInfo()
  const image = nativeImage.createFromPath(icon)

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 770,
    show: false,
    autoHideMenuBar: true,
    title: branding.displayName,
    ...(image.isEmpty() ? {} : { icon: image }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL('http://localhost:5173/#/dashboard')
  }
  else {
    mainWindow.loadURL(`file://${join(__dirname, '../renderer/index.html')}#/dashboard`)
  }
}

async function ensureWindowsFirewallRule(port: number) {
  if (process.platform !== 'win32')
    return { attempted: false as const }

  const command = windowsFirewallAllowCommand(port)
  try {
    await execFileAsync('netsh', [
      'advfirewall',
      'firewall',
      'add',
      'rule',
      'name=Tardis Host API',
      'dir=in',
      'action=allow',
      'protocol=TCP',
      `localport=${port}`,
    ], { windowsHide: true, timeout: 15_000 })
    logInfo('Windows firewall rule ensured', { port, command })
    return { attempted: true as const, ok: true as const, command }
  }
  catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    logError('Windows firewall rule failed (may need admin)', { port, command, detail })
    return { attempted: true as const, ok: false as const, command, error: detail }
  }
}

async function testHostHealth(url?: string) {
  const config = readAppConfig()
  const rawBase = url?.trim()
    || (config.mode === 'client' ? config.hostUrl : getLocalApiBaseUrl(config))
    || ''

  const validated = validateHostUrl(rawBase)
  if (!validated.ok) {
    const result = {
      ok: false as const,
      code: validated.code,
      base: rawBase || null,
      error: validated.error,
    }
    logError('Host health check failed', result)
    return result
  }

  const base = validated.url
  try {
    const res = await fetch(`${base}/health`, { method: 'GET' })
    const body = await res.json().catch(() => null)
    if (res.ok) {
      const result = {
        ok: true as const,
        code: 'OK' as const,
        base,
        status: res.status,
        body,
      }
      logInfo('Host health check ok', { base, status: res.status, serverId: (body as { serverId?: string } | null)?.serverId })
      return result
    }

    const result = {
      ok: false as const,
      code: 'HTTP_STATUS' as const,
      base,
      status: res.status,
      body,
      error: `HTTP ${res.status}`,
    }
    logError('Host health check failed', result)
    return result
  }
  catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const result = {
      ok: false as const,
      code: 'NETWORK' as const,
      base,
      error: message,
    }
    logError('Host health check failed', result)
    return result
  }
}

app.whenReady().then(async () => {
  const config = readAppConfig()

  if (config.mode === 'host') {
    try {
      await initializeDb()
      const network = await startNetworkServer({ port: config.hostPort })
      networkClose = network.close
      logInfo('Host mode ready', {
        port: network.port,
        serverId: network.serverId,
        lanAddresses: network.lanAddresses,
      })
      await ensureWindowsFirewallRule(network.port)
    }
    catch (err) {
      logError('Failed to start host mode', err)
    }
  }
  else {
    logInfo('Client mode — skipping local DB init', { hostUrl: config.hostUrl })
  }

  electronApp.setAppUserModelId('com.nikzad-softwares.tardis')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ipcMain.handle('app-config:get', () => readAppConfig())
  ipcMain.handle('app-config:set', (_event, patch: Partial<AppConfig>) => {
    const next = writeAppConfig(patch)
    if (patch.displayName !== undefined)
      mainWindow?.setTitle(getBrandingInfo().displayName)
    return next
  })
  ipcMain.handle('app-config:get-api-base-url', () => {
    try {
      return getLocalApiBaseUrl()
    }
    catch (err) {
      logError('getApiBaseUrl failed', err)
      return ''
    }
  })
  ipcMain.handle('app-config:test-health', (_event, url?: string) => testHostHealth(url))
  ipcMain.handle('app-config:get-app-version', () => app.getVersion())
  ipcMain.handle('app-config:get-network-diagnostics', async () => {
    const snapshot = getNetworkDiagnosticsSnapshot()
    const health = await testHostHealth(
      snapshot.mode === 'client'
        ? (snapshot.hostUrl ?? undefined)
        : `http://127.0.0.1:${snapshot.hostPort}`,
    )
    const logs = readLogTail(80)
    return {
      ...snapshot,
      health,
      logPath: getLogFilePath(),
      recentLog: logs.content,
    }
  })
  ipcMain.handle('app-config:log-client-error', (_event, payload: {
    message?: string
    apiBaseUrl?: string
    context?: string
  }) => {
    logError('Client network error', {
      context: payload?.context ?? 'renderer',
      apiBaseUrl: payload?.apiBaseUrl ?? null,
      message: payload?.message ?? 'unknown',
    })
    return { ok: true as const }
  })
  ipcMain.handle('app-config:get-branding', () => getBrandingInfo())
  ipcMain.handle('app-config:pick-logo', async () => {
    const result = await pickAndSaveLogo()
    if (!('canceled' in result))
      applyAppIcon()
    return result
  })
  ipcMain.handle('app-config:clear-logo', () => {
    const config = clearCustomLogo()
    applyAppIcon()
    return config
  })

  createWindow()
  applyAppIcon()

  ipcMain.on('start-orpc-server', async (event) => {
    const [serverPort] = event.ports
    localHandler.upgrade(serverPort)
    serverPort.start()
    logInfo('Local ORPC (printers) started')
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
      applyAppIcon()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  void networkClose?.().catch(() => {})
})
