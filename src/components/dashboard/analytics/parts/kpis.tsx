import type { ReceivablesAnalyticsData } from './types';
import type { InvoiceAnalyticsResult } from '@/lib/invoice-analytics';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  BadgeDollarSign,
  ChartNoAxesCombined,
  Clock3,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { percentageChange } from '@/lib/analytics-periods';
import { cn } from '@/lib/utils';
import { MetricHelp } from './shared';
import { formatRial } from './utils';

type Summary = InvoiceAnalyticsResult['summary'];

export function AnalyticsKpiCards({
  summary,
  previous,
  loading,
  isShopWide,
  receivables,
  receivablesLoading,
  onViewReceivables,
}: {
  summary?: Summary;
  previous?: Summary;
  loading: boolean;
  isShopWide?: boolean;
  receivables?: ReceivablesAnalyticsData['totals'];
  receivablesLoading?: boolean;
  onViewReceivables?: () => void;
}) {
  const eligible = (summary?.profitInvoiceCount ?? 0) + (summary?.unknownCostInvoiceCount ?? 0);
  const margin = summary?.knownCostRevenue
    ? (summary.totalProfit / summary.knownCostRevenue) * 100
    : null;

  const periodDeltaBadge = (current?: number, prev?: number) => {
    if (prev == null || current == null) {
      return <span className="text-muted-foreground">بازه انتخابی</span>;
    }
    const delta = percentageChange(current, prev);
    return (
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
    );
  };

  const receivableValue = receivables ? receivables.totalReceivable : summary?.totalReceivable;
  const payableValue = receivables ? receivables.totalPayable : summary?.totalPayable;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy={loading}>
      {/* Card 1: Total Revenue */}
      <Card className="gap-0 py-0">
        <CardContent className="flex h-full flex-col px-5 pt-5 pb-0">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium text-muted-foreground">فروش و خدمات بازه</p>
              <MetricHelp title="فروش و خدمات بازه">
                <p>
                  جمع مبلغ نهایی تمام فاکتورهای فروش، خدمات و تعمیر درآمدی (پس از کسر تخفیف) در بازه
                  انتخابی. خریدها و تعمیرات مصرفی و فاکتورهای لغوشده محاسبه نمی‌شوند.
                </p>
              </MetricHelp>
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ChartNoAxesCombined className="size-4" aria-hidden="true" />
            </span>
          </div>
          {loading ? (
            <Skeleton className="mb-2 h-9 w-3/4" />
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-2 text-[clamp(1.2rem,1.8vw,1.875rem)] font-semibold tracking-tight">
              <span>{summary == null ? '—' : formatRial(summary.totalRevenue)}</span>
              <span className="text-xs font-normal text-muted-foreground">تومان</span>
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            جمع فروش، خدمات و تعمیر پس از تخفیف
          </p>
          <div className="mt-3 mb-4 min-h-6 text-xs">
            {loading ? (
              <Skeleton className="h-4 w-1/2" />
            ) : (
              periodDeltaBadge(summary?.totalRevenue, previous?.totalRevenue)
            )}
          </div>
          <div className="-mx-5 mt-auto border-t bg-muted/20 px-5 py-3 text-xs leading-relaxed text-muted-foreground">
            {loading ? (
              <Skeleton className="h-4 w-full" />
            ) : eligible ? (
              `${formatRial(eligible)} فاکتور · دریافتی تسویه‌شده ${formatRial(summary!.customerIncome)} تومان`
            ) : (
              'بدون فاکتور درآمدی در این بازه'
            )}
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Gross Profit + Net Profit visibility */}
      <Card className="gap-0 py-0">
        <CardContent className="flex h-full flex-col px-5 pt-5 pb-0">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium text-muted-foreground">سود ناخالص بازه</p>
              <MetricHelp title="سود ناخالص و سود خالص">
                <p>
                  <strong>سود ناخالص:</strong> درآمد فاکتورهای دارای بهای خرید (
                  {summary ? formatRial(summary.knownCostRevenue) : '—'}) منهای بهای تمام‌شده (
                  {summary ? formatRial(summary.totalCost) : '—'}).
                </p>
                {summary && summary.unknownCostRevenue > 0 && (
                  <p>
                    مبلغ {formatRial(summary.unknownCostRevenue)} تومان فروش بدون بهای خرید در سود
                    محاسبه نشده است.
                  </p>
                )}
                {isShopWide && summary && (
                  <p>
                    <strong>سود خالص:</strong> سود ناخالص منهای سربار و حقوق (
                    {formatRial(summary.overhead)}) = {formatRial(summary.netProfit)} تومان.
                  </p>
                )}
              </MetricHelp>
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <BadgeDollarSign className="size-4" aria-hidden="true" />
            </span>
          </div>
          {loading ? (
            <Skeleton className="mb-2 h-9 w-3/4" />
          ) : (
            <p
              className={cn(
                'flex flex-wrap items-baseline gap-x-2 text-[clamp(1.2rem,1.8vw,1.875rem)] font-semibold tracking-tight',
                summary != null && summary.totalProfit < 0 && 'text-destructive',
              )}
            >
              <span>{summary == null ? '—' : formatRial(summary.totalProfit)}</span>
              <span className="text-xs font-normal text-muted-foreground">تومان</span>
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            فقط فاکتورهای دارای بهای خرید ثبت‌شده
          </p>
          <div className="mt-3 mb-4 min-h-6 text-xs">
            {loading ? (
              <Skeleton className="h-4 w-1/2" />
            ) : (
              periodDeltaBadge(summary?.totalProfit, previous?.totalProfit)
            )}
          </div>
          <div className="-mx-5 mt-auto border-t bg-muted/20 px-5 py-3 text-xs leading-relaxed text-muted-foreground">
            {loading ? (
              <Skeleton className="h-4 w-full" />
            ) : isShopWide && summary ? (
              <span className="flex flex-wrap items-center gap-x-1.5">
                <span>سود خالص پس از سربار:</span>
                <strong
                  className={cn(
                    summary.netProfit < 0
                      ? 'text-destructive'
                      : 'text-emerald-600 dark:text-emerald-400',
                  )}
                >
                  {formatRial(summary.netProfit)} تومان
                </strong>
                {summary.unknownCostInvoiceCount > 0 && (
                  <span>· {formatRial(summary.unknownCostInvoiceCount)} بدون بهای خرید</span>
                )}
              </span>
            ) : margin == null ? (
              'بهای خرید برای محاسبه حاشیه سود ثبت نشده'
            ) : (
              `حاشیه سود ${formatRial(Math.round(margin * 10) / 10)}٪ · ${formatRial(summary!.profitInvoiceCount)} از ${formatRial(eligible)} فاکتور دارای بهای خرید`
            )}
          </div>
        </CardContent>
      </Card>

      {/* Card 3: Net Cash Flow */}
      <Card className="gap-0 py-0">
        <CardContent className="flex h-full flex-col px-5 pt-5 pb-0">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium text-muted-foreground">خالص جریان وجه بازه</p>
              <MetricHelp title="خالص جریان وجه (نقد و بانک)">
                <p>پول واقعی واردشده به حساب‌ها منهای پول خارج‌شده در بازه انتخابی:</p>
                <p>• ورودی: فاکتورهای تسویه‌شده مشتریان + استرداد از تأمین‌کنندگان</p>
                <p>• خروجی: پرداخت به تأمین‌کنندگان + حقوق پرسنل + تعمیرات مصرفی قدیمی</p>
              </MetricHelp>
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Wallet className="size-4" aria-hidden="true" />
            </span>
          </div>
          {loading ? (
            <Skeleton className="mb-2 h-9 w-3/4" />
          ) : (
            <p
              className={cn(
                'flex flex-wrap items-baseline gap-x-2 text-[clamp(1.2rem,1.8vw,1.875rem)] font-semibold tracking-tight',
                summary != null && summary.totalPaid < 0 && 'text-destructive',
              )}
            >
              <span>{summary == null ? '—' : formatRial(summary.totalPaid)}</span>
              <span className="text-xs font-normal text-muted-foreground">تومان</span>
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            ورودی واقعی بانک منهای پرداخت‌ها
          </p>
          <div className="mt-3 mb-4 min-h-6 text-xs">
            {loading ? (
              <Skeleton className="h-4 w-1/2" />
            ) : (
              periodDeltaBadge(summary?.totalPaid, previous?.totalPaid)
            )}
          </div>
          <div className="-mx-5 mt-auto border-t bg-muted/20 px-5 py-3 text-xs leading-relaxed text-muted-foreground">
            {loading || !summary
              ? 'فقط تراکنش‌های واقعی بانکی'
              : `ورودی ${formatRial(summary.totalIncome)} · خروجی ${formatRial(summary.totalExpense)} تومان`}
          </div>
        </CardContent>
      </Card>

      {/* Card 4: All-Time Customer Receivables */}
      <Card className="gap-0 border-amber-500/30 py-0">
        <CardContent className="flex h-full flex-col px-5 pt-5 pb-0">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-medium text-foreground">کل طلب از مشتریان</p>
              <Badge variant="secondary" className="text-[10px]">
                تا امروز
              </Badge>
              <MetricHelp title="کل طلب فعلی از مشتریان">
                <p>
                  مجموع پولی که مشتریان بابت تمام فاکتورهای تسویه‌نشده یا ناقص (حتی از ماه‌های گذشته)
                  به شما بدهکارند. این عدد به بازه تاریخ محدود نیست.
                </p>
              </MetricHelp>
            </div>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Clock3 className="size-4" aria-hidden="true" />
            </span>
          </div>
          {loading && receivablesLoading ? (
            <Skeleton className="mb-2 h-9 w-3/4" />
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-2 text-[clamp(1.2rem,1.8vw,1.875rem)] font-semibold tracking-tight text-amber-600 dark:text-amber-400">
              <span>{receivableValue == null ? '—' : formatRial(receivableValue)}</span>
              <span className="text-xs font-normal text-muted-foreground">تومان</span>
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {summary
              ? `سهم همین بازه: ${formatRial(summary.totalReceivable)} تومان (${formatRial(summary.receivableInvoiceCount)} فاکتور)`
              : 'طلب فاکتورهای تسویه‌نشده'}
          </p>
          <div className="mt-3 mb-4 flex min-h-6 flex-wrap items-center justify-between gap-2 text-xs">
            {receivablesLoading ? (
              <Skeleton className="h-4 w-2/3" />
            ) : receivables ? (
              <>
                <span className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-muted-foreground">
                  {receivables.invoiceCount > 0
                    ? `${formatRial(receivables.customerCount)} مشتری · ${formatRial(receivables.invoiceCount)} فاکتور باز`
                    : 'بدون طلب باز'}
                </span>
                {onViewReceivables && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs text-primary"
                    onClick={onViewReceivables}
                  >
                    لیست بدهکاران
                    <ArrowLeft className="size-3" />
                  </Button>
                )}
              </>
            ) : (
              <span className="text-muted-foreground">در حال بارگذاری…</span>
            )}
          </div>
          <div className="-mx-5 mt-auto border-t bg-muted/20 px-5 py-3 text-xs leading-relaxed text-muted-foreground">
            {payableValue != null
              ? `بدهی به تأمین‌کنندگان: ${formatRial(payableValue)} تومان`
              : 'بدهی به تأمین‌کنندگان در تب طلب و بدهی'}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
