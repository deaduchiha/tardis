export { cn } from 'cn';

/** Local date helpers are shared by invoice, purchase, and reporting forms. */
export function toLocalDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
export function parseLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function formatDateForInput(date: Date | number | null | undefined): string {
  if (date == null) return '';
  return toLocalDateString(typeof date === 'number' ? new Date(date) : date);
}
