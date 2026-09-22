import type { CostableInvoiceType } from '@/lib/invoice-cost'
import { and, desc, eq, gte, isNull, lte, ne, or, sql } from 'drizzle-orm'
import z from 'zod'
import { formatCustomerName } from '@/lib/customer-name'
import { calculateInvoiceProfit } from '@/lib/invoice-cost'
import { requirePermission } from '@/server/api/middleware'
import { db } from '@/server/db'
import { banks, customers, invoiceItems, invoices, productItems, products } from '@/server/db/schema'

const analyticsFilterInput = z.object({
  // Accept Date, ms timestamp, or ISO string from the renderer.
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional(),
  type: z.enum(['sell', 'service', 'repair', 'buy']).optional(),
  status: z.enum(['draft', 'paid', 'canceled']).optional(),
  customerId: z.coerce.number().int().optional(),
  bankId: z.coerce.number().int().optional(),
})

function buildInvoiceConditions(input: z.infer<typeof analyticsFilterInput>) {
  const conds: any[] = []

  if (input.fromDate != null)
    conds.push(gte(invoices.createdDate, input.fromDate))
  if (input.toDate != null)
    conds.push(lte(invoices.createdDate, input.toDate))
  if (input.type)
    conds.push(eq(invoices.type, input.type))
  if (input.status)
    conds.push(eq(invoices.status, input.status))
  else
    // By default, exclude canceled invoices from analytics
    conds.push(ne(invoices.status, 'canceled'))
  if (input.customerId != null)
    conds.push(eq(invoices.customerId, input.customerId))
  if (input.bankId != null)
    conds.push(eq(invoices.bankId, input.bankId))

  return conds
}

const getSummary = requirePermission('api:analytics')
  .input(analyticsFilterInput)
  .handler(async ({ input }) => {
    const conds = buildInvoiceConditions(input)
    const where = conds.length ? and(...conds) : undefined

    const list = await db
      .select()
      .from(invoices)
      .where(where)

    let totalAmount = 0
    let totalDiscount = 0
    let totalOutstanding = 0
    let totalIncome = 0
    let totalExpense = 0
    /** Sum of costAmount for sell/service/repair (optional field). */
    let totalCost = 0
    /** Sum of totalPrice for income types (sell, service, repair non-consumable). */
    let totalIncomeAmount = 0

    const byType: Record<string, { type: string, total: number, cost: number, profit: number }> = {}
    const byDay: Record<string, { date: string, total: number, count: number, cost: number, profit: number }> = {}

    for (const inv of list) {
      const total = inv.totalPrice ?? 0
      const discount = inv.discount ?? 0
      const paid = inv.paidAmount ?? 0
      const outstanding = total - paid
      const costAmount = inv.costAmount
      const isIncomeType = inv.type === 'sell' || inv.type === 'service' || (inv.type === 'repair' && !inv.repairIsConsumable)
      const profit = calculateInvoiceProfit({
        type: inv.type as CostableInvoiceType,
        repairIsConsumable: inv.repairIsConsumable,
        totalPrice: total,
        costAmount,
      })

      totalAmount += total
      totalDiscount += discount
      totalOutstanding += outstanding

      if (isIncomeType && costAmount != null)
        totalCost += costAmount
      if (isIncomeType)
        totalIncomeAmount += total

      // Income vs expense: consumable repair and buy = expense (decrease bank/analytics)
      const isExpense = inv.type === 'buy' || (inv.type === 'repair' && Boolean(inv.repairIsConsumable))
      if (isExpense)
        totalExpense += paid
      else
        totalIncome += paid

      const tKey = inv.type
      if (!byType[tKey]) {
        byType[tKey] = {
          type: tKey,
          total: 0,
          cost: 0,
          profit: 0,
        }
      }
      byType[tKey].total += total
      if (profit != null && costAmount != null) {
        byType[tKey].cost += costAmount
        byType[tKey].profit += profit
      }

      const created = inv.createdDate
      if (created) {
        const d = new Date(created)
        const dayKey = d.toISOString().slice(0, 10)
        if (!byDay[dayKey]) {
          byDay[dayKey] = {
            date: dayKey,
            total: 0,
            count: 0,
            cost: 0,
            profit: 0,
          }
        }
        byDay[dayKey].total += total
        byDay[dayKey].count += 1
        if (profit != null && costAmount != null) {
          byDay[dayKey].cost += costAmount
          byDay[dayKey].profit += profit
        }
      }
    }

    // totalPaid as net cash flow (income - expense) so consumable repair and buy reduce it
    const netPaid = totalIncome - totalExpense
    const totalProfit = totalIncomeAmount - totalCost

    return {
      success: true,
      summary: {
        totalAmount,
        totalDiscount,
        totalPaid: netPaid,
        totalOutstanding,
        totalIncome,
        totalExpense,
        totalCost,
        totalProfit,
      },
      byType: Object.values(byType),
      byDay: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
    }
  })

const getCustomerAnalytics = requirePermission('api:analytics')
  .input(
    analyticsFilterInput.extend({
      limit: z.coerce.number().int().min(1).max(200).optional(),
      /** When true, only partners; when false, only non-partners; when undefined, all. */
      isPartner: z.boolean().optional(),
    }),
  )
  .handler(async ({ input }) => {
    const limit = input.limit ?? 50

    const conds = buildInvoiceConditions(input)
    const baseCond = eq(invoices.customerId, customers.id)
    const allConds = conds.length ? and(baseCond, ...conds) : baseCond

    const customerConds: any[] = []
    if (input.isPartner === true)
      customerConds.push(eq(customers.isPartner, true))
    else if (input.isPartner === false)
      customerConds.push(eq(customers.isPartner, false))

    const invoiceCount = sql<number>`count(${invoices.id})`.as('invoiceCount')
    const totalAmount = sql<number>`coalesce(sum(${invoices.totalPrice}), 0)`.as('totalAmount')
    const lastInvoiceDate = sql<Date | null>`max(${invoices.createdDate})`.as('lastInvoiceDate')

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
      .$dynamic()

    const withWhere = customerConds.length
      ? baseQuery.where(and(...customerConds))
      : baseQuery

    const rows = await withWhere
      .groupBy(customers.id)
      .having(
        and(
          sql`count(${invoices.id}) > 0`,
          sql`coalesce(sum(${invoices.totalPrice}), 0) > 0`,
        ),
      )
      .orderBy(desc(totalAmount))
      .limit(limit)

    return {
      success: true,
      data: rows.map(row => ({
        ...row,
        name: formatCustomerName(row),
      })),
    }
  })

const getProductAnalytics = requirePermission('api:analytics')
  .input(
    analyticsFilterInput.extend({
      limit: z.coerce.number().int().min(1).max(200).optional(),
      productCategory: z.enum(['secondHand', 'new', 'accessory', 'other']).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const limit = input.limit ?? 50
    const categoryFilter = input.productCategory

    const invoiceConds = buildInvoiceConditions(input)
    const invoiceWhere = invoiceConds.length ? and(...invoiceConds) : undefined

    const soldQty = sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('soldQty')
    const soldAmount = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('soldAmount')

    type ProductRow = {
      id: number
      name: string
      category: string | null
      currentQty: number
      soldQty: number
      soldAmount: number
    }

    const data: ProductRow[] = []

    // Catalog sell lines only (inner join → products that actually sold)
    if (categoryFilter !== 'other') {
      const conds = [
        eq(invoiceItems.kind, 'sell'),
        invoiceWhere,
        categoryFilter ? eq(products.category, categoryFilter) : undefined,
      ].filter(Boolean)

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
        .limit(limit)

      for (const row of rows) {
        data.push({
          id: row.id,
          name: row.name,
          category: row.category as string | null,
          currentQty: row.currentQty,
          soldQty: Number(row.soldQty ?? 0),
          soldAmount: Number(row.soldAmount ?? 0),
        })
      }
    }

    // Free-text متفرقه sell lines → one bucket
    if (!categoryFilter || categoryFilter === 'other') {
      const miscSoldQty = sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('soldQty')
      const miscSoldAmount = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('soldAmount')
      const miscWhere = and(
        eq(invoiceItems.kind, 'sell'),
        isNull(invoiceItems.productId),
        invoiceWhere,
      )
      const miscRow = await db
        .select({
          soldQty: miscSoldQty,
          soldAmount: miscSoldAmount,
        })
        .from(invoiceItems)
        .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
        .where(miscWhere)
        .get()

      const miscSold = Number(miscRow?.soldQty ?? 0)
      const miscAmount = Number(miscRow?.soldAmount ?? 0)
      if (miscSold > 0 || miscAmount > 0) {
        data.push({
          id: -1,
          name: 'متفرقه',
          category: 'other',
          currentQty: 0,
          soldQty: miscSold,
          soldAmount: miscAmount,
        })
        data.sort((a, b) => b.soldAmount - a.soldAmount)
      }
    }

    return {
      success: true,
      data: data.slice(0, limit),
    }
  })

const getBankAnalytics = requirePermission('api:analytics')
  .input(
    analyticsFilterInput.extend({
      limit: z.coerce.number().int().min(1).max(200).optional(),
    }),
  )
  .handler(async ({ input }) => {
    const limit = input.limit ?? 50

    const conds = buildInvoiceConditions(input)
    const baseCond = eq(invoices.bankId, banks.id)
    const allConds = conds.length ? and(baseCond, ...conds) : baseCond

    const invoiceCount = sql<number>`count(${invoices.id})`.as('invoiceCount')
    // Net inflow: + for sell/service/repair(non-consumable), - for buy/repair(consumable)
    const totalIn = sql<number>`
      coalesce(sum(
        case
          when ${invoices.type} in ('sell','service') then ${invoices.paidAmount}
          when ${invoices.type} = 'repair' and (${invoices.repairIsConsumable} = 0 or ${invoices.repairIsConsumable} is null) then ${invoices.paidAmount}
          when ${invoices.type} = 'repair' and ${invoices.repairIsConsumable} = 1 then -${invoices.paidAmount}
          when ${invoices.type} = 'buy' then -${invoices.paidAmount}
          else 0
        end
      ), 0)
    `.as('totalIn')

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
      .orderBy(desc(totalIn))
      .limit(limit)

    return {
      success: true,
      data: rows,
    }
  })

const getCategoryTotals = requirePermission('api:analytics')
  .input(analyticsFilterInput)
  .handler(async ({ input }) => {
    const invoiceConds = buildInvoiceConditions(input)
    const invoiceWhere = invoiceConds.length ? and(...invoiceConds) : undefined

    const baseCond = eq(invoiceItems.kind, 'sell')
    const joinWhere = invoiceWhere
      ? and(baseCond, invoiceWhere)
      : baseCond

    const totalByCategory = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('total')

    const rows = await db
      .select({
        category: products.category,
        total: totalByCategory,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .innerJoin(products, eq(products.id, invoiceItems.productId))
      .where(joinWhere)
      .groupBy(products.category)

    const miscRow = await db
      .select({
        total: totalByCategory,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(joinWhere, isNull(invoiceItems.productId)))
      .get()

    const byCategory = {
      secondHand: 0,
      new: 0,
      accessory: 0,
      other: 0,
    }
    let total = 0
    for (const row of rows) {
      const t = Number(row.total) || 0
      total += t
      if (row.category === 'secondHand')
        byCategory.secondHand = t
      else if (row.category === 'new')
        byCategory.new = t
      else if (row.category === 'accessory')
        byCategory.accessory = t
    }
    const miscTotal = Number(miscRow?.total) || 0
    byCategory.other = miscTotal
    total += miscTotal

    return {
      success: true,
      byCategory,
      total,
    }
  })

/** Current inventory value per category (stock value, not sales). */
const getInventoryValueByCategory = requirePermission('api:analytics')
  .input(z.object({}))
  .handler(async () => {
    // 1) Products without sub-products: value = qty * price
    const simpleRows = await db
      .select({
        category: products.category,
        value: sql<number>`(${products.qty} * ${products.price})`.as('value'),
      })
      .from(products)
      .where(eq(products.hasSubProducts, false))

    // 2) Products with sub-products: value = sum of in_stock product_items (including units from buy invoices)
    const subRows = await db
      .select({
        category: products.category,
        value: sql<number>`coalesce(sum(${productItems.price}), 0)`.as('value'),
      })
      .from(products)
      .innerJoin(productItems, eq(productItems.productId, products.id))
      .leftJoin(invoiceItems, eq(productItems.invoiceItemId, invoiceItems.id))
      .where(
        and(
          eq(products.hasSubProducts, true),
          eq(productItems.status, 'in_stock'),
          or(
            sql`${productItems.invoiceItemId} IS NULL`,
            eq(invoiceItems.kind, 'buy'),
          ),
        ),
      )
      .groupBy(products.id, products.category)

    const byCategory = {
      secondHand: 0,
      new: 0,
      accessory: 0,
    }
    let total = 0

    const add = (category: string | null, v: number) => {
      const n = Number(v) || 0
      total += n
      if (category === 'secondHand')
        byCategory.secondHand += n
      else if (category === 'new')
        byCategory.new += n
      else if (category === 'accessory')
        byCategory.accessory += n
    }

    for (const row of simpleRows)
      add(row.category, row.value)
    for (const row of subRows)
      add(row.category, row.value)

    return {
      success: true,
      byCategory,
      total,
    }
  })

export default {
  getSummary,
  getCustomerAnalytics,
  getProductAnalytics,
  getBankAnalytics,
  getCategoryTotals,
  getInventoryValueByCategory,
}
