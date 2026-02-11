import { ORPCError } from '@orpc/server'
import { and, desc, eq, ne, sql } from 'drizzle-orm'
import z from 'zod'
import { authMiddleware } from '@/server/api/middleware'
import { db } from '@/server/db'
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query'
import { customers, invoiceItems, invoices, products } from '@/server/db/schema'

const getProducts = authMiddleware
  .input(listQueryInputSchema(products))
  .handler(async ({ input }) => {
    const { items, pagination } = await runListQuery({
      table: products,
      input,
      searchColumns: ['name'],
      defaultSort: { field: 'id', direction: 'desc' },
    })

    return {
      success: true,
      data: items,
      pagination,
    }
  })

const getProduct = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1),
  }))
  .handler(async ({ input }) => {
    const product = await db
      .select()
      .from(products)
      .where(eq(products.id, input.id))
      .get()

    if (!product) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Product not found',
      })
    }

    return {
      success: true,
      product,
    }
  })

const createOrUpdateProduct = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1).optional(),
    name: z.string().trim().min(1),
    category: z.enum(['secondHand', 'new', 'accessory']),
    qty: z.coerce.number().int().min(0).default(0),
    price: z.coerce.number().int().min(0),
  }))
  .handler(async ({ input }) => {
    if (input.id) {
      const [product] = await db
        .update(products)
        .set({
          name: input.name,
          category: input.category,
          qty: input.qty,
          price: input.price,
        })
        .where(eq(products.id, input.id))
        .returning()

      if (!product) {
        throw new ORPCError('NOT_FOUND', {
          message: 'Product not found',
        })
      }

      return {
        success: true,
        product,
      }
    }

    const [product] = await db
      .insert(products)
      .values({
        name: input.name,
        category: input.category,
        qty: input.qty,
        price: input.price,
      })
      .returning()

    if (!product) {
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'Failed to create product',
      })
    }

    return {
      success: true,
      product,
    }
  })

const deleteProduct = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1),
  }))
  .handler(async ({ input }) => {
    const [product] = await db
      .delete(products)
      .where(eq(products.id, input.id))
      .returning()

    if (!product) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Product not found',
      })
    }

    return {
      success: true,
      product,
    }
  })

const getProductStats = authMiddleware
  .input(z.object({
    id: z.coerce.number().int().min(1),
  }))
  .handler(async ({ input }) => {
    const product = await db
      .select()
      .from(products)
      .where(eq(products.id, input.id))
      .get()

    if (!product) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Product not found',
      })
    }

    // Ignore canceled invoices in stats
    const statusCond = ne(invoices.status, 'canceled')

    const sellAgg = await db
      .select({
        soldQty: sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('soldQty'),
        soldAmount: sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('soldAmount'),
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(
        eq(invoiceItems.productId, input.id),
        eq(invoiceItems.kind, 'sell'),
        statusCond,
      ))
      .get()

    const buyAgg = await db
      .select({
        boughtQty: sql<number>`coalesce(sum(${invoiceItems.qty}), 0)`.as('boughtQty'),
        boughtAmount: sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('boughtAmount'),
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .where(and(
        eq(invoiceItems.productId, input.id),
        eq(invoiceItems.kind, 'buy'),
        statusCond,
      ))
      .get()

    const invoiceCount = sql<number>`count(distinct ${invoices.id})`.as('invoiceCount')
    const totalAmount = sql<number>`coalesce(sum(${invoiceItems.totalPrice}), 0)`.as('totalAmount')

    const customerRows = await db
      .select({
        id: customers.id,
        name: customers.name,
        phone: customers.phone,
        invoiceCount,
        totalAmount,
      })
      .from(invoiceItems)
      .innerJoin(invoices, and(
        eq(invoices.id, invoiceItems.invoiceId),
        statusCond,
      ))
      .innerJoin(customers, eq(customers.id, invoices.customerId))
      .where(and(
        eq(invoiceItems.productId, input.id),
        eq(invoiceItems.kind, 'sell'),
      ))
      .groupBy(customers.id)
      .orderBy(desc(totalAmount))

    return {
      success: true,
      product,
      totals: {
        soldQty: sellAgg?.soldQty ?? 0,
        soldAmount: sellAgg?.soldAmount ?? 0,
        boughtQty: buyAgg?.boughtQty ?? 0,
        boughtAmount: buyAgg?.boughtAmount ?? 0,
      },
      customers: customerRows,
    }
  })

export default {
  getProducts,
  getProduct,
  createOrUpdateProduct,
  deleteProduct,
  getProductStats,
}

