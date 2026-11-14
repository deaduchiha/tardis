import type { CostableInvoiceType } from '@/lib/invoice-cost';
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import z from 'zod';
import { formatCustomerName } from '@/lib/customer-name';
import { summarizeInvoices } from '@/lib/invoice-analytics';
import { requirePermission } from '@/server/api/middleware';
import { getSupplierOverhead } from '@/server/services/job-cost';
import { db } from '@/server/db';
import {
  banks,
  customers,
  invoiceItems,
  invoices,
  productItems,
  products,
  payslipPayments,
  supplierPayments,
  workshopPartUsages,
} from '@/server/db/schema';

export interface ProductRow {
  id: number;
  name: string;
  category: string | null;
  currentQty: number;
  soldQty: number;
  soldAmount: number;
}

const analyticsFilterInput = z
  .object({
    // Accept Date, ms timestamp, or ISO string from the renderer.
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
    type: z.enum(['sell', 'service', 'repair', 'buy']).optional(),
    status: z.enum(['draft', 'posted', 'paid', 'canceled']).optional(),
    customerId: z.coerce.number().int().optional(),
    bankId: z.coerce.number().int().optional(),
  })
  .refine((input) => !input.fromDate || !input.toDate || input.fromDate <= input.toDate, {
    message: 'Start date must precede end date',
  });

/** A job counts on the day it was delivered (same as payroll), else when it was created. */
const effectiveDate = sql`coalesce(${invoices.deliveryDate}, ${invoices.createdDate})`;
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

function buildInvoiceConditions(input: z.infer<typeof analyticsFilterInput>) {
  const conds: any[] = [or(ne(invoices.type, 'buy'), eq(invoices.status, 'posted'))];

  if (input.fromDate != null) conds.push(sql`${effectiveDate} >= ${seconds(input.fromDate)}`);
  if (input.toDate != null) conds.push(sql`${effectiveDate} <= ${seconds(input.toDate)}`);
  if (input.type) conds.push(eq(invoices.type, input.type));
  if (input.status) conds.push(eq(invoices.status, input.status));
  else
    // By default, exclude canceled invoices from analytics
    conds.push(ne(invoices.status, 'canceled'));
  if (input.customerId != null) conds.push(eq(invoices.customerId, input.customerId));
  if (input.bankId != null) conds.push(eq(invoices.bankId, input.bankId));

  return conds;
}

export async function computeSummary(input: z.infer<typeof analyticsFilterInput>) {
  const conds = buildInvoiceConditions(input);
  const where = conds.length ? and(...conds) : undefined;

  const list = await db.select().from(invoices).where(where);

  // Cash uses payment dates, independently of the supplier bill's date and header bank.
  const paymentRows = await db
    .select({ payment: supplierPayments })
    .from(supplierPayments)
    .innerJoin(invoices, eq(invoices.id, supplierPayments.invoiceId))
    .where(
      and(
        eq(supplierPayments.status, 'active'),
        input.fromDate ? gte(supplierPayments.paidAt, input.fromDate) : undefined,
        input.toDate ? lte(supplierPayments.paidAt, input.toDate) : undefined,
        input.customerId ? eq(invoices.customerId, input.customerId) : undefined,
        input.bankId ? eq(supplierPayments.bankId, input.bankId) : undefined,
        input.type && input.type !== 'buy' ? sql`0` : undefined,
        // Purchases are only ever 'posted': a sales status filter must not hide them
        eq(invoices.status, 'posted'),
      ),
    );
  const overhead = await getSupplierOverhead(db, input.fromDate, input.toDate);
  const [workshop] = await db
    .select({
      amount: sql<number>`coalesce(sum(${workshopPartUsages.quantity} * ${workshopPartUsages.unitCost}), 0)`,
    })
    .from(workshopPartUsages)
    .where(
      and(
        eq(workshopPartUsages.status, 'active'),
        input.fromDate ? gte(workshopPartUsages.createdAt, input.fromDate) : undefined,
        input.toDate ? lte(workshopPartUsages.createdAt, input.toDate) : undefined,
      ),
    );
  // Salary payments (فیش حقوق) are business expenses, like workshop usage
  const salaryRows = await db
    .select({
      amount: payslipPayments.amount,
      paidAt: payslipPayments.paidAt,
      bankId: payslipPayments.bankId,
    })
    .from(payslipPayments)
    .where(
      and(
        eq(payslipPayments.status, 'active'),
        input.fromDate ? gte(payslipPayments.paidAt, input.fromDate) : undefined,
        input.toDate ? lte(payslipPayments.paidAt, input.toDate) : undefined,
      ),
    );
  // Overhead and salaries belong to the whole shop, not to one type, customer, bank or status
  const shopWide = !input.type && !input.customerId && !input.bankId && !input.status;
  const overheadTotal = shopWide
    ? overhead.unlinkedServices +
      overhead.canceledJobs +
      Number(workshop?.amount ?? 0) +
      salaryRows.reduce((sum, row) => sum + row.amount, 0)
    : 0;
  const result = summarizeInvoices(
    list.map((inv) => ({
      ...inv,
      type: inv.type as CostableInvoiceType,
      status: inv.status as 'draft' | 'posted' | 'paid' | 'canceled',
    })),
    paymentRows.map((r) => r.payment),
    overheadTotal,
    shopWide ? salaryRows : [],
  );

  return {
    success: true,
    ...result,
    attention: list
      .filter((inv) => inv.status !== 'canceled' && (inv.type !== 'buy' || inv.status === 'posted'))
      .filter(
        (inv) => inv.totalPrice > inv.paidAmount || (inv.costAmount == null && inv.type === 'sell'),
      )
      .sort((a, b) => b.createdDate.getTime() - a.createdDate.getTime())
      .slice(0, 8)
      .map((inv) => ({
        id: inv.id,
        type: inv.type,
        outstanding: Math.max(0, inv.totalPrice - inv.paidAmount),
        isExpense: inv.type === 'buy' || (inv.type === 'repair' && !!inv.repairIsConsumable),
        missingCost: inv.costAmount == null && inv.type === 'sell',
      })),
  };
}

const getSummary = requirePermission('api:analytics')
  .input(analyticsFilterInput)
  .handler(({ input }) => computeSummary(input));

const getCustomerAnalytics = requirePermission('api:analytics')
  .input(
    analyticsFilterInput.safeExtend({
      limit: z.coerce.number().int().min(1).max(200).optional(),
      /** When true, only partners; when false, only non-partners; when undefined, all. */
      isPartner: z.boolean().optional(),
    }),
  )
  .handler(async ({ input }) => {
    const limit = input.limit ?? 50;

    // Customers are ranked by what they bought from us: no purchases or consumable repairs
    const conds = [
      ...buildInvoiceConditions(input),
      inArray(invoices.type, ['sell', 'service', 'repair']),
      or(isNull(invoices.repairIsConsumable), eq(invoices.repairIsConsumable, false)),
    ];
    const baseCond = eq(invoices.customerId, customers.id);
    const allConds = conds.length ? and(baseCond, ...conds) : baseCond;

    const customerConds: any[] = [];
    if (input.isPartner === true) customerConds.push(eq(customers.isPartner, true));
    else if (input.isPartner === false) customerConds.push(eq(customers.isPartner, false));

    const invoiceCount = sql<number>`count(${invoices.id})`.as('invoiceCount');
    const totalAmount = sql<number>`coalesce(sum(${invoices.totalPrice}), 0)`.as('totalAmount');
    const lastInvoiceDate = sql<Date | null>`max(${invoices.createdDate})`.as('lastInvoiceDate');

    const baseQuery = db
      .select({
        id: customers.id,
        firstName: customers.firstName,
        lastName: customers.lastName,
        phone: customers.phone,
        isPartner: customers.isPartner,
        invoiceCount,
        totalAmount,
        lastInvoiceDate,
      })
      .from(customers)
      .leftJoin(invoices, allConds)
      .$dynamic();

    const withWhere = customerConds.length ? baseQuery.where(and(...customerConds)) : baseQuery;

    const rows = await withWhere
      .groupBy(customers.id)
      .having(
        and(sql`count(${invoices.id}) > 0`, sql`coalesce(sum(${invoices.totalPrice}), 0) > 0`),
      )
      .orderBy(desc(totalAmount))
      .limit(limit);

    return {
      success: true,
      data: rows.map((row) => ({
        ...row,
        name: formatCustomerName(row),
      })),
    };
  });

const getProductAnalytics = requirePermission('api:analytics')
  .input(
    analyticsFilterInput.safeExtend({
      limit: z.coerce.number().int().min(1).max(200).optional(),
      productCategory: z.enum(['secondHand', 'new', 'accessory', 'other']).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const limit = input.limit ?? 50;
    const categoryFilter = input.productCategory;

    const invoiceConds = buildInvoiceConditions(input);
    const invoiceWhere = invoiceConds.length ? and(...invoiceConds) : undefined;

    const soldQty = sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('soldQty');
    const soldAmount = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('soldAmount');

    const data: ProductRow[] = [];

    // Catalog sell lines only (inner join → products that actually sold)
    if (categoryFilter !== 'other') {
      const conds = [
        eq(invoiceItems.kind, 'sell'),
        invoiceWhere,
        categoryFilter ? eq(products.category, categoryFilter) : undefined,
      ].filter(Boolean);

      const rows = await db
        .select({
          id: products.id,
          name: products.name,
          category: products.category,
          currentQty: products.qty,
          soldQty,
          soldAmount,
        })
        .from(invoiceItems)
        .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
        .innerJoin(products, eq(products.id, invoiceItems.productId))
        .where(and(...conds))
        .groupBy(products.id)
        .orderBy(desc(soldAmount))
        .limit(limit);

      for (const row of rows) {
        data.push({
          id: row.id,
          name: row.name,
          category: row.category as string | null,
          currentQty: row.currentQty,
          soldQty: Number(row.soldQty ?? 0),
          soldAmount: Number(row.soldAmount ?? 0),
        });
      }
    }

    // Free-text متفرقه sell lines → one bucket
    if (!categoryFilter || categoryFilter === 'other') {
      const miscSoldQty = sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('soldQty');
      const miscSoldAmount = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as(
        'soldAmount',
      );
      const miscWhere = and(
        eq(invoiceItems.kind, 'sell'),
        isNull(invoiceItems.productId),
        invoiceWhere,
      );
      const miscRow = await db
        .select({
          soldQty: miscSoldQty,
          soldAmount: miscSoldAmount,
        })
        .from(invoiceItems)
        .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
        .where(miscWhere)
        .get();

      const miscSold = Number(miscRow?.soldQty ?? 0);
      const miscAmount = Number(miscRow?.soldAmount ?? 0);
      if (miscSold > 0 || miscAmount > 0) {
        data.push({
          id: -1,
          name: 'متفرقه',
          category: 'other',
          currentQty: 0,
          soldQty: miscSold,
          soldAmount: miscAmount,
        });
        data.sort((a, b) => b.soldAmount - a.soldAmount);
      }
    }

    return {
      success: true,
      data: data.slice(0, limit),
    };
  });

const getBankAnalytics = requirePermission('api:analytics')
  .input(
    analyticsFilterInput.safeExtend({
      limit: z.coerce.number().int().min(1).max(200).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const limit = input.limit ?? 50;

    const conds = buildInvoiceConditions(input);
    const baseCond = eq(invoices.bankId, banks.id);
    const allConds = conds.length ? and(baseCond, ...conds) : baseCond;

    const invoiceCount = sql<number>`count(${invoices.id})`.as('invoiceCount');
    // Net inflow: + for sell/service/repair(non-consumable), - for buy/repair(consumable)
    const totalIn = sql<number>`
      coalesce(sum(
        case
          when ${invoices.status} != 'paid' then 0
          when ${invoices.type} in ('sell','service') then ${invoices.paidAmount}
          when ${invoices.type} = 'repair' and (${invoices.repairIsConsumable} = 0 or ${invoices.repairIsConsumable} is null) then ${invoices.paidAmount}
          when ${invoices.type} = 'repair' and ${invoices.repairIsConsumable} = 1 then -${invoices.paidAmount}
          when ${invoices.type} = 'buy' then 0
          else 0
        end
      ), 0)
    `.as('totalIn');

    const rows = await db
      .select({
        id: banks.id,
        name: banks.name,
        balance: banks.balance,
        invoiceCount,
        totalIn,
      })
      .from(banks)
      .leftJoin(invoices, allConds)
      .groupBy(banks.id)
      .orderBy(desc(totalIn));

    const paymentRows = await db
      .select({
        bankId: supplierPayments.bankId,
        amount: supplierPayments.amount,
        kind: supplierPayments.kind,
      })
      .from(supplierPayments)
      .innerJoin(invoices, eq(invoices.id, supplierPayments.invoiceId))
      .where(
        and(
          eq(supplierPayments.status, 'active'),
          input.fromDate ? gte(supplierPayments.paidAt, input.fromDate) : undefined,
          input.toDate ? lte(supplierPayments.paidAt, input.toDate) : undefined,
          input.customerId ? eq(invoices.customerId, input.customerId) : undefined,
          input.bankId ? eq(supplierPayments.bankId, input.bankId) : undefined,
          input.type && input.type !== 'buy' ? sql`0` : undefined,
          // Purchases are only ever 'posted': a sales status filter must not hide them
          eq(invoices.status, 'posted'),
        ),
      );
    // Salary payments leave the bank too, but belong to no customer, invoice type or status
    const salaryRows =
      !input.type && !input.customerId && !input.status
        ? await db
            .select({ bankId: payslipPayments.bankId, amount: payslipPayments.amount })
            .from(payslipPayments)
            .where(
              and(
                eq(payslipPayments.status, 'active'),
                input.fromDate ? gte(payslipPayments.paidAt, input.fromDate) : undefined,
                input.toDate ? lte(payslipPayments.paidAt, input.toDate) : undefined,
                input.bankId ? eq(payslipPayments.bankId, input.bankId) : undefined,
              ),
            )
        : [];
    const data = rows
      .map((row) => ({
        ...row,
        totalIn:
          Number(row.totalIn) +
          paymentRows
            .filter((p) => p.bankId === row.id)
            .reduce((s, p) => s + (p.kind === 'refund' ? p.amount : -p.amount), 0) -
          salaryRows.filter((p) => p.bankId === row.id).reduce((s, p) => s + p.amount, 0),
      }))
      .sort((a, b) => b.totalIn - a.totalIn);
    return { success: true, data: data.slice(0, limit) };
  });

const getCategoryTotals = requirePermission('api:analytics')
  .input(analyticsFilterInput)
  .handler(async ({ input }) => {
    const invoiceConds = buildInvoiceConditions(input);
    const invoiceWhere = invoiceConds.length ? and(...invoiceConds) : undefined;

    const baseCond = eq(invoiceItems.kind, 'sell');
    const joinWhere = invoiceWhere ? and(baseCond, invoiceWhere) : baseCond;

    const totalByCategory = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('total');

    const rows = await db
      .select({
        category: products.category,
        total: totalByCategory,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .innerJoin(products, eq(products.id, invoiceItems.productId))
      .where(joinWhere)
      .groupBy(products.category);

    const miscRow = await db
      .select({
        total: totalByCategory,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(joinWhere, isNull(invoiceItems.productId)))
      .get();

    const byCategory = {
      secondHand: 0,
      new: 0,
      accessory: 0,
      other: 0,
    };
    let total = 0;
    for (const row of rows) {
      const t = Number(row.total) || 0;
      total += t;
      if (row.category === 'secondHand') byCategory.secondHand = t;
      else if (row.category === 'new') byCategory.new = t;
      else if (row.category === 'accessory') byCategory.accessory = t;
    }
    const miscTotal = Number(miscRow?.total) || 0;
    byCategory.other = miscTotal;
    total += miscTotal;

    return {
      success: true,
      byCategory,
      total,
    };
  });

/** Current inventory value per category (stock at sell price, not acquisition cost). */
export async function computeInventoryValue(input: {
  productCategory?: 'secondHand' | 'new' | 'accessory' | 'other';
}) {
  // 1) Products without sub-products: value = qty * sell price
  const simpleRows = await db
    .select({
      category: products.category,
      value: sql<number>`(max(${products.qty}, 0) * ${products.price})`.as('value'),
      cost: sql<number>`(max(${products.qty}, 0) * ${products.boughtPrice})`.as('cost'),
    })
    .from(products)
    .where(eq(products.hasSubProducts, false));

  // 2) Products with sub-products: value = sum of in_stock unit sell prices
  const subRows = await db
    .select({
      category: products.category,
      value: sql<number>`coalesce(sum(${productItems.price}), 0)`.as('value'),
      cost: sql<number>`coalesce(sum(${productItems.boughtPrice}), 0)`.as('cost'),
    })
    .from(products)
    .innerJoin(productItems, eq(productItems.productId, products.id))
    .leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id))
    .where(
      and(
        eq(products.hasSubProducts, true),
        eq(productItems.status, 'in_stock'),
        or(sql`${productItems.invoiceItemId} IS NULL`, eq(invoiceItems.kind, 'buy')),
      ),
    )
    .groupBy(products.id, products.category);

  const byCategory = {
    secondHand: 0,
    new: 0,
    accessory: 0,
  };
  let total = 0;
  /** Same stock valued at weighted-average / unit purchase cost */
  let totalCost = 0;

  const add = (category: string | null, v: number) => {
    const n = Number(v) || 0;
    total += n;
    if (category === 'secondHand') byCategory.secondHand += n;
    else if (category === 'new') byCategory.new += n;
    else if (category === 'accessory') byCategory.accessory += n;
  };

  for (const row of [...simpleRows, ...subRows]) {
    add(row.category, row.value);
    totalCost += Number(row.cost) || 0;
  }

  const lowStock = await db
    .select({
      id: products.id,
      name: products.name,
      category: products.category,
      qty: products.qty,
    })
    .from(products)
    .where(
      and(
        lte(products.qty, 3),
        input.productCategory ? eq(products.category, input.productCategory) : undefined,
      ),
    )
    .orderBy(asc(products.qty), asc(products.name))
    .limit(20);
  return {
    success: true,
    byCategory,
    total,
    totalCost,
    lowStock,
  };
}

const getInventoryValueByCategory = requirePermission('api:analytics')
  .input(
    z.object({ productCategory: z.enum(['secondHand', 'new', 'accessory', 'other']).optional() }),
  )
  .handler(({ input }) => computeInventoryValue(input));

export default {
  getSummary,
  getCustomerAnalytics,
  getProductAnalytics,
  getBankAnalytics,
  getCategoryTotals,
  getInventoryValueByCategory,
};
