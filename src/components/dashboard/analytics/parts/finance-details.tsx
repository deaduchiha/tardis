import type { BankAnalyticsRow } from './types';
import type { InvoiceAnalyticsResult } from '@/lib/invoice-analytics';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { AnalyticsPanel } from './shared';
import { formatRial } from './utils';

export function AnalyticsFinanceDetails({
  summary,
  loading,
}: {
  summary?: InvoiceAnalyticsResult['summary'];
  loading: boolean;
}) {
  const rows = [
    {
      label: 'دریافت وجه',
      value: summary?.totalIncome,
      icon: ArrowDownLeft,
      tone: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'پرداخت وجه',
      value: summary?.totalExpense,
      icon: ArrowUpRight,
      tone: 'text-muted-foreground',
    },
    { label: 'مانده دریافتنی', value: summary?.totalReceivable },
    { label: 'مانده پرداختنی', value: summary?.totalPayable },
    { label: 'هزینه ثبت‌شده فاکتورها', value: summary?.totalCost },
    { label: 'تخفیف فاکتورها', value: summary?.totalDiscount },
  ];
  return (
    <AnalyticsPanel
      title="جزئیات مالی بازه"
      description="تمام مبالغ به تومان؛ مانده‌ها مربوط به فاکتورهای بازه‌اند"
      className="h-full"
    >
      {loading ? (
        <Skeleton className="h-72" />
      ) : (
        <dl className="divide-y">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-3 py-3 first:pt-0"
            >
              <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                {row.icon && <row.icon className={cn('size-4', row.tone)} />}
                {row.label}
              </dt>
              <dd className={cn('text-sm font-semibold', row.tone)}>
                {row.value == null ? '—' : formatRial(row.value)}
              </dd>
            </div>
          ))}
        </dl>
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
      description="خالص وجه فاکتورهای بازه، در کنار مانده فعلی حساب؛ این دو مقدار مبنای متفاوت دارند."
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
                  فاکتور در بازه
                </th>
                <th scope="col" className="p-3 font-medium">
                  خالص وجه بازه (تومان)
                </th>
                <th scope="col" className="rounded-se-lg p-3 font-medium">
                  مانده فعلی (تومان)
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="p-3 font-medium">{row.name}</td>
                  <td className="p-3 text-muted-foreground">{formatRial(row.invoiceCount)}</td>
                  <td className={cn('p-3 font-medium', row.totalIn < 0 && 'text-destructive')}>
                    {formatRial(row.totalIn)}
                  </td>
                  <td className="p-3">{formatRial(row.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AnalyticsPanel>
  );
}
