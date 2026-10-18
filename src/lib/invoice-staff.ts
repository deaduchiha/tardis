import z from 'zod';

/** Who worked on an invoice and which part of the job (and its profit) is theirs. */
export interface StaffShare {
  employeeId: number;
  /** Basis points; the shares of one invoice add up to 10000 (= the whole job) */
  shareBp: number;
}

export const FULL_SHARE_BP = 10_000;

/** Splits a job equally; the leftover basis points go to the first people so the total stays exact. */
export function equalShares(employeeIds: number[]): StaffShare[] {
  const count = employeeIds.length;
  if (count === 0) return [];
  const base = Math.floor(FULL_SHARE_BP / count);
  const remainder = FULL_SHARE_BP - base * count;
  return employeeIds.map((employeeId, index) => ({
    employeeId,
    shareBp: base + (index < remainder ? 1 : 0),
  }));
}

/** Returns a Persian error message, or null when the shares are a valid split of one job. */
export function validateShares(shares: StaffShare[]): string | null {
  if (shares.length === 0) return null;
  const ids = shares.map((share) => share.employeeId);
  if (new Set(ids).size !== ids.length)
    return 'یک کارمند را نمی‌توان دوبار برای یک فاکتور انتخاب کرد';
  if (shares.some((share) => !Number.isInteger(share.shareBp) || share.shareBp <= 0))
    return 'سهم هر کارمند باید بیشتر از صفر باشد';
  const total = shares.reduce((sum, share) => sum + share.shareBp, 0);
  if (total !== FULL_SHARE_BP) return 'مجموع سهم‌ها باید ۱۰۰٪ باشد';
  return null;
}

/** An employee's part of an amount. Truncated (never rounded up), so shares never pay out more than the profit. */
export function applyShare(amount: number, shareBp: number): number {
  return Math.trunc((amount * shareBp) / FULL_SHARE_BP);
}

/** Input shape for a job's technicians (used by the invoice and repair-request APIs). */
export const staffSharesSchema = z
  .array(
    z.object({
      employeeId: z.coerce.number().int().min(1),
      shareBp: z.coerce.number().int().min(1).max(FULL_SHARE_BP),
    }),
  )
  .max(10);

/** Editable form row: percent (0–100, up to 2 decimals) is what people type; the API wants basis points. */
export interface StaffRow {
  employeeId: number | null;
  percent: number | null;
}

export function sharesToRows(shares: StaffShare[]): StaffRow[] {
  return shares.map((share) => ({ employeeId: share.employeeId, percent: share.shareBp / 100 }));
}

/** Rows → API shares. Call only after `rowsError` returned null. */
export function rowsToShares(rows: StaffRow[]): StaffShare[] {
  return rows.map((row) => ({
    employeeId: row.employeeId as number,
    shareBp: Math.round((row.percent ?? 0) * 100),
  }));
}

/** Resets every row to an equal split (e.g. 3 people → 33.34 / 33.33 / 33.33). */
export function equalizeRows(rows: StaffRow[]): StaffRow[] {
  const shares = equalShares(rows.map((_, index) => index));
  return rows.map((row, index) => ({ ...row, percent: shares[index]!.shareBp / 100 }));
}

/** Persian error for an incomplete or invalid split, or null when the rows are ready to save. */
export function rowsError(rows: StaffRow[]): string | null {
  if (rows.length === 0) return null;
  if (rows.some((row) => row.employeeId == null)) return 'برای هر ردیف یک کارشناس انتخاب کنید';
  if (rows.some((row) => row.percent == null || row.percent <= 0))
    return 'سهم هر کارشناس باید بیشتر از صفر باشد';
  return validateShares(rowsToShares(rows));
}
