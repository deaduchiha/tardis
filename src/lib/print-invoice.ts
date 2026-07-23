import { getDefaultPrinterName } from '@/lib/printer-settings'
import { DEFAULT_APP_DISPLAY_NAME } from '@/hooks/use-branding'
import { api, localApi } from '@/server/api/client'

/**
 * Fetch print payload from the host API, then print on this machine only.
 */
export async function printInvoiceLocally(id: number) {
  const { payload } = await api.invoices.getPrintPayload({ id })
  const printerName = getDefaultPrinterName()
  const branding = await window.electronAPI?.getBranding?.()
  const storeName = branding?.displayName?.trim() || DEFAULT_APP_DISPLAY_NAME
  await localApi.printers.printPayload({
    ...payload,
    storeName,
    ...(printerName ? { printerName } : {}),
    printOptions: { silent: true },
  })
}

/** @deprecated use printInvoiceLocally — kept for call-site migration */
export function printInvoiceArgs(id: number) {
  return { id }
}
