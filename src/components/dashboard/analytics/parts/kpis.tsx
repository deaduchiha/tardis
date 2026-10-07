import type { InvoiceAnalyticsResult } from '@/lib/invoice-analytics'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { percentageChange } from '@/lib/analytics-periods'
import { formatRial } from './utils'

type Summary = InvoiceAnalyticsResult['summary']

export function AnalyticsKpiCards({ summary, previous, loading }: { summary?: Summary, previous?: Summary, loading: boolean }) {
  const metrics = [
    { key: 'totalRevenue', label: 'مبلغ فروش و خدمات', detail: 'فاکتورهای درآمدی؛ بدون خرید و تعمیر مصرفی' },
    { key: 'totalProfit', label: 'سود ناخالص ثبت‌شده', detail: 'فقط فاکتورهای دارای هزینه؛ بدون هزینه‌های عملیاتی' },
    { key: 'totalIncome', label: 'دریافت وجه', detail: 'مبالغ دریافتی فاکتورهای پرداخت‌شده' },
    { key: 'totalExpense', label: 'پرداخت وجه', detail: 'خرید و تعمیر مصرفی پرداخت‌شده' },
    { key: 'totalReceivable', label: 'مانده دریافتنی', detail: 'مانده فاکتورهای درآمدی در بازه' },
    { key: 'totalPayable', label: 'مانده پرداختنی', detail: 'مانده خرید و تعمیر مصرفی در بازه' },
  ] as const
  const eligible = (summary?.profitInvoiceCount ?? 0) + (summary?.unknownCostInvoiceCount ?? 0)
  const coverage = eligible ? (summary!.profitInvoiceCount / eligible * 100) : null
  const margin = summary?.knownCostRevenue ? summary.totalProfit / summary.knownCostRevenue * 100 : null
  return (
    <div className="space-y-3" aria-busy={loading}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(({ key, label, detail }) => {
          const value = summary?.[key]
          const delta = value != null && previous ? percentageChange(value, previous[key]) : null
          return (
            <Card key={key}>
              <CardContent className="space-y-2 p-5">
                <p className="text-xs text-muted-foreground">{label}</p>
                {loading
                  ? <Skeleton className="h-8 w-3/4" />
                  : (
                      <p className={`text-2xl font-semibold ${value != null && value < 0 ? 'text-destructive' : ''}`}>
                        {value == null ? '—' : formatRial(value)}
                        {' '}
                        <span className="text-xs font-normal text-muted-foreground">تومان</span>
                      </p>
                    )}
                <p className="text-xs text-muted-foreground">{detail}</p>
                {previous && !loading && <p className="text-xs text-muted-foreground">{delta == null ? 'بازه قبل بدون مقدار پایه' : `${delta > 0 ? '+' : ''}${formatRial(Math.round(delta * 10) / 10)}٪ نسبت به بازه قبل`}</p>}
              </CardContent>
            </Card>
          )
        })}
      </div>
      {!loading && summary && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl border bg-muted/30 px-4 py-3 text-xs">
          <span>
            خالص جریان وجه:
            <strong>
              {formatRial(summary.totalIncome - summary.totalExpense)}
              {' '}
              تومان
            </strong>
          </span>
          <span>
            حاشیه سود بخش دارای هزینه:
            <strong>{margin == null ? '—' : `${formatRial(Math.round(margin * 10) / 10)}٪`}</strong>
          </span>
          <span>
            پوشش ثبت هزینه:
            <strong>{coverage == null ? '—' : `${formatRial(Math.round(coverage))}٪ (${formatRial(summary.profitInvoiceCount)} از ${formatRial(eligible)} فاکتور)`}</strong>
          </span>
          <span>
            تخفیف:
            <strong>
              {formatRial(summary.totalDiscount)}
              {' '}
              تومان
            </strong>
          </span>
        </div>
      )}
    </div>
  )
}
