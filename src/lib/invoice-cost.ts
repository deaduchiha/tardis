export type CostableInvoiceType = 'sell' | 'service' | 'repair' | 'buy'

export interface SerializedSellCostLine {
  isCustom?: boolean | null
  productId?: number | null
  hasSubProducts?: boolean | null
  unitId?: number | null
  unitBoughtPrice?: number | null
}

export interface RepairToolCostLine {
  partItemId?: number | null
  quantity?: number | null
  unitCost?: number | null
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/** Returns null when any populated sell line lacks a complete serialized cost basis. */
export function deriveSerializedSellCost(lines: SerializedSellCostLine[]): number | null {
  const populated = lines.filter(line => line.isCustom || line.productId != null)
  if (populated.length === 0)
    return null

  const hasIncompleteLine = populated.some(line => line.isCustom
    || !line.hasSubProducts
    || line.unitId == null
    || !isNonNegativeFinite(line.unitBoughtPrice))
  if (hasIncompleteLine) {
    return null
  }

  return populated.reduce((total, line) => total + line.unitBoughtPrice!, 0)
}

/** Returns null for no tools or incomplete cost data; zero remains a known cost. */
export function deriveRepairToolCost(lines: RepairToolCostLine[]): number | null {
  const populated = lines.filter(line => line.partItemId != null)
  if (populated.length === 0)
    return null

  const hasIncompleteLine = populated.some(line => !Number.isInteger(line.quantity)
    || line.quantity! < 1
    || !isNonNegativeFinite(line.unitCost))
  if (hasIncompleteLine) {
    return null
  }

  return populated.reduce(
    (total, line) => total + line.quantity! * line.unitCost!,
    0,
  )
}

export function normalizeInvoiceCost(
  type: CostableInvoiceType,
  costAmount: number | null | undefined,
): number | null {
  if (type === 'buy' || costAmount == null)
    return null
  if (!Number.isInteger(costAmount) || costAmount < 0)
    throw new Error('Invoice cost must be a non-negative integer')
  return costAmount
}

export function calculateInvoiceProfit(input: {
  type: CostableInvoiceType
  repairIsConsumable?: boolean | number | null
  totalPrice: number
  costAmount: number | null | undefined
}): number | null {
  const isIncome = input.type === 'sell'
    || input.type === 'service'
    || (input.type === 'repair' && !input.repairIsConsumable)

  if (!isIncome)
    return null

  const cost = normalizeInvoiceCost(input.type, input.costAmount)
  return cost == null ? null : input.totalPrice - cost
}
