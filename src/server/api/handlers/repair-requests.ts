import { ORPCError } from '@orpc/server';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import z from 'zod';
import { isRole } from '@/constants/permissions';
import { formatCustomerName } from '@/lib/customer-name';
import { staffSharesSchema } from '@/lib/invoice-staff';
import { createInvoiceFromRequestPayload } from '@/server/api/handlers/invoice-repair';
import { checkPartStock } from '@/server/api/handlers/part-stock';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import {
  customers,
  employees,
  partItems,
  parts,
  repairRequestItems,
  repairRequests,
  repairRequestToolItems,
  users,
} from '@/server/db/schema';
import { assertActiveEmployee } from '@/server/services/payroll';

const repairItemSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  price: z.coerce.number().int().min(0),
});

const serviceItemSchema = z.object({
  name: z.string().trim().min(1),
  price: z.coerce.number().int().min(0),
});

const repairToolItemSchema = z.object({
  partItemId: z.coerce.number().int().min(1),
  quantity: z.coerce.number().int().min(1),
  unitPrice: z.coerce.number().int().min(0),
});

function isReviewer(role: string | null | undefined) {
  return role === 'sudo' || role === 'admin' || role === 'accountant';
}

const listRepairRequests = requirePermission('page:repair-requests')
  .input(
    z.object({
      status: z.enum(['pending', 'accepted', 'rejected', 'all']).optional().default('all'),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }),
  )
  .handler(async ({ input, context }) => {
    const role = isRole(context.user?.role) ? context.user.role : null;
    const conditions: ReturnType<typeof eq>[] = [];

    if (role === 'technician') {
      if (!context.user?.id) {
        throw new ORPCError('UNAUTHORIZED', { message: 'Authentication required' });
      }
      conditions.push(eq(repairRequests.createdByUserId, context.user.id));
    }

    if (input.status && input.status !== 'all') {
      conditions.push(eq(repairRequests.status, input.status));
    }

    const whereClause = conditions.length ? and(...conditions) : undefined;
    const offset = (input.page - 1) * input.pageSize;

    const [rows, countRow] = await Promise.all([
      db
        .select({
          id: repairRequests.id,
          type: repairRequests.type,
          status: repairRequests.status,
          createdDate: repairRequests.createdDate,
          discount: repairRequests.discount,
          paidAmount: repairRequests.paidAmount,
          totalPrice: repairRequests.totalPrice,
          costAmount: repairRequests.costAmount,
          description: repairRequests.description,
          repairIsConsumable: repairRequests.repairIsConsumable,
          customerId: repairRequests.customerId,
          bankId: repairRequests.bankId,
          createdByUserId: repairRequests.createdByUserId,
          reviewedByUserId: repairRequests.reviewedByUserId,
          reviewedAt: repairRequests.reviewedAt,
          rejectReason: repairRequests.rejectReason,
          acceptedInvoiceId: repairRequests.acceptedInvoiceId,
          createdAt: repairRequests.createdAt,
          updatedAt: repairRequests.updatedAt,
          createdByName: users.name,
          linkedEmployeeId: employees.id,
          linkedEmployeeFirst: employees.firstName,
          linkedEmployeeLast: employees.lastName,
        })
        .from(repairRequests)
        .innerJoin(users, eq(repairRequests.createdByUserId, users.id))
        .leftJoin(employees, eq(employees.userId, repairRequests.createdByUserId))
        .where(whereClause)
        .orderBy(desc(repairRequests.id))
        .limit(input.pageSize)
        .offset(offset),
      db.select({ total: count() }).from(repairRequests).where(whereClause).get(),
    ]);

    const total = Number(countRow?.total ?? 0);
    const customerIds = Array.from(
      new Set(rows.map((r) => r.customerId).filter((id): id is number => id != null)),
    );
    let customerMap = new Map<number, { name: string; phone: string | null }>();
    if (customerIds.length) {
      const customerRows = await db
        .select({
          id: customers.id,
          firstName: customers.firstName,
          lastName: customers.lastName,
          phone: customers.phone,
        })
        .from(customers)
        .where(inArray(customers.id, customerIds));
      customerMap = new Map(
        customerRows.map((c) => [
          c.id,
          {
            name: formatCustomerName(c),
            phone: c.phone ?? null,
          },
        ]),
      );
    }

    const data = rows.map((row) => {
      const { createdByName, linkedEmployeeId, linkedEmployeeFirst, linkedEmployeeLast, ...rest } =
        row;
      return {
        ...rest,
        /** Staff profile linked to the technician's login — the default commission owner */
        linkedEmployee:
          linkedEmployeeId != null
            ? { id: linkedEmployeeId, name: `${linkedEmployeeFirst} ${linkedEmployeeLast}`.trim() }
            : null,
        costAmount: isReviewer(role ?? '') ? rest.costAmount : null,
        createdBy: { id: row.createdByUserId, name: createdByName },
        customer: row.customerId != null ? (customerMap.get(row.customerId) ?? null) : null,
      };
    });

    return {
      success: true,
      data,
      pagination: {
        page: input.page,
        pageSize: input.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / input.pageSize)),
      },
    };
  });

const getRepairRequest = requirePermission('page:repair-requests')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const role = isRole(context.user?.role) ? context.user.role : null;
    const request = await db
      .select()
      .from(repairRequests)
      .where(eq(repairRequests.id, input.id))
      .get();

    if (!request) {
      throw new ORPCError('NOT_FOUND', { message: 'درخواست یافت نشد' });
    }

    if (role === 'technician' && request.createdByUserId !== context.user?.id) {
      throw new ORPCError('FORBIDDEN', { message: 'شما دسترسی به این بخش را ندارید' });
    }

    const [creator, reviewer, items, toolRows] = await Promise.all([
      db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(eq(users.id, request.createdByUserId))
        .get(),
      request.reviewedByUserId
        ? db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(eq(users.id, request.reviewedByUserId))
            .get()
        : Promise.resolve(null),
      db
        .select()
        .from(repairRequestItems)
        .where(eq(repairRequestItems.repairRequestId, request.id)),
      db
        .select({
          id: repairRequestToolItems.id,
          partItemId: repairRequestToolItems.partItemId,
          quantity: repairRequestToolItems.quantity,
          unitPrice: repairRequestToolItems.unitPrice,
          totalPrice: repairRequestToolItems.totalPrice,
          serial: partItems.serial,
          partId: partItems.partId,
          partName: parts.name,
          cost: repairRequestToolItems.unitCost,
        })
        .from(repairRequestToolItems)
        .innerJoin(partItems, eq(repairRequestToolItems.partItemId, partItems.id))
        .innerJoin(parts, eq(partItems.partId, parts.id))
        .where(eq(repairRequestToolItems.repairRequestId, request.id)),
    ]);

    let customer: {
      firstName: string;
      lastName: string;
      name: string;
      phone: string | null;
    } | null = null;
    if (request.customerId != null) {
      const row = await db
        .select({
          firstName: customers.firstName,
          lastName: customers.lastName,
          phone: customers.phone,
        })
        .from(customers)
        .where(eq(customers.id, request.customerId))
        .get();
      if (row) {
        customer = {
          firstName: row.firstName,
          lastName: row.lastName,
          name: formatCustomerName(row),
          phone: row.phone ?? null,
        };
      }
    }

    const linked = await db
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
      .from(employees)
      .where(eq(employees.userId, request.createdByUserId))
      .get();

    return {
      success: true,
      request: {
        ...request,
        linkedEmployee: linked
          ? { id: linked.id, name: `${linked.firstName} ${linked.lastName}`.trim() }
          : null,
        costAmount: isReviewer(role ?? '') ? request.costAmount : null,
        customer,
        createdBy: creator ?? { id: request.createdByUserId, name: '—' },
        reviewedBy: reviewer ?? null,
      },
      items,
      repairToolItems: toolRows.map((t) => ({
        ...t,
        cost: isReviewer(role ?? '') ? t.cost : null,
        partLabel: t.serial ? `${t.partName} — ${t.serial}` : t.partName,
      })),
    };
  });

const createOrUpdateInput = z.object({
  id: z.coerce.number().int().min(1).optional(),
  type: z.enum(['repair', 'service']),
  createdDate: z.coerce.date().optional(),
  discount: z.coerce.number().int().min(0).default(0),
  paidAmount: z.coerce.number().int().min(0).default(0),
  description: z.string().trim().optional(),
  repairIsConsumable: z.boolean().optional(),
  costAmount: z.coerce.number().int().min(0).optional(),
  customerId: z.coerce.number().int().min(1).optional(),
  bankId: z.coerce.number().int().min(1),
  repairItems: z.array(repairItemSchema).optional(),
  serviceItems: z.array(serviceItemSchema).optional(),
  repairToolItems: z.array(repairToolItemSchema).optional(),
});

const createOrUpdateRepairRequest = requirePermission('page:repair-requests')
  .input(createOrUpdateInput)
  .handler(async ({ input, context }) => {
    const role = isRole(context.user?.role) ? context.user.role : null;
    if (role !== 'technician') {
      throw new ORPCError('FORBIDDEN', {
        message: 'فقط تکنسین می‌تواند درخواست ثبت کند',
      });
    }
    if (!context.user?.id) {
      throw new ORPCError('UNAUTHORIZED', { message: 'Authentication required' });
    }

    const isRepair = input.type === 'repair';
    const lineItems = isRepair
      ? (input.repairItems ?? []).map((i) => ({
          name: i.name,
          description: i.description,
          price: i.price,
        }))
      : (input.serviceItems ?? []).map((i) => ({
          name: i.name,
          description: '',
          price: i.price,
        }));

    if (!lineItems.length) {
      throw new ORPCError('BAD_REQUEST', {
        message: isRepair ? 'حداقل یک آیتم تعمیر لازم است' : 'حداقل یک آیتم سرویس لازم است',
      });
    }

    const repairToolItems = isRepair ? (input.repairToolItems ?? []) : [];
    const itemsTotal = lineItems.reduce((sum, item) => sum + item.price, 0);
    const discount = input.discount ?? 0;
    const totalPrice = Math.max(0, itemsTotal - discount);
    const paid = input.paidAmount ?? 0;
    if (paid > totalPrice) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'مبلغ پرداخت‌شده نمی‌تواند بیشتر از مبلغ نهایی باشد',
      });
    }

    const repairIsConsumable = isRepair ? (input.repairIsConsumable ?? false) : false;
    const costAmount = input.costAmount ?? null;

    return db.transaction(async (tx) => {
      const previous = input.id
        ? await tx.select().from(repairRequests).where(eq(repairRequests.id, input.id)).get()
        : null;
      if (repairIsConsumable !== Boolean(previous?.repairIsConsumable))
        throw new ORPCError('BAD_REQUEST', { message: 'هزینه تعمیر جدید را از خریدها ثبت کنید' });
      const toolIds = repairToolItems.map((i) => i.partItemId);
      const costRows = toolIds.length
        ? await tx.select().from(partItems).where(inArray(partItems.id, toolIds))
        : [];
      const costs = new Map(costRows.map((r) => [r.id, r.cost]));
      if (repairToolItems.length) await checkPartStock(tx, repairToolItems);

      if (input.id) {
        const existing = await tx
          .select()
          .from(repairRequests)
          .where(eq(repairRequests.id, input.id))
          .get();

        if (!existing) {
          throw new ORPCError('NOT_FOUND', { message: 'درخواست یافت نشد' });
        }
        if (existing.createdByUserId !== context.user!.id) {
          throw new ORPCError('FORBIDDEN', { message: 'شما دسترسی به این بخش را ندارید' });
        }
        if (existing.status !== 'pending') {
          throw new ORPCError('BAD_REQUEST', {
            message: 'فقط درخواست‌های در انتظار قابل ویرایش هستند',
          });
        }

        const [updated] = await tx
          .update(repairRequests)
          .set({
            type: input.type,
            createdDate: input.createdDate ?? existing.createdDate,
            discount,
            paidAmount: paid,
            totalPrice,
            costAmount,
            description: input.description,
            repairIsConsumable,
            customerId: input.customerId,
            bankId: input.bankId,
          })
          .where(eq(repairRequests.id, input.id))
          .returning();

        await tx.delete(repairRequestItems).where(eq(repairRequestItems.repairRequestId, input.id));
        await tx
          .delete(repairRequestToolItems)
          .where(eq(repairRequestToolItems.repairRequestId, input.id));

        await tx.insert(repairRequestItems).values(
          lineItems.map((item) => ({
            repairRequestId: input.id!,
            name: item.name,
            description: item.description,
            price: item.price,
          })),
        );
        if (repairToolItems.length) {
          await tx.insert(repairRequestToolItems).values(
            repairToolItems.map((item) => ({
              repairRequestId: input.id!,
              partItemId: item.partItemId,
              unitCost: costs.get(item.partItemId),
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: item.unitPrice * item.quantity,
            })),
          );
        }

        return { success: true, request: updated! };
      }

      const [created] = await tx
        .insert(repairRequests)
        .values({
          type: input.type,
          status: 'pending',
          createdDate: input.createdDate ?? new Date(),
          discount,
          paidAmount: paid,
          totalPrice,
          costAmount,
          description: input.description,
          repairIsConsumable,
          customerId: input.customerId,
          bankId: input.bankId,
          createdByUserId: context.user!.id,
        })
        .returning();

      if (!created) {
        throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'ثبت درخواست ناموفق بود' });
      }

      await tx.insert(repairRequestItems).values(
        lineItems.map((item) => ({
          repairRequestId: created.id,
          name: item.name,
          description: item.description,
          price: item.price,
        })),
      );
      if (repairToolItems.length) {
        await tx.insert(repairRequestToolItems).values(
          repairToolItems.map((item) => ({
            repairRequestId: created.id,
            partItemId: item.partItemId,
            unitCost: costs.get(item.partItemId),
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice: item.unitPrice * item.quantity,
          })),
        );
      }

      return { success: true, request: created };
    });
  });

const acceptRepairRequest = requirePermission('api:repair-requests:review')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
      /** Omitted → the technician's linked employee (100%); a list → exactly those shares; [] → nobody */
      staff: staffSharesSchema.optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    if (!isReviewer(context.user?.role)) {
      throw new ORPCError('FORBIDDEN', { message: 'شما دسترسی به این بخش را ندارید' });
    }

    return db.transaction(async (tx) => {
      const request = await tx
        .select()
        .from(repairRequests)
        .where(eq(repairRequests.id, input.id))
        .get();

      if (!request) {
        throw new ORPCError('NOT_FOUND', { message: 'درخواست یافت نشد' });
      }
      if (request.status !== 'pending') {
        throw new ORPCError('BAD_REQUEST', { message: 'این درخواست قبلاً بررسی شده است' });
      }
      if (!request.bankId) {
        throw new ORPCError('BAD_REQUEST', { message: 'حساب بانکی روی درخواست مشخص نیست' });
      }

      const requestType = request.type === 'service' ? ('service' as const) : ('repair' as const);

      for (const share of input.staff ?? []) await assertActiveEmployee(tx, share.employeeId);

      const items = await tx
        .select()
        .from(repairRequestItems)
        .where(eq(repairRequestItems.repairRequestId, request.id));
      const tools =
        requestType === 'repair'
          ? await tx
              .select()
              .from(repairRequestToolItems)
              .where(eq(repairRequestToolItems.repairRequestId, request.id))
          : [];

      const invoice = await createInvoiceFromRequestPayload(
        tx,
        {
          type: requestType,
          createdDate: request.createdDate,
          discount: request.discount,
          paidAmount: request.paidAmount,
          description: request.description,
          repairIsConsumable: request.repairIsConsumable,
          costAmount: request.costAmount,
          customerId: request.customerId,
          staff: input.staff,
          bankId: request.bankId,
          items: items.map((i) => ({
            name: i.name,
            description: i.description,
            price: i.price,
          })),
          repairToolItems: tools.map((t) => ({
            partItemId: t.partItemId,
            quantity: t.quantity,
            unitPrice: t.unitPrice,
          })),
        },
        request.createdByUserId,
      );

      const [updated] = await tx
        .update(repairRequests)
        .set({
          status: 'accepted',
          reviewedByUserId: context.user?.id ?? null,
          reviewedAt: new Date(),
          acceptedInvoiceId: invoice.id,
          rejectReason: null,
        })
        .where(eq(repairRequests.id, request.id))
        .returning();

      return {
        success: true,
        request: updated!,
        invoice,
      };
    });
  });

const rejectRepairRequest = requirePermission('api:repair-requests:review')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
      rejectReason: z.string().trim().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    if (!isReviewer(context.user?.role)) {
      throw new ORPCError('FORBIDDEN', { message: 'شما دسترسی به این بخش را ندارید' });
    }

    const request = await db
      .select()
      .from(repairRequests)
      .where(eq(repairRequests.id, input.id))
      .get();

    if (!request) {
      throw new ORPCError('NOT_FOUND', { message: 'درخواست یافت نشد' });
    }
    if (request.status !== 'pending') {
      throw new ORPCError('BAD_REQUEST', { message: 'این درخواست قبلاً بررسی شده است' });
    }

    const [updated] = await db
      .update(repairRequests)
      .set({
        status: 'rejected',
        reviewedByUserId: context.user?.id ?? null,
        reviewedAt: new Date(),
        rejectReason: input.rejectReason || null,
      })
      // Only a still-pending request may flip: an accept that landed first must win
      .where(and(eq(repairRequests.id, input.id), eq(repairRequests.status, 'pending')))
      .returning();

    if (!updated) {
      throw new ORPCError('BAD_REQUEST', { message: 'این درخواست قبلاً بررسی شده است' });
    }

    return { success: true, request: updated };
  });

export default {
  list: listRepairRequests,
  get: getRepairRequest,
  createOrUpdate: createOrUpdateRepairRequest,
  accept: acceptRepairRequest,
  reject: rejectRepairRequest,
};
