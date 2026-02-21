import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatRial } from './utils'

interface AnalyticsKpiCardsProps {
  totalAmount: number
  totalDiscount: number
  totalPaid: number
  totalOutstanding: number
  totalCost?: number
  totalProfit?: number
}

const kpiCards: { key: keyof AnalyticsKpiCardsProps, title: string, className: string }[] = [
  { key: 'totalAmount', title: 'مجموع مبلغ فاکتورها', className: 'border-primary/20' },
  { key: 'totalDiscount', title: 'مجموع تخفیف', className: '' },
  { key: 'totalPaid', title: 'مجموع دریافت‌شده', className: 'border-emerald-500/20' },
  { key: 'totalOutstanding', title: 'مجموع مانده پرداخت', className: 'border-amber-500/20' },
  { key: 'totalCost', title: 'مجموع مبلغ تمام‌شده', className: 'border-sky-500/20' },
  { key: 'totalProfit', title: 'سود تخمینی', className: 'border-emerald-600/30' },
]

export function AnalyticsKpiCards(props: AnalyticsKpiCardsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {kpiCards.map(({ key, title, className }) => {
        const value = props[key]
        if (typeof value !== 'number')
          return null
        const isProfit = key === 'totalProfit'
        return (
          <Card key={key} className={`shadow-sm transition-shadow hover:shadow-md ${className}`}>
            <CardHeader className="pb-1">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {title}
              </CardTitle>
            </CardHeader>
            <CardContent className={`text-2xl font-bold text-right ${isProfit && value < 0 ? 'text-destructive' : ''}`}>
              {formatRial(value)}
              {' '}
              <span className="text-xs font-normal text-muted-foreground">تومان</span>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
