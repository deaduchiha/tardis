import { describe, expect, it } from 'bun:test';
import { groupByJalaliMonth, jalaliMonthKey, startOfJalaliMonth } from './jalali-months';
import { formatMoney, formatMoneyInput, normalizeDigits, parseMoney } from './money';
import { parseSerials, validateSerials } from './serials';
import { lineTotal, purchaseTotals } from './totals';
import { applyPurchase, marginPercent, reversePurchase } from './weighted-cost';

describe('money', () => {
  it('normalizes Persian and Arabic digits', () => {
    expect(normalizeDigits('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890');
    expect(normalizeDigits('٤٥٦')).toBe('456');
  });

  it.each([
    ['۱٬۲۵۰٬۰۰۰', 1_250_000],
    ['1,250,000', 1_250_000],
    ['1 250 000 تومان', 1_250_000],
    ['  42 ', 42],
    [0, 0],
    [12.6, 13],
    [-5, 0],
  ] as const)('parseMoney(%p) = %p', (input, expected) => {
    expect(parseMoney(input)).toBe(expected);
  });

  it.each(['', '   ', 'abc', null, undefined, Number.NaN])('parseMoney(%p) is null', (input) => {
    expect(parseMoney(input as never)).toBeNull();
  });

  it('formats for display and inputs', () => {
    expect(formatMoney(1_250_000)).toBe('۱٬۲۵۰٬۰۰۰');
    expect(formatMoneyInput(1_250_000)).toBe('1,250,000');
    expect(formatMoneyInput(null)).toBe('');
  });
});

describe('purchase totals', () => {
  const lines = [
    { qty: 2, unitCost: 100_000 },
    { qty: 3, unitCost: 50_000 },
  ];

  it('computes line and purchase totals', () => {
    expect(lineTotal({ qty: 3, unitCost: 50_000 })).toBe(150_000);
    const r = purchaseTotals(lines, 50_000, 100_000);
    expect(r).toEqual({
      ok: true,
      totals: {
        subtotal: 350_000,
        discount: 50_000,
        total: 300_000,
        paid: 100_000,
        remaining: 200_000,
        status: 'paid',
      },
    });
  });

  it('is draft when nothing paid', () => {
    const r = purchaseTotals(lines);
    expect(r.ok && r.totals.status).toBe('draft');
    expect(r.ok && r.totals.remaining).toBe(350_000);
  });

  it('rejects overpay, excess discount and negatives', () => {
    expect(purchaseTotals(lines, 0, 350_001)).toEqual({ ok: false, error: 'PAID_EXCEEDS_TOTAL' });
    expect(purchaseTotals(lines, 350_001)).toEqual({
      ok: false,
      error: 'DISCOUNT_EXCEEDS_SUBTOTAL',
    });
    expect(purchaseTotals([{ qty: -1, unitCost: 1 }])).toEqual({
      ok: false,
      error: 'NEGATIVE_AMOUNT',
    });
  });

  it('allows paying exactly the total', () => {
    const r = purchaseTotals(lines, 0, 350_000);
    expect(r.ok && r.totals.remaining).toBe(0);
  });
});

describe('weighted average cost', () => {
  it('first purchase sets the cost', () => {
    expect(applyPurchase({ onHand: 0, avgCost: 0 }, { qty: 10, unitCost: 100 })).toEqual({
      onHand: 10,
      avgCost: 100,
    });
  });

  it('averages with existing stock', () => {
    expect(applyPurchase({ onHand: 10, avgCost: 100 }, { qty: 10, unitCost: 120 })).toEqual({
      onHand: 20,
      avgCost: 110,
    });
    expect(applyPurchase({ onHand: 3, avgCost: 1000 }, { qty: 1, unitCost: 2000 })).toEqual({
      onHand: 4,
      avgCost: 1250,
    });
  });

  it('rounds to whole toman', () => {
    expect(applyPurchase({ onHand: 2, avgCost: 100 }, { qty: 1, unitCost: 101 }).avgCost).toBe(100);
    expect(applyPurchase({ onHand: 1, avgCost: 100 }, { qty: 2, unitCost: 101 }).avgCost).toBe(101);
  });

  it('treats negative stock as empty', () => {
    expect(applyPurchase({ onHand: -2, avgCost: 500 }, { qty: 5, unitCost: 80 })).toEqual({
      onHand: 3,
      avgCost: 80,
    });
  });

  it('reversal restores the previous average', () => {
    const before = { onHand: 10, avgCost: 100 };
    const after = applyPurchase(before, { qty: 10, unitCost: 120 });
    expect(reversePurchase(after, { qty: 10, unitCost: 120 })).toEqual(before);
  });

  it('reversal keeps cost when nothing remains', () => {
    expect(reversePurchase({ onHand: 5, avgCost: 90 }, { qty: 5, unitCost: 90 })).toEqual({
      onHand: 0,
      avgCost: 90,
    });
    expect(reversePurchase({ onHand: 2, avgCost: 90 }, { qty: 5, unitCost: 90 })).toEqual({
      onHand: -3,
      avgCost: 90,
    });
  });

  it('reversal never produces a negative cost', () => {
    expect(reversePurchase({ onHand: 3, avgCost: 10 }, { qty: 2, unitCost: 1000 }).avgCost).toBe(0);
  });

  it('zero qty is a no-op', () => {
    expect(applyPurchase({ onHand: 4, avgCost: 7 }, { qty: 0, unitCost: 999 })).toEqual({
      onHand: 4,
      avgCost: 7,
    });
  });

  it('margin percent', () => {
    expect(marginPercent(1250, 1000)).toBe(20);
    expect(marginPercent(0, 1000)).toBeNull();
    expect(marginPercent(900, 1000)).toBe(-11.1);
  });
});

describe('serials', () => {
  it('splits scanner / pasted input', () => {
    expect(parseSerials('SN1\nSN2\r\nSN3, SN4;SN5\tSN6،SN7\n\n').serials).toEqual([
      'SN1',
      'SN2',
      'SN3',
      'SN4',
      'SN5',
      'SN6',
      'SN7',
    ]);
  });

  it('normalizes Persian digits and reports duplicates case-insensitively', () => {
    const r = parseSerials('ab۱۲\nAB12\nx');
    expect(r.serials).toEqual(['ab12', 'x']);
    expect(r.duplicates).toEqual(['AB12']);
  });

  it('validates count and duplicates', () => {
    expect(validateSerials(parseSerials('a\nb'), 2)).toEqual([]);
    expect(validateSerials(parseSerials('a\nb'), 3)).toEqual([
      { code: 'COUNT_MISMATCH', expected: 3, actual: 2 },
    ]);
    expect(validateSerials(parseSerials('a\na'), 1)).toEqual([
      { code: 'DUPLICATE', serials: ['a'] },
    ]);
  });

  it('handles empty input', () => {
    expect(parseSerials(null)).toEqual({ serials: [], duplicates: [] });
  });
});

describe('jalali months', () => {
  it('keys dates by Jalali month', () => {
    expect(jalaliMonthKey(new Date(2026, 2, 20, 12))).toBe('1404-12'); // 29 Esfand 1404
    expect(jalaliMonthKey(new Date(2026, 2, 21, 12))).toBe('1405-01'); // 1 Farvardin 1405
  });

  it('groups days that straddle a Gregorian month into one Jalali month', () => {
    const months = groupByJalaliMonth([
      { day: '2026-03-21', amount: 100, count: 1 },
      { day: '2026-04-15', amount: 50, count: 2 },
      { day: '2026-04-21', amount: 7, count: 1 }, // 1 Ordibehesht
      { day: '2026-03-01', amount: 1, count: 1 }, // Esfand
    ]);
    expect(months.map((m) => [m.key, m.amount, m.count])).toEqual([
      ['1404-12', 1, 1],
      ['1405-01', 150, 3],
      ['1405-02', 7, 1],
    ]);
    expect(months[1]!.label).toContain('فروردین');
  });
});

describe('startOfJalaliMonth', () => {
  it('returns the 1st of the Jalali month at local midnight', () => {
    const start = startOfJalaliMonth(new Date(2026, 3, 15, 18, 30)); // 26 Farvardin 1405
    expect(start).toEqual(new Date(2026, 2, 21)); // 1 Farvardin 1405
    expect(startOfJalaliMonth(new Date(2026, 2, 21, 9))).toEqual(new Date(2026, 2, 21));
  });
});
