import { ORPCError } from '@orpc/server'
import { eq, inArray } from 'drizzle-orm'
import { db } from '@/server/db'
import {
  invoiceItems,
  invoicePartUsages,
  invoices,
  partItems,
  parts,
} from '@/server/db/schema'

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function applyRepairToolItems(
  tx: DbTx,
  invoiceId: number,
  toolItems: { partItemId: number, quantity: number, unitPrice: number }[],
  usedByUserId: number | null | undefined,
) {
  if (!toolItems.length)
    return

  const neededById = new Map<number, number>()
  for (const item of toolItems) {
    neededById.set(
      item.partItemId,
      (neededById.get(item.partItemId) ?? 0) + item.quantity,
    )
  }

  const partItemIds = Array.from(neededById.keys())
  const rows = await tx
    .select({
      id: partItems.id,
      quantity: partItems.quantity,
      cost: partItems.cost,
      sellPrice: partItems.sellPrice,
      serial: partItems.serial,
      partName: parts.name,
    })
    .from(partItems)
    .innerJoin(parts, eq(partItems.partId, parts.id))
    .where(inArray(partItems.id, partItemIds))

  const rowMap = new Map(rows.map(r => [r.id, r]))

  for (const [partItemId, needed] of neededById) {
    const row = rowMap.get(partItemId)
    if (!row) {
      throw new ORPCError('BAD_REQUEST', {
        message: `زیرقطعه با شناسه ${partItemId} یافت نشد`,
      })
    }
    if (needed > row.quantity) {
      const label = row.serial
        ? `${row.partName} (${row.serial})`
        : row.partName
      throw new ORPCError('BAD_REQUEST', {
        message: `موجودی کافی برای «${label}» نیست (موجودی: ${row.quantity}، درخواستی: ${needed})`,
      })
    }
  }

  for (const [partItemId, needed] of neededById) {
    const row = rowMap.get(partItemId)!
    const newQty = row.quantity - needed
    await tx
      .update(partItems)
      .set({
        quantity: newQty,
        totalPrice: row.cost * newQty,
        sellTotalPrice: row.sellPrice * newQty,
      })
      .where(eq(partItems.id, partItemId))
  }

  await tx.insert(invoicePartUsages).values(
    toolItems.map(item => ({
      invoiceId,
      partItemId: item.partItemId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.unitPrice * item.quantity,
      usedByUserId: usedByUserId ?? null,
    })),
  )
}

export async function restoreInvoicePartUsages(tx: DbTx, invoiceId: number) {
  const usages = await tx
    .select()
    .from(invoicePartUsages)
    .where(eq(invoicePartUsages.invoiceId, invoiceId))

  for (const usage of usages) {
    const item = await tx
      .select()
      .from(partItems)
      .where(eq(partItems.id, usage.partItemId))
      .get()

    if (!item)
      continue

    const newQty = item.quantity + usage.quantity
    await tx
      .update(partItems)
      .set({
        quantity: newQty,
        totalPrice: item.cost * newQty,
        sellTotalPrice: item.sellPrice * newQty,
      })
      .where(eq(partItems.id, item.id))
  }

  if (usages.length) {
    await tx
      .delete(invoicePartUsages)
      .where(eq(invoicePartUsages.invoiceId, invoiceId))
  }
}

/** Create a draft invoice from a technician request (repair or service). */
export async function createInvoiceFromRequestPayload(
  tx: DbTx,
  payload: {
    type: 'repair' | 'service'
    createdDate?: Date | null
    discount?: number
    paidAmount?: number
    description?: string | null
    repairIsConsumable?: boolean | null
    costAmount?: number | null
    customerId?: number | null
    bankId: number
    items: { name: string, description?: string | null, price: number }[]
    repairToolItems?: { partItemId: number, quantity: number, unitPrice: number }[]
  },
  usedByUserId: number | null | undefined,
) {
  if (!payload.items.length) {
    throw new ORPCError('BAD_REQUEST', {
      message: payload.type === 'service'
        ? 'Service invoice must have at least one service item'
        : 'Repair invoice must have at least one repair item',
    })
  }

  const itemsTotal = payload.items.reduce((sum, item) => sum + item.price, 0)
  const discount = payload.discount ?? 0
  const totalPrice = Math.max(0, itemsTotal - discount)
  const paid = payload.paidAmount ?? 0
  if (paid > totalPrice) {
    throw new ORPCError('BAD_REQUEST', {
      message: 'مبلغ پرداخت‌شده نمی‌تواند بیشتر از مبلغ نهایی فاکتور باشد',
    })
  }

  const isRepair = payload.type === 'repair'
  const toolItems = isRepair ? (payload.repairToolItems ?? []) : []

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
      costAmount: payload.costAmount ?? null,
      customerId: payload.customerId ?? undefined,
      bankId: payload.bankId,
      totalPrice,
    })
    .returning()

  if (!created) {
    throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'Failed to create invoice' })
  }

  await tx.insert(invoiceItems).values(
    payload.items.map(item => ({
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
  )

  if (toolItems.length) {
    await applyRepairToolItems(tx, created.id, toolItems, usedByUserId)
  }

  return created
}

/** @deprecated Prefer createInvoiceFromRequestPayload */
export async function createRepairInvoiceFromPayload(
  tx: DbTx,
  payload: {
    createdDate?: Date | null
    discount?: number
    paidAmount?: number
    description?: string | null
    repairIsConsumable?: boolean | null
    costAmount?: number | null
    customerId?: number | null
    bankId: number
    repairItems: { name: string, description: string, price: number }[]
    repairToolItems?: { partItemId: number, quantity: number, unitPrice: number }[]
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
  )
}

/** Advisory stock check without mutating (for pending repair requests). */
export async function assertRepairToolsAvailable(
  tx: DbTx,
  toolItems: { partItemId: number, quantity: number }[],
) {
  if (!toolItems.length)
    return

  const neededById = new Map<number, number>()
  for (const item of toolItems) {
    neededById.set(
      item.partItemId,
      (neededById.get(item.partItemId) ?? 0) + item.quantity,
    )
  }

  const partItemIds = Array.from(neededById.keys())
  const rows = await tx
    .select({
      id: partItems.id,
      quantity: partItems.quantity,
      serial: partItems.serial,
      partName: parts.name,
    })
    .from(partItems)
    .innerJoin(parts, eq(partItems.partId, parts.id))
    .where(inArray(partItems.id, partItemIds))

  const rowMap = new Map(rows.map(r => [r.id, r]))

  for (const [partItemId, needed] of neededById) {
    const row = rowMap.get(partItemId)
    if (!row) {
      throw new ORPCError('BAD_REQUEST', {
        message: `زیرقطعه با شناسه ${partItemId} یافت نشد`,
      })
    }
    if (needed > row.quantity) {
      const label = row.serial
        ? `${row.partName} (${row.serial})`
        : row.partName
      throw new ORPCError('BAD_REQUEST', {
        message: `موجودی کافی برای «${label}» نیست (موجودی: ${row.quantity}، درخواستی: ${needed})`,
      })
    }
  }
}
