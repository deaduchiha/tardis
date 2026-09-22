import { describe, expect, it } from 'bun:test'
import {
  calculateInvoiceProfit,
  deriveRepairToolCost,
  deriveSerializedSellCost,
  normalizeInvoiceCost,
} from './invoice-cost'

describe('deriveSerializedSellCost', () => {
  it('returns null when there are no populated lines', () => {
    expect(deriveSerializedSellCost([])).toBeNull()
    expect(deriveSerializedSellCost([{ productId: null }])).toBeNull()
  })

  it('sums complete serialized lines, including known zero costs', () => {
    expect(deriveSerializedSellCost([
      { productId: 1, hasSubProducts: true, unitId: 11, unitBoughtPrice: 25_000 },
      { productId: 1, hasSubProducts: true, unitId: 12, unitBoughtPrice: 0 },
      { productId: 2, hasSubProducts: true, unitId: 21, unitBoughtPrice: 75_000 },
    ])).toBe(100_000)
  })

  it.each([
    ['custom line', { isCustom: true, productId: null }],
    ['ordinary product', { productId: 1, hasSubProducts: false }],
    ['missing unit', { productId: 1, hasSubProducts: true, unitId: null, unitBoughtPrice: 10 }],
    ['missing bought price', { productId: 1, hasSubProducts: true, unitId: 1, unitBoughtPrice: null }],
    ['negative bought price', { productId: 1, hasSubProducts: true, unitId: 1, unitBoughtPrice: -1 }],
    ['invalid bought price', { productId: 1, hasSubProducts: true, unitId: 1, unitBoughtPrice: Number.NaN }],
  ] as const)('does not replace manual cost for an incomplete %s', (_label, incompleteLine) => {
    expect(deriveSerializedSellCost([
      { productId: 2, hasSubProducts: true, unitId: 2, unitBoughtPrice: 50 },
      incompleteLine,
    ])).toBeNull()
  })
})

describe('deriveRepairToolCost', () => {
  it('returns null for no selected tools', () => {
    expect(deriveRepairToolCost([])).toBeNull()
    expect(deriveRepairToolCost([{ partItemId: null, quantity: 1, unitCost: 20 }])).toBeNull()
  })

  it('sums quantity multiplied by cost and preserves known zero', () => {
    expect(deriveRepairToolCost([
      { partItemId: 1, quantity: 2, unitCost: 30_000 },
      { partItemId: 2, quantity: 3, unitCost: 0 },
      { partItemId: 3, quantity: 1, unitCost: 40_000 },
    ])).toBe(100_000)
  })

  it.each([
    ['missing quantity', { partItemId: 1, quantity: null, unitCost: 10 }],
    ['zero quantity', { partItemId: 1, quantity: 0, unitCost: 10 }],
    ['fractional quantity', { partItemId: 1, quantity: 1.5, unitCost: 10 }],
    ['missing cost', { partItemId: 1, quantity: 1, unitCost: null }],
    ['negative cost', { partItemId: 1, quantity: 1, unitCost: -1 }],
    ['invalid cost', { partItemId: 1, quantity: 1, unitCost: Number.NaN }],
  ] as const)('does not replace manual cost when a tool has %s', (_label, line) => {
    expect(deriveRepairToolCost([line])).toBeNull()
  })
})

describe('normalizeInvoiceCost', () => {
  it('keeps null distinct from an explicit zero', () => {
    expect(normalizeInvoiceCost('sell', null)).toBeNull()
    expect(normalizeInvoiceCost('sell', 0)).toBe(0)
  })

  it('always removes cost from buy invoices', () => {
    expect(normalizeInvoiceCost('buy', 50_000)).toBeNull()
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid cost %p', (cost) => {
    expect(() => normalizeInvoiceCost('repair', cost)).toThrow('Invoice cost must be a non-negative integer')
  })
})

describe('calculateInvoiceProfit', () => {
  it.each([
    ['sale', 'sell', false],
    ['service', 'service', false],
    ['non-consumable repair', 'repair', false],
  ] as const)('calculates profit for a %s', (_label, type, repairIsConsumable) => {
    expect(calculateInvoiceProfit({
      type,
      repairIsConsumable,
      totalPrice: 500_000,
      costAmount: 125_000,
    })).toBe(375_000)
  })

  it('supports zero and negative profit', () => {
    expect(calculateInvoiceProfit({ type: 'sell', totalPrice: 100, costAmount: 0 })).toBe(100)
    expect(calculateInvoiceProfit({ type: 'sell', totalPrice: 100, costAmount: 150 })).toBe(-50)
  })

  it('returns null when income cost is unknown', () => {
    expect(calculateInvoiceProfit({ type: 'service', totalPrice: 100, costAmount: null })).toBeNull()
  })

  it.each([
    ['buy', 'buy', false],
    ['consumable repair', 'repair', true],
    ['numeric consumable repair', 'repair', 1],
  ] as const)('does not report income profit for %s', (_label, type, repairIsConsumable) => {
    expect(calculateInvoiceProfit({
      type,
      repairIsConsumable,
      totalPrice: 100,
      costAmount: 20,
    })).toBeNull()
  })
})
