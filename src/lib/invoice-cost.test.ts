import { describe, expect, it } from 'bun:test';
import {
  calculateInvoiceProfit,
  deriveRepairToolCost,
  deriveResolvedSellCost,
  deriveSerializedSellCost,
  normalizeInvoiceCost,
} from './invoice-cost';

describe('deriveSerializedSellCost', () => {
  it('returns null when there are no populated lines', () => {
    expect(deriveSerializedSellCost([])).toBeNull();
    expect(deriveSerializedSellCost([{ productId: null }])).toBeNull();
  });

  it('sums complete serialized lines, including known zero costs', () => {
    expect(
      deriveSerializedSellCost([
        { productId: 1, hasSubProducts: true, unitId: 11, unitBoughtPrice: 25_000 },
        { productId: 1, hasSubProducts: true, unitId: 12, unitBoughtPrice: 0 },
        { productId: 2, hasSubProducts: true, unitId: 21, unitBoughtPrice: 75_000 },
      ]),
    ).toBe(100_000);
  });

  it('sums ordinary quantities and serialized unit costs together', () => {
    expect(
      deriveSerializedSellCost([
        { productId: 1, hasSubProducts: false, quantity: 3, productBoughtPrice: 20_000 },
        { productId: 2, hasSubProducts: true, unitId: 21, unitBoughtPrice: 40_000 },
      ]),
    ).toBe(100_000);
  });

  it('recalculates ordinary cost when quantity changes', () => {
    const line = { productId: 1, hasSubProducts: false, productBoughtPrice: 12_500 };
    expect(deriveSerializedSellCost([{ ...line, quantity: 1 }])).toBe(12_500);
    expect(deriveSerializedSellCost([{ ...line, quantity: 4 }])).toBe(50_000);
  });

  it('returns null after a product or serialized unit is cleared', () => {
    expect(
      deriveSerializedSellCost([
        { productId: null, hasSubProducts: false, quantity: 1, productBoughtPrice: 10_000 },
      ]),
    ).toBeNull();
    expect(
      deriveSerializedSellCost([
        { productId: 1, hasSubProducts: true, unitId: null, unitBoughtPrice: 10_000 },
      ]),
    ).toBeNull();
  });

  it('returns the remaining cost after a row is removed', () => {
    const lines = [
      { productId: 1, hasSubProducts: false, quantity: 2, productBoughtPrice: 10_000 },
      { productId: 2, hasSubProducts: true, unitId: 20, unitBoughtPrice: 30_000 },
    ];
    expect(deriveSerializedSellCost(lines)).toBe(50_000);
    expect(deriveSerializedSellCost(lines.slice(1))).toBe(30_000);
  });

  it('treats zero as a known ordinary or serialized cost', () => {
    expect(
      deriveSerializedSellCost([
        { productId: 1, hasSubProducts: false, quantity: 2, productBoughtPrice: 0 },
        { productId: 2, hasSubProducts: true, unitId: 20, unitBoughtPrice: 0 },
      ]),
    ).toBe(0);
  });

  it.each([
    ['custom line', { isCustom: true, productId: null }],
    ['ordinary product without cost', { productId: 1, hasSubProducts: false, quantity: 1 }],
    [
      'ordinary product without quantity',
      { productId: 1, hasSubProducts: false, productBoughtPrice: 10 },
    ],
    ['missing unit', { productId: 1, hasSubProducts: true, unitId: null, unitBoughtPrice: 10 }],
    [
      'missing bought price',
      { productId: 1, hasSubProducts: true, unitId: 1, unitBoughtPrice: null },
    ],
    [
      'negative bought price',
      { productId: 1, hasSubProducts: true, unitId: 1, unitBoughtPrice: -1 },
    ],
    [
      'invalid bought price',
      { productId: 1, hasSubProducts: true, unitId: 1, unitBoughtPrice: Number.NaN },
    ],
  ] as const)('does not replace manual cost for an incomplete %s', (_label, incompleteLine) => {
    expect(
      deriveSerializedSellCost([
        { productId: 2, hasSubProducts: true, unitId: 2, unitBoughtPrice: 50 },
        incompleteLine,
      ]),
    ).toBeNull();
  });
});

describe('deriveResolvedSellCost', () => {
  it('calculates ordinary, serialized, and mixed catalog sales', () => {
    expect(
      deriveResolvedSellCost([
        { productId: 1, hasSubProducts: false, quantity: 3, productBoughtPrice: 20 },
      ]),
    ).toBe(60);
    expect(
      deriveResolvedSellCost([
        {
          productId: 2,
          hasSubProducts: true,
          quantity: 1,
          productBoughtPrice: 0,
          unitId: 21,
          unitProductId: 2,
          unitBoughtPrice: 40,
        },
      ]),
    ).toBe(40);
    expect(
      deriveResolvedSellCost([
        { productId: 1, hasSubProducts: false, quantity: 3, productBoughtPrice: 20 },
        {
          productId: 2,
          hasSubProducts: true,
          quantity: 1,
          productBoughtPrice: 0,
          unitId: 21,
          unitProductId: 2,
          unitBoughtPrice: 40,
        },
      ]),
    ).toBe(100);
  });

  it('preserves known zero costs and returns null for no lines', () => {
    expect(deriveResolvedSellCost([])).toBeNull();
    expect(
      deriveResolvedSellCost([
        { productId: 1, hasSubProducts: false, quantity: 2, productBoughtPrice: 0 },
        {
          productId: 2,
          hasSubProducts: true,
          quantity: 1,
          productBoughtPrice: 0,
          unitId: 21,
          unitProductId: 2,
          unitBoughtPrice: 0,
        },
      ]),
    ).toBe(0);
  });

  it('returns null for a missing or mismatched serialized unit', () => {
    expect(
      deriveResolvedSellCost([
        { productId: 2, hasSubProducts: true, quantity: 1, productBoughtPrice: 0, unitId: null },
      ]),
    ).toBeNull();
    expect(
      deriveResolvedSellCost([
        {
          productId: 2,
          hasSubProducts: true,
          quantity: 1,
          productBoughtPrice: 0,
          unitId: 21,
          unitProductId: 3,
          unitBoughtPrice: 40,
        },
      ]),
    ).toBeNull();
  });

  it('rejects duplicate serialized units', () => {
    expect(() =>
      deriveResolvedSellCost([
        {
          productId: 2,
          hasSubProducts: true,
          quantity: 1,
          productBoughtPrice: 0,
          unitId: 21,
          unitProductId: 2,
          unitBoughtPrice: 40,
        },
        {
          productId: 2,
          hasSubProducts: true,
          quantity: 1,
          productBoughtPrice: 0,
          unitId: 21,
          unitProductId: 2,
          unitBoughtPrice: 40,
        },
      ]),
    ).toThrow('A serialized unit cannot be used more than once');
  });

  it.each([
    [
      'zero ordinary quantity',
      { productId: 1, hasSubProducts: false, quantity: 0, productBoughtPrice: 20 },
    ],
    [
      'negative ordinary quantity',
      { productId: 1, hasSubProducts: false, quantity: -1, productBoughtPrice: 20 },
    ],
    [
      'fractional ordinary quantity',
      { productId: 1, hasSubProducts: false, quantity: 1.5, productBoughtPrice: 20 },
    ],
    [
      'serialized quantity above one',
      {
        productId: 2,
        hasSubProducts: true,
        quantity: 2,
        productBoughtPrice: 0,
        unitId: 21,
        unitProductId: 2,
        unitBoughtPrice: 40,
      },
    ],
  ] as const)('rejects %s', (_label, line) => {
    expect(() => deriveResolvedSellCost([line])).toThrow();
  });
});

describe('deriveRepairToolCost', () => {
  it('returns null for no selected tools', () => {
    expect(deriveRepairToolCost([])).toBeNull();
    expect(deriveRepairToolCost([{ partItemId: null, quantity: 1, unitCost: 20 }])).toBeNull();
  });

  it('sums quantity multiplied by cost and preserves known zero', () => {
    expect(
      deriveRepairToolCost([
        { partItemId: 1, quantity: 2, unitCost: 30_000 },
        { partItemId: 2, quantity: 3, unitCost: 0 },
        { partItemId: 3, quantity: 1, unitCost: 40_000 },
      ]),
    ).toBe(100_000);
  });

  it.each([
    ['missing quantity', { partItemId: 1, quantity: null, unitCost: 10 }],
    ['zero quantity', { partItemId: 1, quantity: 0, unitCost: 10 }],
    ['fractional quantity', { partItemId: 1, quantity: 1.5, unitCost: 10 }],
    ['missing cost', { partItemId: 1, quantity: 1, unitCost: null }],
    ['negative cost', { partItemId: 1, quantity: 1, unitCost: -1 }],
    ['invalid cost', { partItemId: 1, quantity: 1, unitCost: Number.NaN }],
  ] as const)('does not replace manual cost when a tool has %s', (_label, line) => {
    expect(deriveRepairToolCost([line])).toBeNull();
  });
});

describe('normalizeInvoiceCost', () => {
  it('keeps null distinct from an explicit zero', () => {
    expect(normalizeInvoiceCost('sell', null)).toBeNull();
    expect(normalizeInvoiceCost('sell', 0)).toBe(0);
  });

  it('always removes cost from buy invoices', () => {
    expect(normalizeInvoiceCost('buy', 50_000)).toBeNull();
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid cost %p', (cost) => {
    expect(() => normalizeInvoiceCost('repair', cost)).toThrow(
      'Invoice cost must be a non-negative integer',
    );
  });
});

describe('calculateInvoiceProfit', () => {
  it.each([
    ['sale', 'sell', false],
    ['service', 'service', false],
    ['non-consumable repair', 'repair', false],
  ] as const)('calculates profit for a %s', (_label, type, repairIsConsumable) => {
    expect(
      calculateInvoiceProfit({
        type,
        repairIsConsumable,
        totalPrice: 500_000,
        costAmount: 125_000,
      }),
    ).toBe(375_000);
  });

  it('supports zero and negative profit', () => {
    expect(calculateInvoiceProfit({ type: 'sell', totalPrice: 100, costAmount: 0 })).toBe(100);
    expect(calculateInvoiceProfit({ type: 'sell', totalPrice: 100, costAmount: 150 })).toBe(-50);
  });

  it('returns null when a sale cost is unknown', () => {
    expect(calculateInvoiceProfit({ type: 'sell', totalPrice: 100, costAmount: null })).toBeNull();
  });

  it('treats an empty service or repair cost as zero', () => {
    expect(calculateInvoiceProfit({ type: 'service', totalPrice: 100, costAmount: null })).toBe(
      100,
    );
    expect(calculateInvoiceProfit({ type: 'repair', totalPrice: 100, costAmount: null })).toBe(100);
  });

  it.each([
    ['buy', 'buy', false],
    ['consumable repair', 'repair', true],
    ['numeric consumable repair', 'repair', 1],
  ] as const)('does not report income profit for %s', (_label, type, repairIsConsumable) => {
    expect(
      calculateInvoiceProfit({
        type,
        repairIsConsumable,
        totalPrice: 100,
        costAmount: 20,
      }),
    ).toBeNull();
  });
});
