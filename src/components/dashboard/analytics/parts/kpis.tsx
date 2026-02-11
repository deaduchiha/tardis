import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatRial } from './utils'

interface AnalyticsKpiCardsProps {
  totalAmount: number
  totalDiscount: number
  totalPaid: number
  totalOutstanding: number
}

export function AnalyticsKpiCards(props: AnalyticsKpiCardsProps) {
  const {
    totalAmount,
    totalDiscount,
    totalPaid,
    totalOutstanding,
  } = props

  return (
    <div className="grid gap-3 md:grid-cols-4">
      <Card size="sm" className="shadow-sm">
        <CardHeader>
          <CardTitle>مجموع مبلغ فاکتورها</CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-bold text-right">
          {formatRial(totalAmount)}
          {' '}
          <span className="text-[10px] text-muted-foreground">تومان</span>
        </CardContent>
      </Card>
      <Card size="sm" className="shadow-sm">
        <CardHeader>
          <CardTitle>مجموع تخفیف</CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-bold text-right">
          {formatRial(totalDiscount)}
          {' '}
          <span className="text-[10px] text-muted-foreground">تومان</span>
        </CardContent>
      </Card>
      <Card size="sm" className="shadow-sm">
        <CardHeader>
          <CardTitle>مجموع دریافت‌شده</CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-bold text-right">
          {formatRial(totalPaid)}
          {' '}
          <span className="text-[10px] text-muted-foreground">تومان</span>
        </CardContent>
      </Card>
      <Card size="sm" className="shadow-sm">
        <CardHeader>
          <CardTitle>مجموع مانده پرداخت</CardTitle>
        </CardHeader>
        <CardContent className="text-xl font-bold text-right">
          {formatRial(totalOutstanding)}
          {' '}
          <span className="text-[10px] text-muted-foreground">تومان</span>
        </CardContent>
      </Card>
    </div>
  )
}

