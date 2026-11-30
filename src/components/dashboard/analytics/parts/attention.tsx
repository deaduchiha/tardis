import type { ApiClientOutputs } from '@/server/api/client';
import { ArrowLeft, CheckCircle2, FileWarning } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AnalyticsPanel } from './shared';
import { formatRial, getInvoiceTypeLabel } from './utils';

type SummaryData = ApiClientOutputs['analytics']['getSummary'];

export function AnalyticsAttention({
  data,
  loading,
  onViewFinance,
  onViewReceivables,
  actionLabel = 'جزئیات مالی',
}: {
  data?: SummaryData;
  loading: boolean;
  actionLabel?: string;
  onViewFinance: () => void;
  onViewReceivables?: () => void;
}) {
  const missing = data?.summary.unknownCostInvoiceCount ?? 0;
  const eligible = (data?.summary.profitInvoiceCount ?? 0) + missing;
  const coverage = eligible
    ? Math.round((data!.summary.profitInvoiceCount / eligible) * 100)
    : null;
  return (
    <AnalyticsPanel
      title="نیازمند توجه (در بازه)"
      description="بزرگ‌ترین مانده‌های تسویه‌نشده و فاکتورهای بدون بهای خرید در همین بازه"
      className="h-full"
    >
      {loading ? (
        <Skeleton className="h-[355px]" />
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/20 p-3">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">تکمیل بهای خرید برای محاسبه سود</span>
              <strong>{coverage == null ? '—' : `${formatRial(coverage)}٪`}</strong>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="تکمیل بهای خرید برای محاسبه سود"
              aria-valuenow={coverage ?? undefined}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${coverage ?? 0}%` }}
              />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {missing > 0
                ? `${formatRial(missing)} فاکتور بدون بهای خرید؛ سود این فاکتورها در سود ناخالص نیامده است.`
                : eligible
                  ? 'بهای خرید تمام فاکتورهای درآمدی ثبت شده است.'
                  : 'فاکتور درآمدی در این بازه وجود ندارد.'}
            </p>
          </div>
          {!data?.attention.length ? (
            <div className="flex min-h-44 flex-col items-center justify-center gap-3 text-center">
              <CheckCircle2 className="size-8 text-emerald-600" />
              <p className="text-sm font-medium">موردی برای پیگیری وجود ندارد</p>
              <p className="text-xs text-muted-foreground">
                فاکتورهای این بازه مانده یا بهای خرید نامشخص ندارند.
              </p>
            </div>
          ) : (
            <ul className="max-h-60 divide-y overflow-y-auto pe-1">
              {data.attention.map((row) => (
                <li key={row.id}>
                  <Link
                    className="group flex gap-3 rounded-md py-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    to={`/dashboard/invoices/${row.id}`}
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                      <FileWarning className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-xs font-medium">
                        فاکتور {formatRial(row.id)}{' '}
                        <span className="font-normal text-muted-foreground">
                          · {getInvoiceTypeLabel(row.type)}
                        </span>
                        {row.customerName && (
                          <span className="font-normal text-muted-foreground">
                            {' '}
                            · {row.customerName}
                          </span>
                        )}
                      </p>
                      {row.outstanding > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {row.isExpense
                            ? 'بدهی به تأمین‌کننده'
                            : row.status === 'draft'
                              ? 'طلب از مشتری (پیش‌نویس)'
                              : 'طلب از مشتری (پرداخت ناقص)'}
                          :{' '}
                          <span className="font-medium text-foreground">
                            {formatRial(row.outstanding)} تومان
                          </span>
                        </p>
                      )}
                      {row.missingCost && (
                        <p className="text-xs text-amber-600 dark:text-amber-400">
                          بهای خرید ثبت نشده · سود محاسبه نشده
                        </p>
                      )}
                    </div>
                    <ArrowLeft className="mt-1 size-3.5 shrink-0 text-muted-foreground group-hover:text-primary" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            {onViewReceivables ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-primary"
                onClick={onViewReceivables}
              >
                همه طلب‌ها و بدهکاران
                <ArrowLeft className="size-3.5" />
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">حداکثر ۸ فاکتور اولویت‌دار</span>
            )}
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onViewFinance}>
              {actionLabel}
              <ArrowLeft className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </AnalyticsPanel>
  );
}
