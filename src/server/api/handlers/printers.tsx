/* eslint-disable node/prefer-global/process */
import type { WebContentsPrintOptions } from 'electron'
import { ORPCError } from '@orpc/server'
import { defu } from 'defu'
import { app, BrowserWindow } from 'electron'
import z from 'zod'
import { SAMPLE_RECEIPT_INVOICE } from '@/lib/sample-receipt'
import { server } from '@/server/api/server'
import { logError, logInfo, readLogTail } from '@/server/utils/logger'
import { matchPrinterName, printToPdf } from '@/server/utils/print-react-to-pdf'
import { InvoicePrint } from './invoice-templates/invoice-print'

function wrapPrintError(err: unknown): never {
  if (err instanceof ORPCError)
    throw err

  const message = err instanceof Error ? err.message : String(err)
  logError('printers.print failed:', message)
  throw new ORPCError('INTERNAL_SERVER_ERROR', {
    message: message || 'خطا در چاپ',
    cause: err,
  })
}

async function listSystemPrinters() {
  const win = new BrowserWindow({ show: false })
  try {
    const printers = await win.webContents.getPrintersAsync()
    return printers.map(p => ({
      name: p.name,
      displayName: p.displayName,
    }))
  }
  finally {
    win.destroy()
  }
}

/** Local-only: list printers on this machine (no DB). */
const list = server.handler(async () => {
  try {
    return { printers: await listSystemPrinters() }
  }
  catch (err) {
    wrapPrintError(err)
  }
})

const printItemSchema = z.object({
  title: z.string(),
  description: z.string().nullable().optional(),
  qty: z.number(),
  price: z.number(),
  total: z.number(),
})

/**
 * Local-only print from a host-fetched payload.
 * Runs in the Electron main of the machine that clicked Print.
 */
const printPayload = server
  .input(z.object({
    id: z.number().int(),
    typeLabel: z.string(),
    createdDate: z.string(),
    customerName: z.string(),
    customerPhone: z.string(),
    description: z.string(),
    items: z.array(printItemSchema),
    itemsTotal: z.number(),
    discount: z.number(),
    totalPrice: z.number(),
    paidAmount: z.number(),
    remaining: z.number(),
    costAmount: z.number().nullable().optional(),
    storeName: z.string().optional(),
    headerSubtitle: z.string().optional(),
    itemsLabel: z.string().optional(),
    footerNote: z.string().optional(),
    footerThanks: z.string().optional(),
    showDescription: z.boolean().optional(),
    printerName: z.string().min(1).optional(),
    printOptions: z.looseObject<WebContentsPrintOptions>({}).default({}),
  }))
  .handler(async ({ input }) => {
    try {
      logInfo('printers.printPayload', {
        invoiceId: input.id,
        printerName: input.printerName ?? null,
        platform: process.platform,
      })

      await printToPdf(
        <InvoicePrint
          id={input.id}
          typeLabel={input.typeLabel}
          createdDate={input.createdDate}
          customerName={input.customerName}
          customerPhone={input.customerPhone}
          description={input.description}
          items={input.items.map(i => ({
            title: i.title,
            description: i.description ?? null,
            qty: i.qty,
            price: i.price,
            total: i.total,
          }))}
          itemsTotal={input.itemsTotal}
          discount={input.discount}
          totalPrice={input.totalPrice}
          paidAmount={input.paidAmount}
          remaining={input.remaining}
          costAmount={input.costAmount ?? null}
          storeName={input.storeName}
          headerSubtitle={input.headerSubtitle}
          itemsLabel={input.itemsLabel}
          footerNote={input.footerNote}
          footerThanks={input.footerThanks}
          showDescription={input.showDescription}
        />,
        defu(input.printOptions as WebContentsPrintOptions, {
          silent: true,
          ...(input.printerName ? { deviceName: input.printerName } : {}),
        } as WebContentsPrintOptions),
        { useAradFont: true, pageFormat: 'thermal80' },
      )

      return { success: true as const }
    }
    catch (err) {
      wrapPrintError(err)
    }
  })

const getDiagnostics = server
  .input(z.object({
    savedPrinterName: z.string().nullable().optional(),
  }).optional())
  .handler(async ({ input }) => {
    const printers = await listSystemPrinters()
    const saved = input?.savedPrinterName?.trim() || null
    const resolvedName = saved ? matchPrinterName(saved, printers) ?? null : null

    return {
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron ?? null,
      appVersion: app.getVersion(),
      printers,
      savedPrinterName: saved,
      resolvedPrinterName: resolvedName,
      printerResolved: saved ? resolvedName != null : false,
      thermalBackend:
        process.platform === 'win32'
          ? 'windows-winspool-raw'
          : process.platform === 'darwin' || process.platform === 'linux'
            ? 'cups-lp-raw'
            : 'unsupported',
    }
  })

const getLocalLogs = server
  .input(z.object({
    maxLines: z.coerce.number().int().min(20).max(500).default(200),
  }).optional())
  .handler(async ({ input }) => {
    const { path, content, lineCount } = readLogTail(input?.maxLines ?? 200)
    return { path, content, lineCount }
  })

const testPrint = server
  .input(z.object({
    printerName: z.string().min(1),
    storeName: z.string().optional(),
  }))
  .handler(async ({ input }) => {
    try {
      logInfo('printers.testPrint', {
        printerName: input.printerName,
        platform: process.platform,
      })

      await printToPdf(
        <InvoicePrint
          {...SAMPLE_RECEIPT_INVOICE}
          storeName={input.storeName?.trim() || 'تست چاپ'}
          headerSubtitle="چاپ آزمایشی"
          itemsLabel="اقلام"
          footerNote="این یک رسید تست عیب‌یابی است."
          footerThanks="با تشکر"
          showDescription={false}
        />,
        {
          silent: true,
          deviceName: input.printerName,
        },
        { useAradFont: true, pageFormat: 'thermal80' },
      )

      return { success: true as const }
    }
    catch (err) {
      wrapPrintError(err)
    }
  })

export default {
  list,
  printPayload,
  getDiagnostics,
  getLocalLogs,
  testPrint,
}
