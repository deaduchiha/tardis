import { ORPCError } from '@orpc/server';
import { and, count, eq, ne } from 'drizzle-orm';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { listQueryInputSchema, runListQuery } from '@/server/db/list-query';
import { customers, invoices } from '@/server/db/schema';

const getCustomers = requirePermission('api:customers:read')
  .input(listQueryInputSchema(customers))
  .handler(async ({ input }) => {
    const { items, pagination } = await runListQuery({
      table: customers,
      input,
      searchColumns: ['firstName', 'lastName', 'phone'],
      defaultSort: { field: 'id', direction: 'desc' },
    });

    return {
      success: true,
      data: items,
      pagination,
    };
  });

const getCustomer = requirePermission('api:customers:read')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const customer = await db.select().from(customers).where(eq(customers.id, input.id)).get();

    if (!customer) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Customer not found',
      });
    }

    return {
      success: true,
      customer,
    };
  });

const createOrUpdateCustomer = requirePermission('page:customers')
  .input(
    z.object({
      id: z.coerce.number().int().min(1).optional(),
      firstName: z.string().trim().min(1),
      lastName: z.string().trim().optional().default(''),
      gender: z
        .string()
        .nullable()
        .refine((value) => ['male', 'female'].includes(value || 'male'))
        .optional(),
      phone: z.string().trim().min(1).nullable().optional(),
      birthDate: z.coerce.date().optional(),
      address: z.string().trim().min(1).nullable().optional(),
      isPartner: z.boolean().optional(),
      /** Omit to keep the current value */
      isSupplier: z.boolean().optional(),
    }),
  )
  .handler(async ({ input }) => {
    // Enforce phone uniqueness before write (if provided)
    if (input.phone) {
      const existing = await db
        .select({ id: customers.id })
        .from(customers)
        .where(
          input.id
            ? and(eq(customers.phone, input.phone), ne(customers.id, input.id))
            : eq(customers.phone, input.phone),
        )
        .get();

      if (existing) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'شماره تماس قبلاً ثبت شده است',
        });
      }
    }

    const firstName = input.firstName.trim();
    const lastName = (input.lastName ?? '').trim();

    // Update path
    if (input.id) {
      const [customer] = await db
        .update(customers)
        .set({
          firstName,
          lastName,
          gender: input.gender,
          phone: input.phone,
          birthDate: input.birthDate,
          address: input.address,
          isPartner: input.isPartner ?? false,
          ...(input.isSupplier !== undefined ? { isSupplier: input.isSupplier } : {}),
        })
        .where(eq(customers.id, input.id))
        .returning();

      if (!customer) {
        throw new ORPCError('NOT_FOUND', {
          message: 'Customer not found',
        });
      }

      return {
        success: true,
        customer,
      };
    }

    // Create path
    const [customer] = await db
      .insert(customers)
      .values({
        firstName,
        lastName,
        gender: input.gender,
        phone: input.phone,
        birthDate: input.birthDate,
        address: input.address,
        isPartner: input.isPartner ?? false,
        isSupplier: input.isSupplier ?? false,
      })
      .returning();

    if (!customer) {
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'Failed to create customer',
      });
    }

    return {
      success: true,
      customer,
    };
  });

const deleteCustomer = requirePermission('page:customers')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const used = await db
      .select({ n: count() })
      .from(invoices)
      .where(eq(invoices.customerId, input.id))
      .get();
    if ((used?.n ?? 0) > 0) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'این مشتری فاکتور دارد و قابل حذف نیست',
      });
    }

    const [customer] = await db.delete(customers).where(eq(customers.id, input.id)).returning();

    if (!customer) {
      throw new ORPCError('NOT_FOUND', {
        message: 'Customer not found',
      });
    }

    return {
      success: true,
      customer,
    };
  });

export default {
  getCustomers,
  getCustomer,
  createOrUpdateCustomer,
  deleteCustomer,
};
