import { startOfMonth } from 'date-fns-jalali';

const DAY = 86_400_000;
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getTehranDayKey(date: Date) {
  const parts = dayFormatter.formatToParts(date);
  return ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type)!.value)
    .join('-');
}

export function shiftDay(day: string, days: number) {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);
}

/** Resolve midnight with the historical Tehran offset, including DST when applicable. */
export function tehranBoundary(day: string, end = false) {
  const target = new Date(`${end ? shiftDay(day, 1) : day}T00:00:00Z`).getTime();
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  let instant = target;
  for (let i = 0; i < 3; i++) {
    const parts = formatter.formatToParts(new Date(instant));
    const value = (type: string) => Number(parts.find((p) => p.type === type)!.value);
    const wall = Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
      value('second'),
    );
    instant += target - wall;
  }
  // DB timestamps have second precision; include the full last second.
  return new Date(instant - (end ? 1000 : 0));
}

export function getDatePreset(preset: 'month' | 'today' | '7d' | '30d' | 'all', now = new Date()) {
  const to = getTehranDayKey(now);
  if (preset === 'all') return { from: '', to: '' };
  if (preset === 'month') {
    // Noon makes calendar arithmetic independent of the host's timezone near midnight.
    const localNoon = new Date(`${to}T12:00:00`);
    const first = startOfMonth(localNoon);
    return {
      from: `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(first.getDate()).padStart(2, '0')}`,
      to,
    };
  }
  return { from: shiftDay(to, preset === '7d' ? -6 : preset === '30d' ? -29 : 0), to };
}

export function previousPeriod(from: string, to: string) {
  if (!from || !to || from > to) return null;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  return { from: shiftDay(from, -days), to: shiftDay(from, -1) };
}

export interface TrendDay {
  date: string;
  total: number;
  revenue: number;
  count: number;
  cost: number;
  profit: number;
  income: number;
  expense: number;
}

/** Fill inactive days, then aggregate into bounded, equally spaced buckets. */
export function buildTrend(rows: TrendDay[], from: string, to: string, bucketDays?: number) {
  const start = from || rows[0]?.date;
  const end = to || rows.at(-1)?.date;
  if (!start || !end || start > end) return { data: [], bucketDays: 1 };
  const days = Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1;
  const size = bucketDays ?? (days > 180 ? Math.ceil(days / 60) : days > 60 ? 7 : 1);
  const buckets: TrendDay[] = Array.from({ length: Math.ceil(days / size) }, (_, i) => ({
    date: shiftDay(start, i * size),
    total: 0,
    revenue: 0,
    count: 0,
    cost: 0,
    profit: 0,
    income: 0,
    expense: 0,
  }));
  for (const row of rows) {
    const index = Math.floor((Date.parse(row.date) - Date.parse(start)) / (DAY * size));
    if (row.date < start || row.date > end || !buckets[index]) continue;
    for (const key of ['total', 'revenue', 'count', 'cost', 'profit', 'income', 'expense'] as const)
      buckets[index][key] += row[key];
  }
  return { data: buckets, bucketDays: size };
}

export function percentageChange(current: number, previous: number) {
  return previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100;
}

export function csvCell(value: unknown) {
  const text = String(value ?? '');
  // Protect spreadsheet consumers from formula execution, including leading whitespace.
  const safe = typeof value !== 'number' && /^\s*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
