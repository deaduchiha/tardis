import type { ReceiptCopy } from '@/lib/receipt-copy'
import { DEFAULT_APP_DISPLAY_NAME } from '@/hooks/use-branding'
import { getDefaultPrinterName } from '@/lib/printer-settings'
import { getReceiptCopyDefaults } from '@/lib/receipt-copy'
import { api, localApi } from '@/server/api/client'

export type InvoicePrintPayload = Awaited<
  ReturnType<typeof api.invoices.getPrintPayload>
>['payload']

export async function fetchInvoicePrintPayload(id: number): Promise<InvoicePrintPayload> {
  const { payload } = await api.invoices.getPrintPayload({ id })
  return payload
}

export async function resolvePrintStoreName(): Promise<string> {
  const branding = await window.electronAPI?.getBranding?.()
  return branding?.displayName?.trim() || DEFAULT_APP_DISPLAY_NAME
}

export async function resolveReceiptCopy(
  overrides?: Partial<ReceiptCopy>,
): Promise<ReceiptCopy> {
  const storeName = await resolvePrintStoreName()
  const defaults = getReceiptCopyDefaults(storeName)
  return {
    ...defaults,
    ...overrides,
    storeName: overrides?.storeName?.trim() || defaults.storeName,
  }
}

export interface PrintInvoiceOptions {
  /** When set, skip fetching and use this payload */
  payload?: InvoicePrintPayload
  /** Per-print receipt text overrides (from live preview) */
  copy?: Partial<ReceiptCopy>
}

/**
 * Fetch print payload from the host API, then print on this machine only.
 */
export async function printInvoiceLocally(
  id: number,
  options?: PrintInvoiceOptions,
) {
  const payload = options?.payload ?? await fetchInvoicePrintPayload(id)
  const printerName = getDefaultPrinterName()
  const copy = await resolveReceiptCopy(options?.copy)

  await localApi.printers.printPayload({
    ...payload,
    storeName: copy.storeName,
    headerSubtitle: copy.headerSubtitle,
    itemsLabel: copy.itemsLabel,
    footerNote: copy.footerNote,
    footerThanks: copy.footerThanks,
    showDescription: copy.showDescription,
    ...(printerName ? { printerName } : {}),
    printOptions: { silent: true },
  })
}

/** @deprecated use printInvoiceLocally — kept for call-site migration */
export function printInvoiceArgs(id: number) {
  return { id }
}
