/**
 * Purchases (buy invoices): one place for stock, weighted-average cost,
 * serial units, sell-price updates and bank movements.
 *
 * Every function takes the database explicitly so it can be tested against a
 * real migrated SQLite file (see src/server/test-utils/test-db.ts).
 */
import type { LibSQLDatabase } from 'drizzle-orm/libsql/driver-core'
import type * as schema from '@/server/db/schema'
import { ORPCError } from '@orpc/server'
import { and, asc, desc, eq, gte, inArray, like, lte, ne, or, sql } from 'drizzle-orm'
import z from 'zod'
import { purchaseTotals, TOTALS_ERROR_MESSAGES } from '@/lib/purchases/totals'
import { applyPurchase, reversePurchase } from '@/lib/purchases/weighted-cost'
import { getInvoiceBalanceEffect } from '@/server/api/handlers/invoice-balance'
import { banks, customers, invoiceItems, invoices, productItems, products } from '@/server/db/schema'

export type AppDb = LibSQLDatabase<typeof schema>
type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0]
type Db = AppDb | Tx

// ---------------------------------------------------------------------------
// Input schemas
// ---------------------------------------------------------------------------

const money = z.coerce.number().int().min(0).max(1_000_000_000_000)

export const purchaseLineSchema = z.object({
  productId: z.coerce.number().int().min(1),
  qty: z.coerce.number().int().min(1).max(100_000),
  unitCost: money,
  /** Optional new sell price for the product (applied on save) */
  newSellPrice: money.nullable().optional(),
  /** Serial products: one serial per unit (optional; empty = units without serial) */
  serials: z.array(z.string().trim().min(1).max(100)).max(100_000).optional(),
})

export const purchaseInputSchema = z.object({
  id: z.coerce.number().int().min(1).optional(),
  supplierId: z.coerce.number().int().min(1).nullable().optional(),
  bankId: z.coerce.number().int().min(1),
  createdDate: z.coerce.date().optional(),
  description: z.string().trim().max(1000).optional(),
  discount: money.default(0),
  paidAmount: money.default(0),
  lines: z.array(purchaseLineSchema).min(1, 'حداقل یک ردیف کالا لازم است').max(500),
})

export type PurchaseInput = z.input<typeof purchaseInputSchema>
export type PurchaseLineInput = z.infer<typeof purchaseLineSchema>

function bad(message: string, data?: unknown): never {
  throw new ORPCError('BAD_REQUEST', { message, data })
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function loadProducts(tx: Db, ids: number[]) {
  const unique = [...new Set(ids)]
  if (!unique.length)
    return new Map<number, typeof products.$inferSelect>()
  const rows = await tx.select().from(products).where(inArray(products.id, unique))
  return new Map(rows.map(r => [r.id, r]))
}

async function adjustBank(tx: Db, bankId: number | null | undefined, delta: number) {
  if (!delta)
    return
  if (bankId == null)
    bad('حساب بانکی مشخص نشده است')
  const bank = await tx.select().from(banks).where(eq(banks.id, bankId)).get()
  if (!bank)
    bad('حساب بانکی پیدا نشد')
  await tx.update(banks).set({ balance: bank.balance + delta }).where(eq(banks.id, bankId))
}

/** Signed bank effect of a purchase (negative = money left the bank). */
function bankEffect(invoice: { status: string, paidAmount: number | null }) {
  if (invoice.status !== 'paid')
    return 0
  return getInvoiceBalanceEffect({ type: 'buy', paidAmount: invoice.paidAmount ?? 0 })
}

/** Recompute last purchase price / date from non-canceled buy lines. */
async function refreshLastBought(tx: Db, productIds: number[]) {
  for (const productId of new Set(productIds)) {
    const last = await tx
      .select({ price: invoiceItems.price, date: invoices.createdDate })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(
        eq(invoiceItems.productId, productId),
        eq(invoiceItems.kind, 'buy'),
        ne(invoices.status, 'canceled'),
      ))
      .orderBy(desc(invoices.createdDate), desc(invoiceItems.id))
      .limit(1)
      .get()
    await tx
      .update(products)
      .set({ lastBoughtPrice: last?.price ?? null, lastBoughtAt: last?.date ?? null })
      .where(eq(products.id, productId))
  }
}

interface ExistingPurchase {
  invoice: typeof invoices.$inferSelect
  lines: (typeof invoiceItems.$inferSelect)[]
  units: (typeof productItems.$inferSelect)[]
}

async function loadPurchase(tx: Db, id: number): Promise<ExistingPurchase> {
  const invoice = await tx.select().from(invoices).where(eq(invoices.id, id)).get()
  if (!invoice || invoice.type !== 'buy')
    throw new ORPCError('NOT_FOUND', { message: 'خرید پیدا نشد' })
  const lines = await tx
    .select()
    .from(invoiceItems)
    .where(and(eq(invoiceItems.invoiceId, id), eq(invoiceItems.kind, 'buy')))
    .orderBy(asc(invoiceItems.id))
  const units = lines.length
    ? await tx.select().from(productItems).where(inArray(productItems.invoiceItemId, lines.map(l => l.id)))
    : []
  return { invoice, lines, units }
}

/**
 * Undo a purchase's effect on stock, cost and serial units.
 * Refuses when stock was already sold (units moved to a sell line, or not enough qty left).
 */
async function reverseLines(tx: Db, existing: ExistingPurchase) {
  const productMap = await loadProducts(tx, existing.lines.map(l => l.productId!).filter(Boolean))

  for (const line of existing.lines) {
    const product = productMap.get(line.productId!)
    if (!product)
      continue
    if (product.hasSubProducts) {
      const linked = existing.units.filter(u => u.invoiceItemId === line.id && u.status === 'in_stock')
      if (linked.length < line.qty)
        bad(`بخشی از واحدهای «${product.name}» در این خرید فروخته یا رزرو شده است؛ ردیف‌های کالا قابل تغییر یا لغو نیستند.`)
    }
    if (product.qty - line.qty < 0)
      bad(`موجودی «${product.name}» برای برگرداندن این خرید کافی نیست (احتمالاً بخشی از آن فروخته شده است).`)

    const next = reversePurchase({ onHand: product.qty, avgCost: product.boughtPrice }, { qty: line.qty, unitCost: line.price })
    product.qty = next.onHand
    product.boughtPrice = next.avgCost
    await tx.update(products).set({ qty: next.onHand, boughtPrice: next.avgCost }).where(eq(products.id, product.id))
  }

  if (existing.units.length)
    await tx.delete(productItems).where(inArray(productItems.id, existing.units.map(u => u.id)))
}

function serialsKey(serials?: string[] | null) {
  return (serials ?? []).map(s => s.trim().toUpperCase()).sort().join('\n')
}

/** True when the item lines are identical, so stock/cost/units don't need touching. */
function sameLines(existing: ExistingPurchase, lines: PurchaseLineInput[]) {
  if (existing.lines.length !== lines.length)
    return false
  return existing.lines.every((old, i) => {
    const next = lines[i]!
    const oldSerials = existing.units.filter(u => u.invoiceItemId === old.id).map(u => u.serialNumber ?? '').filter(Boolean)
    return old.productId === next.productId
      && old.qty === next.qty
      && old.price === next.unitCost
      && serialsKey(oldSerials) === serialsKey(next.serials)
  })
}

function validateLines(lines: PurchaseLineInput[], productMap: Map<number, typeof products.$inferSelect>) {
  const allSerials = new Map<string, string>()
  lines.forEach((line, index) => {
    const product = productMap.get(line.productId)
    if (!product)
      bad(`ردیف ${index + 1}: کالا پیدا نشد`)
    const serials = line.serials ?? []
    if (!product.hasSubProducts && serials.length)
      bad(`ردیف ${index + 1}: «${product.name}» کالای سریالی نیست`)
    if (product.hasSubProducts && serials.length && serials.length !== line.qty)
      bad(`ردیف ${index + 1}: تعداد سریال‌ها (${serials.length}) با تعداد (${line.qty}) برابر نیست`)
    for (const serial of serials) {
      const key = serial.toUpperCase()
      if (allSerials.has(key))
        bad(`سریال تکراری در فرم: ${serial}`)
      allSerials.set(key, serial)
    }
  })
  return [...allSerials.values()]
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function savePurchase(database: AppDb, rawInput: PurchaseInput) {
  const input = purchaseInputSchema.parse(rawInput)

  return database.transaction(async (tx) => {
    const totalsResult = purchaseTotals(
      input.lines.map(l => ({ qty: l.qty, unitCost: l.unitCost })),
      input.discount,
      input.paidAmount,
    )
    if (!totalsResult.ok)
      bad(TOTALS_ERROR_MESSAGES[totalsResult.error])
    const totals = totalsResult.totals

    const bank = await tx.select().from(banks).where(eq(banks.id, input.bankId)).get()
    if (!bank)
      bad('حساب بانکی پیدا نشد')

    if (input.supplierId != null) {
      const supplier = await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, input.supplierId)).get()
      if (!supplier)
        bad('تأمین‌کننده پیدا نشد')
    }

    const existing = input.id ? await loadPurchase(tx, input.id) : null
    if (existing?.invoice.status === 'canceled')
      bad('خرید لغوشده قابل ویرایش نیست')

    // Header-only edits (payment, notes, supplier…) leave stock untouched — this also
    // keeps purchases editable after some of their serial units were sold.
    const touchLines = !existing || !sameLines(existing, input.lines)
    const productMap = await loadProducts(tx, input.lines.map(l => l.productId))
    const serials = touchLines ? validateLines(input.lines, productMap) : []

    // 1) Undo the previous version (bank always; stock/cost/units only when lines changed)
    if (existing) {
      await adjustBank(tx, existing.invoice.bankId, -bankEffect(existing.invoice))
      if (touchLines)
        await reverseLines(tx, existing)
    }

    if (touchLines && serials.length) {
      const taken = await tx
        .select({ serialNumber: productItems.serialNumber })
        .from(productItems)
        .where(inArray(sql`upper(${productItems.serialNumber})`, serials.map(s => s.toUpperCase())))
      if (taken.length)
        bad(`این سریال‌ها قبلاً ثبت شده‌اند: ${taken.map(t => t.serialNumber).join('، ')}`)
    }

    // 2) Header
    const header = {
      type: 'buy' as const,
      customerId: input.supplierId ?? null,
      bankId: input.bankId,
      createdDate: input.createdDate ?? existing?.invoice.createdDate ?? new Date(),
      description: input.description || null,
      discount: totals.discount,
      totalPrice: totals.total,
      paidAmount: totals.paid,
      status: totals.status,
      costAmount: null,
    }
    let invoiceId: number
    if (existing) {
      await tx.update(invoices).set(header).where(eq(invoices.id, existing.invoice.id))
      invoiceId = existing.invoice.id
    }
    else {
      const [created] = await tx.insert(invoices).values(header).returning({ id: invoices.id })
      invoiceId = created!.id
    }

    // 3) Lines, stock, weighted cost, units
    if (touchLines) {
      if (existing)
        await tx.delete(invoiceItems).where(and(eq(invoiceItems.invoiceId, invoiceId), eq(invoiceItems.kind, 'buy')))

      // Re-read after reversal so cost math starts from current values
      const fresh = await loadProducts(tx, input.lines.map(l => l.productId))
      for (const line of input.lines) {
        const product = fresh.get(line.productId)!
        const sellPrice = line.newSellPrice ?? product.price
        const [item] = await tx.insert(invoiceItems).values({
          invoiceId,
          kind: 'buy',
          productId: product.id,
          productName: product.name,
          qty: line.qty,
          price: line.unitCost,
          totalPrice: line.qty * line.unitCost,
        }).returning({ id: invoiceItems.id })

        const next = applyPurchase({ onHand: product.qty, avgCost: product.boughtPrice }, { qty: line.qty, unitCost: line.unitCost })
        product.qty = next.onHand
        product.boughtPrice = next.avgCost
        await tx.update(products).set({ qty: next.onHand, boughtPrice: next.avgCost }).where(eq(products.id, product.id))

        if (product.hasSubProducts) {
          const lineSerials = line.serials ?? []
          await tx.insert(productItems).values(Array.from({ length: line.qty }, (_, i) => ({
            productId: product.id,
            serialNumber: lineSerials[i] ?? null,
            price: sellPrice,
            boughtPrice: line.unitCost,
            status: 'in_stock',
            invoiceItemId: item!.id,
          })))
        }
      }
    }

    // 4) Sell price updates (always allowed, even when lines are unchanged)
    for (const line of input.lines) {
      if (line.newSellPrice == null)
        continue
      const product = productMap.get(line.productId)!
      if (product.price !== line.newSellPrice)
        await tx.update(products).set({ price: line.newSellPrice }).where(eq(products.id, product.id))
    }

    // 5) Bank and last-purchase info
    await adjustBank(tx, input.bankId, bankEffect(header))
    await refreshLastBought(tx, [
      ...input.lines.map(l => l.productId),
      ...(existing?.lines.map(l => l.productId!).filter(Boolean) ?? []),
    ])

    return { id: invoiceId, totals }
  })
}

export async function cancelPurchase(database: AppDb, id: number) {
  return database.transaction(async (tx) => {
    const existing = await loadPurchase(tx, id)
    if (existing.invoice.status === 'canceled')
      bad('این خرید قبلاً لغو شده است')
    await reverseLines(tx, existing)
    await adjustBank(tx, existing.invoice.bankId, -bankEffect(existing.invoice))
    await tx.update(invoices).set({ status: 'canceled' }).where(eq(invoices.id, id))
    await refreshLastBought(tx, existing.lines.map(l => l.productId!).filter(Boolean))
    return { success: true as const }
  })
}

export const payPurchaseSchema = z.object({
  id: z.coerce.number().int().min(1),
  /** Omit to pay the full remaining amount */
  amount: money.optional(),
  /** Only used for the first payment (a purchase is paid from a single account) */
  bankId: z.coerce.number().int().min(1).optional(),
})

export async function payPurchase(database: AppDb, rawInput: z.input<typeof payPurchaseSchema>) {
  const input = payPurchaseSchema.parse(rawInput)
  return database.transaction(async (tx) => {
    const { invoice } = await loadPurchase(tx, input.id)
    if (invoice.status === 'canceled')
      bad('خرید لغوشده قابل پرداخت نیست')
    const paid = invoice.paidAmount ?? 0
    const remaining = (invoice.totalPrice ?? 0) - paid
    if (remaining <= 0)
      bad('این خرید قبلاً کامل پرداخت شده است')
    const amount = input.amount ?? remaining
    if (amount <= 0)
      bad('مبلغ پرداخت باید بیشتر از صفر باشد')
    if (amount > remaining)
      bad(`مبلغ پرداخت بیشتر از مانده (${remaining.toLocaleString('fa-IR')}) است`)

    const bankId = paid === 0 && input.bankId ? input.bankId : invoice.bankId
    if (paid > 0 && input.bankId && input.bankId !== invoice.bankId)
      bad('پرداخت‌های بعدی این خرید باید از همان حساب قبلی انجام شود')

    await adjustBank(tx, bankId, getInvoiceBalanceEffect({ type: 'buy', paidAmount: amount }))
    const [updated] = await tx
      .update(invoices)
      .set({ paidAmount: paid + amount, status: 'paid', bankId })
      .where(eq(invoices.id, invoice.id))
      .returning()
    return { success: true as const, invoice: updated!, remaining: remaining - amount }
  })
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const listPurchasesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['all', 'unpaid', 'paid', 'canceled']).default('all'),
  supplierId: z.coerce.number().int().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.object({
    field: z.enum(['createdDate', 'totalPrice', 'remaining', 'id']).default('createdDate'),
    direction: z.enum(['asc', 'desc']).default('desc'),
  }).default({ field: 'createdDate', direction: 'desc' }),
})

const remainingExpr = sql<number>`(${invoices.totalPrice} - ${invoices.paidAmount})`

export async function listPurchases(database: Db, rawInput: z.input<typeof listPurchasesSchema>) {
  const input = listPurchasesSchema.parse(rawInput)
  const conditions = [eq(invoices.type, 'buy')]

  if (input.status === 'canceled')
    conditions.push(eq(invoices.status, 'canceled'))
  else if (input.status === 'unpaid')
    conditions.push(ne(invoices.status, 'canceled'), sql`${remainingExpr} > 0`)
  else if (input.status === 'paid')
    conditions.push(ne(invoices.status, 'canceled'), sql`${remainingExpr} <= 0`)

  if (input.supplierId)
    conditions.push(eq(invoices.customerId, input.supplierId))
  if (input.from)
    conditions.push(gte(invoices.createdDate, input.from))
  if (input.to)
    conditions.push(lte(invoices.createdDate, input.to))
  if (input.search) {
    const q = `%${input.search}%`
    const asNumber = Number(input.search.replace(/^#/, ''))
    conditions.push(or(
      like(invoices.description, q),
      like(customers.firstName, q),
      like(customers.lastName, q),
      like(sql`${customers.firstName} || ' ' || ${customers.lastName}`, q),
      sql`exists (select 1 from ${invoiceItems} where ${invoiceItems.invoiceId} = ${invoices.id} and ${invoiceItems.productName} like ${q})`,
      ...(Number.isInteger(asNumber) && asNumber > 0 ? [eq(invoices.id, asNumber)] : []),
    )!)
  }

  const where = and(...conditions)
  const orderColumn = input.sort.field === 'remaining'
    ? remainingExpr
    : input.sort.field === 'totalPrice'
      ? invoices.totalPrice
      : input.sort.field === 'id'
        ? invoices.id
        : invoices.createdDate
  const order = input.sort.direction === 'asc' ? asc(orderColumn) : desc(orderColumn)

  const [aggregate] = await database
    .select({
      count: sql<number>`count(*)`,
      total: sql<number>`coalesce(sum(case when ${invoices.status} != 'canceled' then ${invoices.totalPrice} else 0 end), 0)`,
      remaining: sql<number>`coalesce(sum(case when ${invoices.status} != 'canceled' then ${remainingExpr} else 0 end), 0)`,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(where)

  const rows = await database
    .select({
      id: invoices.id,
      createdDate: invoices.createdDate,
      status: invoices.status,
      totalPrice: invoices.totalPrice,
      paidAmount: invoices.paidAmount,
      discount: invoices.discount,
      description: invoices.description,
      bankId: invoices.bankId,
      supplierId: invoices.customerId,
      supplierFirstName: customers.firstName,
      supplierLastName: customers.lastName,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(where)
    .orderBy(order, desc(invoices.id))
    .limit(input.pageSize)
    .offset((input.page - 1) * input.pageSize)

  const ids = rows.map(r => r.id)
  const lineRows = ids.length
    ? await database
        .select({ invoiceId: invoiceItems.invoiceId, productName: invoiceItems.productName, qty: invoiceItems.qty })
        .from(invoiceItems)
        .where(and(inArray(invoiceItems.invoiceId, ids), eq(invoiceItems.kind, 'buy')))
        .orderBy(asc(invoiceItems.id))
    : []

  const total = Number(aggregate?.count ?? 0)
  return {
    items: rows.map((r) => {
      const lines = lineRows.filter(l => l.invoiceId === r.id)
      return {
        id: r.id,
        createdDate: r.createdDate,
        status: r.status as 'draft' | 'paid' | 'canceled',
        totalPrice: r.totalPrice,
        paidAmount: r.paidAmount,
        remaining: r.status === 'canceled' ? 0 : Math.max(0, r.totalPrice - r.paidAmount),
        discount: r.discount,
        description: r.description,
        bankId: r.bankId,
        supplier: r.supplierId
          ? { id: r.supplierId, name: `${r.supplierFirstName ?? ''} ${r.supplierLastName ?? ''}`.trim() }
          : null,
        lineCount: lines.length,
        totalQty: lines.reduce((s, l) => s + l.qty, 0),
        itemsSummary: lines.slice(0, 3).map(l => l.productName ?? '—').join('، ') + (lines.length > 3 ? ` و ${lines.length - 3} قلم دیگر` : ''),
      }
    }),
    totals: { amount: Number(aggregate?.total ?? 0), remaining: Number(aggregate?.remaining ?? 0) },
    pagination: { page: input.page, pageSize: input.pageSize, total, totalPages: Math.max(1, Math.ceil(total / input.pageSize)) },
  }
}

export async function getPurchase(database: Db, id: number) {
  const { invoice, lines, units } = await loadPurchase(database, id)
  const supplier = invoice.customerId
    ? await database.select().from(customers).where(eq(customers.id, invoice.customerId)).get()
    : null
  const productMap = await loadProducts(database, lines.map(l => l.productId!).filter(Boolean))
  const bank = invoice.bankId ? await database.select().from(banks).where(eq(banks.id, invoice.bankId)).get() : null

  return {
    id: invoice.id,
    createdDate: invoice.createdDate,
    status: invoice.status as 'draft' | 'paid' | 'canceled',
    description: invoice.description,
    discount: invoice.discount,
    totalPrice: invoice.totalPrice,
    paidAmount: invoice.paidAmount,
    remaining: invoice.status === 'canceled' ? 0 : Math.max(0, invoice.totalPrice - invoice.paidAmount),
    bank: bank ? { id: bank.id, name: bank.name } : null,
    supplier: supplier ? { id: supplier.id, name: `${supplier.firstName} ${supplier.lastName}`.trim(), phone: supplier.phone } : null,
    lines: lines.map((line) => {
      const product = line.productId ? productMap.get(line.productId) : undefined
      return {
        id: line.id,
        productId: line.productId!,
        productName: line.productName ?? product?.name ?? '—',
        hasSubProducts: product?.hasSubProducts ?? false,
        currentSellPrice: product?.price ?? null,
        qty: line.qty,
        unitCost: line.price,
        total: line.totalPrice,
        units: units
          .filter(u => u.invoiceItemId === line.id)
          .map(u => ({ id: u.id, serialNumber: u.serialNumber, status: u.status, price: u.price })),
      }
    }),
  }
}

/** Latest non-canceled purchase from a supplier — for "repeat last purchase". */
export async function lastPurchaseForSupplier(database: Db, supplierId: number) {
  const last = await database
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.type, 'buy'), eq(invoices.customerId, supplierId), ne(invoices.status, 'canceled')))
    .orderBy(desc(invoices.createdDate), desc(invoices.id))
    .limit(1)
    .get()
  return last ? getPurchase(database, last.id) : null
}

/** Cost hints for the buy form's product rows. */
export async function productCostInfo(database: Db, productIds: number[]) {
  if (!productIds.length)
    return []
  const rows = await database.select().from(products).where(inArray(products.id, [...new Set(productIds)]))
  return rows.map(p => ({
    productId: p.id,
    name: p.name,
    hasSubProducts: p.hasSubProducts,
    onHand: p.qty,
    avgCost: p.boughtPrice,
    lastBoughtPrice: p.lastBoughtPrice,
    lastBoughtAt: p.lastBoughtAt,
    sellPrice: p.price,
  }))
}

export const purchaseSummarySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
})

export async function purchaseSummary(database: Db, rawInput: z.input<typeof purchaseSummarySchema> = {}) {
  const input = purchaseSummarySchema.parse(rawInput)
  const conditions = [eq(invoices.type, 'buy'), ne(invoices.status, 'canceled')]
  if (input.from)
    conditions.push(gte(invoices.createdDate, input.from))
  if (input.to)
    conditions.push(lte(invoices.createdDate, input.to))
  const where = and(...conditions)

  const [totals] = await database
    .select({
      count: sql<number>`count(*)`,
      amount: sql<number>`coalesce(sum(${invoices.totalPrice}), 0)`,
      paid: sql<number>`coalesce(sum(${invoices.paidAmount}), 0)`,
    })
    .from(invoices)
    .where(where)

  const topProducts = await database
    .select({
      productId: invoiceItems.productId,
      name: sql<string>`max(${invoiceItems.productName})`,
      qty: sql<number>`sum(${invoiceItems.qty})`,
      amount: sql<number>`sum(${invoiceItems.totalPrice})`,
      avgUnitCost: sql<number>`cast(round(sum(${invoiceItems.totalPrice}) * 1.0 / sum(${invoiceItems.qty})) as integer)`,
    })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .where(and(where, eq(invoiceItems.kind, 'buy')))
    .groupBy(invoiceItems.productId)
    .orderBy(desc(sql`sum(${invoiceItems.totalPrice})`))
    .limit(10)

  const bySupplier = await database
    .select({
      supplierId: invoices.customerId,
      name: sql<string>`coalesce(max(${customers.firstName} || ' ' || ${customers.lastName}), 'بدون تأمین‌کننده')`,
      count: sql<number>`count(*)`,
      amount: sql<number>`sum(${invoices.totalPrice})`,
      remaining: sql<number>`sum(${remainingExpr})`,
    })
    .from(invoices)
    .leftJoin(customers, eq(customers.id, invoices.customerId))
    .where(where)
    .groupBy(invoices.customerId)
    .orderBy(desc(sql`sum(${invoices.totalPrice})`))
    .limit(10)

  // createdDate is stored as unix seconds; days are grouped into Jalali months on the client
  const byDay = await database
    .select({
      day: sql<string>`strftime('%Y-%m-%d', ${invoices.createdDate}, 'unixepoch', 'localtime')`,
      amount: sql<number>`sum(${invoices.totalPrice})`,
      count: sql<number>`count(*)`,
    })
    .from(invoices)
    .where(where)
    .groupBy(sql`1`)
    .orderBy(sql`1`)

  // Stock value right now (not period-bound): at cost vs at sell price
  const [simpleStock] = await database
    .select({
      atCost: sql<number>`coalesce(sum(${products.qty} * ${products.boughtPrice}), 0)`,
      atSell: sql<number>`coalesce(sum(${products.qty} * ${products.price}), 0)`,
    })
    .from(products)
    .where(and(eq(products.hasSubProducts, false), sql`${products.qty} > 0`))
  const [unitStock] = await database
    .select({
      atCost: sql<number>`coalesce(sum(${productItems.boughtPrice}), 0)`,
      atSell: sql<number>`coalesce(sum(${productItems.price}), 0)`,
    })
    .from(productItems)
    .leftJoin(invoiceItems, eq(invoiceItems.id, productItems.invoiceItemId))
    .where(and(
      eq(productItems.status, 'in_stock'),
      or(sql`${productItems.invoiceItemId} is null`, ne(invoiceItems.kind, 'sell')),
    ))

  const amount = Number(totals?.amount ?? 0)
  const paid = Number(totals?.paid ?? 0)
  return {
    count: Number(totals?.count ?? 0),
    amount,
    paid,
    payable: amount - paid,
    topProducts: topProducts.map(p => ({ ...p, qty: Number(p.qty), amount: Number(p.amount), avgUnitCost: Number(p.avgUnitCost) })),
    bySupplier: bySupplier.map(s => ({ ...s, count: Number(s.count), amount: Number(s.amount), remaining: Number(s.remaining) })),
    byDay: byDay.map(d => ({ ...d, amount: Number(d.amount), count: Number(d.count) })),
    stockValue: {
      atCost: Number(simpleStock?.atCost ?? 0) + Number(unitStock?.atCost ?? 0),
      atSell: Number(simpleStock?.atSell ?? 0) + Number(unitStock?.atSell ?? 0),
    },
  }
}
