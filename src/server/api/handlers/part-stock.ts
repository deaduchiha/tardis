import type { db } from '@/server/db';
import { ORPCError } from '@orpc/server';
import { eq, inArray } from 'drizzle-orm';
import { partItems, parts } from '@/server/db/schema';

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface PartStockLine {
  partItemId: number;
  quantity: number;
}

export interface PartStockRow {
  id: number;
  quantity: number;
  cost: number;
  sellPrice: number;
  serial: string | null;
  partName: string;
}

function neededByPartItemId(items: PartStockLine[]) {
  const neededById = new Map<number, number>();
  for (const item of items) {
    neededById.set(item.partItemId, (neededById.get(item.partItemId) ?? 0) + item.quantity);
  }
  return neededById;
}

async function loadPartRows(tx: DbTx, partItemIds: number[]) {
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
    .where(inArray(partItems.id, partItemIds));

  return new Map(rows.map((r) => [r.id, r]));
}

/** Throws a Persian error when any part lacks stock; changes nothing. */
export async function checkPartStock(tx: DbTx, items: PartStockLine[]) {
  const neededById = neededByPartItemId(items);
  const partItemIds = Array.from(neededById.keys());
  const rowMap = await loadPartRows(tx, partItemIds);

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
  return { neededById, rowMap };
}

export async function deductPartItems(
  tx: DbTx,
  items: PartStockLine[],
): Promise<Map<number, PartStockRow>> {
  if (!items.length) return new Map();

  const { neededById, rowMap } = await checkPartStock(tx, items);
  for (const [partItemId, needed] of neededById) {
    const row = rowMap.get(partItemId)!;
    const newQty = row.quantity - needed;
    await tx
      .update(partItems)
      .set({
        quantity: newQty,
        totalPrice: row.cost * newQty,
        sellTotalPrice: row.sellPrice * newQty,
      })
      .where(eq(partItems.id, partItemId));
  }

  return rowMap;
}

export async function restorePartItems(tx: DbTx, items: PartStockLine[]) {
  if (!items.length) return;

  const neededById = neededByPartItemId(items);
  const partItemIds = Array.from(neededById.keys());
  const rowMap = await loadPartRows(tx, partItemIds);

  for (const [partItemId, restoreQty] of neededById) {
    const row = rowMap.get(partItemId);
    if (!row) continue;

    const newQty = row.quantity + restoreQty;
    await tx
      .update(partItems)
      .set({
        quantity: newQty,
        totalPrice: row.cost * newQty,
        sellTotalPrice: row.sellPrice * newQty,
      })
      .where(eq(partItems.id, partItemId));
  }
}
