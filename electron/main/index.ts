/* eslint-disable node/prefer-global/process */
import { join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { onError, ORPCError, ValidationError } from '@orpc/server'
import { RPCHandler } from '@orpc/server/message-port'
import { RequestHeadersPlugin } from '@orpc/server/plugins'
import { app, BrowserWindow, ipcMain, nativeImage, shell } from 'electron'
import z from 'zod'
import icon from '@/public/icon.png?asset'
import { router } from '@/server/api/router'
import { initializeDb } from '@/server/db'
import { logError, logInfo } from '@/server/utils/logger'

const handler = new RPCHandler(router, {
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
        // If you only use Zod you can safely cast to ZodIssue[]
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
      console.error('ORPC Server Error:', (error as Error)?.message)
    }),
  ],
})

let mainWindow: BrowserWindow | null

function applyAppIcon() {
  const image = nativeImage.createFromPath(icon)
  if (image.isEmpty())
    return

  if (process.platform === 'darwin')
    app.dock?.setIcon(image)
}

function createWindow() {
  const image = nativeImage.createFromPath(icon)

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 770,
    show: false,
    autoHideMenuBar: true,

    // titleBarStyle: 'hiddenInset',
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
app.whenReady().then(async () => {
  try {
    await initializeDb()
  }
  catch (err) {
    // In production, avoid crashing the whole app if DB init fails.
    // Log the error and still allow the window to open so the user
    // can at least see an error state instead of a silent crash.
    logError('Failed to initialize database', err)
  }

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()
  applyAppIcon()

  ipcMain.on('start-orpc-server', async (event) => {
    const [serverPort] = event.ports
    handler.upgrade(serverPort)
    serverPort.start()
    logInfo('ORPC server started')
  })

  app.on('activate', () => {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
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
