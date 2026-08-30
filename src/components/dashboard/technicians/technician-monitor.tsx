import { RiArrowDownSLine } from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import DashboardTitle from '@/components/dashboard-title'
import { formatRial, getDefaultDateRange } from '@/components/dashboard/analytics/parts/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn, parseLocalDate, toLocalDateString } from '@/lib/utils'
import { apiClient } from '@/server/api/client'

function formatDate(d: Date | null | undefined) {
  if (!d)
    return '—'
  return d.toLocaleDateString('fa-IR', { dateStyle: 'medium' })
}

function statusBadge(status: string) {
  if (status === 'pending')
    return <Badge variant="secondary">در انتظار</Badge>
  if (status === 'accepted')
    return <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">پذیرفته</Badge>
  if (status === 'rejected')
    return <Badge variant="destructive">رد شده</Badge>
  return <Badge variant="outline">{status}</Badge>
}

function typeLabel(type: string) {
  return type === 'service' ? 'سرویس' : 'تعمیر'
}

function KpiCard({
  title,
  value,
  suffix,
  className,
}: {
  title: string
  value: string | number
  suffix?: string
  className?: string
}) {
  return (
    <Card className={cn('border shadow-sm ring-1 ring-border/50', className)}>
      <CardContent className="space-y-1 p-4 text-right">
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
        <p className="text-xl font-bold leading-tight  s">
          {value}
          {suffix
            ? (
                <>
                  {' '}
                  <span className="text-xs font-normal text-muted-foreground">{suffix}</span>
                </>
              )
            : null}
        </p>
      </CardContent>
    </Card>
  )
}

export default function TechnicianMonitor() {
  const defaults = getDefaultDateRange()
  const [fromDate, setFromDate] = useState(defaults.from)
  const [toDate, setToDate] = useState(defaults.to)
  const [technicianFilter, setTechnicianFilter] = useState<number | 'all'>('all')

  const fromDateValue = fromDate ? parseLocalDate(fromDate) : undefined
  const toDateValue = toDate
    ? (() => {
        const d = parseLocalDate(toDate)
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59)
      })()
    : undefined

  const { data, isLoading } = useQuery(
    apiClient.technicianMonitor.getOverview.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        technicianId: technicianFilter === 'all' ? undefined : technicianFilter,
        recentLimit: 40,
      },
    }),
  )

  const kpis = data?.kpis
  const byTechnician = data?.byTechnician ?? []
  const byPart = data?.byPart ?? []
  const recentRequests = data?.recentRequests ?? []
  const recentToolUsages = data?.recentToolUsages ?? []
  const technicians = data?.filterOptions.technicians ?? []

  return (
    <div className="space-y-6" dir="rtl">
      <DashboardTitle
        title="مانیتور تکنسین"
        description="فعالیت درخواست‌ها و مصرف قطعات هر تکنسین — فقط برای ادمین"
      />

      <Card className="border shadow-sm ring-1 ring-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">فیلترها</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">از تاریخ</span>
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full justify-between text-right font-normal"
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

          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">تا تاریخ</span>
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full justify-between text-right font-normal"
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

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">تکنسین</label>
            <Select
              value={technicianFilter === 'all' ? 'all' : String(technicianFilter)}
              onValueChange={v => setTechnicianFilter(v === 'all' ? 'all' : Number(v))}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="همه تکنسین‌ها" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه تکنسین‌ها</SelectItem>
                {technicians.map(t => (
                  <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {isLoading
        ? (
            <p className="text-sm text-muted-foreground">در حال بارگذاری...</p>
          )
        : (
            <>
              <div className="space-y-2">
                <h2 className="px-1 text-sm font-semibold text-muted-foreground">درخواست‌ها</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <KpiCard title="کل درخواست‌ها" value={kpis?.requestTotal ?? 0} suffix="عدد" />
                  <KpiCard title="در انتظار" value={kpis?.pending ?? 0} suffix="عدد" />
                  <KpiCard title="پذیرفته" value={kpis?.accepted ?? 0} suffix="عدد" />
                  <KpiCard title="رد شده" value={kpis?.rejected ?? 0} suffix="عدد" />
                  <KpiCard
                    title="میانگین زمان بررسی"
                    value={kpis?.avgReviewHours != null ? kpis.avgReviewHours : '—'}
                    suffix={kpis?.avgReviewHours != null ? 'ساعت' : undefined}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="px-1 text-sm font-semibold text-muted-foreground">مصرف قطعات</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <KpiCard title="ردیف مصرف" value={kpis?.toolUsagesCount ?? 0} suffix="ردیف" />
                  <KpiCard title="جمع تعداد" value={kpis?.toolQtySum ?? 0} suffix="عدد" />
                  <KpiCard title="هزینه خرید" value={formatRial(kpis?.toolBuyCostSum ?? 0)} />
                  <KpiCard title="مبلغ فاکتور" value={formatRial(kpis?.toolSellRevenueSum ?? 0)} />
                  <KpiCard
                    title="قطعه در صف (در انتظار)"
                    value={kpis?.pendingToolQty ?? 0}
                    suffix="عدد"
                    className={(kpis?.pendingToolQty ?? 0) > 0 ? 'border-amber-500/30' : undefined}
                  />
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="border shadow-sm ring-1 ring-border/50">
                  <CardHeader>
                    <CardTitle className="text-base">بر اساس تکنسین</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">تکنسین</TableHead>
                          <TableHead className="text-center">درخواست</TableHead>
                          <TableHead className="text-center">در انتظار</TableHead>
                          <TableHead className="text-center">قطعه</TableHead>
                          <TableHead className="text-left">فروش قطعه</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {byTechnician.length === 0
                          ? (
                              <TableRow>
                                <TableCell colSpan={5} className="text-center text-muted-foreground">
                                  داده‌ای نیست
                                </TableCell>
                              </TableRow>
                            )
                          : byTechnician.map(row => (
                              <TableRow key={row.userId}>
                                <TableCell>
                                  <p className="font-medium">{row.userName}</p>
                                  <p className="text-[11px] text-muted-foreground">
                                    پذیرفته
                                    {' '}
                                    {row.accepted}
                                    {' '}
                                    · رد
                                    {' '}
                                    {row.rejected}
                                    {row.avgReviewHours != null
                                      ? ` · ${row.avgReviewHours}س`
                                      : ''}
                                  </p>
                                </TableCell>
                                <TableCell className="text-center  s">{row.requestTotal}</TableCell>
                                <TableCell className="text-center  s">{row.pending}</TableCell>
                                <TableCell className="text-center  s">
                                  {row.toolQtySum}
                                  {row.pendingToolQty > 0
                                    ? (
                                        <span className="block text-[10px] text-amber-600">
                                          +
                                          {row.pendingToolQty}
                                          {' '}
                                          صف
                                        </span>
                                      )
                                    : null}
                                </TableCell>
                                <TableCell className="text-left text-xs  s">
                                  {formatRial(row.toolSellRevenueSum)}
                                </TableCell>
                              </TableRow>
                            ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card className="border shadow-sm ring-1 ring-border/50">
                  <CardHeader>
                    <CardTitle className="text-base">پرمصرف‌ترین قطعات</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">قطعه</TableHead>
                          <TableHead className="text-center">تعداد</TableHead>
                          <TableHead className="text-left">فروش</TableHead>
                          <TableHead className="text-left">حاشیه</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {byPart.length === 0
                          ? (
                              <TableRow>
                                <TableCell colSpan={4} className="text-center text-muted-foreground">
                                  داده‌ای نیست
                                </TableCell>
                              </TableRow>
                            )
                          : byPart.map(row => (
                              <TableRow key={row.partItemId}>
                                <TableCell>
                                  <p className="font-medium">{row.partName}</p>
                                  {row.serial && (
                                    <p className="font-arad-en text-[11px] text-muted-foreground">{row.serial}</p>
                                  )}
                                </TableCell>
                                <TableCell className="text-center  s">{row.qtySum}</TableCell>
                                <TableCell className="text-left text-xs  s">
                                  {formatRial(row.sellRevenueSum)}
                                </TableCell>
                                <TableCell className="text-left text-xs  s">
                                  {formatRial(row.margin)}
                                </TableCell>
                              </TableRow>
                            ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="border shadow-sm ring-1 ring-border/50">
                  <CardHeader>
                    <CardTitle className="text-base">آخرین درخواست‌ها</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">#</TableHead>
                          <TableHead className="text-right">تکنسین</TableHead>
                          <TableHead className="text-right">نوع / وضعیت</TableHead>
                          <TableHead className="text-left">مبلغ</TableHead>
                          <TableHead>تاریخ</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {recentRequests.length === 0
                          ? (
                              <TableRow>
                                <TableCell colSpan={5} className="text-center text-muted-foreground">
                                  داده‌ای نیست
                                </TableCell>
                              </TableRow>
                            )
                          : recentRequests.map(row => (
                              <TableRow key={row.id}>
                                <TableCell>
                                  <Link
                                    to={`/dashboard/repair-requests/${row.id}`}
                                    className="text-primary underline-offset-2 hover:underline"
                                  >
                                    #
                                    {row.id}
                                  </Link>
                                </TableCell>
                                <TableCell>{row.technicianName}</TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Badge variant="outline">{typeLabel(row.type)}</Badge>
                                    {statusBadge(row.status)}
                                  </div>
                                </TableCell>
                                <TableCell className="text-left text-xs  s">
                                  {formatRial(row.totalPrice)}
                                </TableCell>
                                <TableCell className="text-right text-xs" dir="ltr">
                                  {formatDate(row.createdAt)}
                                </TableCell>
                              </TableRow>
                            ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card className="border shadow-sm ring-1 ring-border/50">
                  <CardHeader>
                    <CardTitle className="text-base">آخرین مصرف قطعات</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">منبع</TableHead>
                          <TableHead className="text-right">تکنسین</TableHead>
                          <TableHead className="text-right">قطعه</TableHead>
                          <TableHead className="text-center">تعداد</TableHead>
                          <TableHead>تاریخ</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {recentToolUsages.length === 0
                          ? (
                              <TableRow>
                                <TableCell colSpan={5} className="text-center text-muted-foreground">
                                  داده‌ای نیست
                                </TableCell>
                              </TableRow>
                            )
                          : recentToolUsages.map(row => (
                              <TableRow key={`${row.source}-${row.id}`}>
                                <TableCell>
                                  {row.source === 'invoice' && row.invoiceId != null
                                    ? (
                                        <Link
                                          to={`/dashboard/invoices/${row.invoiceId}`}
                                          className="text-primary underline-offset-2 hover:underline"
                                        >
                                          #
                                          {row.invoiceId}
                                        </Link>
                                      )
                                    : (
                                        <Badge variant="secondary">کارگاه</Badge>
                                      )}
                                </TableCell>
                                <TableCell>{row.technicianName}</TableCell>
                                <TableCell>
                                  <p className="font-medium">{row.partName}</p>
                                  {row.serial && (
                                    <p className="font-arad-en text-[11px] text-muted-foreground">{row.serial}</p>
                                  )}
                                </TableCell>
                                <TableCell className="text-center  s">{row.quantity}</TableCell>
                                <TableCell className="text-right text-xs" dir="ltr">
                                  {formatDate(row.createdAt)}
                                </TableCell>
                              </TableRow>
                            ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
    </div>
  )
}
