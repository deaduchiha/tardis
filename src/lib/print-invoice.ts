import { getDefaultPrinterName } from '@/lib/printer-settings'
import { api, localApi } from '@/server/api/client'

/**
 * Fetch print payload from the host API, then print on this machine only.
 */
export async function printInvoiceLocally(id: number) {
  const { payload } = await api.invoices.getPrintPayload({ id })
  const printerName = getDefaultPrinterName()
  await localApi.printers.printPayload({
    ...payload,
    ...(printerName ? { printerName } : {}),
    printOptions: { silent: true },
  })
}

/** @deprecated use printInvoiceLocally — kept for call-site migration */
export function printInvoiceArgs(id: number) {
  return { id }
}
