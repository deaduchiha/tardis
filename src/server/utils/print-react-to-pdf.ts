/* eslint-disable node/prefer-global/process */
import type { WebContentsPrintOptions } from 'electron'
import type { ReactNode } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGenerator } from '@unocss/core'
import presetWind4 from '@unocss/preset-wind4'
import { defu } from 'defu'
import { app, BrowserWindow } from 'electron'
import { renderToStaticMarkup } from 'react-dom/server'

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

export async function printToPdf(
  content: ReactNode,
  printOptions: WebContentsPrintOptions = {},
  options?: { useAradFont?: boolean },
) {
  const win = new BrowserWindow({ show: false })
  const template = await renderToStaticMarkup(content)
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
    `<style>@page{size: A6;margin: 12px;}</style><style>${additionalStyles}</style><style>${css}</style></head>`,
  )

  const dataUrl
    = `data:text/html;charset=utf-8,${encodeURIComponent(templateWithStyles)}`

  await win.loadURL(dataUrl)
  const printOpts = defu(printOptions, { silent: true })
  const hasPrinter = await win.webContents.getPrintersAsync()
  if (hasPrinter.length === 0)
    printOpts.silent = false
  await win.webContents.print(printOpts)
}
