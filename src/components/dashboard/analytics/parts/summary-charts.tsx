import type { ReactNode } from 'react';
import type { ChartConfig } from '@/components/ui/chart';
import type { InvoiceAnalyticsResult } from '@/lib/invoice-analytics';
import { useId, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/button';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { buildTrend } from '@/lib/analytics-periods';
import { AnalyticsEmptyState, AnalyticsPanel } from './shared';
import { formatChartDateKey, formatRial, getInvoiceTypeLabel } from './utils';

const config = {
  revenue: { label: 'فروش و خدمات', color: 'var(--chart-1)' },
  profit: { label: 'سود ثبت‌شده', color: 'var(--chart-2)' },
  count: { label: 'تعداد فاکتور', color: 'var(--chart-3)' },
  previous: { label: 'بازه قبل', color: 'var(--muted-foreground)' },
  income: { label: 'دریافت وجه', color: 'var(--chart-2)' },
  expense: { label: 'پرداخت وجه', color: 'var(--chart-4)' },
  total: { label: 'مبلغ فاکتور', color: 'var(--chart-1)' },
} satisfies ChartConfig;

function compact(value: number) {
  return new Intl.NumberFormat('fa-IR', { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

export function AnalyticsSummaryCharts({
  summaryLoading,
  byDay,
  byType,
  previousDays,
  from,
  to,
  previousFrom,
  previousTo,
  view = 'all',
  sidePanel,
}: {
  view?: 'all' | 'trend' | 'cash' | 'types';
  sidePanel?: ReactNode;
  summaryLoading: boolean;
  byDay: InvoiceAnalyticsResult['byDay'];
  byType: InvoiceAnalyticsResult['byType'];
  previousDays?: InvoiceAnalyticsResult['byDay'];
  from: string;
  to: string;
  previousFrom?: string;
  previousTo?: string;
}) {
  const [metric, setMetric] = useState<'revenue' | 'profit' | 'count'>('revenue');
  const gradientId = `analytics-${useId().replaceAll(':', '')}`;
  const trend = useMemo(() => buildTrend(byDay, from, to), [byDay, from, to]);
  const previous = useMemo(
    () =>
      previousDays
        ? buildTrend(previousDays, previousFrom ?? '', previousTo ?? '', trend.bucketDays).data
        : [],
    [previousDays, previousFrom, previousTo, trend.bucketDays],
  );
  const data = trend.data.map((row, index) => ({
    ...row,
    label: formatChartDateKey(row.date),
    previous: previousDays ? (previous[index]?.[metric] ?? 0) : undefined,
    previousDate: previous[index]?.date,
  }));
  const types = byType.map((row) => ({ ...row, label: getInvoiceTypeLabel(row.type) }));
  const loading = <Skeleton className="h-[280px] w-full" />;
  const empty = (
    <AnalyticsEmptyState message="داده‌ای برای این بازه وجود ندارد." className="h-[280px]" />
  );
  const moneyTooltip = (
    <ChartTooltipContent
      formatter={(value, name) => (
        <div className="flex w-full justify-between gap-4" dir="rtl">
          <span>{name}</span>
          <strong>{formatRial(Number(value))} تومان</strong>
        </div>
      )}
    />
  );
  const axes = (
    <>
      <CartesianGrid vertical={false} />
      <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={32} tickMargin={10} />
      <YAxis tickFormatter={compact} tickLine={false} axisLine={false} width={65} />
    </>
  );
  return (
    <div
      className={
        view === 'trend'
          ? 'grid items-start gap-5 xl:grid-cols-3'
          : view === 'all'
            ? 'grid gap-5 lg:grid-cols-2'
            : ''
      }
    >
      {(view === 'all' || view === 'trend') && (
        <AnalyticsPanel
          title="روند عملکرد"
          description={`${metric === 'count' ? 'تعداد فاکتور' : 'مبالغ به تومان'} · ${trend.bucketDays === 1 ? 'روزانه' : `بازه‌های ${formatRial(trend.bucketDays)} روزه`} · مقایسه بر اساس موقعیت زمانی در دو بازه`}
          className={view === 'trend' ? 'xl:col-span-2' : 'lg:col-span-2'}
        >
          <div className="mb-5 flex flex-wrap gap-2" aria-label="معیار نمودار">
            {(['revenue', 'profit', 'count'] as const).map((key) => (
              <Button
                key={key}
                size="sm"
                variant={metric === key ? 'default' : 'outline'}
                aria-pressed={metric === key}
                onClick={() => setMetric(key)}
              >
                {config[key].label}
              </Button>
            ))}
          </div>
          {summaryLoading ? (
            loading
          ) : byDay.length === 0 && !previousDays?.length ? (
            empty
          ) : (
            <ChartContainer
              config={config}
              className="h-[300px] w-full"
              dir="ltr"
              aria-label={`روند ${config[metric].label}`}
            >
              <ComposedChart
                accessibilityLayer
                data={data}
                margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={`var(--color-${metric})`} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={`var(--color-${metric})`} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  minTickGap={32}
                  tickMargin={10}
                />
                <YAxis
                  tickFormatter={compact}
                  allowDecimals={metric !== 'count'}
                  tickLine={false}
                  axisLine={false}
                  width={65}
                />
                <ReferenceLine y={0} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, payload) => (
                        <span dir="rtl">
                          {payload[0]?.payload.label}
                          {payload[0]?.payload.previousDate &&
                            ` · بازه قبل: ${formatChartDateKey(payload[0].payload.previousDate)}`}
                        </span>
                      )}
                      formatter={(value, name) => (
                        <div className="flex w-full justify-between gap-4" dir="rtl">
                          <span>{name}</span>
                          <strong>
                            {formatRial(Number(value))} {metric === 'count' ? 'فاکتور' : 'تومان'}
                          </strong>
                        </div>
                      )}
                    />
                  }
                />
                {metric === 'count' ? (
                  <Bar
                    dataKey={metric}
                    name={config[metric].label}
                    fill={`var(--color-${metric})`}
                    radius={4}
                  />
                ) : (
                  <Area
                    type="linear"
                    dataKey={metric}
                    name={config[metric].label}
                    stroke={`var(--color-${metric})`}
                    fill={`url(#${gradientId})`}
                    strokeWidth={2}
                  />
                )}
                {previousDays && (
                  <Line
                    type="linear"
                    dataKey="previous"
                    name="بازه قبل"
                    stroke="var(--color-previous)"
                    strokeDasharray="5 5"
                    dot={false}
                    strokeWidth={2}
                  />
                )}
                <ChartLegend content={<ChartLegendContent />} />
              </ComposedChart>
            </ChartContainer>
          )}
        </AnalyticsPanel>
      )}
      {view === 'trend' && sidePanel}
      {(view === 'all' || view === 'cash') && (
        <AnalyticsPanel
          title="دریافت و پرداخت وجه"
          description="بر اساس تاریخ فاکتور، نه تاریخ تراکنش بانکی · فقط فاکتورهای پرداخت‌شده"
        >
          {summaryLoading ? (
            loading
          ) : byDay.length === 0 ? (
            empty
          ) : (
            <ChartContainer config={config} className="h-[280px] w-full" dir="ltr">
              <BarChart accessibilityLayer data={data}>
                {axes}
                <ChartTooltip content={moneyTooltip} />
                <Bar dataKey="income" name="دریافت وجه" fill="var(--color-income)" radius={4} />
                <Bar dataKey="expense" name="پرداخت وجه" fill="var(--color-expense)" radius={4} />
                <ChartLegend content={<ChartLegendContent />} />
              </BarChart>
            </ChartContainer>
          )}
        </AnalyticsPanel>
      )}
      {(view === 'all' || view === 'types') && (
        <AnalyticsPanel
          title="مبلغ فاکتورها بر اساس نوع"
          description="خرید و تعمیر مصرفی، درآمد فروش محسوب نمی‌شوند"
        >
          {summaryLoading ? (
            loading
          ) : types.length === 0 ? (
            empty
          ) : (
            <ChartContainer config={config} className="h-[280px] w-full" dir="ltr">
              <BarChart
                accessibilityLayer
                data={types}
                layout="vertical"
                margin={{ left: 20, right: 16 }}
              >
                <CartesianGrid horizontal={false} />
                <XAxis type="number" tickFormatter={compact} tickLine={false} axisLine={false} />
                <YAxis
                  dataKey="label"
                  type="category"
                  tickLine={false}
                  axisLine={false}
                  width={65}
                />
                <ChartTooltip content={moneyTooltip} />
                <Bar dataKey="total" name="مبلغ فاکتور" fill="var(--color-total)" radius={4} />
              </BarChart>
            </ChartContainer>
          )}
        </AnalyticsPanel>
      )}
    </div>
  );
}
