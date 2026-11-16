/// <reference types="bun" />
import { describe, expect, it } from 'bun:test';
import {
  buildTrend,
  csvCell,
  getDatePreset,
  getMonthRange,
  getTehranDayKey,
  percentageChange,
  previousPeriod,
  tehranBoundary,
} from './analytics-periods';

const day = {
  date: '2026-10-01',
  total: 100,
  revenue: 100,
  count: 1,
  cost: 60,
  profit: 40,
  income: 80,
  expense: 0,
};

describe('analytics periods', () => {
  it('uses Tehran midnight for both day grouping and inclusive filter boundaries', () => {
    expect(getTehranDayKey(new Date('2026-10-01T20:30:00Z'))).toBe('2026-10-02');
    expect(tehranBoundary('2026-10-02').toISOString()).toBe('2026-10-01T20:30:00.000Z');
    expect(tehranBoundary('2026-10-02', true).toISOString()).toBe('2026-10-02T20:29:59.000Z');
    expect(tehranBoundary('2021-07-01').toISOString()).toBe('2021-06-30T19:30:00.000Z');
  });

  it('defaults to the current Jalali month using the Tehran date', () => {
    expect(getDatePreset('month', new Date('2026-10-07T10:00:00Z'))).toEqual({
      from: '2026-09-23',
      to: '2026-10-07',
    });
    expect(getDatePreset('today', new Date('2026-10-07T21:00:00Z'))).toEqual({
      from: '2026-10-08',
      to: '2026-10-08',
    });
  });

  it('selects the entire previous Jalali month, distinct from the last 30 days', () => {
    const now = new Date('2026-10-07T10:00:00Z');
    expect(getDatePreset('lastMonth', now)).toEqual({ from: '2026-08-23', to: '2026-09-22' });
    expect(getDatePreset('30d', now)).toEqual({ from: '2026-09-08', to: '2026-10-07' });
    expect(getDatePreset('lastMonth', new Date('2025-03-21T10:00:00Z'))).toEqual({
      from: '2025-02-19',
      to: '2025-03-20',
    });
  });

  it('includes every day of selected months including leap and non-leap Esfand', () => {
    expect(getMonthRange(1403, 11)).toEqual({ from: '2025-02-19', to: '2025-03-20' });
    expect(getMonthRange(1404, 11)).toEqual({ from: '2026-02-20', to: '2026-03-20' });
    expect(getMonthRange(1405, 0)).toEqual({ from: '2026-03-21', to: '2026-04-20' });
  });

  it('creates equal inclusive comparison periods across month and year boundaries', () => {
    expect(previousPeriod('2026-01-01', '2026-01-07')).toEqual({
      from: '2025-12-25',
      to: '2025-12-31',
    });
    expect(previousPeriod('', '')).toBeNull();
    expect(previousPeriod('2026-10-07', '2026-10-01')).toBeNull();
  });

  it('fills inactive days and excludes out-of-range data', () => {
    const trend = buildTrend(
      [day, { ...day, date: '2026-10-03' }, { ...day, date: '2026-10-05' }],
      '2026-10-01',
      '2026-10-03',
    );
    expect(trend.data.map((row) => row.revenue)).toEqual([100, 0, 100]);
    expect(trend.data[1].date).toBe('2026-10-02');
  });

  it('aggregates long ranges into bounded buckets without losing totals', () => {
    const trend = buildTrend([day, { ...day, date: '2026-10-02' }], '2026-01-01', '2026-12-31');
    expect(trend.data.length).toBeLessThanOrEqual(60);
    expect(trend.data.reduce((sum, row) => sum + row.revenue, 0)).toBe(200);
    expect(buildTrend([], '', '').data).toEqual([]);
  });

  it('avoids infinite growth for an empty comparison baseline', () => {
    expect(percentageChange(100, 0)).toBeNull();
    expect(percentageChange(150, 100)).toBe(50);
    expect(percentageChange(-50, -100)).toBe(50);
  });

  it('escapes CSV text and neutralizes spreadsheet formulas', () => {
    expect(csvCell('name,"quoted"')).toBe('"name,""quoted"""');
    expect(csvCell(' =HYPERLINK("url")')).toBe('"\' =HYPERLINK(""url"")"');
    expect(csvCell(42)).toBe('"42"');
  });
});
