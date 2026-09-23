import type { RemixiconComponentType } from '@remixicon/react'
import type { DashboardPage } from '@/constants/dashboard-pages'
import type { AuthUser } from '@/server/utils/session'
import {
  RiAddLine,
  RiArrowLeftLine,
  RiBillLine,
  RiCalendarLine,
  RiFundsLine,
  RiTimeLine,
  RiWallet3Line,
} from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { Link, useRouteLoaderData } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { flattenDashboardPages } from '@/constants/dashboard-pages'
import { getRoleLabel, hasPermission, isRole } from '@/constants/permissions'
import { useBranding } from '@/hooks/use-branding'
import { cn } from '@/lib/utils'
import { apiClient } from '@/server/api/client'

const sectionCardClass = 'border border-border/60 shadow-none ring-0'

function getTodayBounds() {
  const now = new Date()
  return {
    start: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0),
    end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999),
  }
}

function formatCount(value: number) {
  return new Intl.NumberFormat('fa-IR').format(value)
}

function formatCurrency(value: number | null | undefined) {
  if (value == null)
    return '—'
  return `${formatCount(value)} تومان`
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12)
    return 'صبح بخیر'
  if (hour < 17)
    return 'ظهر بخیر'
  return 'عصر بخیر'
}

function invoiceTypeLabel(type: string) {
  const map: Record<string, string> = {
    sell: 'فروش',
    service: 'سرویس',
    repair: 'تعمیر',
    buy: 'خرید',
  }
  return map[type] ?? type
}

function statusBadge(status: string) {
  const map: Record<string, { label: string, variant: 'outline' | 'default' | 'destructive' | 'secondary' }> = {
    draft: { label: 'پیش‌نویس', variant: 'outline' },
    paid: { label: 'تسویه شده', variant: 'default' },
    canceled: { label: 'لغو شده', variant: 'destructive' },
  }
  const m = map[status] ?? map.draft
  return <Badge variant={m.variant} className="text-[10px]">{m.label}</Badge>
}

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  iconClassName,
}: {
  title: string
  value: string
  subtitle?: string
  icon: RemixiconComponentType
  iconClassName: string
}) {
  return (
    <Card className={sectionCardClass}>
      <CardContent className="flex items-start gap-3 p-4">
        <div
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-xl',
            iconClassName,
          )}
        >
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5 text-right">
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className="text-lg font-bold leading-tight">{value}</p>
          {subtitle && (
            <p className="text-[10px] text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function QuickLinkCard({ page }: { page: DashboardPage }) {
  const Icon = page.Icon
  return (
    <Link
      to={page.path}
      className="group flex items-center gap-3 rounded-xl border border-border/60 bg-card px-3 py-3 transition-colors hover:bg-muted/40"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 text-sm font-medium">{page.label}</span>
      <RiArrowLeftLine className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </Link>
  )
}

export function DashboardHome() {
  const loaderData = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined
  const user = loaderData?.user ?? null
  const role = isRole(user?.role) ? user.role : null
  const isAdmin = role === 'admin' || role === 'sudo'
  const { displayName } = useBranding()

  const { start: todayStart, end: todayEnd } = useMemo(() => getTodayBounds(), [])
  const now = new Date()
  const dateLabel = now.toLocaleDateString('fa-IR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
  const timeLabel = now.toLocaleTimeString('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
  })

  const quickLinks = flattenDashboardPages()
    .filter(page => page.path !== '/dashboard' && hasPermission(role, page.permission))

  const canInvoices = hasPermission(role, 'page:invoices')
  const canCreateRepairRequest = hasPermission(role, 'page:repair-requests:create')

  const { data: todayInvoicesData, isLoading: todayLoading } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 200,
        sort: { field: 'id', direction: 'desc' },
        filters: {
          createdDate: { from: todayStart, to: todayEnd },
        },
      },
    }),
    enabled: canInvoices,
  })

  const { data: recentInvoicesData, isLoading: recentLoading } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 6,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
    enabled: canInvoices,
  })

  const { data: draftInvoicesData } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 1,
        filters: { status: { eq: 'draft' } },
      },
    }),
    enabled: canInvoices,
  })

  const { data: customersData } = useQuery({
    ...apiClient.customers.getCustomers.queryOptions({
      input: { page: 1, pageSize: 1, sort: { field: 'id', direction: 'desc' } },
    }),
    enabled: hasPermission(role, 'page:customers'),
  })

  const { data: analyticsData, isLoading: analyticsLoading } = useQuery({
    ...apiClient.analytics.getSummary.queryOptions({
      input: { fromDate: todayStart, toDate: todayEnd },
    }),
    enabled: isAdmin,
  })

  const todayInvoices = todayInvoicesData?.data ?? []
  const todayCount = todayInvoicesData?.pagination?.total ?? todayInvoices.length
  const todayCanceled = todayInvoices.filter(i => i.status === 'canceled').length
  const todayActive = todayInvoices.filter(i => i.status !== 'canceled')

  const todayAmount = todayActive.reduce((sum, i) => sum + (i.totalPrice ?? 0), 0)
  const todayPaid = todayActive.reduce((sum, i) => sum + (i.paidAmount ?? 0), 0)
  const todayOutstanding = todayActive.reduce(
    (sum, i) => sum + ((i.totalPrice ?? 0) - (i.paidAmount ?? 0)),
    0,
  )

  const summary = analyticsData?.summary

  // Prefer analytics for admins (full DB aggregate). Otherwise sum today's invoice page.
  const displayCount = todayCount
  const displayAmount = isAdmin && summary ? summary.totalAmount : todayAmount
  // Use income received (not net cash flow) so this matches "دریافت‌شده امروز"
  const displayPaid = isAdmin && summary ? summary.totalIncome : todayPaid
  const displayOutstanding = isAdmin && summary ? summary.totalOutstanding : todayOutstanding
  const displayProfit = isAdmin && summary ? summary.totalProfit : null

  const recentInvoices = recentInvoicesData?.data ?? []
  const draftCount = draftInvoicesData?.pagination?.total ?? 0
  const customerCount = customersData?.pagination?.total ?? 0

  const statsLoading = todayLoading || (isAdmin && analyticsLoading)

  return (
    <div className="space-y-6 text-right" dir="rtl">
      <Card className={cn(sectionCardClass, 'overflow-hidden')}>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {getGreeting()}
                {user?.name ? `، ${user.name}` : ''}
              </h1>
              {role && (
                <Badge variant="secondary" className="text-[10px]">
                  {getRoleLabel(role)}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              به سیستم مدیریت
              {' '}
              {displayName}
              {' '}
              خوش آمدید. خلاصهٔ امروز و میانبرهای پرکاربرد در ادامه است.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 px-4 py-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <RiCalendarLine className="size-5" />
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold">{dateLabel}</p>
              <p className="text-xs text-muted-foreground" dir="ltr">
                {timeLabel}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="فاکتورهای امروز"
          value={statsLoading ? '…' : formatCount(displayCount)}
          subtitle={todayCanceled > 0 ? `${formatCount(todayCanceled)} مورد لغوشده` : 'ثبت‌شده در امروز'}
          icon={RiBillLine}
          iconClassName="bg-primary/10 text-primary"
        />
        <StatCard
          title="مبلغ فاکتورهای امروز"
          value={statsLoading ? '…' : formatCurrency(displayAmount)}
          subtitle="جمع مبلغ (بدون لغوشده)"
          icon={RiFundsLine}
          iconClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        />
        <StatCard
          title="دریافت‌شده امروز"
          value={statsLoading ? '…' : formatCurrency(displayPaid)}
          subtitle="جمع مبالغ دریافت‌شده"
          icon={RiWallet3Line}
          iconClassName="bg-sky-500/10 text-sky-600 dark:text-sky-400"
        />
        <StatCard
          title="مانده پرداخت امروز"
          value={statsLoading ? '…' : formatCurrency(displayOutstanding)}
          subtitle={
            displayProfit != null
              ? `سود تخمینی: ${formatCurrency(displayProfit)}`
              : 'فاکتورهای باز امروز'
          }
          icon={RiTimeLine}
          iconClassName="bg-amber-500/10 text-amber-600 dark:text-amber-400"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className={cn(sectionCardClass, 'lg:col-span-1')}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">میانبرها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {canInvoices && (
              <Button asChild className="w-full justify-start gap-2" size="sm">
                <Link to="/dashboard/invoices/new">
                  <RiAddLine className="size-4" />
                  فاکتور جدید
                </Link>
              </Button>
            )}
            {canCreateRepairRequest && (
              <Button asChild className="w-full justify-start gap-2" size="sm">
                <Link to="/dashboard/repair-requests/new">
                  <RiAddLine className="size-4" />
                  درخواست تعمیر جدید
                </Link>
              </Button>
            )}
            <div className="grid gap-2">
              {quickLinks.map(page => (
                <QuickLinkCard key={page.path} page={page} />
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className={cn(sectionCardClass, 'lg:col-span-2')}>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="text-sm font-medium">نگاه کلی</CardTitle>
            {isAdmin && (
              <Button asChild variant="outline" size="sm">
                <Link to="/dashboard/analytics">تحلیل‌های کامل</Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
                <p className="text-xs text-muted-foreground">پیش‌نویس‌ها</p>
                <p className="mt-1 text-xl font-bold">{formatCount(draftCount)}</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
                <p className="text-xs text-muted-foreground">مشتریان</p>
                <p className="mt-1 text-xl font-bold">{formatCount(customerCount)}</p>
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
                <p className="text-xs text-muted-foreground">نقش شما</p>
                <p className="mt-1 text-sm font-semibold">{getRoleLabel(role)}</p>
              </div>
            </div>
            {!isAdmin && (
              <p className="mt-3 text-xs text-muted-foreground">
                به‌عنوان حسابدار به فاکتورها، مشتریان و محصولات دسترسی دارید. بخش تحلیل‌ها و بانک‌ها فقط برای ادمین است.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {canInvoices && (
        <Card className={sectionCardClass}>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">آخرین فاکتورها</CardTitle>
              <p className="text-xs text-muted-foreground">۶ فاکتور اخیر ثبت‌شده</p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/dashboard/invoices">مشاهده همه</Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0 sm:p-0">
            {recentLoading
              ? (
                  <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
                    در حال بارگذاری...
                  </div>
                )
              : recentInvoices.length === 0
                ? (
                    <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border/60 bg-muted/20 text-sm text-muted-foreground">
                      هنوز فاکتوری ثبت نشده است.
                    </div>
                  )
                : (
                    <Table className="border" dir="rtl">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right">#</TableHead>
                          <TableHead className="text-right">نوع</TableHead>
                          <TableHead className="text-right">مشتری</TableHead>
                          <TableHead className="text-right">وضعیت</TableHead>
                          <TableHead className="text-right">مبلغ</TableHead>
                          <TableHead className="text-right">تاریخ</TableHead>
                          <TableHead className="w-16 text-right" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {recentInvoices.map(inv => (
                          <TableRow key={inv.id}>
                            <TableCell className="text-xs font-medium">{inv.id}</TableCell>
                            <TableCell className="text-xs">{invoiceTypeLabel(inv.type)}</TableCell>
                            <TableCell className="text-xs">
                              {inv.customer?.name ?? '—'}
                            </TableCell>
                            <TableCell>{statusBadge(inv.status)}</TableCell>
                            <TableCell className="text-xs">{formatCurrency(inv.totalPrice)}</TableCell>
                            <TableCell className="text-xs" dir="ltr">
                              {inv.createdDate?.toLocaleDateString('fa-IR') ?? '—'}
                            </TableCell>
                            <TableCell>
                              <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
                                <Link to={`/dashboard/invoices/${inv.id}`}>جزئیات</Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
