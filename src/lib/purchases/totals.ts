export interface PurchaseLineAmount {
  qty: number;
  unitCost: number;
}

export interface PurchaseTotals {
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  remaining: number;
  status: 'draft' | 'paid';
}

export type PurchaseTotalsError =
  | 'DISCOUNT_EXCEEDS_SUBTOTAL'
  | 'PAID_EXCEEDS_TOTAL'
  | 'NEGATIVE_AMOUNT';

export function lineTotal(line: PurchaseLineAmount): number {
  return Math.max(0, Math.round(line.qty)) * Math.max(0, Math.round(line.unitCost));
}

/**
 * Totals for a purchase. A purchase with any payment counts as `paid`
 * (money moved from the bank); the unpaid remainder is a payable.
 */
export function purchaseTotals(
  lines: PurchaseLineAmount[],
  discount = 0,
  paid = 0,
): { ok: true; totals: PurchaseTotals } | { ok: false; error: PurchaseTotalsError } {
  if (discount < 0 || paid < 0 || lines.some((l) => l.qty < 0 || l.unitCost < 0))
    return { ok: false, error: 'NEGATIVE_AMOUNT' };
  const subtotal = lines.reduce((sum, l) => sum + lineTotal(l), 0);
  if (discount > subtotal) return { ok: false, error: 'DISCOUNT_EXCEEDS_SUBTOTAL' };
  const total = subtotal - discount;
  if (paid > total) return { ok: false, error: 'PAID_EXCEEDS_TOTAL' };
  return {
    ok: true,
    totals: {
      subtotal,
      discount,
      total,
      paid,
      remaining: total - paid,
      status: paid > 0 ? 'paid' : 'draft',
    },
  };
}

export const TOTALS_ERROR_MESSAGES: Record<PurchaseTotalsError, string> = {
  DISCOUNT_EXCEEDS_SUBTOTAL: 'تخفیف نمی‌تواند بیشتر از جمع اقلام باشد',
  PAID_EXCEEDS_TOTAL: 'مبلغ پرداختی نمی‌تواند بیشتر از مبلغ نهایی باشد',
  NEGATIVE_AMOUNT: 'مبلغ یا تعداد منفی مجاز نیست',
};
