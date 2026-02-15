import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatRial } from './utils'

interface AnalyticsKpiCardsProps {
  totalAmount: number
  totalDiscount: number
  totalPaid: number
  totalOutstanding: number
}

const kpiCards = [
  { key: 'totalAmount' as const, title: 'مجموع مبلغ فاکتورها', className: 'border-primary/20' },
  { key: 'totalDiscount' as const, title: 'مجموع تخفیف', className: '' },
  { key: 'totalPaid' as const, title: 'مجموع دریافت‌شده', className: 'border-emerald-500/20' },
  { key: 'totalOutstanding' as const, title: 'مجموع مانده پرداخت', className: 'border-amber-500/20' },
]

export function AnalyticsKpiCards(props: AnalyticsKpiCardsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {kpiCards.map(({ key, title, className }) => (
        <Card key={key} className={`shadow-sm transition-shadow hover:shadow-md ${className}`}>
          <CardHeader className="pb-1">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {title}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-right">
            {formatRial(props[key])}
            {' '}
            <span className="text-xs font-normal text-muted-foreground">تومان</span>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
