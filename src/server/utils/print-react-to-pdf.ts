/* eslint-disable node/prefer-global/process */
import type { WebContentsPrintOptions } from 'electron'
import type { ReactNode } from 'react'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createGenerator } from '@unocss/core'
import presetWind4 from '@unocss/preset-wind4'
import { defu } from 'defu'
import { app, BrowserWindow } from 'electron'
import { renderToStaticMarkup } from 'react-dom/server'

const execFileAsync = promisify(execFile)

function getAradFontDataUrl(): string {
  const basePath = process.env.ELECTRON_RENDERER_URL
    ? join(app.getAppPath(), 'src', 'public', 'fonts')
    : join(app.getAppPath(), 'dist-electron', 'renderer', 'fonts')
  try {
    const fontPath = join(basePath, 'AradFD-Regular.woff2')
    const fontBuffer = readFileSync(fontPath)
    return `data:font/woff2;base64,${fontBuffer.toString('base64')}`
  }
  catch {
    return ''
  }
}

/**
 * Electron 43+ often fails `webContents.print({ silent, deviceName, … })`
 * with "Invalid printer settings". Generate a PDF and hand it to the OS
 * spooler instead (CUPS `lp` on macOS/Linux).
 */
async function printViaSystemSpooler(
  win: BrowserWindow,
  printerName?: string,
) {
  const pdf = await win.webContents.printToPDF({
    printBackground: true,
    pageSize: 'A5',
  })
  const filePath = join(tmpdir(), `stock-store-print-${Date.now()}.pdf`)
  await writeFile(filePath, pdf)

  try {
    if (process.platform === 'darwin' || process.platform === 'linux') {
      const args = printerName ? ['-d', printerName, filePath] : [filePath]
      await execFileAsync('lp', args)
      return
    }

    if (process.platform === 'win32') {
      const safePath = filePath.replace(/'/g, '\'\'')
      if (printerName) {
        const safePrinter = printerName.replace(/'/g, '\'\'')
        await execFileAsync('powershell.exe', [
          '-NoProfile',
          '-Command',
          `Start-Process -FilePath '${safePath}' -Verb PrintTo -ArgumentList '${safePrinter}' -Wait`,
        ])
      }
      else {
        await execFileAsync('powershell.exe', [
          '-NoProfile',
          '-Command',
          `Start-Process -FilePath '${safePath}' -Verb Print -Wait`,
        ])
      }
      return
    }

    throw new Error(`Printing is not supported on ${process.platform}`)
  }
  finally {
    // Give the spooler time to open the file before deleting.
    setTimeout(() => {
      void unlink(filePath).catch(() => {})
    }, 60_000)
  }
}

function printWithDialog(win: BrowserWindow) {
  return new Promise<void>((resolve, reject) => {
    win.webContents.print(
      { silent: false, printBackground: true },
      (success, failureReason) => {
        if (success)
          resolve()
        else
          reject(new Error(failureReason || 'Print failed'))
      },
    )
  })
}

export async function printToPdf(
  content: ReactNode,
  printOptions: WebContentsPrintOptions = {},
  options?: { useAradFont?: boolean, noMargin?: boolean },
) {
  const win = new BrowserWindow({ show: false })
  try {
    let template = renderToStaticMarkup(content)
    template = template.replaceAll('&amp;', '&')
    const noMargin = options?.noMargin ?? false
    const uno = await createGenerator({
      presets: [presetWind4],
    })
    const { css } = await uno.generate(template)

    let additionalStyles = ''
    if (options?.useAradFont) {
      const fontUrl = getAradFontDataUrl()
      if (fontUrl) {
        additionalStyles = `@font-face{font-family:'AradFD';src:url('${fontUrl}') format('woff2');font-weight:400;font-style:normal;font-display:swap;}`
      }
    }

    const templateWithStyles = template.replace(
      '</head>',
      `${noMargin ? '<style>@page{size:A5;margin:2px;}</style>' : '<style>@page{size:A5;margin:12px;}</style>'}
    <style>${additionalStyles}</style><style>${options?.useAradFont ? 'body{font-family:\'AradFD\',Tahoma,sans-serif;}' : ''}${css}</style></head>`,
    )

    const dataUrl
      = `data:text/html;charset=utf-8,${encodeURIComponent(templateWithStyles)}`

    await win.loadURL(dataUrl)

    const printOpts = defu(printOptions, { silent: true }) as WebContentsPrintOptions
    const printers = await win.webContents.getPrintersAsync()
    const requested = printOpts.deviceName?.trim()
    const matched = requested
      ? printers.find(p => p.name === requested)?.name
      : undefined

    const wantSilent = printOpts.silent !== false

    if (wantSilent && printers.length > 0) {
      try {
        await printViaSystemSpooler(win, matched)
        return
      }
      catch (err) {
        console.error('System spooler print failed, falling back to dialog:', err)
      }
    }

    await printWithDialog(win)
  }
  finally {
    if (!win.isDestroyed())
      win.destroy()
  }
}
