import { ORPCError } from '@orpc/server'
import { eq } from 'drizzle-orm'
import z from 'zod'
import { authMiddleware } from '@/server/api/middleware'
import { db } from '@/server/db'
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query'
import { products } from '@/server/db/schema'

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

export default {
  getProducts,
  getProduct,
  createOrUpdateProduct,
  deleteProduct,
}

