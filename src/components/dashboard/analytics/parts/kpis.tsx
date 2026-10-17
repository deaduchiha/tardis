import type { InvoiceAnalyticsResult } from '@/lib/invoice-analytics';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeDollarSign,
  ChartNoAxesCombined,
  Clock3,
  Wallet,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { percentageChange } from '@/lib/analytics-periods';
import { cn } from '@/lib/utils';
import { formatRial } from './utils';

type Summary = InvoiceAnalyticsResult['summary'];

export function AnalyticsKpiCards({
  summary,
  previous,
  loading,
}: {
  summary?: Summary;
  previous?: Summary;
  loading: boolean;
}) {
  const eligible = (summary?.profitInvoiceCount ?? 0) + (summary?.unknownCostInvoiceCount ?? 0);
  const coverage = eligible ? Math.round((summary!.profitInvoiceCount / eligible) * 100) : null;
  const margin = summary?.knownCostRevenue
    ? (summary.totalProfit / summary.knownCostRevenue) * 100
    : null;
  const metrics = [
    {
      label: 'فروش و خدمات',
      value: summary?.totalRevenue,
      previous: previous?.totalRevenue,
      icon: ChartNoAxesCombined,
      tone: 'bg-primary/10 text-primary',
      detail: 'مبلغ فاکتورهای درآمدی، پس از تخفیف',
      secondary: eligible
        ? `${formatRial(eligible)} فاکتور · میانگین ${formatRial(Math.round(summary!.totalRevenue / eligible))} تومان`
        : 'بدون فاکتور درآمدی در این بازه',
    },
    {
      label: 'سود ناخالص ثبت‌شده',
      value: summary?.totalProfit,
      previous: previous?.totalProfit,
      icon: BadgeDollarSign,
      tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      detail: 'فقط فاکتورهای دارای هزینه ثبت‌شده',
      secondary:
        margin == null
          ? 'حاشیه سود قابل محاسبه نیست'
          : `حاشیه سود ${formatRial(Math.round(margin * 10) / 10)}٪ · پوشش هزینه ${formatRial(coverage!)}٪`,
    },
    {
      label: 'خالص جریان وجه',
      value: summary ? summary.totalIncome - summary.totalExpense : undefined,
      previous: previous ? previous.totalIncome - previous.totalExpense : undefined,
      icon: Wallet,
      tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
      detail: 'دریافت وجه منهای پرداخت وجه',
      secondary: summary
        ? `دریافت ${formatRial(summary.totalIncome)} · پرداخت ${formatRial(summary.totalExpense)}`
        : 'فقط فاکتورهای پرداخت‌شده',
    },
    {
      label: 'مانده دریافتنی',
      value: summary?.totalReceivable,
      previous: previous?.totalReceivable,
      icon: Clock3,
      tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
      detail: 'مانده فاکتورهای درآمدی همین بازه',
      secondary: summary
        ? `مانده پرداختنی: ${formatRial(summary.totalPayable)} تومان`
        : 'مانده پرداختنی در جزئیات مالی',
    },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy={loading}>
      {metrics.map((metric) => {
        const delta =
          metric.value != null && metric.previous != null
            ? percentageChange(metric.value, metric.previous)
            : null;
        const Icon = metric.icon;
        return (
          <Card key={metric.label} className="gap-0 py-0">
            <CardContent className="flex h-full flex-col px-5 pt-5 pb-0">
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-muted-foreground">{metric.label}</p>
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    metric.tone,
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
              </div>
              {loading ? (
                <Skeleton className="mb-2 h-9 w-3/4" />
              ) : (
                <p
                  className={cn(
                    'flex flex-wrap items-baseline gap-x-2 text-[clamp(1.2rem,1.8vw,1.875rem)] font-semibold tracking-tight',
                    metric.value != null && metric.value < 0 && 'text-destructive',
                  )}
                >
                  <span>{metric.value == null ? '—' : formatRial(metric.value)}</span>
                  <span className="text-xs font-normal text-muted-foreground">تومان</span>
                </p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{metric.detail}</p>
              <div className="mt-3 mb-4 min-h-6 text-xs">
                {loading ? (
                  <Skeleton className="h-4 w-1/2" />
                ) : metric.previous != null ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-muted-foreground">
                    {delta != null &&
                      (delta >= 0 ? (
                        <ArrowUpRight className="size-3.5" />
                      ) : (
                        <ArrowDownLeft className="size-3.5" />
                      ))}
                    {delta == null
                      ? 'بازه قبل بدون مقدار پایه'
                      : `${delta > 0 ? '+' : ''}${formatRial(Math.round(delta * 10) / 10)}٪ نسبت به بازه قبل`}
                  </span>
                ) : (
                  <span className="text-muted-foreground">بازه انتخابی</span>
                )}
              </div>
              <div className="-mx-5 mt-auto border-t bg-muted/20 px-5 py-3 text-xs leading-relaxed text-muted-foreground">
                {loading ? <Skeleton className="h-4 w-full" /> : metric.secondary}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
