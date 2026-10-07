import { getDatePreset } from '@/lib/analytics-periods'

export function getDefaultDateRange() {
  return getDatePreset('month')
}

export function formatRial(v: number) {
  return new Intl.NumberFormat('fa-IR').format(v)
}

export function formatChartDateKey(dateKey: string) {
  if (!dateKey)
    return '-'

  const d = new Date(`${dateKey}T12:00:00Z`)
  if (Number.isNaN(d.getTime()))
    return dateKey

  return d.toLocaleDateString('fa-IR', { timeZone: 'Asia/Tehran' })
}

export function getInvoiceTypeLabel(type: string | null | undefined) {
  if (!type)
    return '-'

  if (type === 'sell')
    return 'فروش'
  if (type === 'service')
    return 'خدمات'
  if (type === 'repair')
    return 'تعمیر'
  if (type === 'buy')
    return 'خرید'

  return type
}

export function getProductCategoryLabel(category: string | null | undefined) {
  if (!category)
    return '-'
  if (category === 'secondHand')
    return 'دست دوم'
  if (category === 'new')
    return 'نو'
  if (category === 'accessory')
    return 'لوازم جانبی'
  if (category === 'other')
    return 'متفرقه'
  return category
}

export function formatLastInvoiceDate(value: unknown) {
  if (!value)
    return '-'

  let d: Date | null = null

  if (value instanceof Date) {
    d = value
  }
  else if (typeof value === 'number') {
    // Heuristic: if it's in seconds, convert to ms
    const n = value > 0 && value < 1e12 ? value * 1000 : value
    d = new Date(n)
  }
  else if (typeof value === 'string') {
    const asNumber = Number(value)
    if (!Number.isNaN(asNumber) && asNumber > 0 && asNumber < 1e12) {
      d = new Date(asNumber * 1000)
    }
    else {
      d = new Date(value)
    }
  }

  if (!d || Number.isNaN(d.getTime()))
    return '-'

  return d.toLocaleDateString('fa-IR', { timeZone: 'Asia/Tehran' })
}
