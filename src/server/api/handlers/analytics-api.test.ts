import { createRouterClient } from '@orpc/server';
import { describe, expect, it } from 'bun:test';
import { getMonthRange, tehranBoundary } from '@/lib/analytics-periods';
import {
  banks,
  customers,
  employees,
  invoiceItems,
  invoices,
  payslipPayments,
  payslips,
  products,
  supplierPayments,
} from '@/server/db/schema';
import { getApiHarness, TOKENS } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
const analytics = (await import('@/server/api/handlers/analytics')).default;
const adminAnalytics = createRouterClient(
  { analytics },
  { context: { reqHeaders: new Headers({ Authorization: `Bearer ${TOKENS.admin}` }) } },
).analytics;

let seq = 0;
const unique = (label: string) => `${label}-${Date.now()}-${++seq}`;

describe('analytics API clarity & bug fixes', () => {
  it('uses the Tehran creation month across invoice reports and payment dates for supplier cash', async () => {
    const mehr = getMonthRange(1405, 6);
    const aban = getMonthRange(1405, 7);
    const createdDate = tehranBoundary(mehr.to, true);
    const deliveryDate = tehranBoundary(aban.from);
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('bank-creation-month') })
      .returning();
    const [customer] = await h.db
      .insert(customers)
      .values({ firstName: unique('customer-creation-month'), lastName: 'تست' })
      .returning();
    const [product] = await h.db
      .insert(products)
      .values({ name: unique('product-creation-month'), category: 'new', price: 1000 })
      .returning();
    const [sale, purchase] = await h.db
      .insert(invoices)
      .values([
        {
          type: 'sell',
          status: 'paid',
          bankId: bank!.id,
          customerId: customer!.id,
          createdDate,
          deliveryDate,
          totalPrice: 1000,
          paidAmount: 700,
          costAmount: 400,
        },
        {
          type: 'buy',
          status: 'posted',
          bankId: bank!.id,
          createdDate,
          deliveryDate,
          totalPrice: 500,
          paidAmount: 200,
        },
      ])
      .returning();
    await h.db.insert(invoiceItems).values({
      invoiceId: sale!.id,
      kind: 'sell',
      productId: product!.id,
      price: 1000,
      totalPrice: 1000,
    });
    await h.db.insert(supplierPayments).values({
      invoiceId: purchase!.id,
      kind: 'payment',
      amount: 200,
      paidAt: deliveryDate,
      bankId: bank!.id,
      status: 'active',
      clientRequestId: unique('supplier-payment-next-month'),
    });

    const creationMonth = {
      fromDate: tehranBoundary(mehr.from),
      toDate: createdDate,
      bankId: bank!.id,
    };
    const deliveryMonth = {
      fromDate: deliveryDate,
      toDate: tehranBoundary(aban.to, true),
      bankId: bank!.id,
    };

    const creationSummary = await adminAnalytics.getSummary(creationMonth);
    expect(creationSummary.summary).toMatchObject({
      totalRevenue: 1000,
      totalCost: 400,
      totalProfit: 600,
      totalReceivable: 300,
      totalPayable: 300,
      customerIncome: 700,
      supplierExpense: 0,
    });
    expect(creationSummary.byDay).toMatchObject([{ date: mehr.to, revenue: 1000, income: 700 }]);
    expect(creationSummary.attention.find((row) => row.id === sale!.id)?.date).toEqual(createdDate);

    const deliverySummary = await adminAnalytics.getSummary(deliveryMonth);
    expect(deliverySummary.summary).toMatchObject({
      totalRevenue: 0,
      totalReceivable: 0,
      totalPayable: 0,
      supplierExpense: 200,
    });
    expect(deliverySummary.byDay).toMatchObject([{ date: aban.from, revenue: 0, expense: 200 }]);

    const creationReceivables = await adminAnalytics.getReceivables({
      scope: 'period',
      ...creationMonth,
    });
    expect(creationReceivables.totals).toMatchObject({ totalReceivable: 300, totalPayable: 300 });
    expect(creationReceivables.openInvoices).toMatchObject([{ id: sale!.id, date: createdDate }]);
    expect(creationReceivables.bySupplier).toMatchObject([{ oldestDate: createdDate }]);
    const deliveryReceivables = await adminAnalytics.getReceivables({
      scope: 'period',
      ...deliveryMonth,
    });
    expect(deliveryReceivables.totals).toMatchObject({ totalReceivable: 0, totalPayable: 0 });
    const allReceivables = await adminAnalytics.getReceivables({ scope: 'all', ...deliveryMonth });
    expect(allReceivables.totals).toMatchObject({ totalReceivable: 300, totalPayable: 300 });

    const creationBanks = await adminAnalytics.getBankAnalytics(creationMonth);
    expect(creationBanks.data.find((row) => row.id === bank!.id)).toMatchObject({
      cashIn: 700,
      cashOut: 0,
    });
    const deliveryBanks = await adminAnalytics.getBankAnalytics(deliveryMonth);
    expect(deliveryBanks.data.find((row) => row.id === bank!.id)).toMatchObject({
      cashIn: 0,
      cashOut: 200,
    });

    const creationCustomers = await adminAnalytics.getCustomerAnalytics(creationMonth);
    expect(creationCustomers.data).toMatchObject([{ id: customer!.id, totalAmount: 1000 }]);
    expect((await adminAnalytics.getCustomerAnalytics(deliveryMonth)).data).toHaveLength(0);
    const creationProducts = await adminAnalytics.getProductAnalytics(creationMonth);
    expect(creationProducts.data).toMatchObject([{ id: product!.id, soldAmount: 1000 }]);
    expect((await adminAnalytics.getProductAnalytics(deliveryMonth)).data).toHaveLength(0);
    expect((await adminAnalytics.getCategoryTotals(creationMonth)).byCategory.new).toBe(1000);
    expect((await adminAnalytics.getCategoryTotals(deliveryMonth)).byCategory.new).toBe(0);
  });

  it('excludes supplierPayments when status is draft in both getSummary and getBankAnalytics', async () => {
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('bank-draft'), balance: 5_000_000 })
      .returning();
    const [supplier] = await h.db
      .insert(customers)
      .values({ firstName: unique('Supplier'), lastName: 'تست', isSupplier: true })
      .returning();
    const [buy] = await h.db
      .insert(invoices)
      .values({
        type: 'buy',
        status: 'posted',
        customerId: supplier!.id,
        bankId: bank!.id,
        totalPrice: 1_000_000,
        paidAmount: 400_000,
        createdDate: new Date('2026-08-10T10:00:00.000Z'),
      })
      .returning();
    await h.db.insert(supplierPayments).values({
      invoiceId: buy!.id,
      kind: 'payment',
      amount: 400_000,
      paidAt: new Date('2026-08-10T12:00:00.000Z'),
      bankId: bank!.id,
      status: 'active',
      clientRequestId: unique('sp-draft'),
    });

    const summary = await adminAnalytics.getSummary({
      fromDate: new Date('2026-08-10T00:00:00.000Z'),
      toDate: new Date('2026-08-10T23:59:59.000Z'),
      bankId: bank!.id,
      status: 'draft',
    });
    expect(summary.summary.totalExpense).toBe(0);
    expect(summary.summary.supplierExpense).toBe(0);

    const bankRows = await adminAnalytics.getBankAnalytics({
      fromDate: new Date('2026-08-10T00:00:00.000Z'),
      toDate: new Date('2026-08-10T23:59:59.000Z'),
      bankId: bank!.id,
      status: 'draft',
    });
    const row = bankRows.data.find((b) => b.id === bank!.id);
    expect(row).toMatchObject({
      cashIn: 0,
      cashOut: 0,
      totalIn: 0,
    });
  });

  it('matches salary outflows between getSummary and getBankAnalytics when filtered by bankId', async () => {
    const [bank] = await h.db
      .insert(banks)
      .values({ name: unique('bank-salary'), balance: 10_000_000 })
      .returning();
    const [emp] = await h.db
      .insert(employees)
      .values({ firstName: unique('Emp'), lastName: 'حقوق' })
      .returning();
    const [slip] = await h.db
      .insert(payslips)
      .values({
        formNumber: 900_000 + ++seq,
        employeeId: emp!.id,
        periodKey: '1405-05',
        periodStart: new Date('2026-07-23T00:00:00.000Z'),
        periodEnd: new Date('2026-08-22T23:59:59.000Z'),
        netAmount: 1_200_000,
        status: 'paid',
      })
      .returning();
    await h.db.insert(payslipPayments).values({
      payslipId: slip!.id,
      amount: 1_200_000,
      kind: 'salary',
      method: 'bank_transfer',
      bankId: bank!.id,
      paidAt: new Date('2026-08-15T10:00:00.000Z'),
      status: 'active',
      clientRequestId: unique('sal-pay'),
    });
    await h.db.insert(invoices).values({
      type: 'sell',
      status: 'paid',
      bankId: bank!.id,
      totalPrice: 2_500_000,
      paidAmount: 2_500_000,
      costAmount: 1_500_000,
      createdDate: new Date('2026-08-15T09:00:00.000Z'),
      deliveryDate: new Date('2026-08-15T09:00:00.000Z'),
    });

    const summary = await adminAnalytics.getSummary({
      fromDate: new Date('2026-08-15T00:00:00.000Z'),
      toDate: new Date('2026-08-15T23:59:59.000Z'),
      bankId: bank!.id,
    });
    expect(summary.isShopWide).toBe(false);
    expect(summary.summary.customerIncome).toBe(2_500_000);
    expect(summary.summary.salaryExpense).toBe(1_200_000);
    expect(summary.summary.totalPaid).toBe(1_300_000);

    const bankRows = await adminAnalytics.getBankAnalytics({
      fromDate: new Date('2026-08-15T00:00:00.000Z'),
      toDate: new Date('2026-08-15T23:59:59.000Z'),
      bankId: bank!.id,
    });
    const row = bankRows.data.find((b) => b.id === bank!.id);
    expect(row).toMatchObject({
      invoiceCount: 1,
      cashIn: 2_500_000,
      cashOut: 1_200_000,
      totalIn: 1_300_000,
    });
  });

  it('returns all-time and period receivables grouped by customer with draft prepayments and payables', async () => {
    const [custA] = await h.db
      .insert(customers)
      .values({
        firstName: 'مشتری',
        lastName: unique('اول'),
        phone: unique('0912'),
        isPartner: true,
      })
      .returning();
    const [custB] = await h.db
      .insert(customers)
      .values({ firstName: 'مشتری', lastName: unique('دوم') })
      .returning();
    const [supp] = await h.db
      .insert(customers)
      .values({ firstName: 'تامین', lastName: unique('تست'), isSupplier: true })
      .returning();

    // Older month unpaid draft for custA with partial paidAmount
    await h.db.insert(invoices).values({
      type: 'sell',
      status: 'draft',
      customerId: custA!.id,
      totalPrice: 3_000_000,
      paidAmount: 500_000,
      createdDate: new Date('2026-05-01T10:00:00.000Z'),
    });
    // Current period partial paid invoice for custB
    await h.db.insert(invoices).values({
      type: 'service',
      status: 'paid',
      customerId: custB!.id,
      totalPrice: 1_000_000,
      paidAmount: 400_000,
      createdDate: new Date('2026-08-20T10:00:00.000Z'),
      deliveryDate: new Date('2026-08-20T10:00:00.000Z'),
    });
    // Canceled invoice should not count
    await h.db.insert(invoices).values({
      type: 'sell',
      status: 'canceled',
      customerId: custA!.id,
      totalPrice: 9_000_000,
      paidAmount: 0,
      createdDate: new Date('2026-08-20T10:00:00.000Z'),
    });
    // Posted purchase with payable
    await h.db.insert(invoices).values({
      type: 'buy',
      status: 'posted',
      customerId: supp!.id,
      totalPrice: 2_000_000,
      paidAmount: 1_200_000,
      createdDate: new Date('2026-08-20T10:00:00.000Z'),
    });

    const allScope = await adminAnalytics.getReceivables({
      scope: 'all',
      customerId: custA!.id,
    });
    expect(allScope.totals.totalReceivable).toBe(2_500_000);
    expect(allScope.totals.draftReceivable).toBe(2_500_000);
    expect(allScope.totals.unsettledDraftPaidTotal).toBe(500_000);
    expect(allScope.byCustomer).toHaveLength(1);
    expect(allScope.byCustomer[0]!.isPartner).toBe(true);
    expect(allScope.byCustomer[0]!.invoices).toHaveLength(1);

    const periodScope = await adminAnalytics.getReceivables({
      scope: 'period',
      fromDate: new Date('2026-08-19T00:00:00.000Z'),
      toDate: new Date('2026-08-21T23:59:59.000Z'),
    });
    expect(periodScope.byCustomer.some((c) => c.customerId === custB!.id)).toBe(true);
    expect(periodScope.byCustomer.some((c) => c.customerId === custA!.id)).toBe(false);
    expect(periodScope.totals.totalPayable).toBeGreaterThanOrEqual(800_000);

    // Summary attention rows include customerName
    const augustSummary = await adminAnalytics.getSummary({
      fromDate: new Date('2026-08-19T00:00:00.000Z'),
      toDate: new Date('2026-08-21T23:59:59.000Z'),
    });
    const custBAttention = augustSummary.attention.find((a) => a.customerId === custB!.id);
    expect(custBAttention?.customerName).toContain('مشتری');
  });

  it('includes costByCategory in inventory analytics', async () => {
    await h.db.insert(products).values({
      name: unique('AccessoryTest'),
      category: 'accessory',
      hasSubProducts: false,
      qty: 4,
      boughtPrice: 100_000,
      price: 150_000,
    });

    const inv = await adminAnalytics.getInventoryValueByCategory({});
    expect(inv.byCategory.accessory).toBeGreaterThanOrEqual(600_000);
    expect(inv.costByCategory.accessory).toBeGreaterThanOrEqual(400_000);
    expect(inv.total).toBeGreaterThanOrEqual(inv.totalCost);
  });
});
