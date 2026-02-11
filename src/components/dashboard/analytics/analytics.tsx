import type { ApiClientOutputs } from '@/server/api/client'
import { RiArrowDownSLine } from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { parseLocalDate, toLocalDateString } from '@/lib/utils'
import { apiClient } from '@/server/api/client'

type CustomerAnalyticsRow = ApiClientOutputs['analytics']['getCustomerAnalytics']['data'][number]
type ProductAnalyticsRow = ApiClientOutputs['analytics']['getProductAnalytics']['data'][number]
type BankAnalyticsRow = ApiClientOutputs['analytics']['getBankAnalytics']['data'][number]

function getDefaultDateRange() {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 30)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  return { from: fmt(from), to: fmt(to) }
}

export default function Analytics() {
  const [fromDate, setFromDate] = useState(() => getDefaultDateRange().from)
  const [toDate, setToDate] = useState(() => getDefaultDateRange().to)
  const [typeFilter, setTypeFilter] = useState<'all' | 'sell' | 'service' | 'repair' | 'buy'>('all')

  const fromDateValue = fromDate ? new Date(`${fromDate}T00:00:00`) : undefined
  const toDateValue = toDate ? new Date(`${toDate}T23:59:59`) : undefined

  const { data: summaryData, isLoading: summaryLoading } = useQuery(
    apiClient.analytics.getSummary.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        type: typeFilter === 'all' ? undefined : typeFilter,
      },
    }),
  )

  const { data: customersData, isLoading: customersLoading } = useQuery(
    apiClient.analytics.getCustomerAnalytics.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        limit: 20,
      },
    }),
  )

  const { data: productsData, isLoading: productsLoading } = useQuery(
    apiClient.analytics.getProductAnalytics.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        limit: 20,
      },
    }),
  )

  const { data: banksData, isLoading: banksLoading } = useQuery(
    apiClient.analytics.getBankAnalytics.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        limit: 20,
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

  const formatRial = (v: number) => new Intl.NumberFormat('fa-IR').format(v)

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

      <Card
        size="sm"
        className="shadow-sm bg-linear-to-b from-background to-muted/40"
      >
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>فیلترها</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 text-xs">
            <span>از تاریخ</span>
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 w-40 justify-between text-right font-normal"
                >
                  <span className="truncate">
                    {fromDate
                      ? parseLocalDate(fromDate).toLocaleDateString('fa-IR')
                      : 'انتخاب تاریخ'}
                  </span>
                  <RiArrowDownSLine className="size-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto overflow-hidden p-0">
                <Calendar
                  mode="single"
                  captionLayout="dropdown"
                  selected={fromDate ? parseLocalDate(fromDate) : undefined}
                  onSelect={(date) => {
                    if (!date)
                      return
                    setFromDate(toLocalDateString(date))
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div className="flex flex-col gap-1 text-xs">
            <span>تا تاریخ</span>
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 w-40 justify-between text-right font-normal"
                >
                  <span className="truncate">
                    {toDate
                      ? parseLocalDate(toDate).toLocaleDateString('fa-IR')
                      : 'انتخاب تاریخ'}
                  </span>
                  <RiArrowDownSLine className="size-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto overflow-hidden p-0">
                <Calendar
                  mode="single"
                  captionLayout="dropdown"
                  selected={toDate ? parseLocalDate(toDate) : undefined}
                  onSelect={(date) => {
                    if (!date)
                      return
                    setToDate(toLocalDateString(date))
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div className="flex flex-col gap-1 text-xs">
            <span>نوع فاکتور</span>
            <Select
              value={typeFilter}
              onValueChange={v => setTypeFilter(v as any)}
            >
              <SelectTrigger className="w-40 text-right h-8">
                <SelectValue placeholder="همه انواع" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه</SelectItem>
                <SelectItem value="sell">فروش</SelectItem>
                <SelectItem value="service">سرویس</SelectItem>
                <SelectItem value="repair">تعمیر</SelectItem>
                <SelectItem value="buy">خرید</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="ms-auto flex items-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const { from, to } = getDefaultDateRange()
                setFromDate(from)
                setToDate(to)
                setTypeFilter('all')
              }}
            >
              ریست فیلترها
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-4">
        <Card size="sm" className="shadow-sm">
          <CardHeader>
            <CardTitle>مجموع مبلغ فاکتورها</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold text-right">
            {formatRial(totalAmount)}
            {' '}
            <span className="text-[10px] text-muted-foreground">تومان</span>
          </CardContent>
        </Card>
        <Card size="sm" className="shadow-sm">
          <CardHeader>
            <CardTitle>مجموع تخفیف</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold text-right">
            {formatRial(totalDiscount)}
            {' '}
            <span className="text-[10px] text-muted-foreground">تومان</span>
          </CardContent>
        </Card>
        <Card size="sm" className="shadow-sm">
          <CardHeader>
            <CardTitle>مجموع دریافت‌شده</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold text-right">
            {formatRial(totalPaid)}
            {' '}
            <span className="text-[10px] text-muted-foreground">تومان</span>
          </CardContent>
        </Card>
        <Card size="sm" className="shadow-sm">
          <CardHeader>
            <CardTitle>مجموع مانده پرداخت</CardTitle>
          </CardHeader>
          <CardContent className="text-xl font-bold text-right">
            {formatRial(totalOutstanding)}
            {' '}
            <span className="text-[10px] text-muted-foreground">تومان</span>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>روند مبلغ فاکتورها در زمان</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            {summaryLoading
              ? (
                  <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
                )
              : byDay.length === 0
                ? (
                    <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                  )
                : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={byDay}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="date" />
                        <YAxis tickFormatter={v => formatRial(v as number)} />
                        <Tooltip
                          formatter={value => `${formatRial(value as number)} تومان`}
                          labelFormatter={label => `تاریخ: ${label as string}`}
                        />
                        <Line type="monotone" dataKey="total" stroke="#2563eb" dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>مبلغ فاکتورها بر اساس نوع</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            {summaryLoading
              ? (
                  <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
                )
              : byType.length === 0
                ? (
                    <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                  )
                : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={byType}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="type" />
                        <YAxis tickFormatter={v => formatRial(v as number)} />
                        <Tooltip
                          formatter={value => `${formatRial(value as number)} تومان`}
                          labelFormatter={label => `نوع: ${label as string}`}
                        />
                        <Bar dataKey="total" fill="#0f766e" />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>مشتریان همکار برتر (۱۵ نفر)</CardTitle>
          </CardHeader>
          <CardContent>
            {customersLoading
              ? (
                  <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
                )
              : partnerCustomers.length === 0
                ? (
                    <p className="text-xs text-muted-foreground">مشتری همکار در این بازه وجود ندارد.</p>
                  )
                : (
                    <Table className="border" dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right text-[11px]">مشتری</TableHead>
                          <TableHead className="text-right text-[11px]">شماره تماس</TableHead>
                          <TableHead className="text-right text-[11px]">تعداد فاکتور</TableHead>
                          <TableHead className="text-right text-[11px]">مبلغ کل</TableHead>
                          <TableHead className="text-right text-[11px]">آخرین خرید</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {partnerCustomers.map(row => (
                          <TableRow key={row.id}>
                            <TableCell className="text-right text-xs">
                              <Link
                                to={`/dashboard/customers/${row.id}`}
                                className="font-semibold text-primary hover:underline"
                              >
                                {row.name}
                              </Link>
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.phone ?? '-'}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.invoiceCount}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {formatRial(row.totalAmount)}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.lastInvoiceDate
                                ? new Date(row.lastInvoiceDate).toLocaleDateString('fa-IR')
                                : '-'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>مشتریان عادی برتر (۱۵ نفر)</CardTitle>
          </CardHeader>
          <CardContent>
            {customersLoading
              ? (
                  <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
                )
              : regularCustomers.length === 0
                ? (
                    <p className="text-xs text-muted-foreground">مشتری عادی در این بازه وجود ندارد.</p>
                  )
                : (
                    <Table className="border" dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right text-[11px]">مشتری</TableHead>
                          <TableHead className="text-right text-[11px]">شماره تماس</TableHead>
                          <TableHead className="text-right text-[11px]">تعداد فاکتور</TableHead>
                          <TableHead className="text-right text-[11px]">مبلغ کل</TableHead>
                          <TableHead className="text-right text-[11px]">آخرین خرید</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {regularCustomers.map(row => (
                          <TableRow key={row.id}>
                            <TableCell className="text-right text-xs">
                              <Link
                                to={`/dashboard/customers/${row.id}`}
                                className="font-semibold text-primary hover:underline"
                              >
                                {row.name}
                              </Link>
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.phone ?? '-'}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.invoiceCount}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {formatRial(row.totalAmount)}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.lastInvoiceDate
                                ? new Date(row.lastInvoiceDate).toLocaleDateString('fa-IR')
                                : '-'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>محصولات پرفروش</CardTitle>
          </CardHeader>
          <CardContent>
            {productsLoading
              ? (
                  <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
                )
              : (productsData?.data?.length ?? 0) === 0
                  ? (
                      <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                    )
                  : (
                      <Table className="border" dir="rtl">
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-right text-[11px]">محصول</TableHead>
                            <TableHead className="text-right text-[11px]">دسته‌بندی</TableHead>
                            <TableHead className="text-right text-[11px]">تعداد فروش</TableHead>
                            <TableHead className="text-right text-[11px]">مبلغ فروش</TableHead>
                            <TableHead className="text-right text-[11px]">موجودی فعلی</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(productsData?.data ?? []).map((row: ProductAnalyticsRow) => (
                            <TableRow key={row.id}>
                              <TableCell className="text-right text-xs">
                                {row.name}
                              </TableCell>
                              <TableCell className="text-right text-xs">
                                {row.category}
                              </TableCell>
                              <TableCell className="text-right text-xs">
                                {row.soldQty}
                              </TableCell>
                              <TableCell className="text-right text-xs">
                                {formatRial(row.soldAmount)}
                              </TableCell>
                              <TableCell className="text-right text-xs">
                                {row.currentQty}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>وضعیت بانک‌ها / نقدینگی</CardTitle>
        </CardHeader>
        <CardContent>
          {banksLoading
            ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
              )
            : (banksData?.data?.length ?? 0) === 0
                ? (
                    <p className="text-xs text-muted-foreground">داده‌ای برای این بازه وجود ندارد.</p>
                  )
                : (
                    <Table className="border" dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right text-[11px]">حساب بانکی</TableHead>
                          <TableHead className="text-right text-[11px]">موجودی فعلی</TableHead>
                          <TableHead className="text-right text-[11px]">تعداد فاکتور</TableHead>
                          <TableHead className="text-right text-[11px]">ورودی در بازه</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(banksData?.data ?? []).map((row: BankAnalyticsRow) => (
                          <TableRow key={row.id}>
                            <TableCell className="text-right text-xs">
                              {row.name}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {formatRial(row.balance)}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {row.invoiceCount}
                            </TableCell>
                            <TableCell className="text-right text-xs">
                              {formatRial(row.totalIn)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
        </CardContent>
      </Card>
    </div>
  )
}
