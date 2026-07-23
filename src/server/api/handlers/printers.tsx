import type { WebContentsPrintOptions } from 'electron'
import { defu } from 'defu'
import { BrowserWindow } from 'electron'
import z from 'zod'
import { server } from '@/server/api/server'
import { printToPdf } from '@/server/utils/print-react-to-pdf'
import { InvoicePrint } from './invoice-templates/invoice-print'

/** Local-only: list printers on this machine (no DB). */
const list = server.handler(async () => {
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

    return { success: true }
  })

export default {
  list,
  printPayload,
}
