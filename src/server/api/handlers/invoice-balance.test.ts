import { describe, expect, it } from 'bun:test';
import { getInvoiceBalanceEffect, getSettlementBalanceDelta } from './invoice-balance';

describe('getInvoiceBalanceEffect', () => {
  it.each([
    ['sell income', 'sell', 120_000, false, 120_000],
    ['service income', 'service', 120_000, false, 120_000],
    ['non-consumable repair income', 'repair', 120_000, false, 120_000],
    ['consumable repair expense', 'repair', 120_000, true, -120_000],
    ['numeric consumable repair expense', 'repair', 120_000, 1, -120_000],
    ['buy expense', 'buy', 120_000, false, -120_000],
  ] as const)('%s', (_label, type, paidAmount, repairIsConsumable, expected) => {
    expect(getInvoiceBalanceEffect({ type, paidAmount, repairIsConsumable })).toBe(expected);
  });

  it.each(['sell', 'service', 'repair', 'buy'] as const)(
    'ignores zero payments for %s invoices',
    (type) => {
      expect(getInvoiceBalanceEffect({ type, paidAmount: 0 })).toBe(0);
    },
  );
});

describe('getSettlementBalanceDelta', () => {
  it('credits the full final price when settling a draft sale', () => {
    expect(
      getSettlementBalanceDelta({
        status: 'draft',
        type: 'sell',
        totalPrice: 450_000,
      }),
    ).toBe(450_000);
  });

  it('debits the full final price when settling a draft purchase', () => {
    expect(
      getSettlementBalanceDelta({
        status: 'draft',
        type: 'buy',
        totalPrice: 450_000,
      }),
    ).toBe(-450_000);
  });

  it('is idempotent for an invoice that is already paid', () => {
    expect(
      getSettlementBalanceDelta({
        status: 'paid',
        type: 'sell',
        totalPrice: 450_000,
      }),
    ).toBe(0);
  });

  it('rejects canceled invoices', () => {
    expect(() =>
      getSettlementBalanceDelta({
        status: 'canceled',
        type: 'sell',
        totalPrice: 450_000,
      }),
    ).toThrow('Canceled invoices cannot be settled');
  });
});
