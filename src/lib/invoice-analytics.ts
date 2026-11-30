import type { CostableInvoiceType } from './invoice-cost';
import type { InvoiceStatus } from '@/server/api/handlers/invoice-balance';
import { getInvoiceBalanceEffect } from '@/server/api/handlers/invoice-balance';
import { getTehranDayKey } from './analytics-periods';
import { calculateInvoiceProfit } from './invoice-cost';

export interface AnalyticsInvoice {
  type: CostableInvoiceType;
  status: InvoiceStatus;
  repairIsConsumable?: boolean | number | null;
  totalPrice?: number | null;
  discount?: number | null;
  paidAmount?: number | null;
  costAmount?: number | null;
  createdDate?: Date | string | number | null;
}

export interface AnalyticsGroup {
  total: number;
  count: number;
  cost: number;
  profit: number;
  revenue: number;
  income: number;
  expense: number;
}

export interface OverheadBreakdownInput {
  unlinkedServices?: number;
  canceledJobs?: number;
  workshopUsage?: number;
  salaries?: number;
  other?: number;
}

export interface OverheadBreakdown {
  unlinkedServices: number;
  canceledJobs: number;
  workshopUsage: number;
  salaries: number;
  legacyRepairExpense: number;
  other: number;
}

export interface InvoiceAnalyticsResult {
  summary: {
    totalAmount: number;
    totalRevenue: number;
    knownCostRevenue: number;
    unknownCostRevenue: number;
    totalDiscount: number;
    totalPaid: number;
    totalOutstanding: number;
    totalReceivable: number;
    totalPayable: number;
    receivableInvoiceCount: number;
    payableInvoiceCount: number;
    draftReceivable: number;
    draftReceivableCount: number;
    partialPaidReceivable: number;
    partialPaidReceivableCount: number;
    totalIncome: number;
    totalExpense: number;
    customerIncome: number;
    supplierRefundIncome: number;
    supplierExpense: number;
    salaryExpense: number;
    legacyRepairCashExpense: number;
    draftPaidAmount: number;
    overpaidAmount: number;
    totalCost: number;
    totalProfit: number;
    overhead: number;
    legacyRepairExpense: number;
    overheadBreakdown: OverheadBreakdown;
    netProfit: number;
    profitInvoiceCount: number;
    unknownCostInvoiceCount: number;
  };
  byType: Array<AnalyticsGroup & { type: CostableInvoiceType }>;
  byDay: Array<AnalyticsGroup & { date: string }>;
}

function createGroup(): AnalyticsGroup {
  return { total: 0, count: 0, cost: 0, profit: 0, revenue: 0, income: 0, expense: 0 };
}

function isExpenseInvoice(invoice: AnalyticsInvoice) {
  return (
    invoice.type === 'buy' ||
    (invoice.type === 'repair' &&
      (invoice.repairIsConsumable === true || invoice.repairIsConsumable === 1))
  );
}

function getDayKey(value: AnalyticsInvoice['createdDate']) {
  if (value == null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : getTehranDayKey(date);
}

export interface AnalyticsSupplierPayment {
  kind: 'payment' | 'refund';
  amount: number;
  paidAt: Date | string | number;
  status: 'active' | 'voided';
  bankId?: number | null;
}

/** An active salary payment (فیش حقوق): money that left a bank. */
export interface AnalyticsSalaryPayment {
  amount: number;
  paidAt: Date | string | number;
}

export function summarizeInvoices(
  list: AnalyticsInvoice[],
  payments: AnalyticsSupplierPayment[] = [],
  overhead: number | OverheadBreakdownInput = 0,
  salaryPayments: AnalyticsSalaryPayment[] = [],
): InvoiceAnalyticsResult {
  const summary: InvoiceAnalyticsResult['summary'] = {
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
  };
  const byType = new Map<CostableInvoiceType, AnalyticsGroup>();
  const byDay = new Map<string, AnalyticsGroup>();

  for (const invoice of list) {
    if (invoice.status === 'canceled' || (invoice.type === 'buy' && invoice.status !== 'posted'))
      continue;
    const total = invoice.totalPrice ?? 0;
    const discount = invoice.discount ?? 0;
    const paid = invoice.paidAmount ?? 0;
    const remaining = Math.max(0, total - paid);
    const isExpense = isExpenseInvoice(invoice);
    const cashEffect =
      invoice.status === 'paid'
        ? getInvoiceBalanceEffect({
            type: invoice.type,
            paidAmount: paid,
            repairIsConsumable: invoice.repairIsConsumable,
          })
        : 0;
    const profit = calculateInvoiceProfit({
      type: invoice.type,
      repairIsConsumable: invoice.repairIsConsumable,
      totalPrice: total,
      costAmount: invoice.costAmount,
    });

    if (invoice.type === 'repair' && invoice.repairIsConsumable)
      summary.legacyRepairExpense += total;
    summary.totalAmount += total;
    if (!isExpense) summary.totalRevenue += total;
    if (invoice.type !== 'buy') summary.totalDiscount += discount;

    if (isExpense) {
      summary.totalPayable += remaining;
      if (remaining > 0) summary.payableInvoiceCount += 1;
      if (cashEffect < 0) summary.legacyRepairCashExpense += -cashEffect;
    } else {
      summary.totalReceivable += remaining;
      if (remaining > 0) {
        summary.receivableInvoiceCount += 1;
        if (invoice.status === 'draft') {
          summary.draftReceivable += remaining;
          summary.draftReceivableCount += 1;
        } else {
          summary.partialPaidReceivable += remaining;
          summary.partialPaidReceivableCount += 1;
        }
      }
      if (paid > total) summary.overpaidAmount += paid - total;
      if (invoice.status === 'paid') summary.customerIncome += cashEffect;
      else if (invoice.status === 'draft' && paid > 0) summary.draftPaidAmount += paid;
    }

    if (cashEffect >= 0) summary.totalIncome += cashEffect;
    else summary.totalExpense += -cashEffect;

    if (!isExpense) {
      if (profit == null) {
        summary.unknownCostInvoiceCount += 1;
        summary.unknownCostRevenue += total;
      } else {
        summary.knownCostRevenue += total;
        summary.totalCost += invoice.costAmount ?? 0;
        summary.totalProfit += profit;
        summary.profitInvoiceCount += 1;
      }
    }

    const typeGroup = byType.get(invoice.type) ?? createGroup();
    typeGroup.total += total;
    typeGroup.revenue += isExpense ? 0 : total;
    typeGroup.count += 1;
    typeGroup.income += cashEffect > 0 ? cashEffect : 0;
    typeGroup.expense += cashEffect < 0 ? -cashEffect : 0;
    if (profit != null) {
      typeGroup.cost += invoice.costAmount ?? 0;
      typeGroup.profit += profit;
    }
    byType.set(invoice.type, typeGroup);

    const dayKey = getDayKey(invoice.createdDate);
    if (dayKey) {
      const dayGroup = byDay.get(dayKey) ?? createGroup();
      dayGroup.total += total;
      dayGroup.revenue += isExpense ? 0 : total;
      dayGroup.count += 1;
      dayGroup.income += cashEffect > 0 ? cashEffect : 0;
      dayGroup.expense += cashEffect < 0 ? -cashEffect : 0;
      if (profit != null) {
        dayGroup.cost += invoice.costAmount ?? 0;
        dayGroup.profit += profit;
      }
      byDay.set(dayKey, dayGroup);
    }
  }

  for (const payment of payments) {
    if (payment.status !== 'active' || payment.bankId == null) continue;
    const effect = payment.kind === 'refund' ? payment.amount : -payment.amount;
    if (effect > 0) {
      summary.totalIncome += effect;
      summary.supplierRefundIncome += effect;
    } else {
      summary.totalExpense -= effect;
      summary.supplierExpense -= effect;
    }
    const typeGroup = byType.get('buy') ?? createGroup();
    typeGroup.income += Math.max(0, effect);
    typeGroup.expense += Math.max(0, -effect);
    byType.set('buy', typeGroup);
    const dayKey = getDayKey(payment.paidAt);
    if (dayKey) {
      const group = byDay.get(dayKey) ?? createGroup();
      group.income += Math.max(0, effect);
      group.expense += Math.max(0, -effect);
      byDay.set(dayKey, group);
    }
  }
  // Salaries are already in overhead (for net profit); here they count as cash out
  for (const payment of salaryPayments) {
    summary.totalExpense += payment.amount;
    summary.salaryExpense += payment.amount;
    const dayKey = getDayKey(payment.paidAt);
    if (dayKey) {
      const group = byDay.get(dayKey) ?? createGroup();
      group.expense += payment.amount;
      byDay.set(dayKey, group);
    }
  }
  const oh = typeof overhead === 'number' ? { other: overhead } : overhead;
  summary.overheadBreakdown = {
    unlinkedServices: oh.unlinkedServices ?? 0,
    canceledJobs: oh.canceledJobs ?? 0,
    workshopUsage: oh.workshopUsage ?? 0,
    salaries: oh.salaries ?? 0,
    legacyRepairExpense: summary.legacyRepairExpense,
    other: oh.other ?? 0,
  };
  summary.overhead =
    summary.overheadBreakdown.unlinkedServices +
    summary.overheadBreakdown.canceledJobs +
    summary.overheadBreakdown.workshopUsage +
    summary.overheadBreakdown.salaries +
    summary.overheadBreakdown.legacyRepairExpense +
    summary.overheadBreakdown.other;
  summary.netProfit = summary.totalProfit - summary.overhead;
  summary.totalPaid = summary.totalIncome - summary.totalExpense;
  summary.totalOutstanding = summary.totalReceivable - summary.totalPayable;

  return {
    summary,
    byType: [...byType].map(([type, group]) => ({ type, ...group })),
    byDay: [...byDay]
      .map(([date, group]) => ({ date, ...group }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
