/* eslint-disable node/prefer-global/process */
import type { AppConfig } from './app-config'
import { join } from 'node:path'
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
import { logError, logInfo } from '@/server/utils/logger'
import {
  applyBrandingIcon,
  clearCustomLogo,
  getBrandingInfo,
  getLocalApiBaseUrl,
  pickAndSaveLogo,
  readAppConfig,
  writeAppConfig,
} from './app-config'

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

async function testHostHealth(url?: string) {
  const config = readAppConfig()
  const base = (url?.trim() || (config.mode === 'client' ? config.hostUrl : getLocalApiBaseUrl(config)) || '')
    .replace(/\/+$/, '')
  if (!base) {
    return { ok: false as const, error: 'Host URL is empty' }
  }
  try {
    const res = await fetch(`${base}/health`, { method: 'GET' })
    const body = await res.json().catch(() => null)
    return {
      ok: res.ok,
      status: res.status,
      body,
      error: res.ok ? undefined : `HTTP ${res.status}`,
    }
  }
  catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

app.whenReady().then(async () => {
  const config = readAppConfig()

  if (config.mode === 'host') {
    try {
      await initializeDb()
      const network = await startNetworkServer({ port: config.hostPort })
      networkClose = network.close
      logInfo('Host mode ready', { port: network.port, serverId: network.serverId })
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
    catch {
      return ''
    }
  })
  ipcMain.handle('app-config:test-health', (_event, url?: string) => testHostHealth(url))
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
