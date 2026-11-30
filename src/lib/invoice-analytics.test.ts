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
        unknownCostRevenue: 0,
        totalDiscount: 0,
        totalPaid: 0,
        totalOutstanding: 0,
        totalReceivable: 0,
        totalPayable: 0,
        receivableInvoiceCount: 0,
        payableInvoiceCount: 0,
        draftReceivable: 0,
        draftReceivableCount: 0,
        partialPaidReceivable: 0,
        partialPaidReceivableCount: 0,
        totalIncome: 0,
        totalExpense: 0,
        customerIncome: 0,
        supplierRefundIncome: 0,
        supplierExpense: 0,
        salaryExpense: 0,
        legacyRepairCashExpense: 0,
        draftPaidAmount: 0,
        overpaidAmount: 0,
        totalCost: 0,
        totalProfit: 0,
        overhead: 0,
        legacyRepairExpense: 0,
        overheadBreakdown: {
          unlinkedServices: 0,
          canceledJobs: 0,
          workshopUsage: 0,
          salaries: 0,
          legacyRepairExpense: 0,
          other: 0,
        },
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
    expect(result.summary.customerIncome).toBe(240);
    expect(result.summary.supplierRefundIncome).toBe(0);
    expect(result.summary.totalExpense).toBe(100);
    expect(result.summary.supplierExpense).toBe(50);
    expect(result.summary.legacyRepairCashExpense).toBe(50);
    expect(result.summary.totalPaid).toBe(140);
  });

  it('excludes draft and canceled payments from cash movement', () => {
    const result = summarizeInvoices([
      invoice({ status: 'draft', totalPrice: 100, paidAmount: 70 }),
      invoice({ status: 'canceled', paidAmount: 80 }),
      invoice({ status: 'paid', paidAmount: 90 }),
    ]);

    expect(result.summary.totalIncome).toBe(90);
    expect(result.summary.customerIncome).toBe(90);
    expect(result.summary.draftPaidAmount).toBe(70);
    expect(result.summary.totalReceivable).toBe(40);
    expect(result.summary.receivableInvoiceCount).toBe(2);
    expect(result.summary.totalRevenue).toBe(100 + 100);
    // Reconciliation: totalRevenue === customerIncome + draftPaidAmount + totalReceivable - overpaidAmount
    expect(result.summary.totalRevenue).toBe(
      result.summary.customerIncome +
        result.summary.draftPaidAmount +
        result.summary.totalReceivable -
        result.summary.overpaidAmount,
    );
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
    expect(result.summary.receivableInvoiceCount).toBe(1);
    expect(result.summary.overpaidAmount).toBe(20);
    expect(result.summary.totalPayable).toBe(90);
    expect(result.summary.payableInvoiceCount).toBe(2);
    expect(result.summary.totalOutstanding).toBe(-15);
    expect(result.summary.totalRevenue).toBe(
      result.summary.customerIncome +
        result.summary.draftPaidAmount +
        result.summary.totalReceivable -
        result.summary.overpaidAmount,
    );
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
    expect(result.summary.unknownCostRevenue).toBe(500);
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
    totalIncome: 200,
    customerIncome: 100,
    supplierRefundIncome: 100,
    totalExpense: 300,
    supplierExpense: 300,
    totalPayable: 500,
    totalReceivable: 1900,
  });
  expect(result.byDay.find((d) => d.date === '2026-09-21')).toMatchObject({
    income: 100,
    expense: 300,
    total: 0,
  });
});

describe('summarizeInvoices: creation date, salaries, discounts, structured overhead', () => {
  it('groups invoice revenue and cash amounts on the creation day across months', () => {
    const createdInvoice = {
      ...invoice(),
      deliveryDate: new Date('2026-10-05T10:00:00.000Z'),
    };
    const result = summarizeInvoices([createdInvoice]);
    expect(result.byDay).toMatchObject([{ date: '2026-09-20', revenue: 100, income: 100 }]);
  });

  it('counts salary payments as cash out on their payment day and populates overheadBreakdown', () => {
    const result = summarizeInvoices(
      [invoice({ totalPrice: 1500, costAmount: 500, paidAmount: 1500 })],
      [],
      { salaries: 500, workshopUsage: 120, unlinkedServices: 80, canceledJobs: 30 },
      [{ amount: 500, paidAt: dayTwo }],
    );
    expect(result.summary.totalExpense).toBe(500);
    expect(result.summary.salaryExpense).toBe(500);
    expect(result.summary.totalPaid).toBe(1500 - 500);
    expect(result.summary.overhead).toBe(730);
    expect(result.summary.overheadBreakdown).toEqual({
      unlinkedServices: 80,
      canceledJobs: 30,
      workshopUsage: 120,
      salaries: 500,
      legacyRepairExpense: 0,
      other: 0,
    });
    expect(result.summary.netProfit).toBe(1000 - 730);
    expect(result.byDay.find((d) => d.date === '2026-09-21')?.expense).toBe(500);
  });

  it('leaves supplier discounts out of the sales discount total', () => {
    const result = summarizeInvoices([
      invoice({ discount: 10 }),
      invoice({ type: 'buy', status: 'posted', discount: 50 }),
    ]);
    expect(result.summary.totalDiscount).toBe(10);
  });

  it('reconciles revenue, cash breakdown, draft prepayments, receivables, and unknown-cost revenue', () => {
    const result = summarizeInvoices(
      [
        // Fully paid sale with known cost
        invoice({
          type: 'sell',
          status: 'paid',
          totalPrice: 1000,
          paidAmount: 1000,
          costAmount: 600,
        }),
        // Partially settled sale without known cost
        invoice({
          type: 'sell',
          status: 'paid',
          totalPrice: 500,
          paidAmount: 200,
          costAmount: null,
        }),
        // Draft service with advance payment entered (not yet credited to bank)
        invoice({
          type: 'service',
          status: 'draft',
          totalPrice: 400,
          paidAmount: 150,
          costAmount: 0,
        }),
        // Legacy paid consumable repair
        invoice({
          type: 'repair',
          repairIsConsumable: true,
          status: 'paid',
          totalPrice: 80,
          paidAmount: 80,
        }),
      ],
      [
        { kind: 'payment', amount: 300, paidAt: dayOne, status: 'active', bankId: 1 },
        { kind: 'refund', amount: 50, paidAt: dayOne, status: 'active', bankId: 1 },
      ],
      400,
      [{ amount: 250, paidAt: dayTwo }],
    );

    const { summary } = result;
    expect(summary.totalRevenue).toBe(1900);
    expect(summary.knownCostRevenue).toBe(1400);
    expect(summary.unknownCostRevenue).toBe(500);
    expect(summary.customerIncome).toBe(1200);
    expect(summary.supplierRefundIncome).toBe(50);
    expect(summary.totalIncome).toBe(summary.customerIncome + summary.supplierRefundIncome);
    expect(summary.supplierExpense).toBe(300);
    expect(summary.salaryExpense).toBe(250);
    expect(summary.legacyRepairCashExpense).toBe(80);
    expect(summary.totalExpense).toBe(
      summary.supplierExpense + summary.salaryExpense + summary.legacyRepairCashExpense,
    );
    expect(summary.draftReceivable).toBe(250);
    expect(summary.draftReceivableCount).toBe(1);
    expect(summary.partialPaidReceivable).toBe(300);
    expect(summary.partialPaidReceivableCount).toBe(1);
    expect(summary.totalReceivable).toBe(summary.draftReceivable + summary.partialPaidReceivable);
    expect(summary.draftPaidAmount).toBe(150);
    expect(summary.totalRevenue).toBe(
      summary.customerIncome + summary.totalReceivable + summary.draftPaidAmount,
    );
  });
});
