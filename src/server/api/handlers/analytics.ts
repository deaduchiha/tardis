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

const receivablesFilterInput = z
  .object({
    scope: z.enum(['all', 'period']).default('all'),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
    customerId: z.coerce.number().int().optional(),
    bankId: z.coerce.number().int().optional(),
    type: z.enum(['sell', 'service', 'repair']).optional(),
    status: z.enum(['draft', 'paid']).optional(),
  })
  .refine((input) => !input.fromDate || !input.toDate || input.fromDate <= input.toDate, {
    message: 'Start date must precede end date',
  });

function createdDateConditions({ fromDate, toDate }: { fromDate?: Date; toDate?: Date }) {
  return [
    fromDate != null ? gte(invoices.createdDate, fromDate) : undefined,
    toDate != null ? lte(invoices.createdDate, toDate) : undefined,
  ];
}

function buildInvoiceConditions(input: z.infer<typeof analyticsFilterInput>) {
  const conds = [
    or(ne(invoices.type, 'buy'), eq(invoices.status, 'posted')),
    ...createdDateConditions(input),
  ];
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
  // Draft filter focuses on unsettled drafts; supplier payments belong to posted bills and never match drafts.
  const paymentRows =
    input.status === 'draft'
      ? []
      : await db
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

  // Overhead applies to the whole shop; salary cash outflows also match bankId filters to stay consistent with getBankAnalytics.
  const shopWide = !input.type && !input.customerId && !input.bankId && !input.status;
  const includeSalaryCash = !input.type && !input.customerId && !input.status;

  const salaryRows = includeSalaryCash
    ? await db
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
            input.bankId ? eq(payslipPayments.bankId, input.bankId) : undefined,
          ),
        )
    : [];

  let overheadInput: Parameters<typeof summarizeInvoices>[2] = 0;
  if (shopWide) {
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
    overheadInput = {
      unlinkedServices: overhead.unlinkedServices,
      canceledJobs: overhead.canceledJobs,
      workshopUsage: Number(workshop?.amount ?? 0),
      salaries: salaryRows.reduce((sum, row) => sum + row.amount, 0),
    };
  }

  const result = summarizeInvoices(
    list.map((inv) => ({
      ...inv,
      type: inv.type as CostableInvoiceType,
      status: inv.status as 'draft' | 'posted' | 'paid' | 'canceled',
    })),
    paymentRows.map((r) => r.payment),
    overheadInput,
    salaryRows,
  );

  const attentionInvoices = list
    .filter((inv) => inv.status !== 'canceled' && (inv.type !== 'buy' || inv.status === 'posted'))
    .filter(
      (inv) => inv.totalPrice > inv.paidAmount || (inv.costAmount == null && inv.type === 'sell'),
    )
    .sort((a, b) => {
      const aOut = Math.max(0, a.totalPrice - a.paidAmount);
      const bOut = Math.max(0, b.totalPrice - b.paidAmount);
      if (aOut !== bOut) return bOut - aOut;
      return b.createdDate.getTime() - a.createdDate.getTime();
    })
    .slice(0, 8);

  const attentionCustomerIds = Array.from(
    new Set(
      attentionInvoices.map((inv) => inv.customerId).filter((id): id is number => id != null),
    ),
  );
  const customerNameMap = new Map<number, string>();
  if (attentionCustomerIds.length) {
    const custRows = await db
      .select({
        id: customers.id,
        firstName: customers.firstName,
        lastName: customers.lastName,
      })
      .from(customers)
      .where(inArray(customers.id, attentionCustomerIds));
    for (const row of custRows) {
      customerNameMap.set(row.id, formatCustomerName(row));
    }
  }

  return {
    success: true,
    isShopWide: shopWide,
    ...result,
    attention: attentionInvoices.map((inv) => ({
      id: inv.id,
      type: inv.type,
      status: inv.status,
      customerId: inv.customerId ?? null,
      customerName: inv.customerId != null ? (customerNameMap.get(inv.customerId) ?? null) : null,
      totalPrice: inv.totalPrice,
      paidAmount: inv.paidAmount,
      outstanding: Math.max(0, inv.totalPrice - inv.paidAmount),
      isExpense: inv.type === 'buy' || (inv.type === 'repair' && !!inv.repairIsConsumable),
      missingCost: inv.costAmount == null && inv.type === 'sell',
      date: inv.createdDate,
    })),
  };
}

const getSummary = requirePermission('api:analytics')
  .input(analyticsFilterInput)
  .handler(({ input }) => computeSummary(input));

export async function computeReceivables(input: z.infer<typeof receivablesFilterInput>) {
  const periodConds = input.scope === 'period' ? createdDateConditions(input) : [];

  const incomeConds: any[] = [
    inArray(invoices.type, ['sell', 'service', 'repair']),
    or(isNull(invoices.repairIsConsumable), eq(invoices.repairIsConsumable, false)),
    ne(invoices.status, 'canceled'),
    ...periodConds,
  ];
  if (input.customerId != null) incomeConds.push(eq(invoices.customerId, input.customerId));
  if (input.bankId != null) incomeConds.push(eq(invoices.bankId, input.bankId));
  if (input.type) incomeConds.push(eq(invoices.type, input.type));
  if (input.status) incomeConds.push(eq(invoices.status, input.status));

  const openCustomerRows = await db
    .select({
      id: invoices.id,
      type: invoices.type,
      status: invoices.status,
      totalPrice: invoices.totalPrice,
      paidAmount: invoices.paidAmount,
      createdDate: invoices.createdDate,
      description: invoices.description,
      customerId: invoices.customerId,
      firstName: customers.firstName,
      lastName: customers.lastName,
      phone: customers.phone,
      isPartner: customers.isPartner,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(...incomeConds, sql`${invoices.totalPrice} > ${invoices.paidAmount}`));

  // Track paid amounts typed on unsettled drafts (even if paidAmount === totalPrice), since drafts don't touch bank balances.
  const draftPaidRow =
    input.status === 'paid'
      ? { total: 0, count: 0 }
      : await db
          .select({
            total: sql<number>`coalesce(sum(${invoices.paidAmount}), 0)`,
            count: sql<number>`count(*)`,
          })
          .from(invoices)
          .where(
            and(
              inArray(invoices.type, ['sell', 'service', 'repair']),
              or(isNull(invoices.repairIsConsumable), eq(invoices.repairIsConsumable, false)),
              eq(invoices.status, 'draft'),
              sql`${invoices.paidAmount} > 0`,
              ...periodConds,
              input.customerId != null ? eq(invoices.customerId, input.customerId) : undefined,
              input.bankId != null ? eq(invoices.bankId, input.bankId) : undefined,
              input.type ? eq(invoices.type, input.type) : undefined,
            ),
          )
          .get();

  let totalReceivable = 0;
  let draftReceivable = 0;
  let draftCount = 0;
  let partialPaidReceivable = 0;
  let partialPaidCount = 0;

  type OpenInvoiceItem = {
    id: number;
    type: string;
    status: string;
    customerId: number | null;
    customerName: string;
    customerPhone: string | null;
    isPartner: boolean;
    totalPrice: number;
    paidAmount: number;
    remaining: number;
    date: Date;
    description: string | null;
  };

  type CustomerGroup = {
    customerId: number | null;
    customerName: string;
    phone: string | null;
    isPartner: boolean;
    invoiceCount: number;
    draftCount: number;
    partialPaidCount: number;
    totalBilled: number;
    totalPaid: number;
    remaining: number;
    oldestDate: Date;
    latestDate: Date;
    invoices: OpenInvoiceItem[];
  };

  const customerGroups = new Map<number | 'none', CustomerGroup>();
  const openInvoices: OpenInvoiceItem[] = [];

  for (const row of openCustomerRows) {
    const remaining = Math.max(0, row.totalPrice - row.paidAmount);
    if (remaining <= 0) continue;
    const customerName =
      row.customerId != null && row.firstName != null
        ? formatCustomerName({ firstName: row.firstName, lastName: row.lastName ?? '' })
        : 'بدون مشتری ثبت‌شده';
    const isPartner = Boolean(row.isPartner);

    totalReceivable += remaining;
    if (row.status === 'draft') {
      draftReceivable += remaining;
      draftCount += 1;
    } else {
      partialPaidReceivable += remaining;
      partialPaidCount += 1;
    }

    const item: OpenInvoiceItem = {
      id: row.id,
      type: row.type,
      status: row.status,
      customerId: row.customerId ?? null,
      customerName,
      customerPhone: row.phone ?? null,
      isPartner,
      totalPrice: row.totalPrice,
      paidAmount: row.paidAmount,
      remaining,
      date: row.createdDate,
      description: row.description ?? null,
    };
    openInvoices.push(item);

    const key = row.customerId ?? 'none';
    const existing = customerGroups.get(key);
    if (!existing) {
      customerGroups.set(key, {
        customerId: row.customerId ?? null,
        customerName,
        phone: row.phone ?? null,
        isPartner,
        invoiceCount: 1,
        draftCount: row.status === 'draft' ? 1 : 0,
        partialPaidCount: row.status === 'draft' ? 0 : 1,
        totalBilled: row.totalPrice,
        totalPaid: row.paidAmount,
        remaining,
        oldestDate: row.createdDate,
        latestDate: row.createdDate,
        invoices: [item],
      });
    } else {
      existing.invoiceCount += 1;
      if (row.status === 'draft') existing.draftCount += 1;
      else existing.partialPaidCount += 1;
      existing.totalBilled += row.totalPrice;
      existing.totalPaid += row.paidAmount;
      existing.remaining += remaining;
      if (item.date < existing.oldestDate) existing.oldestDate = item.date;
      if (item.date > existing.latestDate) existing.latestDate = item.date;
      existing.invoices.push(item);
    }
  }

  openInvoices.sort((a, b) => {
    if (b.remaining !== a.remaining) return b.remaining - a.remaining;
    return a.date.getTime() - b.date.getTime();
  });

  const byCustomer = Array.from(customerGroups.values())
    .map((group) => ({
      ...group,
      invoices: [...group.invoices].sort((a, b) => {
        if (b.remaining !== a.remaining) return b.remaining - a.remaining;
        return a.date.getTime() - b.date.getTime();
      }),
    }))
    .sort((a, b) => b.remaining - a.remaining);

  // Payables (supplier bills & legacy consumable repairs)
  const includePayables = !input.type || input.type === 'repair';
  const payableRows = includePayables
    ? await db
        .select({
          id: invoices.id,
          type: invoices.type,
          status: invoices.status,
          totalPrice: invoices.totalPrice,
          paidAmount: invoices.paidAmount,
          createdDate: invoices.createdDate,
          customerId: invoices.customerId,
          firstName: customers.firstName,
          lastName: customers.lastName,
          phone: customers.phone,
        })
        .from(invoices)
        .leftJoin(customers, eq(customers.id, invoices.customerId))
        .where(
          and(
            input.type === 'repair'
              ? and(
                  eq(invoices.type, 'repair'),
                  eq(invoices.repairIsConsumable, true),
                  ne(invoices.status, 'canceled'),
                )
              : or(
                  and(eq(invoices.type, 'buy'), eq(invoices.status, 'posted')),
                  and(
                    eq(invoices.type, 'repair'),
                    eq(invoices.repairIsConsumable, true),
                    ne(invoices.status, 'canceled'),
                  ),
                ),
            sql`${invoices.totalPrice} > ${invoices.paidAmount}`,
            ...periodConds,
            input.customerId != null ? eq(invoices.customerId, input.customerId) : undefined,
            input.bankId != null ? eq(invoices.bankId, input.bankId) : undefined,
            input.status ? eq(invoices.status, input.status) : undefined,
          ),
        )
    : [];

  let totalPayable = 0;
  let payableInvoiceCount = 0;
  const supplierMap = new Map<
    number | 'none',
    {
      supplierId: number | null;
      name: string;
      phone: string | null;
      invoiceCount: number;
      totalAmount: number;
      paidAmount: number;
      remaining: number;
      oldestDate: Date;
    }
  >();

  for (const row of payableRows) {
    const remaining = Math.max(0, row.totalPrice - row.paidAmount);
    if (remaining <= 0) continue;
    totalPayable += remaining;
    payableInvoiceCount += 1;
    const name =
      row.customerId != null && row.firstName != null
        ? formatCustomerName({ firstName: row.firstName, lastName: row.lastName ?? '' })
        : 'بدون تأمین‌کننده ثبت‌شده';
    const key = row.customerId ?? 'none';
    const existing = supplierMap.get(key);
    if (!existing) {
      supplierMap.set(key, {
        supplierId: row.customerId ?? null,
        name,
        phone: row.phone ?? null,
        invoiceCount: 1,
        totalAmount: row.totalPrice,
        paidAmount: row.paidAmount,
        remaining,
        oldestDate: row.createdDate,
      });
    } else {
      existing.invoiceCount += 1;
      existing.totalAmount += row.totalPrice;
      existing.paidAmount += row.paidAmount;
      existing.remaining += remaining;
      if (row.createdDate < existing.oldestDate) existing.oldestDate = row.createdDate;
    }
  }

  const bySupplier = Array.from(supplierMap.values()).sort((a, b) => b.remaining - a.remaining);
  const identifiedCustomers = byCustomer.filter((c) => c.customerId != null).length;

  return {
    success: true,
    scope: input.scope,
    totals: {
      totalReceivable,
      invoiceCount: openInvoices.length,
      customerCount: identifiedCustomers,
      groupCount: byCustomer.length,
      draftReceivable,
      draftCount,
      partialPaidReceivable,
      partialPaidCount,
      unsettledDraftPaidTotal: Number(draftPaidRow?.total ?? 0),
      unsettledDraftPaidCount: Number(draftPaidRow?.count ?? 0),
      totalPayable,
      payableInvoiceCount,
      netPosition: totalReceivable - totalPayable,
    },
    byCustomer,
    openInvoices: openInvoices.slice(0, 200),
    bySupplier,
  };
}

const getReceivables = requirePermission('api:analytics')
  .input(receivablesFilterInput)
  .handler(({ input }) => computeReceivables(input));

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

    const paidInvoiceCount = sql<number>`
      coalesce(sum(
        case
          when ${invoices.status} = 'paid' and ${invoices.type} != 'buy' then 1
          else 0
        end
      ), 0)
    `.as('paidInvoiceCount');
    const cashIn = sql<number>`
      coalesce(sum(
        case
          when ${invoices.status} != 'paid' then 0
          when ${invoices.type} in ('sell','service') then ${invoices.paidAmount}
          when ${invoices.type} = 'repair' and (${invoices.repairIsConsumable} = 0 or ${invoices.repairIsConsumable} is null) then ${invoices.paidAmount}
          else 0
        end
      ), 0)
    `.as('cashIn');
    const cashOut = sql<number>`
      coalesce(sum(
        case
          when ${invoices.status} = 'paid' and ${invoices.type} = 'repair' and ${invoices.repairIsConsumable} = 1 then ${invoices.paidAmount}
          else 0
        end
      ), 0)
    `.as('cashOut');

    const rows = await db
      .select({
        id: banks.id,
        name: banks.name,
        balance: banks.balance,
        paidInvoiceCount,
        cashIn,
        cashOut,
      })
      .from(banks)
      .leftJoin(invoices, allConds)
      .groupBy(banks.id);

    const paymentRows =
      input.status === 'draft'
        ? []
        : await db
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
      .map((row) => {
        const bankPayments = paymentRows.filter((p) => p.bankId === row.id);
        const bankSalaries = salaryRows.filter((p) => p.bankId === row.id);
        const paymentIn = bankPayments
          .filter((p) => p.kind === 'refund')
          .reduce((s, p) => s + p.amount, 0);
        const paymentOut = bankPayments
          .filter((p) => p.kind === 'payment')
          .reduce((s, p) => s + p.amount, 0);
        const salaryOut = bankSalaries.reduce((s, p) => s + p.amount, 0);
        const rowCashIn = Number(row.cashIn) + paymentIn;
        const rowCashOut = Number(row.cashOut) + paymentOut + salaryOut;
        const paidCount = Number(row.paidInvoiceCount ?? 0);
        return {
          id: row.id,
          name: row.name,
          balance: row.balance,
          invoiceCount: paidCount,
          transactionCount: paidCount + bankPayments.length + bankSalaries.length,
          cashIn: rowCashIn,
          cashOut: rowCashOut,
          totalIn: rowCashIn - rowCashOut,
        };
      })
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
  const costByCategory = {
    secondHand: 0,
    new: 0,
    accessory: 0,
  };
  let total = 0;
  /** Same stock valued at weighted-average / unit purchase cost */
  let totalCost = 0;

  const add = (
    target: { secondHand: number; new: number; accessory: number },
    category: string | null,
    amount: number,
  ) => {
    if (category === 'secondHand') target.secondHand += amount;
    else if (category === 'new') target.new += amount;
    else if (category === 'accessory') target.accessory += amount;
  };

  for (const row of [...simpleRows, ...subRows]) {
    const val = Number(row.value) || 0;
    const cost = Number(row.cost) || 0;
    total += val;
    totalCost += cost;
    add(byCategory, row.category, val);
    add(costByCategory, row.category, cost);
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
    costByCategory,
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
  getReceivables,
  getCustomerAnalytics,
  getProductAnalytics,
  getBankAnalytics,
  getCategoryTotals,
  getInventoryValueByCategory,
};
