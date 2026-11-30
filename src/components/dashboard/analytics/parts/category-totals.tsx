import type { ChartConfig } from '@/components/ui/chart';
import { Bar, BarChart, Cell, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { AnalyticsEmptyState, AnalyticsPanel } from './shared';
import { formatRial, getProductCategoryLabel } from './utils';

export interface CategoryTotalsData {
  secondHand: number;
  new: number;
  accessory: number;
  total: number;
  totalCost?: number;
}

interface AnalyticsCategoryTotalsProps {
  loading?: boolean;
  byCategory: CategoryTotalsData | null;
  activeCategory?: 'secondHand' | 'new' | 'accessory' | 'other' | null;
}

const keys = ['secondHand', 'new', 'accessory'] as const;
const config = {
  value: { label: 'ارزش فروش موجودی', color: 'var(--chart-1)' },
  secondHand: { label: 'دست دوم', color: 'var(--chart-1)' },
  new: { label: 'نو', color: 'var(--chart-2)' },
  accessory: { label: 'لوازم جانبی', color: 'var(--chart-3)' },
} satisfies ChartConfig;

export function AnalyticsCategoryTotals({
  loading,
  byCategory,
  activeCategory = null,
}: AnalyticsCategoryTotalsProps) {
  const visible =
    activeCategory && activeCategory !== 'other'
      ? keys.filter((key) => key === activeCategory)
      : keys;
  const data = byCategory ?? { secondHand: 0, new: 0, accessory: 0, total: 0 };
  const chartData = visible
    .map((key) => ({ key, label: getProductCategoryLabel(key), value: data[key] }))
    .sort((a, b) => b.value - a.value);
  const hasValue = chartData.some((row) => row.value > 0);
  const potentialProfit = data.totalCost != null ? data.total - data.totalCost : null;

  return (
    <AnalyticsPanel
      title="ارزش موجودی فعلی انبار"
      description="مقایسه ارزش فروش موجودی فعلی با بهای خرید (تمام‌شده)؛ مستقل از بازه فاکتورها"
      className="h-full"
    >
      {loading ? (
        <Skeleton className="h-[400px]" />
      ) : activeCategory === 'other' ? (
        <AnalyticsEmptyState
          message="برای محصولات متفرقه موجودی انبار تعریف نشده است."
          className="h-60"
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 rounded-lg bg-muted/30 p-4 sm:grid-cols-3">
            <div>
              <p className="mb-1 text-xs text-muted-foreground">
                {activeCategory
                  ? `ارزش فروش دسته ${getProductCategoryLabel(activeCategory)}`
                  : 'ارزش فروش کل موجودی'}
              </p>
              <p className="flex flex-wrap items-baseline gap-1.5 text-2xl font-semibold">
                {formatRial(data.total)}
                <span className="text-xs font-normal text-muted-foreground">تومان</span>
              </p>
            </div>
            {data.totalCost != null && (
              <>
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">بهای خرید (تمام‌شده)</p>
                  <p className="flex flex-wrap items-baseline gap-1.5 text-xl font-semibold">
                    {formatRial(data.totalCost)}
                    <span className="text-xs font-normal text-muted-foreground">تومان</span>
                  </p>
                </div>
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">سود بالقوه فروش</p>
                  <p
                    className={cn(
                      'flex flex-wrap items-baseline gap-1.5 text-xl font-semibold',
                      potentialProfit != null && potentialProfit < 0
                        ? 'text-destructive'
                        : 'text-emerald-600 dark:text-emerald-400',
                    )}
                  >
                    {potentialProfit != null ? formatRial(potentialProfit) : '—'}
                    <span className="text-xs font-normal text-muted-foreground">تومان</span>
                  </p>
                </div>
              </>
            )}
          </div>
          {hasValue ? (
            <ChartContainer
              config={config}
              className="h-[230px] w-full"
              dir="ltr"
              aria-label="ارزش فروش موجودی به تفکیک دسته"
            >
              <BarChart
                accessibilityLayer
                data={chartData}
                layout="vertical"
                margin={{ left: 10, right: 20 }}
                barSize={28}
              >
                <XAxis
                  type="number"
                  tickFormatter={(value) =>
                    new Intl.NumberFormat('fa-IR', {
                      notation: 'compact',
                      maximumFractionDigits: 1,
                    }).format(value)
                  }
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  width={85}
                />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      formatter={(value) => (
                        <span dir="rtl" className="font-medium">
                          {formatRial(Number(value))} تومان
                        </span>
                      )}
                    />
                  }
                />
                <Bar dataKey="value" name="ارزش فروش موجودی" radius={4}>
                  {chartData.map((row) => (
                    <Cell key={row.key} fill={`var(--color-${row.key})`} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          ) : (
            <AnalyticsEmptyState message="موجودی ثبت‌شده‌ای وجود ندارد." className="h-40" />
          )}
          <div className="divide-y border-t">
            {chartData.map((row) => (
              <div
                key={row.key}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <span className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: config[row.key].color }}
                  />
                  {row.label}
                </span>
                <div className="flex items-baseline gap-4">
                  <span className="font-semibold">
                    {formatRial(row.value)}{' '}
                    <span className="text-xs font-normal text-muted-foreground">تومان</span>
                  </span>
                  <span className="min-w-10 text-end text-xs text-muted-foreground">
                    {data.total > 0
                      ? `${formatRial(Math.round((row.value / data.total) * 100))}٪`
                      : '—'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </AnalyticsPanel>
  );
}
