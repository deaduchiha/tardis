import { useQuery } from '@tanstack/react-query';
import {
  ChartNoAxesCombined,
  ChevronDown,
  Download,
  GitCompareArrows,
  Info,
  LayoutDashboard,
  Package,
  PackageX,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import z from 'zod';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { csvCell, getDatePreset, previousPeriod, tehranBoundary } from '@/lib/analytics-periods';
import { cn } from '@/lib/utils';
import { apiClient } from '@/server/api/client';
import {
  AnalyticsCategoryTotals,
  AnalyticsFilters,
  AnalyticsKpiCards,
  AnalyticsPanel,
  AnalyticsSummaryCharts,
  AnalyticsTopCustomersAndProducts,
  formatRial,
  getInvoiceTypeLabel,
  getProductCategoryLabel,
} from './parts';
import { AnalyticsAttention } from './parts/attention';
import { AnalyticsBankDetails, AnalyticsFinanceDetails } from './parts/finance-details';
import { AnalyticsOverviewDetails } from './parts/overview-details';

const preferencesSchema = z.object({
  from: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['all', 'sell', 'service', 'repair', 'buy']),
  customer: z.union([z.literal('all'), z.number().int().positive()]),
  bank: z.union([z.literal('all'), z.number().int().positive()]),
  category: z.enum(['all', 'secondHand', 'new', 'accessory', 'other']),
  status: z.enum(['all', 'draft', 'paid']),
  compare: z.boolean(),
});
type Preferences = z.infer<typeof preferencesSchema>;
const STORAGE_KEY = 'analytics-preferences-v1';
function defaults(): Preferences {
  return {
    ...getDatePreset('month'),
    type: 'all',
    customer: 'all',
    bank: 'all',
    category: 'all',
    status: 'all',
    compare: true,
  };
}
function loadPreferences() {
  try {
    const parsed = preferencesSchema.safeParse(
      JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'),
    );
    return parsed.success ? parsed.data : defaults();
  } catch {
    return defaults();
  }
}

function QueryError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
    >
      <p>{message}</p>
      <Button variant="outline" size="sm" onClick={retry}>
        تلاش دوباره
      </Button>
    </div>
  );
}

export default function Analytics() {
  const [activeTab, setActiveTab] = useState('overview');
  const [filters, setFilters] = useState(loadPreferences);
  const update = <K extends keyof Preferences>(key: K, value: Preferences[K]) =>
    setFilters((current) => ({ ...current, [key]: value }));
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
    } catch {
      /* The page remains usable when persistent storage is unavailable. */
    }
  }, [filters]);
  const validRange =
    (!filters.from || !filters.to || filters.from <= filters.to) &&
    (!filters.from || Number.isFinite(Date.parse(filters.from))) &&
    (!filters.to || Number.isFinite(Date.parse(filters.to)));
  const input = {
    fromDate: filters.from && validRange ? tehranBoundary(filters.from) : undefined,
    toDate: filters.to && validRange ? tehranBoundary(filters.to, true) : undefined,
    type: filters.type === 'all' ? undefined : filters.type,
    customerId: filters.customer === 'all' ? undefined : filters.customer,
    bankId: filters.bank === 'all' ? undefined : filters.bank,
    status: filters.status === 'all' ? undefined : filters.status,
  };
  const summary = useQuery({
    ...apiClient.analytics.getSummary.queryOptions({ input }),
    enabled: validRange,
  });
  const period = previousPeriod(filters.from, filters.to);
  const comparison = useQuery({
    ...apiClient.analytics.getSummary.queryOptions({
      input: {
        ...input,
        fromDate: period ? tehranBoundary(period.from) : undefined,
        toDate: period ? tehranBoundary(period.to, true) : undefined,
      },
    }),
    enabled: validRange && filters.compare && !!period,
  });
  const partners = useQuery({
    ...apiClient.analytics.getCustomerAnalytics.queryOptions({
      input: { ...input, isPartner: true, limit: 5 },
    }),
    enabled: validRange,
  });
  const customers = useQuery({
    ...apiClient.analytics.getCustomerAnalytics.queryOptions({
      input: { ...input, isPartner: false, limit: 5 },
    }),
    enabled: validRange,
  });
  const products = useQuery({
    ...apiClient.analytics.getProductAnalytics.queryOptions({
      input: {
        ...input,
        productCategory: filters.category === 'all' ? undefined : filters.category,
        limit: 15,
      },
    }),
    enabled: validRange,
  });
  const inventory = useQuery(
    apiClient.analytics.getInventoryValueByCategory.queryOptions({
      input: { productCategory: filters.category === 'all' ? undefined : filters.category },
    }),
  );
  const banks = useQuery({
    ...apiClient.analytics.getBankAnalytics.queryOptions({ input: { ...input, limit: 200 } }),
    enabled: validRange,
  });
  const filterCustomers = useQuery(
    apiClient.customers.getCustomers.queryOptions({
      input: { page: 1, pageSize: 200, sort: { field: 'id', direction: 'desc' } },
    }),
  );
  const filterBanks = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: { page: 1, pageSize: 100, sort: { field: 'id', direction: 'desc' } },
    }),
  );
  const comparisonSummary =
    filters.compare && period && !comparison.isError ? comparison.data?.summary : undefined;
  const rawInventory = inventory.data?.byCategory;
  const inventoryCategory = rawInventory
    ? {
        secondHand:
          filters.category === 'all' || filters.category === 'secondHand'
            ? rawInventory.secondHand
            : 0,
        new: filters.category === 'all' || filters.category === 'new' ? rawInventory.new : 0,
        accessory:
          filters.category === 'all' || filters.category === 'accessory'
            ? rawInventory.accessory
            : 0,
        total:
          filters.category === 'all'
            ? inventory.data!.total
            : filters.category === 'other'
              ? 0
              : rawInventory[filters.category],
      }
    : null;
  const comparisonReady =
    !filters.compare ||
    !period ||
    (!!comparison.data && !comparison.isFetching && !comparison.isError);
  const exportReady =
    validRange &&
    comparisonReady &&
    [summary, partners, customers, products, inventory, banks].every(
      (query) => !!query.data && !query.isFetching && !query.isError,
    );
  function exportCsv() {
    if (!summary.data || !exportReady) return;
    const summaryLabels: Record<string, string> = {
      totalAmount: 'مجموع مبلغ فاکتورها',
      totalRevenue: 'مبلغ فروش و خدمات',
      knownCostRevenue: 'درآمد فاکتورهای دارای هزینه',
      totalDiscount: 'تخفیف',
      totalPaid: 'خالص جریان وجه',
      totalOutstanding: 'خالص مانده',
      totalReceivable: 'مانده دریافتنی',
      totalPayable: 'مانده پرداختنی',
      totalIncome: 'دریافت وجه',
      totalExpense: 'پرداخت وجه',
      totalCost: 'هزینه ثبت‌شده',
      totalProfit: 'سود ناخالص ثبت‌شده',
      profitInvoiceCount: 'فاکتورهای دارای هزینه',
      unknownCostInvoiceCount: 'فاکتورهای بدون هزینه',
      overhead: 'هزینه‌های سربار (حقوق، کارگاه، خدمات)',
      legacyRepairExpense: 'هزینه تعمیر مصرفی',
      netProfit: 'سود خالص',
    };
    const rows: unknown[][] = [
      ['گزارش تحلیل', 'مقادیر پولی به تومان', 'منطقه زمانی: Asia/Tehran'],
      ['از تاریخ', filters.from || 'همه'],
      ['تا تاریخ', filters.to || 'همه'],
      ['نوع فاکتور', filters.type],
      ['وضعیت', filters.status],
      ['شناسه مشتری', filters.customer],
      ['شناسه بانک', filters.bank],
      ['دسته محصول (فقط محصولات و موجودی)', filters.category],
      [
        'تعریف',
        'فاکتورها بر اساس تاریخ تحویل (یا ثبت)؛ پرداخت‌ها بر اساس تاریخ پرداخت؛ سود فقط فاکتورهای دارای هزینه؛ موجودی فعلی مستقل از بازه',
      ],
      [],
      ['معیار', 'مقدار'],
      ...Object.entries(summary.data.summary).map(([key, value]) => [summaryLabels[key], value]),
      ...(comparisonSummary && period
        ? [
            [],
            ['مقایسه با بازه قبل', period.from, period.to],
            ['معیار', 'مقدار بازه قبل'],
            ...Object.entries(comparisonSummary).map(([key, value]) => [summaryLabels[key], value]),
          ]
        : []),
      [],
      [
        'تاریخ تهران',
        'مجموع فاکتور',
        'فروش و خدمات',
        'تعداد',
        'هزینه ثبت‌شده',
        'سود ثبت‌شده',
        'دریافت',
        'پرداخت',
      ],
      ...summary.data.byDay.map((d) => [
        d.date,
        d.total,
        d.revenue,
        d.count,
        d.cost,
        d.profit,
        d.income,
        d.expense,
      ]),
      [],
      [
        'محصولات برتر (حداکثر ۱۵)',
        'دسته',
        'تعداد فروش',
        'مبلغ فروش قبل از تخفیف فاکتور',
        'موجودی فعلی',
      ],
      ...(products.data?.data ?? []).map((p) => [
        p.name,
        getProductCategoryLabel(p.category),
        p.soldQty,
        p.soldAmount,
        p.currentQty,
      ]),
      [],
      ['مشتریان برتر (حداکثر ۵ در هر گروه)', 'همکار', 'تعداد فاکتور', 'مبلغ فاکتور'],
      ...[...(partners.data?.data ?? []), ...(customers.data?.data ?? [])].map((c) => [
        c.name,
        c.isPartner ? 'بله' : 'خیر',
        c.invoiceCount,
        c.totalAmount,
      ]),
      [],
      ['بانک', 'خالص وجه فاکتورها', 'مانده فعلی بانک'],
      ...(banks.data?.data ?? []).map((b) => [b.name, b.totalIn, b.balance]),
      [],
      ['ارزش فروش موجودی فعلی', 'مقدار'],
      ...Object.entries(inventoryCategory ?? {}).map(([key, value]) => [
        key === 'total' ? 'جمع کل' : getProductCategoryLabel(key),
        value,
      ]),
    ];
    const blob = new Blob(['\uFEFF', rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `analytics-${filters.from || 'all'}-${filters.to || 'all'}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const chartProps = {
    summaryLoading: summary.isPending,
    byDay: summary.data?.byDay ?? [],
    byType: summary.data?.byType ?? [],
    from: filters.from,
    to: filters.to,
    previousFrom: period?.from,
    previousTo: period?.to,
    previousDays: comparisonSummary ? comparison.data?.byDay : undefined,
  };
  const retryRankings = () => {
    void partners.refetch();
    void customers.refetch();
    void products.refetch();
  };
  const eligibleInvoices =
    (summary.data?.summary.profitInvoiceCount ?? 0) +
    (summary.data?.summary.unknownCostInvoiceCount ?? 0);
  const updatedAt = summary.dataUpdatedAt
    ? new Intl.DateTimeFormat('fa-IR', {
        timeZone: 'Asia/Tehran',
        hour: '2-digit',
        minute: '2-digit',
      }).format(summary.dataUpdatedAt)
    : null;
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 pb-6 text-right" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">تحلیل عملکرد فروشگاه</h1>
          <p className="text-sm text-muted-foreground">
            عملکرد بازه، موارد قابل پیگیری و وضعیت امروز فروشگاه.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 text-xs text-muted-foreground"
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                summary.isError
                  ? 'bg-destructive'
                  : summary.isFetching
                    ? 'animate-pulse bg-amber-500'
                    : 'bg-emerald-500',
              )}
            />
            {summary.isFetching
              ? 'در حال به‌روزرسانی…'
              : summary.isError
                ? 'خطا در دریافت گزارش'
                : updatedAt
                  ? `آخرین دریافت ${updatedAt}`
                  : 'گزارش بازه انتخابی'}
          </span>
          <Button variant="outline" size="sm" disabled={!exportReady} onClick={exportCsv}>
            <Download className="size-4" />
            خروجی CSV
          </Button>
        </div>
      </div>
      <AnalyticsFilters
        fromDate={filters.from}
        toDate={filters.to}
        typeFilter={filters.type}
        customerFilter={filters.customer}
        bankFilter={filters.bank}
        productCategoryFilter={filters.category}
        statusFilter={filters.status}
        onStatusFilterChange={(value) => update('status', value)}
        onFromDateChange={(value) => update('from', value)}
        onToDateChange={(value) => update('to', value)}
        onTypeFilterChange={(value) => update('type', value)}
        onCustomerFilterChange={(value) => update('customer', value)}
        onBankFilterChange={(value) => update('bank', value)}
        onProductCategoryFilterChange={(value) => update('category', value)}
        onResetFilters={() => setFilters(defaults())}
        customersOptions={filterCustomers.data?.data ?? []}
        banksOptions={filterBanks.data?.data ?? []}
        toolbar={
          <>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-1">
              {(
                [
                  { key: 'today', label: 'امروز' },
                  { key: '7d', label: '۷ روز' },
                  { key: '30d', label: '۳۰ روز' },
                  { key: 'month', label: 'ماه شمسی' },
                  { key: 'all', label: 'همه' },
                ] as const
              ).map((preset) => {
                const range = getDatePreset(preset.key);
                const active = filters.from === range.from && filters.to === range.to;
                return (
                  <Button
                    key={preset.key}
                    size="sm"
                    variant={active ? 'secondary' : 'ghost'}
                    aria-pressed={active}
                    className={cn('h-7 px-3 text-xs', active && 'bg-background shadow-sm')}
                    onClick={() => setFilters((current) => ({ ...current, ...range }))}
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </div>
            <Button
              size="sm"
              variant={filters.compare && period ? 'secondary' : 'ghost'}
              aria-pressed={filters.compare && !!period}
              disabled={!period}
              onClick={() => update('compare', !filters.compare)}
            >
              <GitCompareArrows className="size-3.5" />
              مقایسه با بازه قبل
            </Button>
          </>
        }
      />
      {!validRange && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          بازه تاریخ معتبر انتخاب کنید؛ تاریخ شروع باید قبل از پایان باشد.
        </p>
      )}
      {(filterCustomers.isError || filterBanks.isError) && (
        <QueryError
          message="گزینه‌های مشتری یا بانک بارگذاری نشدند."
          retry={() => {
            void filterCustomers.refetch();
            void filterBanks.refetch();
          }}
        />
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <p>
          مبالغ به تومان · تاریخ‌ها بر اساس تهران ·
          {filters.status === 'all'
            ? 'شامل پیش‌نویس و پرداخت‌شده'
            : filters.status === 'draft'
              ? 'فقط پیش‌نویس‌ها'
              : 'فقط پرداخت‌شده‌ها'}
        </p>
        <details className="group max-w-xl">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-primary">
            <Info className="size-3.5" />
            مبنای محاسبات
            <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
          </summary>
          <p className="mt-2 rounded-lg bg-muted/40 p-3 leading-relaxed">
            فاکتورهای لغوشده حذف شده‌اند. خرید و تعمیر مصرفی درآمد محسوب نمی‌شوند. سود فقط برای
            فاکتورهای دارای هزینه ثبت‌شده است و هزینه‌های عملیاتی را شامل نمی‌شود. جریان وجه بر اساس
            تاریخ فاکتور است. مانده‌ها فقط فاکتورهای بازه را شامل می‌شوند؛ موجودی و مانده بانک وضعیت
            فعلی‌اند.
          </p>
        </details>
      </div>
      {validRange &&
        (summary.isError ? (
          <QueryError
            message="داده‌های عملکرد بارگذاری نشدند."
            retry={() => {
              void summary.refetch();
            }}
          />
        ) : (
          <AnalyticsKpiCards
            loading={summary.isPending}
            summary={summary.data?.summary}
            previous={comparisonSummary}
          />
        ))}
      {validRange && filters.compare && period && comparison.isPending && (
        <p role="status" className="text-xs text-muted-foreground">
          در حال محاسبه بازه قبل…
        </p>
      )}
      {validRange && filters.compare && period && comparison.isError && (
        <QueryError
          message="مقایسه با بازه قبل بارگذاری نشد."
          retry={() => {
            void comparison.refetch();
          }}
        />
      )}
      <Tabs value={activeTab} onValueChange={setActiveTab} dir="rtl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <TabsList className="max-w-full overflow-x-auto" aria-label="بخش‌های تحلیل فروشگاه">
            <TabsTrigger value="overview">
              <LayoutDashboard className="size-4" />
              نمای کلی
            </TabsTrigger>
            <TabsTrigger value="sales">
              <ChartNoAxesCombined className="size-4" />
              فروش و مشتریان
            </TabsTrigger>
            <TabsTrigger value="finance">
              <Wallet className="size-4" />
              جریان وجه
            </TabsTrigger>
            <TabsTrigger value="inventory">
              <Package className="size-4" />
              موجودی امروز
            </TabsTrigger>
          </TabsList>
          <p className="text-xs text-muted-foreground">
            {activeTab === 'inventory'
              ? 'موجودی فعلی؛ مستقل از بازه فاکتورها'
              : activeTab === 'finance'
                ? 'دریافت، پرداخت و مانده حساب‌ها'
                : activeTab === 'sales'
                  ? 'جزئیات محصولات و مشتریان در بازه'
                  : 'خلاصه عملکرد و موارد قابل پیگیری'}
          </p>
        </div>
        <TabsContent value="overview">
          {validRange && !summary.isError && (
            <AnalyticsSummaryCharts
              {...chartProps}
              view="trend"
              sidePanel={
                <AnalyticsAttention
                  data={summary.data}
                  loading={summary.isPending}
                  onViewFinance={() => setActiveTab('finance')}
                />
              }
            />
          )}
          {products.isError || inventory.isError ? (
            <QueryError
              message="خلاصه محصولات یا موجودی بارگذاری نشد."
              retry={() => {
                void products.refetch();
                void inventory.refetch();
              }}
            />
          ) : (
            validRange && (
              <AnalyticsOverviewDetails
                products={products.data?.data ?? []}
                inventory={inventoryCategory}
                lowStock={inventory.data?.lowStock ?? []}
                productsLoading={products.isPending}
                inventoryLoading={inventory.isPending}
                onSales={() => setActiveTab('sales')}
                onInventory={() => setActiveTab('inventory')}
              />
            )
          )}
        </TabsContent>
        <TabsContent value="sales">
          {validRange && (
            <>
              {!summary.isError && (
                <div className="grid items-stretch gap-5 xl:grid-cols-3">
                  <div className="min-w-0 xl:col-span-2">
                    <AnalyticsSummaryCharts {...chartProps} view="types" />
                  </div>
                  <AnalyticsPanel
                    title="جزئیات فروش بازه"
                    description="فاکتورهای درآمدی؛ خرید و تعمیر مصرفی حذف شده‌اند"
                    className="h-full"
                  >
                    {summary.isPending ? (
                      <Skeleton className="h-64" />
                    ) : (
                      <div className="space-y-5">
                        <dl className="grid grid-cols-2 gap-4 border-b pb-4">
                          <div>
                            <dt className="text-xs text-muted-foreground">فاکتور درآمدی</dt>
                            <dd className="mt-1.5 text-xl font-semibold">
                              {formatRial(eligibleInvoices)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">میانگین مبلغ (تومان)</dt>
                            <dd className="mt-1.5 text-lg font-semibold">
                              {eligibleInvoices
                                ? formatRial(
                                    Math.round(
                                      summary.data!.summary.totalRevenue / eligibleInvoices,
                                    ),
                                  )
                                : '—'}
                            </dd>
                          </div>
                        </dl>
                        <p className="text-xs font-medium">سهم از مبلغ فروش و خدمات</p>
                        <ul className="space-y-4">
                          {(summary.data?.byType ?? [])
                            .filter((row) => row.revenue > 0)
                            .sort((a, b) => b.revenue - a.revenue)
                            .map((row) => {
                              const share = summary.data?.summary.totalRevenue
                                ? (row.revenue / summary.data.summary.totalRevenue) * 100
                                : 0;
                              return (
                                <li key={row.type}>
                                  <div className="mb-2 flex justify-between gap-3 text-xs">
                                    <span>{getInvoiceTypeLabel(row.type)}</span>
                                    <span className="font-medium">
                                      {formatRial(Math.round(share))}٪
                                    </span>
                                  </div>
                                  <div
                                    className="h-1.5 overflow-hidden rounded-full bg-muted"
                                    aria-hidden="true"
                                  >
                                    <div
                                      className="h-full rounded-full bg-primary/75"
                                      style={{ width: `${share}%` }}
                                    />
                                  </div>
                                </li>
                              );
                            })}
                        </ul>
                        {!summary.data?.summary.totalRevenue && (
                          <p className="text-xs text-muted-foreground">
                            فروش یا خدماتی در این بازه ثبت نشده است.
                          </p>
                        )}
                      </div>
                    )}
                  </AnalyticsPanel>
                </div>
              )}
              {partners.isError || customers.isError || products.isError ? (
                <QueryError
                  message="رتبه‌بندی محصولات یا مشتریان بارگذاری نشد."
                  retry={retryRankings}
                />
              ) : (
                <AnalyticsTopCustomersAndProducts
                  customersLoading={partners.isPending || customers.isPending}
                  partnerCustomers={partners.data?.data ?? []}
                  regularCustomers={customers.data?.data ?? []}
                  productsLoading={products.isPending}
                  topProducts={products.data?.data ?? []}
                  productsTitle={`محصولات پرفروش · ${filters.category === 'all' ? 'همه دسته‌ها' : getProductCategoryLabel(filters.category)} (حداکثر ۱۵)`}
                />
              )}
            </>
          )}
        </TabsContent>
        <TabsContent value="finance">
          {validRange && (
            <>
              {!summary.isError && (
                <div className="grid items-stretch gap-5 xl:grid-cols-3">
                  <div className="min-w-0 xl:col-span-2">
                    <AnalyticsSummaryCharts {...chartProps} view="cash" />
                  </div>
                  <AnalyticsFinanceDetails
                    summary={summary.data?.summary}
                    loading={summary.isPending}
                  />
                </div>
              )}
              <div className="grid items-stretch gap-5 xl:grid-cols-3">
                <div className="min-w-0 xl:col-span-2">
                  {banks.isError ? (
                    <QueryError
                      message="گزارش بانک‌ها بارگذاری نشد."
                      retry={() => {
                        void banks.refetch();
                      }}
                    />
                  ) : (
                    <AnalyticsBankDetails rows={banks.data?.data ?? []} loading={banks.isPending} />
                  )}
                </div>
                {!summary.isError && (
                  <AnalyticsAttention
                    data={summary.data}
                    loading={summary.isPending}
                    onViewFinance={() => setActiveTab('overview')}
                    actionLabel="نمای کلی"
                  />
                )}
              </div>
            </>
          )}
        </TabsContent>
        <TabsContent value="inventory">
          {inventory.isError ? (
            <QueryError
              message="موجودی فعلی بارگذاری نشد."
              retry={() => {
                void inventory.refetch();
              }}
            />
          ) : (
            <div className="grid items-stretch gap-5 xl:grid-cols-3">
              <div className="min-w-0 xl:col-span-2">
                <AnalyticsCategoryTotals
                  loading={inventory.isPending}
                  byCategory={inventoryCategory}
                  activeCategory={filters.category === 'all' ? null : filters.category}
                />
              </div>
              <AnalyticsPanel
                title="موجودی کم یا ناموجود"
                description="۳ عدد یا کمتر؛ حداکثر ۲۰ محصول با کمترین موجودی"
                className="h-full"
                action={<PackageX className="size-4 text-amber-600" />}
              >
                {inventory.isPending ? (
                  <Skeleton className="h-80" />
                ) : !inventory.data?.lowStock.length ? (
                  <div className="flex min-h-60 flex-col items-center justify-center gap-3 text-center">
                    <Package className="size-8 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      محصولی با موجودی کم در این دسته وجود ندارد.
                    </p>
                  </div>
                ) : (
                  <ul className="max-h-[420px] divide-y overflow-y-auto pe-1">
                    {inventory.data.lowStock.map((row) => (
                      <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                        <Link
                          className="min-w-0 truncate text-xs font-medium hover:text-primary hover:underline"
                          to={`/dashboard/products/${row.id}`}
                        >
                          {row.name}
                        </Link>
                        <span
                          className={cn(
                            'shrink-0 rounded-md px-2 py-1 text-xs',
                            row.qty <= 0
                              ? 'bg-destructive/10 text-destructive'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
                          )}
                        >
                          {row.qty <= 0 ? 'ناموجود' : `${formatRial(row.qty)} عدد`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-4 border-t pt-3 text-xs leading-relaxed text-muted-foreground">
                  مستقل از تاریخ، مشتری، بانک و وضعیت فاکتور؛ فقط دسته محصول اعمال می‌شود.
                </p>
              </AnalyticsPanel>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
