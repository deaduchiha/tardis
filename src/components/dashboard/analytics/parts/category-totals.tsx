import type { ChartConfig } from '@/components/ui/chart'
import { Bar, BarChart, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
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
}

const CATEGORY_KEYS = ['secondHand', 'new', 'accessory'] as const

const categoryChartConfig = {
  value: { label: 'ارزش موجودی', color: 'var(--chart-1)' },
  secondHand: { label: 'دست دوم', color: 'var(--chart-1)' },
  new: { label: 'نو', color: 'var(--chart-2)' },
  accessory: { label: 'لوازم جانبی', color: 'var(--chart-3)' },
} satisfies ChartConfig

export function AnalyticsCategoryTotals({ loading, byCategory }: AnalyticsCategoryTotalsProps) {
  const data = byCategory ?? { secondHand: 0, new: 0, accessory: 0, total: 0 }
  const chartData = CATEGORY_KEYS.map(cat => ({
    name: getProductCategoryLabel(cat),
    value: data[cat],
    key: cat,
  }))
  const hasAnyValue = chartData.some(d => d.value > 0)

  if (loading) {
    return (
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">ارزش موجودی به تفکیک دسته محصول</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed bg-muted/20">
            <p className="text-sm text-muted-foreground">در حال بارگذاری...</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">ارزش موجودی به تفکیک دسته محصول</CardTitle>
        <p className="text-xs text-muted-foreground">
          مجموع ارزش فعلی موجودی انبار (قیمت × تعداد یا جمع واحدهای در انبار)
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {CATEGORY_KEYS.map(cat => (
            <div
              key={cat}
              className="rounded-lg border bg-muted/30 p-3 text-right"
            >
              <p className="text-xs font-medium text-muted-foreground">
                {getProductCategoryLabel(cat)}
              </p>
              <p className="mt-1 text-lg font-bold">
                {formatRial(data[cat])}
                {' '}
                <span className="text-[10px] text-muted-foreground">تومان</span>
              </p>
            </div>
          ))}
        </div>
        {hasAnyValue
          ? (
              <ChartContainer config={categoryChartConfig} className="h-[200px] w-full">
                <BarChart data={chartData} margin={{ left: 8, right: 8 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={v => formatRial(v)} tick={{ fontSize: 11 }} width={72} />
                  <ChartTooltip
                    content={(
                      <ChartTooltipContent
                        formatter={(value, name) => `${name || 'ارزش موجودی'}: ${formatRial(Number(value))} تومان`}
                        labelFormatter={label => `دسته: ${label}`}
                      />
                    )}
                  />
                  <Bar dataKey="value" fill="var(--color-value)" name="ارزش موجودی" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )
          : null}
        <div className="border-t pt-3 text-right">
          <p className="text-xs text-muted-foreground">جمع کل</p>
          <p className="text-xl font-bold">
            {formatRial(data.total)}
            {' '}
            <span className="text-[10px] text-muted-foreground">تومان</span>
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
