import type { ChartConfig } from '@/components/ui/chart'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { formatChartDateKey, formatRial, getInvoiceTypeLabel } from './utils'

interface AnalyticsSummaryChartsProps {
  summaryLoading: boolean
  byDay: { date: string, total: number, count: number }[]
  byType: { type: string, total: number }[]
}

const dayAmountChartConfig = {
  total: {
    label: 'مبلغ',
    color: 'var(--chart-1)',
  },
} satisfies ChartConfig

const dayCountChartConfig = {
  count: {
    label: 'تعداد فاکتور',
    color: 'var(--chart-2)',
  },
} satisfies ChartConfig

const typeChartConfig = {
  total: {
    label: 'مبلغ',
    color: 'var(--chart-3)',
  },
  sell: { label: 'فروش', color: 'var(--chart-1)' },
  service: { label: 'خدمات', color: 'var(--chart-2)' },
  repair: { label: 'تعمیر', color: 'var(--chart-3)' },
  buy: { label: 'خرید', color: 'var(--chart-4)' },
} satisfies ChartConfig

export function AnalyticsSummaryCharts(props: AnalyticsSummaryChartsProps) {
  const { summaryLoading, byDay, byType } = props

  const dayChartData = byDay.map(d => ({
    ...d,
    label: formatChartDateKey(d.date),
  }))

  const typeChartData = byType.map(t => ({
    ...t,
    label: getInvoiceTypeLabel(t.type),
  }))

  const emptyDay = dayChartData.length === 0
  const emptyType = typeChartData.length === 0

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="shadow-sm col-span-2">
        <CardHeader>
          <CardTitle className="text-base">روند مبلغ فاکتورها در زمان</CardTitle>
          <p className="text-xs text-muted-foreground">مجموع مبلغ فاکتورها به تفکیک تاریخ</p>
        </CardHeader>
        <CardContent>
          {summaryLoading
            ? (
                <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed bg-muted/20">
                  <p className="text-sm text-muted-foreground">در حال بارگذاری...</p>
                </div>
              )
            : emptyDay
              ? (
                  <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed bg-muted/20">
                    <p className="text-sm text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                  </div>
                )
              : (
                  <ChartContainer config={dayAmountChartConfig} className="h-[280px] w-full">
                    <AreaChart data={dayChartData} margin={{ left: 8, right: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis
                        tickFormatter={v => formatRial(v as number)}
                        tick={{ fontSize: 11 }}
                        width={72}
                      />
                      <ChartTooltip
                        content={(
                          <ChartTooltipContent
                            formatter={value => `${formatRial(Number(value))} تومان`}
                            labelFormatter={label => `تاریخ: ${label}`}
                          />
                        )}
                      />
                      <Area
                        type="monotone"
                        dataKey="total"
                        stroke="var(--color-total)"
                        fill="var(--color-total)"
                        fillOpacity={0.3}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ChartContainer>
                )}
        </CardContent>
      </Card>

      <Card className="shadow-sm col-span-2">
        <CardHeader>
          <CardTitle className="text-base">تعداد فاکتورها در زمان</CardTitle>
          <p className="text-xs text-muted-foreground">تعداد فاکتورهای ثبت‌شده به تفکیک تاریخ</p>
        </CardHeader>
        <CardContent>
          {summaryLoading
            ? (
                <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed bg-muted/20">
                  <p className="text-sm text-muted-foreground">در حال بارگذاری...</p>
                </div>
              )
            : emptyDay
              ? (
                  <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed bg-muted/20">
                    <p className="text-sm text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                  </div>
                )
              : (
                  <ChartContainer config={dayCountChartConfig} className="h-[280px] w-full">
                    <AreaChart data={dayChartData} margin={{ left: 8, right: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} width={36} />
                      <ChartTooltip
                        content={(
                          <ChartTooltipContent
                            formatter={value => `${value} فاکتور`}
                            labelFormatter={label => `تاریخ: ${label}`}
                          />
                        )}
                      />
                      <Area
                        type="monotone"
                        dataKey="count"
                        stroke="var(--color-count)"
                        fill="var(--color-count)"
                        fillOpacity={0.3}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ChartContainer>
                )}
        </CardContent>
      </Card>

      <Card className="shadow-sm lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">مبلغ فاکتورها بر اساس نوع</CardTitle>
          <p className="text-xs text-muted-foreground">مجموع مبلغ هر نوع فاکتور در بازه انتخابی</p>
        </CardHeader>
        <CardContent>
          {summaryLoading
            ? (
                <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed bg-muted/20">
                  <p className="text-sm text-muted-foreground">در حال بارگذاری...</p>
                </div>
              )
            : emptyType
              ? (
                  <div className="flex h-[280px] items-center justify-center rounded-lg border border-dashed bg-muted/20">
                    <p className="text-sm text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                  </div>
                )
              : (
                  <ChartContainer config={typeChartConfig} className="h-[280px] w-full">
                    <BarChart data={typeChartData} margin={{ left: 8, right: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={v => formatRial(v)} tick={{ fontSize: 11 }} width={72} />
                      <ChartTooltip
                        content={(
                          <ChartTooltipContent
                            formatter={value => `${formatRial(Number(value))} تومان`}
                            labelFormatter={label => `نوع: ${label}`}
                          />
                        )}
                      />
                      <Bar dataKey="total" fill="var(--color-total)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                )}
        </CardContent>
      </Card>
    </div>
  )
}
