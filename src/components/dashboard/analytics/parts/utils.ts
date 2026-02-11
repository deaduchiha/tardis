export function getDefaultDateRange() {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 30)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  return { from: fmt(from), to: fmt(to) }
}

export function formatRial(v: number) {
  return new Intl.NumberFormat('fa-IR').format(v)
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
  return category
}

export function formatLastInvoiceDate(value: unknown) {
  if (!value)
    return '-'

  let d: Date | null = null

  if (value instanceof Date) {
    d = value
  } else if (typeof value === 'number') {
    // Heuristic: if it's in seconds, convert to ms
    const n = value > 0 && value < 1e12 ? value * 1000 : value
    d = new Date(n)
  } else if (typeof value === 'string') {
    const asNumber = Number(value)
    if (!Number.isNaN(asNumber) && asNumber > 0 && asNumber < 1e12) {
      d = new Date(asNumber * 1000)
    } else {
      d = new Date(value)
    }
  }

  if (!d || Number.isNaN(d.getTime()))
    return '-'

  return d.toLocaleDateString('fa-IR')
}

