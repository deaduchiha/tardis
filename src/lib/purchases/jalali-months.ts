const monthKeyFmt = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
  year: 'numeric',
  month: 'numeric',
});
const monthLabelFmt = new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long' });

/** Jalali "YYYY-MM" key (Latin digits) for a date. */
export function jalaliMonthKey(date: Date): string {
  const parts = monthKeyFmt.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')!.value;
  const month = parts.find((p) => p.type === 'month')!.value.padStart(2, '0');
  return `${year}-${month}`;
}

/** e.g. «فروردین ۱۴۰۵» */
export function jalaliMonthLabel(date: Date): string {
  return monthLabelFmt.format(date);
}

/**
 * Group daily totals ("YYYY-MM-DD", local) into Jalali months, oldest first.
 */
export function groupByJalaliMonth(days: { day: string; amount: number; count: number }[]) {
  const map = new Map<string, { key: string; label: string; amount: number; count: number }>();
  for (const d of days) {
    const [y, m, dd] = d.day.split('-').map(Number);
    const date = new Date(y!, (m ?? 1) - 1, dd ?? 1, 12);
    const key = jalaliMonthKey(date);
    const entry = map.get(key) ?? { key, label: jalaliMonthLabel(date), amount: 0, count: 0 };
    entry.amount += d.amount;
    entry.count += d.count;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Local midnight of the first day of the Jalali month containing `date`. */
export function startOfJalaliMonth(date: Date): Date {
  const key = jalaliMonthKey(date);
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // Walk back day by day (at most ~31 steps) until the month changes
  while (true) {
    const prev = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    if (jalaliMonthKey(prev) !== key) return d;
    d.setDate(d.getDate() - 1);
  }
}

/** Shamsi year and month (1–12) of a date. */
export function jalaliYearMonth(date: Date): { year: number; month: number } {
  const [year, month] = jalaliMonthKey(date).split('-').map(Number);
  return { year: year!, month: month! };
}

/** Moves a date by whole Jalali months, always returning the first day of the target month. */
export function addJalaliMonths(date: Date, months: number): Date {
  let current = startOfJalaliMonth(date);
  const steps = Math.abs(months);
  for (let i = 0; i < steps; i++) {
    current =
      months > 0
        ? // Every Jalali month is 29–31 days, so +32 days always lands in the next one
          startOfJalaliMonth(
            new Date(current.getFullYear(), current.getMonth(), current.getDate() + 32),
          )
        : startOfJalaliMonth(
            new Date(current.getFullYear(), current.getMonth(), current.getDate() - 1),
          );
  }
  return current;
}

/** First day of the given Shamsi month, derived from `base` so it works without a lookup table. */
export function setJalaliYearMonth(base: Date, year: number, month: number): Date {
  const current = jalaliYearMonth(base);
  return addJalaliMonths(base, (year - current.year) * 12 + (month - current.month));
}

export const JALALI_MONTH_NAMES = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;
