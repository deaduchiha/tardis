import type { RemixiconComponentType } from '@remixicon/react'
import {
  RiBillLine,
  RiDiscountPercentLine,
  RiFundsLine,
  RiPriceTag3Line,
  RiTimeLine,
  RiWallet3Line,
} from '@remixicon/react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { formatRial } from './utils'

interface AnalyticsKpiCardsProps {
  totalAmount: number
  totalDiscount: number
  totalPaid: number
  totalOutstanding: number
  totalCost?: number
  totalProfit?: number
}

interface KpiConfig {
  key: keyof AnalyticsKpiCardsProps
  title: string
  icon: RemixiconComponentType
  iconClassName: string
  borderClassName: string
}

const kpiCards: KpiConfig[] = [
  {
    key: 'totalAmount',
    title: 'مجموع مبلغ فاکتورها',
    icon: RiBillLine,
    iconClassName: 'bg-primary/10 text-primary',
    borderClassName: 'border-primary/20',
  },
  {
    key: 'totalDiscount',
    title: 'مجموع تخفیف',
    icon: RiDiscountPercentLine,
    iconClassName: 'bg-muted text-muted-foreground',
    borderClassName: '',
  },
  {
    key: 'totalPaid',
    title: 'مجموع دریافت‌شده',
    icon: RiWallet3Line,
    iconClassName: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    borderClassName: 'border-emerald-500/20',
  },
  {
    key: 'totalOutstanding',
    title: 'مجموع مانده پرداخت',
    icon: RiTimeLine,
    iconClassName: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    borderClassName: 'border-amber-500/20',
  },
  {
    key: 'totalCost',
    title: 'مجموع مبلغ تمام‌شده',
    icon: RiPriceTag3Line,
    iconClassName: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
    borderClassName: 'border-sky-500/20',
  },
  {
    key: 'totalProfit',
    title: 'سود تخمینی',
    icon: RiFundsLine,
    iconClassName: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    borderClassName: 'border-emerald-600/30',
  },
]

export function AnalyticsKpiCards(props: AnalyticsKpiCardsProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {kpiCards.map(({ key, title, icon: Icon, iconClassName, borderClassName }) => {
        const value = props[key]
        if (typeof value !== 'number')
          return null
        const isProfit = key === 'totalProfit'

        return (
          <Card
            key={key}
            className={cn(
              'shadow-sm border ring-1 ring-border/50 transition-shadow hover:shadow-md',
              borderClassName,
            )}
          >
            <CardContent className="flex items-start gap-3 p-4">
              <div
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-xl',
                  iconClassName,
                )}
              >
                <Icon className="size-4" />
              </div>
              <div className="min-w-0 flex-1 space-y-1 text-right">
                <p className="text-xs font-medium text-muted-foreground">{title}</p>
                <p
                  className={cn(
                    'text-xl font-bold leading-tight',
                    isProfit && value < 0 && 'text-destructive',
                  )}
                >
                  {formatRial(value)}
                  {' '}
                  <span className="text-xs font-normal text-muted-foreground">تومان</span>
                </p>
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
