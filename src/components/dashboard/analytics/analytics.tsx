import type {
  CustomerAnalyticsRow,
  ProductAnalyticsRow,
} from './parts'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import DashboardTitle from '@/components/dashboard-title'
import { apiClient } from '@/server/api/client'
import {
  AnalyticsCategoryTotals,
  AnalyticsFilters,
  AnalyticsKpiCards,
  AnalyticsSummaryCharts,
  AnalyticsTopCustomersAndProducts,
  getDefaultDateRange,
  getProductCategoryLabel,
} from './parts'

type ProductCategoryFilter = 'all' | 'secondHand' | 'new' | 'accessory' | 'other'

export default function Analytics() {
  const [fromDate, setFromDate] = useState(() => getDefaultDateRange().from)
  const [toDate, setToDate] = useState(() => getDefaultDateRange().to)
  const [typeFilter, setTypeFilter] = useState<'all' | 'sell' | 'service' | 'repair' | 'buy'>('all')
  const [customerFilter, setCustomerFilter] = useState<number | 'all'>('all')
  const [bankFilter, setBankFilter] = useState<number | 'all'>('all')
  const [productCategoryFilter, setProductCategoryFilter] = useState<ProductCategoryFilter>('all')

  const fromDateValue = useMemo(
    () => (fromDate ? new Date(`${fromDate}T00:00:00`) : undefined),
    [fromDate],
  )
  const toDateValue = useMemo(
    () => (toDate ? new Date(`${toDate}T23:59:59`) : undefined),
    [toDate],
  )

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
        productCategory: productCategoryFilter === 'all' ? undefined : productCategoryFilter,
        limit: 50,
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

  const inventoryByCategory = useMemo(() => {
    const raw = inventoryByCategoryData?.byCategory
    if (!raw)
      return null

    if (productCategoryFilter === 'all') {
      return { ...raw, total: inventoryByCategoryData.total }
    }

    // متفرقه has no stocked inventory
    if (productCategoryFilter === 'other') {
      return { secondHand: 0, new: 0, accessory: 0, total: 0 }
    }

    const value = raw[productCategoryFilter] ?? 0
    return {
      secondHand: productCategoryFilter === 'secondHand' ? value : 0,
      new: productCategoryFilter === 'new' ? value : 0,
      accessory: productCategoryFilter === 'accessory' ? value : 0,
      total: value,
    }
  }, [inventoryByCategoryData, productCategoryFilter])

  const productsPanelTitle = productCategoryFilter === 'all'
    ? 'محصولات پرفروش (۱۵ مورد)'
    : `محصولات پرفروش — ${getProductCategoryLabel(productCategoryFilter)}`

  return (
    <div className="w-full space-y-6 text-right" dir="rtl">
      <DashboardTitle
        title="داشبورد تحلیل فروش"
        description="نمای کلی عملکرد فروش، مشتریان، محصولات و بانک‌ها در بازه انتخابی."
      />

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
        totalCost={totalCost}
        totalProfit={totalProfit}
      />

      <AnalyticsSummaryCharts
        summaryLoading={summaryLoading}
        byDay={byDay}
        byType={byType}
      />

      <AnalyticsCategoryTotals
        loading={inventoryByCategoryLoading}
        byCategory={inventoryByCategory}
        activeCategory={productCategoryFilter === 'all' ? null : productCategoryFilter}
      />

      <AnalyticsTopCustomersAndProducts
        customersLoading={customersLoading}
        partnerCustomers={partnerCustomers}
        regularCustomers={regularCustomers}
        productsLoading={productsLoading}
        topProducts={topProducts}
        productsTitle={productsPanelTitle}
      />
    </div>
  )
}
