import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import z from 'zod'
import DashboardTitle from '@/components/dashboard-title'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { csvCell, getDatePreset, previousPeriod, tehranBoundary } from '@/lib/analytics-periods'
import { apiClient } from '@/server/api/client'
import { AnalyticsCategoryTotals, AnalyticsFilters, AnalyticsKpiCards, AnalyticsPanel, AnalyticsSummaryCharts, AnalyticsTopCustomersAndProducts, formatRial, getInvoiceTypeLabel, getProductCategoryLabel } from './parts'

const preferencesSchema = z.object({
  from: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['all', 'sell', 'service', 'repair', 'buy']),
  customer: z.union([z.literal('all'), z.number().int().positive()]),
  bank: z.union([z.literal('all'), z.number().int().positive()]),
  category: z.enum(['all', 'secondHand', 'new', 'accessory', 'other']),
  status: z.enum(['all', 'draft', 'paid']),
  compare: z.boolean(),
})
type Preferences = z.infer<typeof preferencesSchema>
const STORAGE_KEY = 'analytics-preferences-v1'
function defaults(): Preferences {
  return { ...getDatePreset('month'), type: 'all', customer: 'all', bank: 'all', category: 'all', status: 'all', compare: true }
}
function loadPreferences() {
  try {
    const parsed = preferencesSchema.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
    return parsed.success ? parsed.data : defaults()
  }
  catch {
    return defaults()
  }
}

function QueryError({ message, retry }: { message: string, retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <p>{message}</p>
      <Button variant="outline" size="sm" onClick={retry}>تلاش دوباره</Button>
    </div>
  )
}

export default function Analytics() {
  const [filters, setFilters] = useState(loadPreferences)
  const update = <K extends keyof Preferences>(key: K, value: Preferences[K]) => setFilters(current => ({ ...current, [key]: value }))
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(filters))
    }
    catch { /* The page remains usable when persistent storage is unavailable. */ }
  }, [filters])
  const validRange = (!filters.from || !filters.to || filters.from <= filters.to)
    && (!filters.from || Number.isFinite(Date.parse(filters.from))) && (!filters.to || Number.isFinite(Date.parse(filters.to)))
  const input = {
    fromDate: filters.from && validRange ? tehranBoundary(filters.from) : undefined,
    toDate: filters.to && validRange ? tehranBoundary(filters.to, true) : undefined,
    type: filters.type === 'all' ? undefined : filters.type,
    customerId: filters.customer === 'all' ? undefined : filters.customer,
    bankId: filters.bank === 'all' ? undefined : filters.bank,
    status: filters.status === 'all' ? undefined : filters.status,
  }
  const summary = useQuery({ ...apiClient.analytics.getSummary.queryOptions({ input }), enabled: validRange })
  const period = previousPeriod(filters.from, filters.to)
  const comparison = useQuery({
    ...apiClient.analytics.getSummary.queryOptions({ input: { ...input, fromDate: period ? tehranBoundary(period.from) : undefined, toDate: period ? tehranBoundary(period.to, true) : undefined } }),
    enabled: validRange && filters.compare && !!period,
  })
  const partners = useQuery({ ...apiClient.analytics.getCustomerAnalytics.queryOptions({ input: { ...input, isPartner: true, limit: 5 } }), enabled: validRange })
  const customers = useQuery({ ...apiClient.analytics.getCustomerAnalytics.queryOptions({ input: { ...input, isPartner: false, limit: 5 } }), enabled: validRange })
  const products = useQuery({ ...apiClient.analytics.getProductAnalytics.queryOptions({ input: { ...input, productCategory: filters.category === 'all' ? undefined : filters.category, limit: 15 } }), enabled: validRange })
  const inventory = useQuery(apiClient.analytics.getInventoryValueByCategory.queryOptions({ input: { productCategory: filters.category === 'all' ? undefined : filters.category } }))
  const banks = useQuery({ ...apiClient.analytics.getBankAnalytics.queryOptions({ input: { ...input, limit: 200 } }), enabled: validRange })
  const filterCustomers = useQuery(apiClient.customers.getCustomers.queryOptions({ input: { page: 1, pageSize: 200, sort: { field: 'id', direction: 'desc' } } }))
  const filterBanks = useQuery(apiClient.banks.getBanks.queryOptions({ input: { page: 1, pageSize: 100, sort: { field: 'id', direction: 'desc' } } }))
  const comparisonSummary = filters.compare && period && !comparison.isError ? comparison.data?.summary : undefined
  const rawInventory = inventory.data?.byCategory
  const inventoryCategory = rawInventory
    ? {
        secondHand: filters.category === 'all' || filters.category === 'secondHand' ? rawInventory.secondHand : 0,
        new: filters.category === 'all' || filters.category === 'new' ? rawInventory.new : 0,
        accessory: filters.category === 'all' || filters.category === 'accessory' ? rawInventory.accessory : 0,
        total: filters.category === 'all' ? inventory.data!.total : filters.category === 'other' ? 0 : rawInventory[filters.category],
      }
    : null
  const comparisonReady = !filters.compare || !period || (!!comparison.data && !comparison.isFetching && !comparison.isError)
  const exportReady = validRange && comparisonReady && [summary, partners, customers, products, inventory, banks].every(query => !!query.data && !query.isFetching && !query.isError)
  function exportCsv() {
    if (!summary.data || !exportReady)
      return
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
    }
    const rows: unknown[][] = [
      ['گزارش تحلیل', 'مقادیر پولی به تومان', 'منطقه زمانی: Asia/Tehran'],
      ['از تاریخ', filters.from || 'همه'],
      ['تا تاریخ', filters.to || 'همه'],
      ['نوع فاکتور', filters.type],
      ['وضعیت', filters.status],
      ['شناسه مشتری', filters.customer],
      ['شناسه بانک', filters.bank],
      ['دسته محصول (فقط محصولات و موجودی)', filters.category],
      ['تعریف', 'جریان وجه بر اساس تاریخ فاکتور؛ سود فقط فاکتورهای دارای هزینه؛ موجودی فعلی مستقل از بازه'],
      [],
      ['معیار', 'مقدار'],
      ...Object.entries(summary.data.summary).map(([key, value]) => [summaryLabels[key], value]),
      ...(comparisonSummary && period ? [[], ['مقایسه با بازه قبل', period.from, period.to], ['معیار', 'مقدار بازه قبل'], ...Object.entries(comparisonSummary).map(([key, value]) => [summaryLabels[key], value])] : []),
      [],
      ['تاریخ تهران', 'مجموع فاکتور', 'فروش و خدمات', 'تعداد', 'هزینه ثبت‌شده', 'سود ثبت‌شده', 'دریافت', 'پرداخت'],
      ...summary.data.byDay.map(d => [d.date, d.total, d.revenue, d.count, d.cost, d.profit, d.income, d.expense]),
      [],
      ['محصولات برتر (حداکثر ۱۵)', 'دسته', 'تعداد فروش', 'مبلغ فروش قبل از تخفیف فاکتور', 'موجودی فعلی'],
      ...(products.data?.data ?? []).map(p => [p.name, getProductCategoryLabel(p.category), p.soldQty, p.soldAmount, p.currentQty]),
      [],
      ['مشتریان برتر (حداکثر ۵ در هر گروه)', 'همکار', 'تعداد فاکتور', 'مبلغ فاکتور'],
      ...[...(partners.data?.data ?? []), ...(customers.data?.data ?? [])].map(c => [c.name, c.isPartner ? 'بله' : 'خیر', c.invoiceCount, c.totalAmount]),
      [],
      ['بانک', 'خالص وجه فاکتورها', 'مانده فعلی بانک'],
      ...(banks.data?.data ?? []).map(b => [b.name, b.totalIn, b.balance]),
      [],
      ['ارزش فروش موجودی فعلی', 'مقدار'],
      ...Object.entries(inventoryCategory ?? {}).map(([key, value]) => [key === 'total' ? 'جمع کل' : getProductCategoryLabel(key), value]),
    ]
    const blob = new Blob(['\uFEFF', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `analytics-${filters.from || 'all'}-${filters.to || 'all'}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="w-full space-y-6 text-right" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <DashboardTitle title="تحلیل عملکرد فروشگاه" description="فروش، سود ثبت‌شده، جریان وجه و موجودی؛ تاریخ‌ها بر اساس تهران." />
        <Button variant="outline" disabled={!exportReady} onClick={exportCsv}>خروجی CSV</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {([{ key: 'today', label: 'امروز' }, { key: '7d', label: '۷ روز اخیر' }, { key: '30d', label: '۳۰ روز اخیر' }, { key: 'month', label: 'ماه جاری شمسی' }, { key: 'all', label: 'همه زمان‌ها' }] as const).map(preset => <Button key={preset.key} size="sm" variant="outline" onClick={() => setFilters(current => ({ ...current, ...getDatePreset(preset.key) }))}>{preset.label}</Button>)}
        <Button size="sm" variant={filters.compare ? 'secondary' : 'outline'} aria-pressed={filters.compare} disabled={!period} onClick={() => update('compare', !filters.compare)}>مقایسه با بازه قبل</Button>
        <Select value={filters.status} onValueChange={value => update('status', value as Preferences['status'])}>
          <SelectTrigger className="w-44" aria-label="وضعیت فاکتور"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه به‌جز لغوشده</SelectItem>
            <SelectItem value="paid">پرداخت‌شده</SelectItem>
            <SelectItem value="draft">پیش‌نویس</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <AnalyticsFilters
        fromDate={filters.from}
        toDate={filters.to}
        typeFilter={filters.type}
        customerFilter={filters.customer}
        bankFilter={filters.bank}
        productCategoryFilter={filters.category}
        onFromDateChange={value => update('from', value)}
        onToDateChange={value => update('to', value)}
        onTypeFilterChange={value => update('type', value)}
        onCustomerFilterChange={value => update('customer', value)}
        onBankFilterChange={value => update('bank', value)}
        onProductCategoryFilterChange={value => update('category', value)}
        onResetFilters={() => setFilters(defaults())}
        customersOptions={filterCustomers.data?.data ?? []}
        banksOptions={filterBanks.data?.data ?? []}
      />
      {!validRange && <p role="alert" className="text-sm text-destructive">بازه تاریخ معتبر انتخاب کنید؛ تاریخ شروع باید قبل از پایان باشد.</p>}
      {(filterCustomers.isError || filterBanks.isError) && (
        <QueryError
          message="گزینه‌های مشتری یا بانک بارگذاری نشدند."
          retry={() => {
            void filterCustomers.refetch()
            void filterBanks.refetch()
          }}
        />
      )}
      {validRange && (
        <>
          <p className="text-xs text-muted-foreground">مبالغ فروش از فاکتورهای درآمدی محاسبه می‌شوند. در حالت «همه»، پیش‌نویس‌ها نیز شامل می‌شوند؛ فاکتورهای لغوشده حذف می‌شوند. مانده‌ها مربوط به فاکتورهای همین بازه‌اند.</p>
          {summary.isError
            ? <QueryError message="داده‌های عملکرد بارگذاری نشدند." retry={() => { void summary.refetch() }} />
            : (
                <>
                  <AnalyticsKpiCards loading={summary.isPending} summary={summary.data?.summary} previous={comparisonSummary} />
                  {filters.compare && period && comparison.isPending && <p role="status" className="text-xs text-muted-foreground">در حال محاسبه بازه قبل…</p>}
                  {filters.compare && period && comparison.isError && <QueryError message="مقایسه با بازه قبل بارگذاری نشد." retry={() => { void comparison.refetch() }} />}
                  <AnalyticsSummaryCharts summaryLoading={summary.isPending} byDay={summary.data?.byDay ?? []} byType={summary.data?.byType ?? []} from={filters.from} to={filters.to} previousFrom={period?.from} previousTo={period?.to} previousDays={comparisonSummary ? comparison.data?.byDay : undefined} />
                  <AnalyticsPanel title="نیازمند توجه در بازه انتخابی" description="حداکثر ۸ فاکتور اخیر دارای مانده یا هزینه ثبت‌نشده؛ برای بررسی روی فاکتور کلیک کنید.">
                    {summary.isPending
                      ? <Skeleton className="h-28" />
                      : !summary.data?.attention.length
                          ? <p className="text-sm text-muted-foreground">فاکتوری با مانده یا هزینه ثبت‌نشده در این بازه وجود ندارد.</p>
                          : (
                              <ul className="divide-y">
                                {summary.data.attention.map(row => (
                                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                                    <Link className="text-primary hover:underline" to={`/dashboard/invoices/${row.id}`}>
                                      فاکتور
                                      {formatRial(row.id)}
                                      {' '}
                                      ·
                                      {getInvoiceTypeLabel(row.type)}
                                    </Link>
                                    <div className="flex flex-wrap gap-3 text-xs">
                                      {row.outstanding > 0 && (
                                        <span>
                                          {row.isExpense ? 'پرداختنی' : 'دریافتنی'}
                                          :
                                          {' '}
                                          {formatRial(row.outstanding)}
                                          {' '}
                                          تومان
                                        </span>
                                      )}
                                      {row.missingCost && <span className="text-amber-600 dark:text-amber-400">هزینه ثبت نشده؛ سود نامشخص</span>}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                  </AnalyticsPanel>
                </>
              )}
          {(partners.isError || customers.isError || products.isError)
            ? (
                <QueryError
                  message="رتبه‌بندی محصولات یا مشتریان بارگذاری نشد."
                  retry={() => {
                    void partners.refetch()
                    void customers.refetch()
                    void products.refetch()
                  }}
                />
              )
            : <AnalyticsTopCustomersAndProducts customersLoading={partners.isPending || customers.isPending} partnerCustomers={partners.data?.data ?? []} regularCustomers={customers.data?.data ?? []} productsLoading={products.isPending} topProducts={products.data?.data ?? []} productsTitle={`محصولات پرفروش (حداکثر ۱۵) · ${filters.category === 'all' ? 'همه دسته‌ها' : getProductCategoryLabel(filters.category)}`} />}
          {banks.isError
            ? <QueryError message="گزارش بانک‌ها بارگذاری نشد." retry={() => { void banks.refetch() }} />
            : (
                <AnalyticsPanel title="جریان وجه بانک‌ها" description="خالص دریافت و پرداخت فاکتورهای بازه؛ مانده فعلی بانک مستقل از بازه است.">
                  {banks.isPending
                    ? <Skeleton className="h-24" />
                    : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-right text-sm">
                            <thead>
                              <tr className="border-b text-xs text-muted-foreground">
                                <th className="p-3">بانک</th>
                                <th className="p-3">فاکتور در بازه</th>
                                <th className="p-3">خالص وجه (تومان)</th>
                                <th className="p-3">مانده فعلی (تومان)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(banks.data?.data ?? []).map(row => (
                                <tr key={row.id} className="border-b last:border-0">
                                  <td className="p-3">{row.name}</td>
                                  <td className="p-3">{formatRial(row.invoiceCount)}</td>
                                  <td className="p-3">{formatRial(row.totalIn)}</td>
                                  <td className="p-3">{formatRial(row.balance)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {!banks.data?.data.length && <p className="p-4 text-sm text-muted-foreground">بانکی ثبت نشده است.</p>}
                        </div>
                      )}
                </AnalyticsPanel>
              )}
        </>
      )}
      {inventory.isError
        ? <QueryError message="موجودی فعلی بارگذاری نشد." retry={() => { void inventory.refetch() }} />
        : (
            <>
              <AnalyticsCategoryTotals loading={inventory.isPending} byCategory={inventoryCategory} activeCategory={filters.category === 'all' ? null : filters.category} />
              <AnalyticsPanel title="موجودی کم یا ناموجود" description="موجودی فعلی، مستقل از بازه، مشتری، بانک و نوع فاکتور · آستانه: ۳ عدد یا کمتر · حداکثر ۲۰ محصول">
                {inventory.isPending
                  ? <Skeleton className="h-24" />
                  : !inventory.data?.lowStock.length
                      ? <p className="text-sm text-muted-foreground">محصولی با موجودی کم در این دسته وجود ندارد.</p>
                      : (
                          <ul className="grid gap-3 sm:grid-cols-2">
                            {inventory.data.lowStock.map(row => (
                              <li key={row.id} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                                <Link className="text-primary hover:underline" to={`/dashboard/products/${row.id}`}>{row.name}</Link>
                                <span className={row.qty <= 0 ? 'text-destructive' : 'text-muted-foreground'}>{row.qty <= 0 ? 'ناموجود' : `${formatRial(row.qty)} عدد`}</span>
                              </li>
                            ))}
                          </ul>
                        )}
              </AnalyticsPanel>
            </>
          )}
    </div>
  )
}
