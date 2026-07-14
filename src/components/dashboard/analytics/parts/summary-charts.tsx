import type { ChartConfig } from '@/components/ui/chart'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { AnalyticsEmptyState, AnalyticsPanel } from './shared'
import { formatChartDateKey, formatRial, getInvoiceTypeLabel } from './utils'

interface AnalyticsSummaryChartsProps {
  summaryLoading: boolean
  byDay: { date: string, total: number, count: number, cost?: number, profit?: number }[]
  byType: { type: string, total: number, cost?: number, profit?: number }[]
}

const CHART_HEIGHT = 'h-[300px]'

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
  cost: {
    label: 'هزینه',
    color: 'var(--chart-5)',
  },
  profit: {
    label: 'سود',
    color: 'var(--chart-2)',
  },
  sell: { label: 'فروش', color: 'var(--chart-1)' },
  service: { label: 'خدمات', color: 'var(--chart-2)' },
  repair: { label: 'تعمیر', color: 'var(--chart-3)' },
  buy: { label: 'خرید', color: 'var(--chart-4)' },
} satisfies ChartConfig

const dayCostProfitChartConfig = {
  cost: { label: 'هزینه (مبلغ تمام‌شده)', color: 'var(--chart-5)' },
  profit: { label: 'سود', color: 'var(--chart-2)' },
} satisfies ChartConfig

function getTypeBarColor(type: string) {
  const key = type as keyof typeof typeChartConfig
  if (key in typeChartConfig && key !== 'total' && key !== 'cost' && key !== 'profit')
    return `var(--color-${key})`
  return 'var(--color-total)'
}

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
  const hasCostProfitByDay = byDay.some(d => (d.cost ?? 0) > 0 || (d.profit ?? 0) !== 0)
  const hasCostByType = typeChartData.some(t => (t.cost ?? 0) > 0)
  const hasProfitByType = typeChartData.some(t => (t.profit ?? 0) !== 0)

  return (
    <div className="space-y-4">
      <AnalyticsPanel
        title="روند مبلغ فاکتورها در زمان"
        description="مجموع مبلغ فاکتورها به تفکیک تاریخ"
      >
        {summaryLoading
          ? (
              <AnalyticsEmptyState message="در حال بارگذاری..." className={CHART_HEIGHT} />
            )
          : emptyDay
            ? (
                <AnalyticsEmptyState message="داده‌ای برای این بازه وجود ندارد." className={CHART_HEIGHT} />
              )
            : (
                <ChartContainer config={dayAmountChartConfig} className={`${CHART_HEIGHT} w-full`}>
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
                          formatter={(value, name) => `${name || 'مبلغ'}: ${formatRial(Number(value))} تومان`}
                          labelFormatter={label => `تاریخ: ${label}`}
                        />
                      )}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="مبلغ"
                      stroke="var(--color-total)"
                      fill="var(--color-total)"
                      fillOpacity={0.3}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ChartContainer>
              )}
      </AnalyticsPanel>

      <AnalyticsPanel
        title="تعداد فاکتورها در زمان"
        description="تعداد فاکتورهای ثبت‌شده به تفکیک تاریخ"
      >
        {summaryLoading
          ? (
              <AnalyticsEmptyState message="در حال بارگذاری..." className={CHART_HEIGHT} />
            )
          : emptyDay
            ? (
                <AnalyticsEmptyState message="داده‌ای برای این بازه وجود ندارد." className={CHART_HEIGHT} />
              )
            : (
                <ChartContainer config={dayCountChartConfig} className={`${CHART_HEIGHT} w-full`}>
                  <AreaChart data={dayChartData} margin={{ left: 8, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} width={36} />
                    <ChartTooltip
                      content={(
                        <ChartTooltipContent
                          formatter={(value, name) => `${name || 'تعداد فاکتور'}: ${value} فاکتور`}
                          labelFormatter={label => `تاریخ: ${label}`}
                        />
                      )}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      name="تعداد فاکتور"
                      stroke="var(--color-count)"
                      fill="var(--color-count)"
                      fillOpacity={0.3}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ChartContainer>
              )}
      </AnalyticsPanel>

      {hasCostProfitByDay && (
        <AnalyticsPanel
          title="روند هزینه و سود در زمان"
          description="مجموع مبلغ تمام‌شده و سود تخمینی به تفکیک تاریخ (فقط فاکتورهای دارای مبلغ تمام‌شده)"
        >
          {summaryLoading
            ? (
                <AnalyticsEmptyState message="در حال بارگذاری..." className={CHART_HEIGHT} />
              )
            : (
                <ChartContainer config={dayCostProfitChartConfig} className={`${CHART_HEIGHT} w-full`}>
                  <BarChart data={dayChartData} margin={{ left: 8, right: 8 }}>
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
                          formatter={(value, name) => `${name || 'مبلغ'}: ${formatRial(Number(value))} تومان`}
                          labelFormatter={label => `تاریخ: ${label}`}
                        />
                      )}
                    />
                    <Bar dataKey="cost" fill="var(--color-cost)" name="هزینه (مبلغ تمام‌شده)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="profit" fill="var(--color-profit)" name="سود" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              )}
        </AnalyticsPanel>
      )}

      <AnalyticsPanel
        title="مبلغ فاکتورها بر اساس نوع"
        description="مجموع مبلغ هر نوع فاکتور در بازه انتخابی (هزینه و سود در صورت ثبت مبلغ تمام‌شده)"
      >
        {summaryLoading
          ? (
              <AnalyticsEmptyState message="در حال بارگذاری..." className={CHART_HEIGHT} />
            )
          : emptyType
            ? (
                <AnalyticsEmptyState message="داده‌ای برای این بازه وجود ندارد." className={CHART_HEIGHT} />
              )
            : (
                <ChartContainer config={typeChartConfig} className={`${CHART_HEIGHT} w-full`}>
                  <BarChart data={typeChartData} margin={{ left: 8, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={v => formatRial(v)} tick={{ fontSize: 11 }} width={72} />
                    <ChartTooltip
                      content={(
                        <ChartTooltipContent
                          formatter={(value, name) => `${name || 'مبلغ'}: ${formatRial(Number(value))} تومان`}
                          labelFormatter={label => `نوع: ${label}`}
                        />
                      )}
                    />
                    <Bar dataKey="total" name="مبلغ" radius={[4, 4, 0, 0]}>
                      {typeChartData.map(entry => (
                        <Cell key={entry.type} fill={getTypeBarColor(entry.type)} />
                      ))}
                    </Bar>
                    {hasCostByType && (
                      <Bar dataKey="cost" fill="var(--color-cost)" name="هزینه" radius={[4, 4, 0, 0]} />
                    )}
                    {hasProfitByType && (
                      <Bar dataKey="profit" fill="var(--color-profit)" name="سود" radius={[4, 4, 0, 0]} />
                    )}
                  </BarChart>
                </ChartContainer>
              )}
      </AnalyticsPanel>
    </div>
  )
}
