export interface ReceiptCopy {
  /** Header store / shop name on the receipt */
  storeName: string
  /** Line under the store name */
  headerSubtitle: string
  /** Section title above line items */
  itemsLabel: string
  /** Primary footer disclaimer */
  footerNote: string
  /** Thanks line suffix — rendered as `{storeName} — {footerThanks}` */
  footerThanks: string
  /** When true, invoice description is printed under customer block */
  showDescription: boolean
}

export const DEFAULT_RECEIPT_COPY: Omit<ReceiptCopy, 'storeName'> = {
  headerSubtitle: 'صورتحساب رسمی',
  itemsLabel: 'اقلام',
  footerNote: 'رسید رسمی فروش — فاقد مهر و امضا نیز معتبر است',
  footerThanks: 'با تشکر از اعتماد شما',
  showDescription: false,
}

const RECEIPT_COPY_KEY = 'tardis.receiptCopy'

type StoredReceiptCopy = Partial<Omit<ReceiptCopy, 'storeName'>> & {
  /** Optional override; empty = use app branding name at print time */
  storeNameOverride?: string
}

function readStored(): StoredReceiptCopy {
  if (typeof window === 'undefined')
    return {}
  try {
    const raw = window.localStorage.getItem(RECEIPT_COPY_KEY)
    if (!raw)
      return {}
    const parsed = JSON.parse(raw) as StoredReceiptCopy
    return parsed && typeof parsed === 'object' ? parsed : {}
  }
  catch {
    return {}
  }
}

/**
 * Defaults for editable receipt text (without resolving store name).
 */
export function getReceiptCopyDefaults(storeName: string): ReceiptCopy {
  const stored = readStored()
  return {
    storeName: (stored.storeNameOverride?.trim() || storeName).trim() || storeName,
    headerSubtitle: stored.headerSubtitle?.trim() || DEFAULT_RECEIPT_COPY.headerSubtitle,
    itemsLabel: stored.itemsLabel?.trim() || DEFAULT_RECEIPT_COPY.itemsLabel,
    footerNote: stored.footerNote?.trim() || DEFAULT_RECEIPT_COPY.footerNote,
    footerThanks: stored.footerThanks?.trim() || DEFAULT_RECEIPT_COPY.footerThanks,
    showDescription: typeof stored.showDescription === 'boolean'
      ? stored.showDescription
      : DEFAULT_RECEIPT_COPY.showDescription,
  }
}

/**
 * Persist receipt copy as machine defaults.
 * Pass empty storeNameOverride to always follow app branding name.
 */
export function saveReceiptCopyDefaults(copy: ReceiptCopy, options?: {
  /** If true, store name is saved as override; if false, clear override */
  persistStoreName?: boolean
}): void {
  if (typeof window === 'undefined')
    return

  const payload: StoredReceiptCopy = {
    headerSubtitle: copy.headerSubtitle.trim(),
    itemsLabel: copy.itemsLabel.trim(),
    footerNote: copy.footerNote.trim(),
    footerThanks: copy.footerThanks.trim(),
    showDescription: copy.showDescription,
  }

  if (options?.persistStoreName) {
    payload.storeNameOverride = copy.storeName.trim()
  }
  else {
    const existing = readStored()
    if (existing.storeNameOverride)
      payload.storeNameOverride = existing.storeNameOverride
  }

  window.localStorage.setItem(RECEIPT_COPY_KEY, `${JSON.stringify(payload)}`)
}

export function clearReceiptCopyDefaults(): void {
  if (typeof window === 'undefined')
    return
  window.localStorage.removeItem(RECEIPT_COPY_KEY)
}
