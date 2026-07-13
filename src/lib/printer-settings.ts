const DEFAULT_PRINTER_KEY = 'stock-store.defaultPrinter'

/**
 * Returns the saved default printer device name, or null for system default.
 * Safe to call from renderer (and later from print flows).
 */
export function getDefaultPrinterName(): string | null {
  if (typeof window === 'undefined')
    return null

  const value = window.localStorage.getItem(DEFAULT_PRINTER_KEY)
  return value?.trim() ? value.trim() : null
}

/**
 * Persists the default printer device name.
 * Pass null/empty to clear and fall back to the system print dialog / default.
 */
export function setDefaultPrinterName(name: string | null): void {
  if (typeof window === 'undefined')
    return

  const trimmed = name?.trim()
  if (!trimmed) {
    window.localStorage.removeItem(DEFAULT_PRINTER_KEY)
    return
  }

  window.localStorage.setItem(DEFAULT_PRINTER_KEY, trimmed)
}
