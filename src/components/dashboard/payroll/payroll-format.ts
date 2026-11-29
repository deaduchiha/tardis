export const METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'واریز بانکی',
  cash: 'نقدی',
  other: 'سایر',
};

export const PAYMENT_KIND_LABELS: Record<'salary' | 'bonus', string> = {
  salary: 'واریز حقوق',
  bonus: 'پاداش اضافه',
};

export const SALARY_NOTE_PRESETS = ['مرحله اول', 'علی‌الحساب', 'قسط میانی', 'تسویه نهایی'] as const;

export const BONUS_NOTE_PRESETS = ['پاداش عملکرد', 'پاداش فروش', 'عیدی / مناسبتی'] as const;

export const fmt = (value: number | null | undefined): string =>
  value == null ? '—' : new Intl.NumberFormat('fa-IR').format(value);

export function fmtJalaliDate(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fa-IR', { dateStyle: 'medium' });
}

/**
 * Splits `total` into `count` integer amounts summing strictly to `total`.
 * Any remainder goes to the final installment so totals always reconcile cleanly.
 */
export function splitAmountEqually(total: number, count: number): number[] {
  if (count <= 0) return [];
  if (count === 1 || total <= 0)
    return Array.from({ length: count }, (_, idx) => (idx === 0 ? Math.max(0, total) : 0));
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return Array.from({ length: count }, (_, idx) => (idx === count - 1 ? base + remainder : base));
}
