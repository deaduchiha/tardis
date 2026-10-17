const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Convert Persian / Arabic-Indic digits to ASCII digits. */
export function normalizeDigits(value: string): string {
  return value.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (d) => {
    const p = PERSIAN_DIGITS.indexOf(d);
    return String(p >= 0 ? p : ARABIC_DIGITS.indexOf(d));
  });
}

/**
 * Parse a user-typed money amount (toman) into a non-negative integer.
 * Accepts Persian digits and any grouping separators (٬ , . space).
 * Returns null when there is no digit at all.
 */
export function parseMoney(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  if (typeof value === 'number')
    return Number.isFinite(value) ? Math.max(0, Math.round(value)) : null;
  const digits = normalizeDigits(value).replace(/\D/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : null;
}

const faNumber = new Intl.NumberFormat('fa-IR');

/** ۱٬۲۵۰٬۰۰۰ */
export function formatMoney(value: number | null | undefined): string {
  return faNumber.format(Math.round(value ?? 0));
}

/** ۱٬۲۵۰٬۰۰۰ تومان */
export function formatToman(value: number | null | undefined): string {
  return `${formatMoney(value)} تومان`;
}

/** Grouped Latin digits for an input's display value (1,250,000). Empty for null. */
export function formatMoneyInput(value: number | null | undefined): string {
  if (value == null) return '';
  return Math.round(value).toLocaleString('en-US');
}
