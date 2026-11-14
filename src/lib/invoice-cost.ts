export type CostableInvoiceType = 'sell' | 'service' | 'repair' | 'buy';

export interface SerializedSellCostLine {
  isCustom?: boolean | null;
  productId?: number | null;
  hasSubProducts?: boolean | null;
  unitId?: number | null;
  unitBoughtPrice?: number | null;
  quantity?: number | null;
  productBoughtPrice?: number | null;
}

export interface RepairToolCostLine {
  partItemId?: number | null;
  quantity?: number | null;
  unitCost?: number | null;
}

export interface ResolvedSellCostLine {
  productId: number;
  hasSubProducts: boolean;
  quantity: number;
  productBoughtPrice: number;
  unitId?: number | null;
  unitProductId?: number | null;
  unitBoughtPrice?: number | null;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Returns null when any populated sell line lacks a complete catalog cost basis. */
export function deriveSerializedSellCost(lines: SerializedSellCostLine[]): number | null {
  const populated = lines.filter((line) => line.isCustom || line.productId != null);
  if (populated.length === 0) return null;

  const hasIncompleteLine = populated.some(
    (line) =>
      line.isCustom ||
      (line.hasSubProducts
        ? line.unitId == null || !isNonNegativeFinite(line.unitBoughtPrice)
        : !Number.isInteger(line.quantity) ||
          line.quantity! < 1 ||
          !isNonNegativeFinite(line.productBoughtPrice)),
  );
  if (hasIncompleteLine) {
    return null;
  }

  return populated.reduce(
    (total, line) =>
      total +
      (line.hasSubProducts ? line.unitBoughtPrice! : line.quantity! * line.productBoughtPrice!),
    0,
  );
}

/** Validates resolved catalog lines and returns their authoritative acquisition cost. */
export function deriveResolvedSellCost(lines: ResolvedSellCostLine[]): number | null {
  if (lines.length === 0) return null;

  const unitIds = lines.flatMap((line) => (line.unitId == null ? [] : [line.unitId]));
  if (new Set(unitIds).size !== unitIds.length)
    throw new Error('A serialized unit cannot be used more than once');

  let total = 0;
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1)
      throw new Error('Sell quantity must be a positive integer');
    if (line.hasSubProducts) {
      if (line.quantity !== 1) throw new Error('Serialized sell quantity must be one');
      if (
        line.unitId == null ||
        line.unitProductId !== line.productId ||
        !isNonNegativeFinite(line.unitBoughtPrice)
      )
        return null;
      total += line.unitBoughtPrice;
    } else {
      if (!isNonNegativeFinite(line.productBoughtPrice)) return null;
      total += line.quantity * line.productBoughtPrice;
    }
  }
  return total;
}

/** Returns null for no tools or incomplete cost data; zero remains a known cost. */
export function deriveRepairToolCost(lines: RepairToolCostLine[]): number | null {
  const populated = lines.filter((line) => line.partItemId != null);
  if (populated.length === 0) return null;

  const hasIncompleteLine = populated.some(
    (line) =>
      !Number.isInteger(line.quantity) || line.quantity! < 1 || !isNonNegativeFinite(line.unitCost),
  );
  if (hasIncompleteLine) {
    return null;
  }

  return populated.reduce((total, line) => total + line.quantity! * line.unitCost!, 0);
}

export function normalizeInvoiceCost(
  type: CostableInvoiceType,
  costAmount: number | null | undefined,
): number | null {
  if (type === 'buy' || costAmount == null) return null;
  if (!Number.isInteger(costAmount) || costAmount < 0)
    throw new Error('Invoice cost must be a non-negative integer');
  return costAmount;
}

export function calculateInvoiceProfit(input: {
  type: CostableInvoiceType;
  repairIsConsumable?: boolean | number | null;
  totalPrice: number;
  costAmount: number | null | undefined;
}): number | null {
  const isIncome =
    input.type === 'sell' ||
    input.type === 'service' ||
    (input.type === 'repair' && !input.repairIsConsumable);

  if (!isIncome) return null;

  // A service or repair job with no cost typed had no parts or outside work: its cost is 0.
  // Only a sale needs a real purchase cost to know its profit.
  const costAmount = input.type === 'sell' ? input.costAmount : (input.costAmount ?? 0);
  const cost = normalizeInvoiceCost(input.type, costAmount);
  return cost == null ? null : input.totalPrice - cost;
}
