export interface ReceiptCopy {
  /** Header store / shop name on the receipt */
  storeName: string;
  /** Line under the store name */
  headerSubtitle: string;
  /** Section title above line items */
  itemsLabel: string;
  /** Primary footer disclaimer */
  footerNote: string;
  /** Thanks line suffix — rendered as `{storeName} — {footerThanks}` */
  footerThanks: string;
  /** When true, invoice description is printed under customer block */
  showDescription: boolean;
}

export const DEFAULT_RECEIPT_COPY: Omit<ReceiptCopy, 'storeName'> = {
  headerSubtitle: 'صورتحساب رسمی',
  itemsLabel: 'اقلام',
  footerNote: 'رسید رسمی فروش — فاقد مهر و امضا نیز معتبر است',
  footerThanks: 'با تشکر از اعتماد شما',
  showDescription: false,
};

/** Receipt text as saved in host settings. */
export type StoredReceiptCopy = Partial<Omit<ReceiptCopy, 'storeName'>> & {
  /** Optional override; empty = use the host's branding name at print time */
  storeNameOverride?: string;
};

/** Merge saved receipt text with defaults; `storeName` is the branding fallback. */
export function mergeReceiptCopy(
  stored: StoredReceiptCopy | null | undefined,
  storeName: string,
): ReceiptCopy {
  const s = stored ?? {};
  return {
    storeName: s.storeNameOverride?.trim() || storeName,
    headerSubtitle: s.headerSubtitle?.trim() || DEFAULT_RECEIPT_COPY.headerSubtitle,
    itemsLabel: s.itemsLabel?.trim() || DEFAULT_RECEIPT_COPY.itemsLabel,
    footerNote: s.footerNote?.trim() || DEFAULT_RECEIPT_COPY.footerNote,
    footerThanks: s.footerThanks?.trim() || DEFAULT_RECEIPT_COPY.footerThanks,
    showDescription:
      typeof s.showDescription === 'boolean'
        ? s.showDescription
        : DEFAULT_RECEIPT_COPY.showDescription,
  };
}

/** Convert edited receipt text into the stored shape. */
export function toStoredReceiptCopy(copy: ReceiptCopy, brandingName: string): StoredReceiptCopy {
  const storeName = copy.storeName.trim();
  return {
    headerSubtitle: copy.headerSubtitle.trim(),
    itemsLabel: copy.itemsLabel.trim(),
    footerNote: copy.footerNote.trim(),
    footerThanks: copy.footerThanks.trim(),
    showDescription: copy.showDescription,
    // Only keep an override when it differs from branding, so renames follow branding
    ...(storeName && storeName !== brandingName.trim() ? { storeNameOverride: storeName } : {}),
  };
}

// ---------------------------------------------------------------------------
// Legacy per-machine settings (before printing moved to the host).
// Only read once to migrate them into host settings.
// ---------------------------------------------------------------------------

const LEGACY_RECEIPT_COPY_KEY = 'tardis.receiptCopy';
const LEGACY_DEFAULT_PRINTER_KEY = 'tardis.defaultPrinter';

export function readLegacyPrintSettings(): {
  printerName: string | null;
  copy: StoredReceiptCopy | null;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const printerName = window.localStorage.getItem(LEGACY_DEFAULT_PRINTER_KEY)?.trim() || null;
    const raw = window.localStorage.getItem(LEGACY_RECEIPT_COPY_KEY);
    const parsed = raw ? (JSON.parse(raw) as StoredReceiptCopy) : null;
    const copy = parsed && typeof parsed === 'object' ? parsed : null;
    if (!printerName && !copy) return null;
    return { printerName, copy };
  } catch {
    return null;
  }
}

export function clearLegacyPrintSettings(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_RECEIPT_COPY_KEY);
    window.localStorage.removeItem(LEGACY_DEFAULT_PRINTER_KEY);
  } catch {}
}
