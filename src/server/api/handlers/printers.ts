import { BrowserWindow } from 'electron'
import { authMiddleware } from '@/server/api/middleware'

const list = authMiddleware.handler(async () => {
  const win = new BrowserWindow({ show: false })
  try {
    const printers = await win.webContents.getPrintersAsync()
    return {
      printers: printers.map(p => ({
        name: p.name,
        displayName: p.displayName,
      })),
    }
  }
  finally {
    win.destroy()
  }
})

export default {
  list,
}
