import { getDefaultPrinterName } from '@/lib/printer-settings'

/**
 * Build printInvoice input using the settings default printer.
 * Matches app `p`: always send silent:true + deviceName when a printer is chosen.
 */
export function printInvoiceArgs(id: number) {
  const printerName = getDefaultPrinterName()
  return {
    id,
    ...(printerName ? { printerName } : {}),
    printOptions: {
      silent: true,
    },
  }
}
