import type { DbTx } from '@/server/api/handlers/part-stock';
import { recomputeJobCost } from '@/server/services/job-cost';
import { ORPCError } from '@orpc/server';
import { eq, inArray } from 'drizzle-orm';
import { deductPartItems, restorePartItems } from '@/server/api/handlers/part-stock';
import { FULL_SHARE_BP, validateShares, type StaffShare } from '@/lib/invoice-staff';
import {
  employees,
  invoiceItems,
  invoicePartUsages,
  invoices,
  invoiceStaff,
  partItems,
  parts,
} from '@/server/db/schema';

export type { DbTx };

export async function applyRepairToolItems(
  tx: DbTx,
  invoiceId: number,
  toolItems: { partItemId: number; quantity: number; unitPrice: number }[],
  usedByUserId: number | null | undefined,
  snapshots = new Map<number, number | null>(),
) {
  if (!toolItems.length) return;

  const rows = await deductPartItems(tx, toolItems);

  await tx.insert(invoicePartUsages).values(
    toolItems.map((item) => ({
      invoiceId,
      partItemId: item.partItemId,
      unitCost: snapshots.has(item.partItemId)
        ? snapshots.get(item.partItemId)
        : rows.get(item.partItemId)!.cost,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.unitPrice * item.quantity,
      usedByUserId: usedByUserId ?? null,
    })),
  );
}

export async function restoreInvoicePartUsages(tx: DbTx, invoiceId: number) {
  const usages = await tx
    .select()
    .from(invoicePartUsages)
    .where(eq(invoicePartUsages.invoiceId, invoiceId));

  await restorePartItems(
    tx,
    usages.map((usage) => ({
      partItemId: usage.partItemId,
      quantity: usage.quantity,
    })),
  );

  const snapshots = new Map(usages.map((u) => [u.partItemId, u.unitCost]));
  if (usages.length) {
    await tx.delete(invoicePartUsages).where(eq(invoicePartUsages.invoiceId, invoiceId));
  }
  return snapshots;
}

/** Create a draft invoice from a technician request (repair or service). */
export async function createInvoiceFromRequestPayload(
  tx: DbTx,
  payload: {
    type: 'repair' | 'service';
    createdDate?: Date | null;
    discount?: number;
    paidAmount?: number;
    description?: string | null;
    repairIsConsumable?: boolean | null;
    costAmount?: number | null;
    customerId?: number | null;
    /** Who worked on it. undefined → the requesting technician's linked employee (100%); [] → nobody */
    staff?: StaffShare[];
    bankId: number;
    items: { name: string; description?: string | null; price: number }[];
    repairToolItems?: { partItemId: number; quantity: number; unitPrice: number }[];
  },
  usedByUserId: number | null | undefined,
) {
  if (payload.repairIsConsumable)
    throw new ORPCError('BAD_REQUEST', {
      message: 'هزینه تعمیر جدید را به‌صورت خرید خدمات از تأمین‌کننده ثبت کنید',
    });
  if (!payload.items.length) {
    throw new ORPCError('BAD_REQUEST', {
      message:
        payload.type === 'service'
          ? 'Service invoice must have at least one service item'
          : 'Repair invoice must have at least one repair item',
    });
  }

  const itemsTotal = payload.items.reduce((sum, item) => sum + item.price, 0);
  const discount = payload.discount ?? 0;
  const totalPrice = Math.max(0, itemsTotal - discount);
  const paid = payload.paidAmount ?? 0;
  if (paid > totalPrice) {
    throw new ORPCError('BAD_REQUEST', {
      message: 'مبلغ پرداخت‌شده نمی‌تواند بیشتر از مبلغ نهایی فاکتور باشد',
    });
  }

  const isRepair = payload.type === 'repair';
  const toolItems = isRepair ? (payload.repairToolItems ?? []) : [];
  // An explicit choice wins; otherwise the technician who submitted the request earns the whole
  // commission when their login is linked to a staff profile
  let staff: StaffShare[];
  if (payload.staff !== undefined) {
    staff = payload.staff;
  } else {
    const linked = usedByUserId
      ? await tx
          .select({ id: employees.id })
          .from(employees)
          .where(eq(employees.userId, usedByUserId))
          .get()
      : undefined;
    staff = linked ? [{ employeeId: linked.id, shareBp: FULL_SHARE_BP }] : [];
  }
  const shareError = validateShares(staff);
  if (shareError) throw new ORPCError('BAD_REQUEST', { message: shareError });

  const [created] = await tx
    .insert(invoices)
    .values({
      deliveryDate: null,
      createdDate: payload.createdDate ?? new Date(),
      discount,
      paidAmount: paid,
      description: payload.description ?? undefined,
      type: payload.type,
      repairIsConsumable: isRepair ? (payload.repairIsConsumable ?? false) : false,
      status: 'draft',
      costSource: payload.repairIsConsumable ? 'manual' : 'derived',
      costAmount: payload.repairIsConsumable ? (payload.costAmount ?? null) : 0,
      customerId: payload.customerId ?? undefined,
      bankId: payload.bankId,
      totalPrice,
    })
    .returning();

  if (!created) {
    throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'Failed to create invoice' });
  }

  if (staff.length) {
    await tx
      .insert(invoiceStaff)
      .values(staff.map((share) => ({ invoiceId: created.id, ...share })));
  }

  await tx.insert(invoiceItems).values(
    payload.items.map((item) => ({
      invoiceId: created.id,
      kind: payload.type,
      name: item.name,
      description: isRepair ? (item.description ?? '') : null,
      productId: null,
      productName: null,
      qty: 1,
      price: item.price,
      totalPrice: item.price,
    })),
  );

  if (toolItems.length) {
    await applyRepairToolItems(tx, created.id, toolItems, usedByUserId);
  }

  await recomputeJobCost(tx, [created.id]);
  return created;
}

/** @deprecated Prefer createInvoiceFromRequestPayload */
export async function createRepairInvoiceFromPayload(
  tx: DbTx,
  payload: {
    createdDate?: Date | null;
    discount?: number;
    paidAmount?: number;
    description?: string | null;
    repairIsConsumable?: boolean | null;
    costAmount?: number | null;
    customerId?: number | null;
    bankId: number;
    repairItems: { name: string; description: string; price: number }[];
    repairToolItems?: { partItemId: number; quantity: number; unitPrice: number }[];
  },
  usedByUserId: number | null | undefined,
) {
  return createInvoiceFromRequestPayload(
    tx,
    {
      type: 'repair',
      createdDate: payload.createdDate,
      discount: payload.discount,
      paidAmount: payload.paidAmount,
      description: payload.description,
      repairIsConsumable: payload.repairIsConsumable,
      costAmount: payload.costAmount,
      customerId: payload.customerId,
      bankId: payload.bankId,
      items: payload.repairItems,
      repairToolItems: payload.repairToolItems,
    },
    usedByUserId,
  );
}

/** Advisory stock check without mutating (for pending repair requests). */
export async function assertRepairToolsAvailable(
  tx: DbTx,
  toolItems: { partItemId: number; quantity: number }[],
) {
  if (!toolItems.length) return;

  const neededById = new Map<number, number>();
  for (const item of toolItems) {
    neededById.set(item.partItemId, (neededById.get(item.partItemId) ?? 0) + item.quantity);
  }

  const partItemIds = Array.from(neededById.keys());
  const rows = await tx
    .select({
      id: partItems.id,
      quantity: partItems.quantity,
      serial: partItems.serial,
      partName: parts.name,
    })
    .from(partItems)
    .innerJoin(parts, eq(partItems.partId, parts.id))
    .where(inArray(partItems.id, partItemIds));

  const rowMap = new Map(rows.map((r) => [r.id, r]));

  for (const [partItemId, needed] of neededById) {
    const row = rowMap.get(partItemId);
    if (!row) {
      throw new ORPCError('BAD_REQUEST', {
        message: `زیرقطعه با شناسه ${partItemId} یافت نشد`,
      });
    }
    if (needed > row.quantity) {
      const label = row.serial ? `${row.partName} (${row.serial})` : row.partName;
      throw new ORPCError('BAD_REQUEST', {
        message: `موجودی کافی برای «${label}» نیست (موجودی: ${row.quantity}، درخواستی: ${needed})`,
      });
    }
  }
}
