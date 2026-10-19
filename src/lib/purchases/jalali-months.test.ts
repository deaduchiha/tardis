import { describe, expect, test } from 'bun:test';
import {
  addJalaliMonths,
  jalaliYearMonth,
  setJalaliYearMonth,
  startOfJalaliMonth,
} from './jalali-months';

const ym = (d: Date) => {
  const { year, month } = jalaliYearMonth(d);
  return `${year}-${month}`;
};

describe('Shamsi month navigation', () => {
  // Mid-Mehr 1405 falls in late September / early October 2026
  const base = new Date(2026, 9, 10);

  test('moves forward and backward by whole months, always to the 1st', () => {
    const base1405Mehr = ym(base);
    const next = addJalaliMonths(base, 1);
    const prev = addJalaliMonths(base, -1);
    expect(ym(next)).not.toBe(base1405Mehr);
    expect(ym(prev)).not.toBe(base1405Mehr);
    expect(ym(addJalaliMonths(prev, 1))).toBe(base1405Mehr);
    expect(next.getDate()).toBe(startOfJalaliMonth(next).getDate());
  });

  test('12 steps move exactly one Shamsi year', () => {
    const { year, month } = jalaliYearMonth(base);
    const plusYear = addJalaliMonths(base, 12);
    expect(jalaliYearMonth(plusYear)).toEqual({ year: year + 1, month });
  });

  test('setJalaliYearMonth lands on the requested month', () => {
    const { year } = jalaliYearMonth(base);
    const target = setJalaliYearMonth(base, year, 1);
    expect(jalaliYearMonth(target)).toEqual({ year, month: 1 });
    expect(ym(setJalaliYearMonth(base, year - 1, 12))).toBe(`${year - 1}-12`);
  });
});
