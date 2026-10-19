import { describe, expect, test } from 'bun:test';
import { applyShare, equalShares, validateShares } from './invoice-staff';

describe('equalShares', () => {
  test('splits evenly and keeps the exact total', () => {
    expect(equalShares([1])).toEqual([{ employeeId: 1, shareBp: 10000 }]);
    expect(equalShares([1, 2]).map((s) => s.shareBp)).toEqual([5000, 5000]);
    const three = equalShares([1, 2, 3]).map((s) => s.shareBp);
    expect(three).toEqual([3334, 3333, 3333]);
    expect(three.reduce((a, b) => a + b, 0)).toBe(10000);
    expect(equalShares([])).toEqual([]);
  });
});

describe('validateShares', () => {
  test('accepts a full split and an empty list', () => {
    expect(validateShares([])).toBeNull();
    expect(validateShares(equalShares([4, 5, 6]))).toBeNull();
  });
  test('rejects wrong totals, duplicates and non-positive shares', () => {
    expect(validateShares([{ employeeId: 1, shareBp: 5000 }])).not.toBeNull();
    expect(
      validateShares([
        { employeeId: 1, shareBp: 5000 },
        { employeeId: 1, shareBp: 5000 },
      ]),
    ).not.toBeNull();
    expect(
      validateShares([
        { employeeId: 1, shareBp: 10000 },
        { employeeId: 2, shareBp: 0 },
      ]),
    ).not.toBeNull();
  });
});

describe('applyShare', () => {
  test('truncates toward zero so payouts never exceed the profit', () => {
    expect(applyShare(1_000_001, 5000)).toBe(500_000);
    expect(applyShare(-1_000_001, 5000)).toBe(-500_000);
    expect(applyShare(900, 10000)).toBe(900);
  });
});

import { equalizeRows, rowsError, rowsToShares, sharesToRows } from './invoice-staff';

describe('staff rows (form helpers)', () => {
  test('equalizeRows gives a valid split and keeps the chosen people', () => {
    const rows = equalizeRows([
      { employeeId: 1, percent: null },
      { employeeId: 2, percent: null },
      { employeeId: null, percent: null },
    ]);
    expect(rows.map((r) => r.percent)).toEqual([33.34, 33.33, 33.33]);
    expect(rows.map((r) => r.employeeId)).toEqual([1, 2, null]);
  });

  test('rowsError guards incomplete and uneven splits', () => {
    expect(rowsError([])).toBeNull();
    expect(rowsError([{ employeeId: null, percent: 100 }])).not.toBeNull();
    expect(rowsError([{ employeeId: 1, percent: 60 }])).not.toBeNull();
    expect(
      rowsError([
        { employeeId: 1, percent: 60 },
        { employeeId: 2, percent: 40 },
      ]),
    ).toBeNull();
  });

  test('rows and shares convert both ways without drift', () => {
    const rows = [
      { employeeId: 1, percent: 33.34 },
      { employeeId: 2, percent: 66.66 },
    ];
    expect(rowsToShares(rows)).toEqual([
      { employeeId: 1, shareBp: 3334 },
      { employeeId: 2, shareBp: 6666 },
    ]);
    expect(sharesToRows(rowsToShares(rows))).toEqual(rows);
  });
});
