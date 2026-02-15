import type {
  BankAnalyticsRow,
  CustomerAnalyticsRow,
  ProductAnalyticsRow,
} from './parts'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { apiClient } from '@/server/api/client'
import {
  AnalyticsBanksSection,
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

  const { data: customersData, isLoading: customersLoading } = useQuery(
    apiClient.analytics.getCustomerAnalytics.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        customerId: customerFilter === 'all' ? undefined : customerFilter,
        bankId: bankFilter === 'all' ? undefined : bankFilter,
        limit: 20,
      },
    }),
  )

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

  const { data: banksData, isLoading: banksLoading } = useQuery(
    apiClient.analytics.getBankAnalytics.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        customerId: customerFilter === 'all' ? undefined : customerFilter,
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
  const byType = summaryData?.byType ?? []
  const byDay = summaryData?.byDay ?? []

  const customerRows = (customersData?.data ?? []) as CustomerAnalyticsRow[]
  const meaningfulCustomers = customerRows.filter(
    c => (c.invoiceCount ?? 0) > 0 && (c.totalAmount ?? 0) > 0,
  )
  const partnerCustomers = meaningfulCustomers.filter(c => c.isPartner).slice(0, 15)
  const regularCustomers = meaningfulCustomers.filter(c => !c.isPartner).slice(0, 15)

  const productRows = (productsData?.data ?? []) as ProductAnalyticsRow[]
  const topProducts = productRows
    .filter(p => (p.soldQty ?? 0) > 0 || (p.soldAmount ?? 0) > 0)
    .filter(p => productCategoryFilter === 'all' || p.category === productCategoryFilter)
    .slice(0, 15)

  return (
    <div className="flex min-h-svh flex-col gap-6 bg-background p-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">داشبورد تحلیل فروش</h1>
          <p className="text-xs text-muted-foreground">
            نمای کلی عملکرد فروش، مشتریان، محصولات و بانک‌ها در بازه انتخابی.
          </p>
        </div>
      </div>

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

      <AnalyticsKpiCards
        totalAmount={totalAmount}
        totalDiscount={totalDiscount}
        totalPaid={totalPaid}
        totalOutstanding={totalOutstanding}
      />

      <AnalyticsCategoryTotals
        loading={inventoryByCategoryLoading}
        byCategory={inventoryByCategoryData?.byCategory ? { ...inventoryByCategoryData.byCategory, total: inventoryByCategoryData.total } : null}
      />

      <AnalyticsSummaryCharts
        summaryLoading={summaryLoading}
        byDay={byDay}
        byType={byType}
      />

      <AnalyticsTopCustomersAndProducts
        customersLoading={customersLoading}
        partnerCustomers={partnerCustomers}
        regularCustomers={regularCustomers}
        productsLoading={productsLoading}
        topProducts={topProducts}
      />

      <AnalyticsBanksSection
        banksLoading={banksLoading}
        banks={(banksData?.data ?? []) as BankAnalyticsRow[]}
      />
    </div>
  )
}
