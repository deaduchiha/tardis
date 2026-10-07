import type { RemixiconComponentType } from '@remixicon/react'
import type { ChartConfig } from '@/components/ui/chart'
import { RiBox3Line, RiRecycleLine, RiSparklingLine } from '@remixicon/react'
import { Bar, BarChart, Cell, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { cn } from '@/lib/utils'
import { AnalyticsEmptyState, AnalyticsPanel } from './shared'
import { formatRial, getProductCategoryLabel } from './utils'

export interface CategoryTotalsData {
  secondHand: number
  new: number
  accessory: number
  total: number
}

interface AnalyticsCategoryTotalsProps {
  loading?: boolean
  byCategory: CategoryTotalsData | null
  /** When set, only this inventory category is emphasized / shown as active filter. */
  activeCategory?: 'secondHand' | 'new' | 'accessory' | 'other' | null
}

const CATEGORY_KEYS = ['secondHand', 'new', 'accessory'] as const

const categoryMeta: Record<
  typeof CATEGORY_KEYS[number],
  { icon: RemixiconComponentType, iconClassName: string }
> = {
  secondHand: {
    icon: RiRecycleLine,
    iconClassName: 'bg-chart-1/10 text-chart-1',
  },
  new: {
    icon: RiSparklingLine,
    iconClassName: 'bg-chart-2/10 text-chart-2',
  },
  accessory: {
    icon: RiBox3Line,
    iconClassName: 'bg-chart-3/10 text-chart-3',
  },
}

const categoryChartConfig = {
  value: { label: 'ارزش موجودی', color: 'var(--chart-1)' },
  secondHand: { label: 'دست دوم', color: 'var(--chart-1)' },
  new: { label: 'نو', color: 'var(--chart-2)' },
  accessory: { label: 'لوازم جانبی', color: 'var(--chart-3)' },
} satisfies ChartConfig

export function AnalyticsCategoryTotals({
  loading,
  byCategory,
  activeCategory = null,
}: AnalyticsCategoryTotalsProps) {
  const data = byCategory ?? { secondHand: 0, new: 0, accessory: 0, total: 0 }
  const visibleKeys = activeCategory && activeCategory !== 'other'
    ? CATEGORY_KEYS.filter(cat => cat === activeCategory)
    : CATEGORY_KEYS
  const chartData = visibleKeys.map(cat => ({
    name: getProductCategoryLabel(cat),
    value: data[cat],
    key: cat,
  }))
  const hasAnyValue = chartData.some(d => d.value > 0)

  if (loading) {
    return (
      <AnalyticsPanel title="ارزش فروش موجودی فعلی">
        <AnalyticsEmptyState message="در حال بارگذاری..." className="h-[220px]" />
      </AnalyticsPanel>
    )
  }

  const description = activeCategory === 'other'
    ? 'محصولات متفرقه موجودی انبار ندارند.'
    : activeCategory
      ? `نمایش موجودی دسته «${getProductCategoryLabel(activeCategory)}»`
      : 'مستقل از تاریخ، مشتری و بانک؛ ارزش فروش موجودی فعلی، نه بهای خرید (قیمت فروش × تعداد یا جمع واحدهای در انبار)'

  return (
    <AnalyticsPanel
      title="ارزش فروش موجودی فعلی"
      description={description}
    >
      <div className="space-y-4">
        {activeCategory === 'other'
          ? (
              <AnalyticsEmptyState
                message="برای دسته متفرقه موجودی انبار تعریف نشده است."
                className="h-[120px]"
              />
            )
          : (
              <>
                <div className={cn('grid gap-3', visibleKeys.length === 1 ? 'sm:grid-cols-1 max-w-sm' : 'sm:grid-cols-3')}>
                  {visibleKeys.map((cat) => {
                    const { icon: Icon, iconClassName } = categoryMeta[cat]
                    return (
                      <div
                        key={cat}
                        className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3 text-right ring-1 ring-border/40"
                      >
                        <div
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-lg',
                            iconClassName,
                          )}
                        >
                          <Icon className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-muted-foreground">
                            {getProductCategoryLabel(cat)}
                          </p>
                          <p className="mt-1 text-lg font-bold leading-tight">
                            {formatRial(data[cat])}
                            {' '}
                            <span className="text-[10px] font-normal text-muted-foreground">تومان</span>
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {hasAnyValue
                  ? (
                      <ChartContainer config={categoryChartConfig} className="h-[200px] w-full" dir="ltr">
                        <BarChart accessibilityLayer data={chartData} margin={{ left: 8, right: 8 }}>
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                          <YAxis tickFormatter={v => new Intl.NumberFormat('fa-IR', { notation: 'compact', maximumFractionDigits: 1 }).format(v)} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={72} />
                          <ChartTooltip
                            content={(
                              <ChartTooltipContent
                                formatter={(value, name) => `${name || 'ارزش موجودی'}: ${formatRial(Number(value))} تومان`}
                                labelFormatter={label => `دسته: ${label}`}
                              />
                            )}
                          />
                          <Bar dataKey="value" name="ارزش موجودی" radius={[4, 4, 0, 0]}>
                            {chartData.map(entry => (
                              <Cell key={entry.key} fill={`var(--color-${entry.key})`} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ChartContainer>
                    )
                  : (
                      <AnalyticsEmptyState message="موجودی ثبت‌شده‌ای وجود ندارد." className="h-[120px]" />
                    )}

                <div className="border-t pt-3 text-right">
                  <p className="text-xs text-muted-foreground">جمع کل</p>
                  <p className="text-xl font-bold">
                    {formatRial(data.total)}
                    {' '}
                    <span className="text-[10px] text-muted-foreground">تومان</span>
                  </p>
                </div>
              </>
            )}
      </div>
    </AnalyticsPanel>
  )
}
