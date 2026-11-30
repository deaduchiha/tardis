import type { ReceivablesAnalyticsData } from './types';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  FileClock,
  Info,
  Scale,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { AnalyticsEmptyState, AnalyticsPanel } from './shared';
import { formatLastInvoiceDate, formatRial, getInvoiceTypeLabel } from './utils';

interface AnalyticsReceivablesPanelProps {
  data?: ReceivablesAnalyticsData;
  loading: boolean;
  scope: 'all' | 'period';
  onScopeChange: (scope: 'all' | 'period') => void;
  periodLabel: string;
  hasExtraFilters?: boolean;
}

function StatusBadge({ status }: { status: string }) {
  return status === 'draft' ? (
    <Badge variant="outline" className="text-[10px]">
      پیش‌نویس (تسویه‌نشده)
    </Badge>
  ) : (
    <Badge className="bg-amber-500/15 text-[10px] text-amber-700 hover:bg-amber-500/20 dark:text-amber-400">
      پرداخت ناقص
    </Badge>
  );
}

export function AnalyticsReceivablesPanel({
  data,
  loading,
  scope,
  onScopeChange,
  periodLabel,
  hasExtraFilters = false,
}: AnalyticsReceivablesPanelProps) {
  const [view, setView] = useState<'customers' | 'invoices' | 'suppliers'>('customers');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'all' | 'draft' | 'paid'>('all');
  const [search, setSearch] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const normalizedQuery = search.trim().toLowerCase();

  const filteredCustomers = useMemo(() => {
    const list = data?.byCustomer ?? [];
    if (!normalizedQuery) return list;
    return list.filter(
      (c) =>
        c.customerName.toLowerCase().includes(normalizedQuery) ||
        (c.phone ?? '').toLowerCase().includes(normalizedQuery) ||
        c.invoices.some((inv) => String(inv.id).includes(normalizedQuery)),
    );
  }, [data?.byCustomer, normalizedQuery]);

  const filteredInvoices = useMemo(() => {
    const list = data?.openInvoices ?? [];
    return list.filter((inv) => {
      if (invoiceStatusFilter === 'draft' && inv.status !== 'draft') return false;
      if (invoiceStatusFilter === 'paid' && inv.status !== 'paid') return false;
      if (!normalizedQuery) return true;
      return (
        inv.customerName.toLowerCase().includes(normalizedQuery) ||
        (inv.customerPhone ?? '').toLowerCase().includes(normalizedQuery) ||
        String(inv.id).includes(normalizedQuery)
      );
    });
  }, [data?.openInvoices, invoiceStatusFilter, normalizedQuery]);

  const filteredSuppliers = useMemo(() => {
    const list = data?.bySupplier ?? [];
    if (!normalizedQuery) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(normalizedQuery) ||
        (s.phone ?? '').toLowerCase().includes(normalizedQuery),
    );
  }, [data?.bySupplier, normalizedQuery]);

  const totals = data?.totals;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 px-4 py-3">
        <div className="space-y-1 text-xs">
          <p className="font-medium text-foreground">
            {scope === 'all'
              ? 'نمایش کل طلب‌های باز فعلی از ابتدا تا امروز (مستقل از فیلتر تاریخ)'
              : `نمایش طلب‌های مربوط به بازه انتخابی (${periodLabel})`}
          </p>
          <p className="text-muted-foreground">
            {hasExtraFilters
              ? 'فیلترهای مشتری، نوع، بانک یا وضعیت روی این لیست هم اعمال شده‌اند.'
              : 'مجموع مبالغی که از فاکتورهای فروش، خدمات و تعمیر تسویه‌نشده یا ناقص باقی مانده است.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="دامنه نمایش طلب">
          <Button
            type="button"
            size="sm"
            variant={scope === 'all' ? 'default' : 'outline'}
            aria-pressed={scope === 'all'}
            onClick={() => onScopeChange('all')}
          >
            کل طلب فعلی (همه زمان‌ها)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={scope === 'period' ? 'default' : 'outline'}
            aria-pressed={scope === 'period'}
            onClick={() => onScopeChange('period')}
          >
            فقط بازه انتخابی
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy={loading}>
        <Card className="gap-0 py-0">
          <CardContent className="flex h-full flex-col px-5 py-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">طلب از مشتریان</span>
              <span className="flex size-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <FileClock className="size-4" />
              </span>
            </div>
            {loading ? (
              <Skeleton className="h-8 w-36" />
            ) : (
              <p className="flex flex-wrap items-baseline gap-1.5 text-2xl font-semibold text-amber-700 dark:text-amber-400">
                <span>{formatRial(totals?.totalReceivable ?? 0)}</span>
                <span className="text-xs font-normal text-muted-foreground">تومان</span>
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {loading
                ? '…'
                : `${formatRial(totals?.draftCount ?? 0)} پیش‌نویس (${formatRial(totals?.draftReceivable ?? 0)}) · ${formatRial(totals?.partialPaidCount ?? 0)} پرداخت ناقص (${formatRial(totals?.partialPaidReceivable ?? 0)})`}
            </p>
          </CardContent>
        </Card>

        <Card className="gap-0 py-0">
          <CardContent className="flex h-full flex-col px-5 py-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">مشتریان بدهکار</span>
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Users className="size-4" />
              </span>
            </div>
            {loading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p className="flex flex-wrap items-baseline gap-1.5 text-2xl font-semibold">
                <span>{formatRial(totals?.customerCount ?? 0)}</span>
                <span className="text-xs font-normal text-muted-foreground">مشتری</span>
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {loading ? '…' : `در ${formatRial(totals?.invoiceCount ?? 0)} فاکتور باز ثبت‌شده`}
            </p>
          </CardContent>
        </Card>

        <Card className="gap-0 py-0">
          <CardContent className="flex h-full flex-col px-5 py-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                بدهی به تأمین‌کنندگان
              </span>
              <span className="flex size-8 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <Wallet className="size-4" />
              </span>
            </div>
            {loading ? (
              <Skeleton className="h-8 w-36" />
            ) : (
              <p className="flex flex-wrap items-baseline gap-1.5 text-2xl font-semibold">
                <span>{formatRial(totals?.totalPayable ?? 0)}</span>
                <span className="text-xs font-normal text-muted-foreground">تومان</span>
              </p>
            )}
            <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {loading ? '…' : `${formatRial(totals?.payableInvoiceCount ?? 0)} فاکتور خرید باز`}
              </span>
              <Link
                to="/dashboard/purchases"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                خریدها
                <ArrowLeft className="size-3" />
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-0 py-0">
          <CardContent className="flex h-full flex-col px-5 py-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">تراز طلب و بدهی</span>
              <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Scale className="size-4" />
              </span>
            </div>
            {loading ? (
              <Skeleton className="h-8 w-36" />
            ) : (
              <p
                className={cn(
                  'flex flex-wrap items-baseline gap-1.5 text-2xl font-semibold',
                  (totals?.netPosition ?? 0) < 0
                    ? 'text-destructive'
                    : 'text-emerald-600 dark:text-emerald-400',
                )}
              >
                <span>{formatRial(totals?.netPosition ?? 0)}</span>
                <span className="text-xs font-normal text-muted-foreground">تومان</span>
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {(totals?.netPosition ?? 0) >= 0
                ? 'طلب از مشتریان منهای بدهی خرید (به نفع فروشگاه)'
                : 'بدهی به تأمین‌کنندگان بیشتر از طلب از مشتریان است'}
            </p>
          </CardContent>
        </Card>
      </div>

      {(totals?.unsettledDraftPaidCount ?? 0) > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs leading-relaxed">
          <Info className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-muted-foreground">
            مبلغ{' '}
            <strong className="text-foreground">
              {formatRial(totals!.unsettledDraftPaidTotal)} تومان
            </strong>{' '}
            روی {formatRial(totals!.unsettledDraftPaidCount)} فاکتور پیش‌نویس به‌عنوان مبلغ پرداخت‌شده
            ثبت شده است. تا زمانی که دکمه «تسویه» را نزنید، این مبلغ از مانده طلب کسر شده اما هنوز
            به موجودی بانک و «دریافت وجه» اضافه نشده است.
          </p>
        </div>
      )}

      <AnalyticsPanel
        title="جزئیات طلب و بدهی"
        description="برای مشاهده فاکتورهای هر مشتری روی ردیف آن کلیک کنید یا مستقیماً وارد صفحه فاکتور شوید."
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={view === 'customers' ? 'default' : 'outline'}
              onClick={() => setView('customers')}
            >
              به تفکیک مشتری ({formatRial(data?.byCustomer.length ?? 0)})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === 'invoices' ? 'default' : 'outline'}
              onClick={() => setView('invoices')}
            >
              فاکتورهای طلب‌دار ({formatRial(totals?.invoiceCount ?? 0)})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === 'suppliers' ? 'default' : 'outline'}
              onClick={() => setView('suppliers')}
            >
              بدهی به تأمین‌کنندگان ({formatRial(data?.bySupplier.length ?? 0)})
            </Button>
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو با نام، شماره تماس یا شماره فاکتور..."
              className="h-9 ps-9 text-right"
              aria-label="جستجو در طلب و بدهی"
            />
          </div>
          {view === 'invoices' && (
            <div className="flex items-center gap-1.5 text-xs">
              <Button
                type="button"
                size="sm"
                variant={invoiceStatusFilter === 'all' ? 'secondary' : 'ghost'}
                onClick={() => setInvoiceStatusFilter('all')}
              >
                همه
              </Button>
              <Button
                type="button"
                size="sm"
                variant={invoiceStatusFilter === 'draft' ? 'secondary' : 'ghost'}
                onClick={() => setInvoiceStatusFilter('draft')}
              >
                پیش‌نویس
              </Button>
              <Button
                type="button"
                size="sm"
                variant={invoiceStatusFilter === 'paid' ? 'secondary' : 'ghost'}
                onClick={() => setInvoiceStatusFilter('paid')}
              >
                پرداخت ناقص
              </Button>
            </div>
          )}
        </div>

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : view === 'customers' ? (
          !filteredCustomers.length ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-2 text-center">
              <CheckCircle2 className="size-8 text-emerald-600" />
              <p className="text-sm font-medium">
                {normalizedQuery ? 'مشتری مطابقی یافت نشد' : 'هیچ مشتری بدهکاری وجود ندارد'}
              </p>
              <p className="text-xs text-muted-foreground">
                {normalizedQuery
                  ? 'عبارت جستجو را تغییر دهید.'
                  : 'تمام فاکتورهای این دامنه تسویه شده‌اند.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-right text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th scope="col" className="p-3 font-medium">
                      مشتری
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      فاکتور باز
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      قدیمی‌ترین تاریخ
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      جمع فاکتورها (تومان)
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      پرداخت‌شده (تومان)
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      مانده طلب (تومان)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((group) => {
                    const key = group.customerId != null ? String(group.customerId) : 'none';
                    const isOpen = expandedKey === key;
                    return (
                      <Fragment key={key}>
                        <tr
                          className={cn(
                            'cursor-pointer border-b transition-colors hover:bg-muted/30',
                            isOpen && 'bg-muted/20',
                          )}
                          onClick={() => setExpandedKey(isOpen ? null : key)}
                        >
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              {isOpen ? (
                                <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                              ) : (
                                <ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
                              )}
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {group.customerId != null ? (
                                    <Link
                                      to={`/dashboard/customers/${group.customerId}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="font-medium text-primary hover:underline"
                                    >
                                      {group.customerName}
                                    </Link>
                                  ) : (
                                    <span className="font-medium">{group.customerName}</span>
                                  )}
                                  {group.isPartner && (
                                    <Badge variant="secondary" className="text-[10px]">
                                      همکار
                                    </Badge>
                                  )}
                                </div>
                                {group.phone && (
                                  <p className="text-[11px] text-muted-foreground">{group.phone}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="p-3 text-xs">
                            <span className="font-medium">{formatRial(group.invoiceCount)}</span>
                            <span className="ms-1 text-muted-foreground">
                              ({formatRial(group.draftCount)} پیش‌نویس
                              {group.partialPaidCount > 0
                                ? ` · ${formatRial(group.partialPaidCount)} ناقص`
                                : ''}
                              )
                            </span>
                          </td>
                          <td className="p-3 text-xs text-muted-foreground">
                            {formatLastInvoiceDate(group.oldestDate)}
                          </td>
                          <td className="p-3">{formatRial(group.totalBilled)}</td>
                          <td className="p-3 text-muted-foreground">
                            {formatRial(group.totalPaid)}
                          </td>
                          <td className="p-3 font-semibold text-amber-700 dark:text-amber-400">
                            {formatRial(group.remaining)}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b bg-muted/10">
                            <td colSpan={6} className="p-3">
                              <div className="rounded-md border bg-background">
                                <table className="w-full text-right text-xs">
                                  <thead className="border-b bg-muted/30 text-muted-foreground">
                                    <tr>
                                      <th className="p-2.5 font-medium">فاکتور</th>
                                      <th className="p-2.5 font-medium">نوع</th>
                                      <th className="p-2.5 font-medium">وضعیت</th>
                                      <th className="p-2.5 font-medium">تاریخ</th>
                                      <th className="p-2.5 font-medium">مبلغ کل</th>
                                      <th className="p-2.5 font-medium">پرداخت‌شده</th>
                                      <th className="p-2.5 font-medium">مانده طلب</th>
                                      <th className="p-2.5 font-medium">اقدام</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y">
                                    {group.invoices.map((inv) => (
                                      <tr key={inv.id} className="hover:bg-muted/20">
                                        <td className="p-2.5 font-medium">
                                          فاکتور {formatRial(inv.id)}
                                        </td>
                                        <td className="p-2.5">{getInvoiceTypeLabel(inv.type)}</td>
                                        <td className="p-2.5">
                                          <StatusBadge status={inv.status} />
                                        </td>
                                        <td className="p-2.5 text-muted-foreground">
                                          {formatLastInvoiceDate(inv.date)}
                                        </td>
                                        <td className="p-2.5">{formatRial(inv.totalPrice)}</td>
                                        <td className="p-2.5 text-muted-foreground">
                                          {formatRial(inv.paidAmount)}
                                        </td>
                                        <td className="p-2.5 font-semibold text-amber-700 dark:text-amber-400">
                                          {formatRial(inv.remaining)} تومان
                                        </td>
                                        <td className="p-2.5">
                                          <Link
                                            to={`/dashboard/invoices/${inv.id}`}
                                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                                          >
                                            مشاهده و تسویه
                                            <ArrowLeft className="size-3" />
                                          </Link>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : view === 'invoices' ? (
          !filteredInvoices.length ? (
            <AnalyticsEmptyState message="فاکتور طلب‌داری با این شرایط یافت نشد." className="h-44" />
          ) : (
            <div className="max-h-[520px] overflow-auto rounded-lg border">
              <table className="w-full text-right text-sm">
                <thead className="sticky top-0 z-10 bg-card">
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th scope="col" className="p-3 font-medium">
                      شماره فاکتور
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      مشتری
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      نوع
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      وضعیت
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      تاریخ
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      مبلغ نهایی (تومان)
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      پرداخت‌شده (تومان)
                    </th>
                    <th scope="col" className="p-3 font-medium">
                      مانده طلب (تومان)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="p-3 font-medium">
                        <Link
                          to={`/dashboard/invoices/${inv.id}`}
                          className="text-primary hover:underline"
                        >
                          فاکتور {formatRial(inv.id)}
                        </Link>
                      </td>
                      <td className="p-3">
                        {inv.customerId != null ? (
                          <Link
                            to={`/dashboard/customers/${inv.customerId}`}
                            className="hover:text-primary hover:underline"
                          >
                            {inv.customerName}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">{inv.customerName}</span>
                        )}
                      </td>
                      <td className="p-3 text-muted-foreground">{getInvoiceTypeLabel(inv.type)}</td>
                      <td className="p-3">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {formatLastInvoiceDate(inv.date)}
                      </td>
                      <td className="p-3">{formatRial(inv.totalPrice)}</td>
                      <td className="p-3 text-muted-foreground">{formatRial(inv.paidAmount)}</td>
                      <td className="p-3 font-semibold text-amber-700 dark:text-amber-400">
                        {formatRial(inv.remaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !filteredSuppliers.length ? (
          <AnalyticsEmptyState
            message="بدهی ثبت‌شده‌ای به تأمین‌کنندگان وجود ندارد."
            className="h-44"
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-right text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="p-3 font-medium">
                    تأمین‌کننده
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    فاکتور باز
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    قدیمی‌ترین تاریخ
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    جمع خریدها (تومان)
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    پرداخت‌شده (تومان)
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    مانده بدهی (تومان)
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.map((sup) => (
                  <tr
                    key={sup.supplierId ?? 'none'}
                    className="border-b last:border-0 hover:bg-muted/20"
                  >
                    <td className="p-3">
                      <p className="font-medium">{sup.name}</p>
                      {sup.phone && (
                        <p className="text-[11px] text-muted-foreground">{sup.phone}</p>
                      )}
                    </td>
                    <td className="p-3 text-muted-foreground">{formatRial(sup.invoiceCount)}</td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {formatLastInvoiceDate(sup.oldestDate)}
                    </td>
                    <td className="p-3">{formatRial(sup.totalAmount)}</td>
                    <td className="p-3 text-muted-foreground">{formatRial(sup.paidAmount)}</td>
                    <td className="p-3 font-semibold text-rose-600 dark:text-rose-400">
                      {formatRial(sup.remaining)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AnalyticsPanel>
    </div>
  );
}
