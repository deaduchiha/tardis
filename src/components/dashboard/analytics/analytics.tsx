import type {
  CustomerAnalyticsRow,
  ProductAnalyticsRow,
} from './parts'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { apiClient } from '@/server/api/client'
import {
  AnalyticsCategoryTotals,
  AnalyticsFilters,
  AnalyticsKpiCards,
  AnalyticsSummaryCharts,
  AnalyticsTopCustomersAndProducts,
  getDefaultDateRange,
} from './parts'

export default function Analytics() {
  const [fromDate, setFromDate] = useState(() => getDefaultDateRange().from)
  const [toDate, setToDate] = useState(() => getDefaultDateRange().to)
  const [typeFilter, setTypeFilter] = useState<'all' | 'sell' | 'service' | 'repair' | 'buy'>('all')
  const [customerFilter, setCustomerFilter] = useState<number | 'all'>('all')
  const [bankFilter, setBankFilter] = useState<number | 'all'>('all')
  const [productCategoryFilter, setProductCategoryFilter] = useState<'all' | 'secondHand' | 'new' | 'accessory'>('all')

  const fromDateValue = fromDate ? new Date(`${fromDate}T00:00:00`) : undefined
  const toDateValue = toDate ? new Date(`${toDate}T23:59:59`) : undefined

  const { data: summaryData, isLoading: summaryLoading } = useQuery(
    apiClient.analytics.getSummary.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        type: typeFilter === 'all' ? undefined : typeFilter,
        customerId: customerFilter === 'all' ? undefined : customerFilter,
        bankId: bankFilter === 'all' ? undefined : bankFilter,
      },
    }),
  )

  const baseCustomerInput = {
    fromDate: fromDateValue,
    toDate: toDateValue,
    type: typeFilter === 'all' ? undefined : typeFilter,
    customerId: customerFilter === 'all' ? undefined : customerFilter,
    bankId: bankFilter === 'all' ? undefined : bankFilter,
    limit: 5,
  }
  const { data: partnerCustomersData, isLoading: partnerCustomersLoading } = useQuery(
    apiClient.analytics.getCustomerAnalytics.queryOptions({
      input: { ...baseCustomerInput, isPartner: true },
    }),
  )
  const { data: regularCustomersData, isLoading: regularCustomersLoading } = useQuery(
    apiClient.analytics.getCustomerAnalytics.queryOptions({
      input: { ...baseCustomerInput, isPartner: false },
    }),
  )
  const customersLoading = partnerCustomersLoading || regularCustomersLoading
  const partnerCustomers = (partnerCustomersData?.data ?? []) as CustomerAnalyticsRow[]
  const regularCustomers = (regularCustomersData?.data ?? []) as CustomerAnalyticsRow[]

  const { data: productsData, isLoading: productsLoading } = useQuery(
    apiClient.analytics.getProductAnalytics.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        customerId: customerFilter === 'all' ? undefined : customerFilter,
        bankId: bankFilter === 'all' ? undefined : bankFilter,
        limit: 20,
      },
    }),
  )

  const { data: inventoryByCategoryData, isLoading: inventoryByCategoryLoading } = useQuery(
    apiClient.analytics.getInventoryValueByCategory.queryOptions({ input: {} }),
  )

  const { data: filterCustomersData } = useQuery(
    apiClient.customers.getCustomers.queryOptions({
      input: {
        page: 1,
        pageSize: 200,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const { data: filterBanksData } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 100,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const totalAmount = summaryData?.summary.totalAmount ?? 0
  const totalDiscount = summaryData?.summary.totalDiscount ?? 0
  const totalPaid = summaryData?.summary.totalPaid ?? 0
  const totalOutstanding = summaryData?.summary.totalOutstanding ?? 0
  const totalCost = summaryData?.summary.totalCost ?? 0
  const totalProfit = summaryData?.summary.totalProfit ?? 0
  const byType = summaryData?.byType ?? []
  const byDay = summaryData?.byDay ?? []

  const productRows = (productsData?.data ?? []) as ProductAnalyticsRow[]
  const topProducts = productRows
    .filter(p => (p.soldQty ?? 0) > 0 || (p.soldAmount ?? 0) > 0)
    .filter(p => productCategoryFilter === 'all' || p.category === productCategoryFilter)
    .slice(0, 15)

  return (
    <div className="flex min-h-svh flex-col gap-8 bg-background p-6" dir="rtl">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">داشبورد تحلیل فروش</h1>
        <p className="text-sm text-muted-foreground">
          نمای کلی عملکرد فروش، مشتریان، محصولات و بانک‌ها در بازه انتخابی.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">فیلترها</h2>
        <AnalyticsFilters
          fromDate={fromDate}
          toDate={toDate}
          typeFilter={typeFilter}
          customerFilter={customerFilter}
          bankFilter={bankFilter}
          productCategoryFilter={productCategoryFilter}
          onFromDateChange={setFromDate}
          onToDateChange={setToDate}
          onTypeFilterChange={setTypeFilter}
          onCustomerFilterChange={setCustomerFilter}
          onBankFilterChange={setBankFilter}
          onProductCategoryFilterChange={setProductCategoryFilter}
          onResetFilters={() => {
            const { from, to } = getDefaultDateRange()
            setFromDate(from)
            setToDate(to)
            setTypeFilter('all')
            setCustomerFilter('all')
            setBankFilter('all')
            setProductCategoryFilter('all')
          }}
          customersOptions={(filterCustomersData?.data ?? [])}
          banksOptions={(filterBanksData?.data ?? [])}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">خلاصه بازه</h2>
        <AnalyticsKpiCards
          totalAmount={totalAmount}
          totalDiscount={totalDiscount}
          totalPaid={totalPaid}
          totalOutstanding={totalOutstanding}
          totalCost={totalCost}
          totalProfit={totalProfit}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">روند و نمودارها</h2>
        <AnalyticsSummaryCharts
          summaryLoading={summaryLoading}
          byDay={byDay}
          byType={byType}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">ارزش موجودی به تفکیک دسته</h2>
        <AnalyticsCategoryTotals
          loading={inventoryByCategoryLoading}
          byCategory={inventoryByCategoryData?.byCategory ? { ...inventoryByCategoryData.byCategory, total: inventoryByCategoryData.total } : null}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">مشتریان و محصولات برتر</h2>
        <AnalyticsTopCustomersAndProducts
          customersLoading={customersLoading}
          partnerCustomers={partnerCustomers}
          regularCustomers={regularCustomers}
          productsLoading={productsLoading}
          topProducts={topProducts}
        />
      </section>
    </div>
  )
}
