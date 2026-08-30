import { RiArrowDownSLine } from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import DashboardTitle from '@/components/dashboard-title'
import { formatRial, getDefaultDateRange } from '@/components/dashboard/analytics/parts/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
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

function KpiCard({
  title,
  value,
  suffix = 'تومان',
  className,
}: {
  title: string
  value: number
  suffix?: string
  className?: string
}) {
  return (
    <Card className={cn('shadow-sm border ring-1 ring-border/50', className)}>
      <CardContent className="space-y-1 p-4 text-right">
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
        <p className="text-xl font-bold leading-tight">
          {formatRial(value)}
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

export default function PartsAnalytics() {
  const defaults = getDefaultDateRange()
  const [fromDate, setFromDate] = useState(defaults.from)
  const [toDate, setToDate] = useState(defaults.to)
  const [userFilter, setUserFilter] = useState<number | 'all'>('all')
  const [sourceFilter, setSourceFilter] = useState<'all' | 'invoice' | 'workshop'>('all')
  const [partFilter, setPartFilter] = useState<number | 'all'>('all')
  const [partFilterLabel, setPartFilterLabel] = useState<string | null>(null)
  const [partPopoverOpen, setPartPopoverOpen] = useState(false)
  const [partSearch, setPartSearch] = useState('')
  const [debouncedPartSearch, setDebouncedPartSearch] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setDebouncedPartSearch(partSearch.trim()), 300)
    return () => clearTimeout(t)
  }, [partSearch])

  const fromDateValue = fromDate ? parseLocalDate(fromDate) : undefined
  const toDateValue = toDate
    ? (() => {
        const d = parseLocalDate(toDate)
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59)
      })()
    : undefined

  const { data, isLoading } = useQuery(
    apiClient.parts.getUsageAnalytics.queryOptions({
      input: {
        fromDate: fromDateValue,
        toDate: toDateValue,
        userId: userFilter === 'all' ? undefined : userFilter,
        partId: partFilter === 'all' ? undefined : partFilter,
        source: sourceFilter,
        recentLimit: 50,
      },
    }),
  )

  const { data: partSearchData, isFetching: partSearchLoading } = useQuery({
    ...apiClient.parts.getParts.queryOptions({
      input: {
        page: 1,
        pageSize: 30,
        sort: { field: 'id', direction: 'desc' },
        ...(debouncedPartSearch ? { search: debouncedPartSearch } : {}),
      },
    }),
    enabled: partPopoverOpen,
  })

  const kpis = data?.kpis
  const byUser = data?.byUser ?? []
  const byPart = data?.byPart ?? []
  const recent = data?.recent ?? []
  const users = data?.filterOptions.users ?? []
  const partsFromAnalytics = data?.filterOptions.parts ?? []
  const partSearchResults = partSearchData?.data ?? partsFromAnalytics
  const selectedPartFromOptions = partsFromAnalytics.find(
    p => partFilter !== 'all' && p.id === partFilter,
  )
  const partLabel = partFilter === 'all'
    ? 'همه قطعات'
    : partFilterLabel
      ?? selectedPartFromOptions?.name
      ?? 'در حال بارگذاری...'

  return (
    <div className="space-y-6" dir="rtl">
      <DashboardTitle
        title="تحلیل مصرف قطعات"
        description="مصرف زیرقطعه‌ها روی فاکتورهای تعمیر — بر اساس کاربر، قطعه و تاریخ"
      />

      <Card className="shadow-sm border ring-1 ring-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">فیلترها</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
            <label className="text-xs text-muted-foreground">کاربر</label>
            <Select
              value={userFilter === 'all' ? 'all' : String(userFilter)}
              onValueChange={v => setUserFilter(v === 'all' ? 'all' : Number(v))}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="همه کاربران" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه کاربران</SelectItem>
                {users.map(u => (
                  <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">منبع</label>
            <Select
              value={sourceFilter}
              onValueChange={v => setSourceFilter(v as typeof sourceFilter)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه</SelectItem>
                <SelectItem value="invoice">فاکتور</SelectItem>
                <SelectItem value="workshop">کارگاه</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">قطعه</span>
            <Popover
              open={partPopoverOpen}
              onOpenChange={(open) => {
                setPartPopoverOpen(open)
                if (open)
                  setPartSearch('')
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full justify-between text-right font-normal"
                >
                  <span className="truncate">{partLabel}</span>
                  <RiArrowDownSLine className="size-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                <div className="border-b p-2">
                  <Input
                    type="search"
                    placeholder="جستجو با نام قطعه..."
                    value={partSearch}
                    onChange={e => setPartSearch(e.target.value)}
                    className="h-8 text-right"
                    autoComplete="off"
                  />
                </div>
                <div className="max-h-64 overflow-auto p-1 text-xs">
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right hover:bg-muted"
                    onClick={() => {
                      setPartFilter('all')
                      setPartFilterLabel(null)
                      setPartPopoverOpen(false)
                    }}
                  >
                    همه قطعات
                  </button>
                  {partSearchLoading && partSearchResults.length === 0 && (
                    <p className="py-2 text-center text-[11px] text-muted-foreground">
                      در حال بارگذاری...
                    </p>
                  )}
                  {!partSearchLoading && partSearchResults.length === 0 && debouncedPartSearch && (
                    <p className="py-2 text-center text-[11px] text-muted-foreground">
                      نتیجه‌ای یافت نشد
                    </p>
                  )}
                  {partSearchResults.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right hover:bg-muted"
                      onClick={() => {
                        setPartFilter(p.id)
                        setPartFilterLabel(p.name)
                        setPartPopoverOpen(false)
                      }}
                    >
                      <span className="truncate">{p.name}</span>
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </CardContent>
      </Card>

      {isLoading
        ? (
            <p className="text-sm text-muted-foreground">در حال بارگذاری...</p>
          )
        : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <KpiCard title="تعداد مصرف" value={kpis?.usagesCount ?? 0} suffix="ردیف" />
                <KpiCard title="جمع تعداد" value={kpis?.qtySum ?? 0} suffix="عدد" />
                <KpiCard title="جمع هزینه خرید" value={kpis?.buyCostSum ?? 0} />
                <KpiCard title="جمع فروش / فاکتور" value={kpis?.sellRevenueSum ?? 0} />
                <KpiCard
                  title="حاشیه"
                  value={kpis?.margin ?? 0}
                  className={(kpis?.margin ?? 0) < 0 ? 'border-destructive/30' : 'border-emerald-500/20'}
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="shadow-sm border ring-1 ring-border/50">
                  <CardHeader>
                    <CardTitle className="text-base">بر اساس کاربر</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">کاربر</TableHead>
                          <TableHead className="text-center">تعداد</TableHead>
                          <TableHead className="text-left">فروش</TableHead>
                          <TableHead className="text-left">حاشیه</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {byUser.length === 0
                          ? (
                              <TableRow>
                                <TableCell colSpan={4} className="text-center text-muted-foreground">
                                  داده‌ای نیست
                                </TableCell>
                              </TableRow>
                            )
                          : byUser.map(row => (
                              <TableRow key={row.userId ?? 'unknown'}>
                                <TableCell>{row.userName}</TableCell>
                                <TableCell className="text-center">{row.qtySum}</TableCell>
                                <TableCell className="text-left text-xs">{formatRial(row.sellRevenueSum)}</TableCell>
                                <TableCell className="text-left text-xs">{formatRial(row.margin)}</TableCell>
                              </TableRow>
                            ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card className="shadow-sm border ring-1 ring-border/50">
                  <CardHeader>
                    <CardTitle className="text-base">بر اساس زیرقطعه</CardTitle>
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
                                <TableCell className="text-center">{row.qtySum}</TableCell>
                                <TableCell className="text-left text-xs">{formatRial(row.sellRevenueSum)}</TableCell>
                                <TableCell className="text-left text-xs">{formatRial(row.margin)}</TableCell>
                              </TableRow>
                            ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>

              <Card className="shadow-sm border ring-1 ring-border/50">
                <CardHeader>
                  <CardTitle className="text-base">آخرین مصرف‌ها</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <Table dir="rtl">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-right">منبع</TableHead>
                        <TableHead className="text-right">کاربر</TableHead>
                        <TableHead className="text-right">قطعه / سریال</TableHead>
                        <TableHead className="text-center">تعداد</TableHead>
                        <TableHead>قیمت واحد</TableHead>
                        <TableHead>جمع</TableHead>
                        <TableHead>تاریخ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recent.length === 0
                        ? (
                            <TableRow>
                              <TableCell colSpan={7} className="text-center text-muted-foreground">
                                داده‌ای نیست
                              </TableCell>
                            </TableRow>
                          )
                        : recent.map(row => (
                            <TableRow key={`${row.source}-${row.id}`}>
                              <TableCell>
                                {row.source === 'invoice' && row.invoiceId != null
                                  ? (
                                      <Link
                                        to={`/dashboard/invoices/${row.invoiceId}`}
                                        className="text-primary underline-offset-2 hover:underline"
                                      >
                                        فاکتور #
                                        {row.invoiceId}
                                      </Link>
                                    )
                                  : (
                                      <Badge variant="secondary">کارگاه</Badge>
                                    )}
                              </TableCell>
                              <TableCell>{row.userName}</TableCell>
                              <TableCell>
                                <p className="font-medium">{row.partName}</p>
                                {row.serial && (
                                  <p className="font-arad-en text-[11px] text-muted-foreground">{row.serial}</p>
                                )}
                              </TableCell>
                              <TableCell className="text-center">{row.quantity}</TableCell>
                              <TableCell className="text-right text-xs">{formatRial(row.unitPrice)}</TableCell>
                              <TableCell className="text-right text-xs font-medium">{formatRial(row.totalPrice)}</TableCell>
                              <TableCell className="text-right text-xs" dir="ltr">{formatDate(row.createdAt)}</TableCell>
                            </TableRow>
                          ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </>
          )}
    </div>
  )
}
