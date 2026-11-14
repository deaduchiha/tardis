import type { AnalyticsInvoice } from './invoice-analytics';
import { describe, expect, it } from 'bun:test';
import { summarizeInvoices } from './invoice-analytics';

const dayOne = new Date('2026-09-20T10:00:00.000Z');
const dayTwo = new Date('2026-09-21T10:00:00.000Z');

function invoice(overrides: Partial<AnalyticsInvoice> = {}): AnalyticsInvoice {
  return {
    type: 'sell',
    status: 'paid',
    totalPrice: 100,
    discount: 0,
    paidAmount: 100,
    costAmount: 40,
    createdDate: dayOne,
    ...overrides,
  };
}

describe('summarizeInvoices', () => {
  it('returns stable empty analytics', () => {
    expect(summarizeInvoices([])).toEqual({
      summary: {
        totalAmount: 0,
        totalRevenue: 0,
        knownCostRevenue: 0,
        totalDiscount: 0,
        totalPaid: 0,
        totalOutstanding: 0,
        totalReceivable: 0,
        totalPayable: 0,
        totalIncome: 0,
        totalExpense: 0,
        totalCost: 0,
        totalProfit: 0,
        overhead: 0,
        legacyRepairExpense: 0,
        netProfit: 0,
        profitInvoiceCount: 0,
        unknownCostInvoiceCount: 0,
      },
      byType: [],
      byDay: [],
    });
  });

  it('classifies paid invoice cash direction consistently', () => {
    const result = summarizeInvoices(
      [
        invoice({ type: 'sell', paidAmount: 100 }),
        invoice({ type: 'service', paidAmount: 80 }),
        invoice({ type: 'repair', repairIsConsumable: false, paidAmount: 60 }),
        invoice({ type: 'repair', repairIsConsumable: true, paidAmount: 30 }),
        invoice({ type: 'repair', repairIsConsumable: 1, paidAmount: 20 }),
        invoice({ type: 'buy', status: 'posted', paidAmount: 50, costAmount: null }),
      ],
      [{ kind: 'payment', amount: 50, paidAt: dayOne, status: 'active', bankId: 1 }],
    );

    expect(result.summary.totalIncome).toBe(240);
    expect(result.summary.totalExpense).toBe(100);
    expect(result.summary.totalPaid).toBe(140);
  });

  it('excludes draft and canceled payments from cash movement', () => {
    const result = summarizeInvoices([
      invoice({ status: 'draft', paidAmount: 70 }),
      invoice({ status: 'canceled', paidAmount: 80 }),
      invoice({ status: 'paid', paidAmount: 90 }),
    ]);

    expect(result.summary.totalIncome).toBe(90);
    expect(result.summary.totalExpense).toBe(0);
    expect(result.summary.totalPaid).toBe(90);
  });

  it('separates receivables from payables and clamps overpayment', () => {
    const result = summarizeInvoices([
      invoice({ type: 'sell', totalPrice: 100, paidAmount: 25 }),
      invoice({ type: 'service', totalPrice: 50, paidAmount: 70 }),
      invoice({ type: 'buy', status: 'posted', totalPrice: 90, paidAmount: 30, costAmount: null }),
      invoice({ type: 'repair', repairIsConsumable: true, totalPrice: 40, paidAmount: 10 }),
    ]);

    expect(result.summary.totalReceivable).toBe(75);
    expect(result.summary.totalPayable).toBe(90);
    expect(result.summary.totalOutstanding).toBe(-15);
  });

  it('sums only known income profit and reports unknown coverage', () => {
    const result = summarizeInvoices([
      invoice({ type: 'sell', totalPrice: 100, costAmount: 0 }),
      invoice({ type: 'service', totalPrice: 200, costAmount: 50 }),
      invoice({ type: 'repair', repairIsConsumable: false, totalPrice: 80, costAmount: 100 }),
      invoice({ type: 'sell', totalPrice: 500, costAmount: null }),
      invoice({ type: 'buy', status: 'posted', totalPrice: 300, costAmount: null }),
      invoice({ type: 'repair', repairIsConsumable: true, totalPrice: 120, costAmount: 30 }),
    ]);

    expect(result.summary.totalRevenue).toBe(880);
    expect(result.summary.knownCostRevenue).toBe(380);
    expect(result.summary.totalCost).toBe(150);
    expect(result.summary.totalProfit).toBe(230);
    expect(result.summary.profitInvoiceCount).toBe(3);
    expect(result.summary.unknownCostInvoiceCount).toBe(1);
  });

  it('aggregates type groups with volume, cash, cost, and known profit', () => {
    const result = summarizeInvoices(
      [
        invoice({ type: 'sell', totalPrice: 100, paidAmount: 80, costAmount: 20 }),
        invoice({ type: 'sell', totalPrice: 50, paidAmount: 50, costAmount: null }),
        invoice({
          type: 'buy',
          status: 'posted',
          totalPrice: 70,
          paidAmount: 40,
          costAmount: null,
        }),
      ],
      [{ kind: 'payment', amount: 40, paidAt: dayOne, status: 'active', bankId: 1 }],
    );

    expect(result.byType).toEqual([
      {
        type: 'sell',
        total: 150,
        count: 2,
        cost: 20,
        profit: 80,
        revenue: 150,
        income: 130,
        expense: 0,
      },
      {
        type: 'buy',
        total: 70,
        count: 1,
        cost: 0,
        profit: 0,
        revenue: 0,
        income: 0,
        expense: 40,
      },
    ]);
  });

  it('groups valid dates by Tehran day and sorts them chronologically', () => {
    const result = summarizeInvoices([
      invoice({ createdDate: dayTwo, totalPrice: 50, costAmount: 10 }),
      invoice({ createdDate: 'invalid', totalPrice: 999, costAmount: 1 }),
      invoice({ createdDate: dayOne, totalPrice: 100, costAmount: 25 }),
      invoice({ createdDate: new Date('2026-09-20T23:59:59.000Z'), totalPrice: 40, costAmount: 5 }),
    ]);

    expect(result.byDay.map((day) => day.date)).toEqual(['2026-09-20', '2026-09-21']);
    expect(result.byDay[0]).toMatchObject({
      total: 100,
      count: 1,
      cost: 25,
      profit: 75,
    });
  });

  it('sums discounts separately without subtracting them twice', () => {
    const result = summarizeInvoices([
      invoice({ totalPrice: 90, discount: 10, costAmount: 40 }),
      invoice({ totalPrice: 150, discount: 50, costAmount: 100 }),
    ]);

    expect(result.summary.totalAmount).toBe(240);
    expect(result.summary.totalDiscount).toBe(60);
    expect(result.summary.totalProfit).toBe(100);
  });

  it('produces the same summary and day groups regardless of input order', () => {
    const first = invoice({ type: 'sell', createdDate: dayOne });
    const second = invoice({
      type: 'buy',
      status: 'posted',
      createdDate: dayTwo,
      costAmount: null,
    });
    const forward = summarizeInvoices([first, second]);
    const reversed = summarizeInvoices([second, first]);

    expect(reversed.summary).toEqual(forward.summary);
    expect(reversed.byDay).toEqual(forward.byDay);
  });
});

it('uses supplier payment dates for cash, excludes voided/external payments, and separates overhead from gross profit', () => {
  const result = summarizeInvoices(
    [
      invoice({ type: 'repair', totalPrice: 2000, costAmount: 1000 }),
      invoice({
        type: 'buy',
        status: 'posted',
        totalPrice: 600,
        paidAmount: 200,
        costAmount: null,
      }),
      invoice({ type: 'buy', status: 'draft', totalPrice: 9999, costAmount: null }),
      invoice({ type: 'repair', repairIsConsumable: true, totalPrice: 100, paidAmount: 0 }),
    ],
    [
      { kind: 'payment', amount: 300, paidAt: dayTwo, status: 'active', bankId: 1 },
      { kind: 'refund', amount: 100, paidAt: dayTwo, status: 'active', bankId: 2 },
      { kind: 'payment', amount: 999, paidAt: dayTwo, status: 'voided', bankId: 1 },
      { kind: 'payment', amount: 888, paidAt: dayTwo, status: 'active', bankId: null },
    ],
    50,
  );
  expect(result.summary).toMatchObject({
    totalProfit: 1000,
    overhead: 150,
    legacyRepairExpense: 100,
    netProfit: 850,
    totalExpense: 300,
    totalPayable: 500,
  });
  expect(result.byDay.find((d) => d.date === '2026-09-21')).toMatchObject({
    income: 100,
    expense: 300,
    total: 0,
  });
});

describe('summarizeInvoices: delivery date, salaries, discounts', () => {
  it('counts a job on its delivery day, not its created day', () => {
    const result = summarizeInvoices([invoice({ createdDate: dayOne, deliveryDate: dayTwo })]);
    expect(result.byDay.map((d) => d.date)).toEqual(['2026-09-21']);
  });

  it('counts salary payments as cash out on their payment day', () => {
    const result = summarizeInvoices([invoice()], [], 500, [{ amount: 500, paidAt: dayTwo }]);
    expect(result.summary.totalExpense).toBe(500);
    expect(result.summary.totalPaid).toBe(100 - 500);
    expect(result.byDay.find((d) => d.date === '2026-09-21')?.expense).toBe(500);
  });

  it('leaves supplier discounts out of the sales discount total', () => {
    const result = summarizeInvoices([
      invoice({ discount: 10 }),
      invoice({ type: 'buy', status: 'posted', discount: 50 }),
    ]);
    expect(result.summary.totalDiscount).toBe(10);
  });
});
