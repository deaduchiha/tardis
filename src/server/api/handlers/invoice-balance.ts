export type InvoiceStatus = 'draft' | 'paid' | 'canceled'
export type InvoiceType = 'sell' | 'service' | 'repair' | 'buy'

interface BalanceEffectInput {
  type: InvoiceType
  paidAmount: number
  repairIsConsumable?: boolean | number | null
}

export function getInvoiceBalanceEffect({
  type,
  paidAmount,
  repairIsConsumable,
}: BalanceEffectInput): number {
  if (paidAmount <= 0)
    return 0
  if (type === 'sell' || type === 'service')
    return paidAmount
  if (type === 'repair') {
    return repairIsConsumable === true || repairIsConsumable === 1
      ? -paidAmount
      : paidAmount
  }
  return -paidAmount
}

interface SettlementInput extends Omit<BalanceEffectInput, 'paidAmount'> {
  status: InvoiceStatus
  totalPrice: number
}

export function getSettlementBalanceDelta(input: SettlementInput): number {
  if (input.status === 'paid')
    return 0
  if (input.status === 'canceled')
    throw new Error('Canceled invoices cannot be settled')

  return getInvoiceBalanceEffect({
    type: input.type,
    paidAmount: input.totalPrice,
    repairIsConsumable: input.repairIsConsumable,
  })
}
