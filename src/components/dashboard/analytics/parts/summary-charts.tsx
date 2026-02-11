import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatChartDateKey, formatRial, getInvoiceTypeLabel } from './utils'

interface AnalyticsSummaryChartsProps {
  summaryLoading: boolean
  byDay: { date: string, total: number, count: number }[]
  byType: { type: string, total: number }[]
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

  return (
    <div className="space-y-4">
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>روند مبلغ فاکتورها در زمان</CardTitle>
        </CardHeader>
        <CardContent className="h-64">
          {summaryLoading
            ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
              )
            : byDay.length === 0
              ? (
                  <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                )
              : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dayChartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis tickFormatter={v => formatRial(v as number)} />
                      <Tooltip
                        formatter={value => `${formatRial(value as number)} تومان`}
                        labelFormatter={label => `تاریخ: ${label as string}`}
                      />
                      <Line type="monotone" dataKey="total" stroke="#2563eb" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>تعداد فاکتورها در زمان</CardTitle>
        </CardHeader>
        <CardContent className="h-64">
          {summaryLoading
            ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
              )
            : byDay.length === 0
              ? (
                  <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                )
              : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dayChartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis />
                      <Tooltip
                        formatter={value => `${value as number} فاکتور`}
                        labelFormatter={label => `تاریخ: ${label as string}`}
                      />
                      <Line type="monotone" dataKey="count" stroke="#16a34a" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>مبلغ فاکتورها بر اساس نوع</CardTitle>
        </CardHeader>
        <CardContent className="h-64">
          {summaryLoading
            ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
              )
            : byType.length === 0
              ? (
                  <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                )
              : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={typeChartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="label" />
                      <YAxis tickFormatter={v => formatRial(v as number)} />
                      <Tooltip
                        formatter={value => `${formatRial(value as number)} تومان`}
                        labelFormatter={label => `نوع: ${label as string}`}
                      />
                      <Bar dataKey="total" fill="#0f766e" />
                    </BarChart>
                  </ResponsiveContainer>
                )}
        </CardContent>
      </Card>
    </div>
  )
}
