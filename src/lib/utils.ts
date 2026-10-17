import type { ClassValue } from 'clsx';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a Date as local YYYY-MM-DD (avoids UTC shift making the wrong day). */
export function toLocalDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse YYYY-MM-DD as local date (midnight in user's timezone). */
export function parseLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Format stored date (Date | number | null) as local YYYY-MM-DD for form input. */
export function formatDateForInput(date: Date | number | null | undefined): string {
  if (date == null) return '';
  const d = typeof date === 'number' ? new Date(date) : date;
  return toLocalDateString(d);
}
