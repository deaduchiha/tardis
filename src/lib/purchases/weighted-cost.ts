export interface StockCost {
  /** Units on hand before the change */
  onHand: number;
  /** Current weighted-average unit cost */
  avgCost: number;
}

export interface PurchaseMovement {
  qty: number;
  unitCost: number;
}

/**
 * Moving weighted-average cost after receiving a purchase.
 * When there is no (or negative) stock, the new cost is simply the purchase cost.
 */
export function applyPurchase(stock: StockCost, movement: PurchaseMovement): StockCost {
  const qty = Math.max(0, movement.qty);
  if (qty === 0) return { ...stock };
  const onHand = Math.max(0, stock.onHand);
  const nextOnHand = stock.onHand + qty;
  const avgCost =
    onHand === 0
      ? movement.unitCost
      : Math.round((onHand * stock.avgCost + qty * movement.unitCost) / (onHand + qty));
  return { onHand: nextOnHand, avgCost };
}

/**
 * Undo a previously applied purchase (edit / cancel).
 * If nothing (or less than nothing) would remain, the cost is kept as-is:
 * there's no meaningful average to recover.
 */
export function reversePurchase(stock: StockCost, movement: PurchaseMovement): StockCost {
  const qty = Math.max(0, movement.qty);
  if (qty === 0) return { ...stock };
  const nextOnHand = stock.onHand - qty;
  if (nextOnHand <= 0) return { onHand: nextOnHand, avgCost: stock.avgCost };
  const recovered = Math.round(
    (stock.onHand * stock.avgCost - qty * movement.unitCost) / nextOnHand,
  );
  // Sales in between may make the exact inverse go negative — never store a negative cost
  return { onHand: nextOnHand, avgCost: Math.max(0, recovered) };
}

/** Margin of a sell price over cost, as a percent of the sell price (null when not meaningful). */
export function marginPercent(
  sellPrice: number | null | undefined,
  cost: number | null | undefined,
): number | null {
  if (!sellPrice || sellPrice <= 0 || cost == null) return null;
  return Math.round(((sellPrice - cost) / sellPrice) * 1000) / 10;
}
