import type { BankAnalyticsRow } from './types';
import type { InvoiceAnalyticsResult } from '@/lib/invoice-analytics';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { AnalyticsPanel, MetricHelp } from './shared';
import { formatRial } from './utils';

export function AnalyticsFinanceDetails({
  summary,
  loading,
  isShopWide = true,
  onViewReceivables,
}: {
  summary?: InvoiceAnalyticsResult['summary'];
  loading: boolean;
  isShopWide?: boolean;
  onViewReceivables?: () => void;
}) {
  const oh = summary?.overheadBreakdown;
  const overheadParts = oh
    ? [
        { label: 'حقوق پرداختی پرسنل', value: oh.salaries },
        { label: 'مصرف قطعات کارگاه', value: oh.workshopUsage },
        { label: 'خدمات تأمین‌کننده بدون کار', value: oh.unlinkedServices },
        { label: 'هزینه کارهای لغوشده', value: oh.canceledJobs },
        { label: 'تعمیرات مصرفی قدیمی', value: oh.legacyRepairExpense },
      ].filter((item) => item.value > 0)
    : [];

  return (
    <AnalyticsPanel
      title="تطبیق مالی و جزئیات بازه"
      description="تمام مبالغ به تومان؛ هر بخش فرمول دقیق رسیدن به عدد نهایی را نشان می‌دهد"
      className="h-full"
    >
      {loading || !summary ? (
        <Skeleton className="h-80" />
      ) : (
        <div className="space-y-5 text-xs">
          {/* Section 1: Sales to Gross & Net Profit */}
          <div className="space-y-2 rounded-lg border bg-muted/15 p-3">
            <div className="flex items-center justify-between gap-2 border-b pb-2">
              <span className="font-semibold text-foreground">۱. از فروش تا سود خالص بازه</span>
              <MetricHelp title="تطبیق سود ناخالص و سود خالص">
                <p>
                  سود ناخالص فقط روی فاکتورهایی محاسبه می‌شود که بهای خرید آن‌ها ثبت شده است. در نمای
                  کلی بدون فیلتر، هزینه‌های سربار فروشگاه کسر شده و سود خالص به‌دست می‌آید.
                </p>
              </MetricHelp>
            </div>
            <dl className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">فروش و خدمات بازه (پس از تخفیف)</dt>
                <dd className="font-medium">{formatRial(summary.totalRevenue)}</dd>
              </div>
              {summary.unknownCostRevenue > 0 && (
                <div className="flex items-center justify-between gap-2 text-amber-600 dark:text-amber-400">
                  <dt>فروش بدون بهای خرید (در سود محاسبه نشده)</dt>
                  <dd className="font-medium">− {formatRial(summary.unknownCostRevenue)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">درآمد دارای بهای خرید</dt>
                <dd className="font-medium">{formatRial(summary.knownCostRevenue)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">− بهای تمام‌شده کالا و قطعات</dt>
                <dd className="font-medium">{formatRial(summary.totalCost)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-t pt-1.5 font-semibold">
                <dt>= سود ناخالص ثبت‌شده</dt>
                <dd
                  className={cn(
                    summary.totalProfit < 0
                      ? 'text-destructive'
                      : 'text-emerald-600 dark:text-emerald-400',
                  )}
                >
                  {formatRial(summary.totalProfit)}
                </dd>
              </div>
              {isShopWide ? (
                <>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <dt className="text-muted-foreground">− هزینه‌های سربار و حقوق</dt>
                    <dd className="font-medium">{formatRial(summary.overhead)}</dd>
                  </div>
                  {overheadParts.length > 0 && (
                    <div className="space-y-1 border-s-2 border-muted ps-3 text-[11px] text-muted-foreground">
                      {overheadParts.map((part) => (
                        <div key={part.label} className="flex items-center justify-between gap-2">
                          <span>{part.label}</span>
                          <span>{formatRial(part.value)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 border-t pt-1.5 font-semibold">
                    <dt>= سود خالص بازه</dt>
                    <dd
                      className={cn(
                        summary.netProfit < 0
                          ? 'text-destructive'
                          : 'text-emerald-600 dark:text-emerald-400',
                      )}
                    >
                      {formatRial(summary.netProfit)}
                    </dd>
                  </div>
                </>
              ) : (
                <p className="pt-1 text-[11px] text-muted-foreground">
                  سربار و سود خالص فقط در نمای کل فروشگاه (بدون فیلتر نوع، مشتری، بانک و وضعیت)
                  محاسبه می‌شود.
                </p>
              )}
            </dl>
          </div>

          {/* Section 2: Sales vs Received vs Receivables */}
          <div className="space-y-2 rounded-lg border bg-muted/15 p-3">
            <div className="flex items-center justify-between gap-2 border-b pb-2">
              <span className="font-semibold text-foreground">۲. تطبیق فروش و طلب همین بازه</span>
              {onViewReceivables && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1.5 text-[11px] text-primary"
                  onClick={onViewReceivables}
                >
                  همه طلب‌ها
                  <ArrowLeft className="size-3" />
                </Button>
              )}
            </div>
            <dl className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">فروش و خدمات بازه</dt>
                <dd className="font-medium">{formatRial(summary.totalRevenue)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">− دریافتی تسویه‌شده از مشتریان</dt>
                <dd className="font-medium text-emerald-600 dark:text-emerald-400">
                  {formatRial(summary.customerIncome)}
                </dd>
              </div>
              {summary.draftPaidAmount > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">− پیش‌پرداخت پیش‌نویس (هنوز تسویه نشده)</dt>
                  <dd className="font-medium text-amber-600 dark:text-amber-400">
                    {formatRial(summary.draftPaidAmount)}
                  </dd>
                </div>
              )}
              {summary.overpaidAmount > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">+ اضافه‌پرداخت مشتریان</dt>
                  <dd className="font-medium">{formatRial(summary.overpaidAmount)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-t pt-1.5 font-semibold">
                <dt>= طلب مانده از فاکتورهای این بازه</dt>
                <dd className="text-amber-600 dark:text-amber-400">
                  {formatRial(summary.totalReceivable)}
                </dd>
              </div>
              {summary.totalReceivable > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  شامل {formatRial(summary.draftReceivableCount)} پیش‌نویس (
                  {formatRial(summary.draftReceivable)} ت) و{' '}
                  {formatRial(summary.partialPaidReceivableCount)} پرداخت ناقص (
                  {formatRial(summary.partialPaidReceivable)} ت)
                </p>
              )}
              <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                <dt>تخفیف داده‌شده روی فاکتورهای فروش و خدمات</dt>
                <dd>{formatRial(summary.totalDiscount)}</dd>
              </div>
            </dl>
          </div>

          {/* Section 3: Cash In vs Cash Out */}
          <div className="space-y-2 rounded-lg border bg-muted/15 p-3">
            <div className="border-b pb-2 font-semibold text-foreground">
              ۳. تفکیک ورودی و خروجی وجه (جریان نقدی)
            </div>
            <dl className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <ArrowDownLeft className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  دریافتی مشتریان (فاکتورهای تسویه‌شده)
                </dt>
                <dd className="font-medium text-emerald-600 dark:text-emerald-400">
                  {formatRial(summary.customerIncome)}
                </dd>
              </div>
              {summary.supplierRefundIncome > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-1 text-muted-foreground">
                    <ArrowDownLeft className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    استرداد وجه از تأمین‌کنندگان
                  </dt>
                  <dd className="font-medium text-emerald-600 dark:text-emerald-400">
                    {formatRial(summary.supplierRefundIncome)}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <ArrowUpRight className="size-3.5" />− پرداخت به تأمین‌کنندگان (خریدها)
                </dt>
                <dd className="font-medium">{formatRial(summary.supplierExpense)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1 text-muted-foreground">
                  <ArrowUpRight className="size-3.5" />− پرداخت حقوق پرسنل
                </dt>
                <dd className="font-medium">{formatRial(summary.salaryExpense)}</dd>
              </div>
              {summary.legacyRepairCashExpense > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-1 text-muted-foreground">
                    <ArrowUpRight className="size-3.5" />− تعمیرات مصرفی قدیمی
                  </dt>
                  <dd className="font-medium">{formatRial(summary.legacyRepairCashExpense)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-t pt-1.5 font-semibold">
                <dt>= خالص جریان وجه بازه</dt>
                <dd className={cn(summary.totalPaid < 0 && 'text-destructive')}>
                  {formatRial(summary.totalPaid)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                <dt>بدهی باقیمانده خریدهای همین بازه</dt>
                <dd>{formatRial(summary.totalPayable)}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </AnalyticsPanel>
  );
}

export function AnalyticsBankDetails({
  rows,
  loading,
}: {
  rows: BankAnalyticsRow[];
  loading: boolean;
}) {
  return (
    <AnalyticsPanel
      title="حساب‌های بانکی"
      description="ستون‌های ورودی و خروجی مربوط به بازه انتخابی (فاکتورهای تسویه‌شده، پرداخت خریدها و حقوق) هستند؛ «موجودی فعلی» کل مانده امروز حساب است."
    >
      {loading ? (
        <Skeleton className="h-40" />
      ) : !rows.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">بانکی ثبت نشده است.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <caption className="sr-only">جریان وجه و مانده فعلی حساب‌های بانکی به تومان</caption>
            <thead className="bg-muted/40">
              <tr className="border-b text-xs text-muted-foreground">
                <th scope="col" className="rounded-ss-lg p-3 font-medium">
                  حساب بانکی
                </th>
                <th scope="col" className="p-3 font-medium">
                  تراکنش در بازه
                </th>
                <th scope="col" className="p-3 font-medium">
                  ورودی بازه (تومان)
                </th>
                <th scope="col" className="p-3 font-medium">
                  خروجی بازه (تومان)
                </th>
                <th scope="col" className="p-3 font-medium">
                  خالص بازه (تومان)
                </th>
                <th scope="col" className="rounded-se-lg p-3 font-medium">
                  موجودی فعلی (تومان)
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="p-3 font-medium">{row.name}</td>
                  <td className="p-3 text-muted-foreground">
                    {formatRial(row.transactionCount ?? row.invoiceCount)}
                  </td>
                  <td className="p-3 text-emerald-600 dark:text-emerald-400">
                    {formatRial(row.cashIn ?? 0)}
                  </td>
                  <td className="p-3 text-muted-foreground">{formatRial(row.cashOut ?? 0)}</td>
                  <td className={cn('p-3 font-medium', row.totalIn < 0 && 'text-destructive')}>
                    {formatRial(row.totalIn)}
                  </td>
                  <td className="p-3 font-semibold">{formatRial(row.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AnalyticsPanel>
  );
}
