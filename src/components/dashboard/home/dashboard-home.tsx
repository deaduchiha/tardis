import type { RemixiconComponentType } from '@remixicon/react';
import type { ChartConfig } from '@/components/ui/chart';
import type { DashboardPage } from '@/constants/dashboard-pages';
import type { AuthUser } from '@/server/utils/session';
import {
  RiAddLine,
  RiAlertLine,
  RiArrowLeftLine,
  RiBillLine,
  RiCalendarLine,
  RiCheckboxCircleLine,
  RiCloseCircleLine,
  RiFundsLine,
  RiHammerLine,
  RiShoppingCartLine,
  RiTimeLine,
  RiWallet3Line,
} from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useRouteLoaderData } from 'react-router';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DASHBOARD_SECTIONS,
  flattenDashboardPages,
  isDashboardNavGroup,
} from '@/constants/dashboard-pages';
import { getRoleLabel, hasPermission, isRole } from '@/constants/permissions';
import { useBranding } from '@/hooks/use-branding';
import { getDatePreset, getTehranDayKey, tehranBoundary } from '@/lib/analytics-periods';
import { cn } from '@/lib/utils';
import { apiClient } from '@/server/api/client';

const sectionCardClass = 'border border-border/60 shadow-none ring-0';

const chartConfig = {
  revenue: { label: 'فروش و خدمات', color: 'var(--chart-1)' },
  count: { label: 'تعداد فاکتور', color: 'var(--chart-3)' },
} satisfies ChartConfig;

function formatCount(value: number) {
  return new Intl.NumberFormat('fa-IR').format(value);
}

function formatCurrency(value: number | null | undefined) {
  if (value == null) return '—';
  return `${formatCount(value)} تومان`;
}

function compactMoney(value: number) {
  return new Intl.NumberFormat('fa-IR', { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

function getGreeting(hour: number) {
  if (hour < 12) return 'صبح بخیر';
  if (hour < 17) return 'ظهر بخیر';
  return 'عصر بخیر';
}

function invoiceTypeLabel(type: string) {
  const map: Record<string, string> = {
    sell: 'فروش',
    service: 'سرویس',
    repair: 'تعمیر',
    buy: 'خرید',
  };
  return map[type] ?? type;
}

function InvoiceStatusBadge({ status }: { status: string }) {
  const map: Record<
    string,
    { label: string; variant: 'outline' | 'default' | 'destructive' | 'secondary' }
  > = {
    draft: { label: 'پیش‌نویس', variant: 'outline' },
    paid: { label: 'تسویه شده', variant: 'default' },
    posted: { label: 'ثبت‌شده', variant: 'secondary' },
    canceled: { label: 'لغو شده', variant: 'destructive' },
  };
  const m = map[status] ?? map.draft!;
  return (
    <Badge variant={m.variant} className="text-[10px]">
      {m.label}
    </Badge>
  );
}

function RepairStatusBadge({ status }: { status: string }) {
  if (status === 'pending') return <Badge variant="secondary">در انتظار</Badge>;
  if (status === 'accepted')
    return (
      <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">پذیرفته</Badge>
    );
  if (status === 'rejected') return <Badge variant="destructive">رد شده</Badge>;
  return <Badge variant="outline">{status}</Badge>;
}

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  iconClassName,
  loading,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: RemixiconComponentType;
  iconClassName: string;
  loading?: boolean;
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
          {loading ? (
            <Skeleton className="mt-1 h-6 w-24" />
          ) : (
            <p className="text-lg font-bold leading-tight">{value}</p>
          )}
          {subtitle &&
            (loading ? (
              <Skeleton className="mt-1 h-3 w-20" />
            ) : (
              <p className="text-[10px] text-muted-foreground">{subtitle}</p>
            ))}
        </div>
      </CardContent>
    </Card>
  );
}

function QuickLinkCard({ page }: { page: DashboardPage }) {
  const Icon = page.Icon;
  return (
    <Link
      to={page.path}
      className="group flex items-center gap-2.5 rounded-lg border border-border/60 bg-card px-2.5 py-2 transition-colors hover:bg-muted/40"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary transition-colors group-hover:bg-primary/15">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-xs font-medium">{page.label}</span>
      <RiArrowLeftLine className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </Link>
  );
}

function formatTrendTooltip(value: number, metric: 'revenue' | 'count') {
  const formatted = metric === 'count' ? formatCount(value) : `${formatCount(value)} تومان`;
  return (
    <span className="flex w-full justify-between gap-4" dir="rtl">
      <span>{chartConfig[metric].label}</span>
      <strong>{formatted}</strong>
    </span>
  );
}

/** Group home shortcuts by domain for a clearer scan path. */
const QUICK_GROUPS: { id: string; label: string; sectionIds: string[] }[] = [
  { id: 'sales', label: 'فروش و خدمات', sectionIds: ['sales'] },
  { id: 'inventory', label: 'انبار و کالا', sectionIds: ['inventory', 'operations'] },
  { id: 'finance', label: 'مالی و سیستم', sectionIds: ['payroll', 'system'] },
];

export function DashboardHome() {
  const loaderData = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined;
  return <DashboardHomeView user={loaderData?.user ?? null} />;
}

/** Presentational cockpit — accepts `user` so render tests can cover each role. */
export function DashboardHomeView({ user }: { user: AuthUser | null }) {
  const role = isRole(user?.role) ? user.role : null;
  const isAdmin = role === 'admin' || role === 'sudo';
  const isTechnician = role === 'technician';
  const { displayName } = useBranding();

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // "Today" is the Tehran day, like the week chart, whatever the computer's clock zone is
  const todayKey = getTehranDayKey(now);
  const todayBounds = useMemo(
    () => ({ start: tehranBoundary(todayKey), end: tehranBoundary(todayKey, true) }),
    [todayKey],
  );

  const weekRange = useMemo(() => getDatePreset('7d', now), [now]);
  const weekFrom = weekRange.from ? tehranBoundary(weekRange.from) : todayBounds.start;
  const weekTo = weekRange.to ? tehranBoundary(weekRange.to, true) : todayBounds.end;

  const dateLabel = now.toLocaleDateString('fa-IR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeLabel = now.toLocaleTimeString('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const canInvoices = hasPermission(role, 'page:invoices');
  const canPurchases = hasPermission(role, 'page:purchases');
  const canChecks = hasPermission(role, 'page:checks');
  const canRepairRequests = hasPermission(role, 'page:repair-requests');
  const canCreateRepairRequest = hasPermission(role, 'page:repair-requests:create');
  const canWorkshopCreate = hasPermission(role, 'page:workshop-usages:create');
  const canParts = hasPermission(role, 'page:parts');
  const canAnalytics = hasPermission(role, 'api:analytics');
  const canCustomers = hasPermission(role, 'page:customers');
  const canReviewRepairs = hasPermission(role, 'api:repair-requests:review');

  const allQuickLinks = flattenDashboardPages().filter(
    (page) =>
      page.path !== '/dashboard' &&
      !page.path.endsWith('/new') &&
      hasPermission(role, page.permission),
  );

  const quickGroups = useMemo(() => {
    return QUICK_GROUPS.map((group) => {
      const pages = DASHBOARD_SECTIONS.filter((s) => group.sectionIds.includes(s.id)).flatMap(
        (section) =>
          section.items.flatMap((item) => {
            if (isDashboardNavGroup(item)) {
              return item.children.filter(
                (p) =>
                  !p.path.endsWith('/new') &&
                  p.path !== '/dashboard' &&
                  hasPermission(role, p.permission),
              );
            }
            return !item.path.endsWith('/new') &&
              item.path !== '/dashboard' &&
              hasPermission(role, item.permission)
              ? [item]
              : [];
          }),
      );
      // Deduplicate by path
      const seen = new Set<string>();
      const unique = pages.filter((p) => {
        if (seen.has(p.path)) return false;
        seen.add(p.path);
        return true;
      });
      return { id: group.id, label: group.label, pages: unique };
    }).filter((g) => g.pages.length > 0);
  }, [role]);

  const [chartMetric, setChartMetric] = useState<'revenue' | 'count'>('revenue');
  const [activityTab, setActivityTab] = useState('invoices');
  const gradientId = `home-trend-${useId().replaceAll(':', '')}`;

  const { data: todayInvoicesData, isLoading: todayLoading } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 200,
        sort: { field: 'id', direction: 'desc' },
        filters: {
          createdDate: { from: todayBounds.start, to: todayBounds.end },
        },
      },
    }),
    enabled: canInvoices,
  });

  const { data: recentInvoicesData, isLoading: recentInvoicesLoading } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 6,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
    enabled: canInvoices,
  });

  const { data: weekInvoicesData, isLoading: weekInvoicesLoading } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 200,
        sort: { field: 'id', direction: 'desc' },
        filters: {
          createdDate: { from: weekFrom, to: weekTo },
        },
      },
    }),
    enabled: canInvoices && !canAnalytics,
  });

  const { data: draftInvoicesData } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 1,
        filters: { status: { eq: 'draft' } },
      },
    }),
    enabled: canInvoices,
  });

  const { data: customersData } = useQuery({
    ...apiClient.customers.getCustomers.queryOptions({
      input: { page: 1, pageSize: 1, sort: { field: 'id', direction: 'desc' } },
    }),
    enabled: canCustomers,
  });

  const { data: analyticsToday, isLoading: analyticsTodayLoading } = useQuery({
    ...apiClient.analytics.getSummary.queryOptions({
      input: { fromDate: todayBounds.start, toDate: todayBounds.end },
    }),
    enabled: canAnalytics,
  });

  const { data: analyticsWeek, isLoading: analyticsWeekLoading } = useQuery({
    ...apiClient.analytics.getSummary.queryOptions({
      input: { fromDate: weekFrom, toDate: weekTo },
    }),
    enabled: canAnalytics,
  });

  const { data: pendingRepairsData, isLoading: pendingRepairsLoading } = useQuery({
    ...apiClient.repairRequests.list.queryOptions({
      input: { status: 'pending', page: 1, pageSize: 20 },
    }),
    enabled: canRepairRequests,
  });

  const { data: acceptedRepairsData } = useQuery({
    ...apiClient.repairRequests.list.queryOptions({
      input: { status: 'accepted', page: 1, pageSize: 1 },
    }),
    enabled: isTechnician && canRepairRequests,
  });

  const { data: rejectedRepairsData } = useQuery({
    ...apiClient.repairRequests.list.queryOptions({
      input: { status: 'rejected', page: 1, pageSize: 1 },
    }),
    enabled: isTechnician && canRepairRequests,
  });

  const { data: allRepairsData } = useQuery({
    ...apiClient.repairRequests.list.queryOptions({
      input: { status: 'all', page: 1, pageSize: 1 },
    }),
    enabled: isTechnician && canRepairRequests,
  });

  const { data: recentRepairsData, isLoading: recentRepairsLoading } = useQuery({
    ...apiClient.repairRequests.list.queryOptions({
      input: { status: 'all', page: 1, pageSize: 6 },
    }),
    enabled: canRepairRequests,
  });

  const { data: pendingChecksData } = useQuery({
    ...apiClient.checks.list.queryOptions({
      input: { status: 'pending', page: 1, pageSize: 1 },
    }),
    enabled: canChecks,
  });

  const todayInvoices = todayInvoicesData?.data ?? [];
  const todayCount = todayInvoicesData?.pagination?.total ?? todayInvoices.length;
  const todayCanceled = todayInvoices.filter((i) => i.status === 'canceled').length;
  // Sales only, matching analytics revenue: no purchases or consumable repair expenses
  const todayActive = todayInvoices.filter(
    (i) =>
      i.status !== 'canceled' && i.type !== 'buy' && !(i.type === 'repair' && i.repairIsConsumable),
  );
  const todayAmount = todayActive.reduce((sum, i) => sum + (i.totalPrice ?? 0), 0);
  const todayPaid = todayActive
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + (i.paidAmount ?? 0), 0);
  const todayOutstanding = todayActive.reduce(
    (sum, i) => sum + Math.max(0, (i.totalPrice ?? 0) - (i.paidAmount ?? 0)),
    0,
  );

  const summary = analyticsToday?.summary;
  const displayCount = todayCount - todayCanceled;
  const displayAmount = canAnalytics && summary ? summary.totalRevenue : todayAmount;
  const displayPaid = canAnalytics && summary ? summary.totalIncome : todayPaid;
  const displayOutstanding = canAnalytics && summary ? summary.totalReceivable : todayOutstanding;
  const displayProfit = canAnalytics && summary ? summary.totalProfit : null;

  const draftCount = draftInvoicesData?.pagination?.total ?? 0;
  const customerCount = customersData?.pagination?.total ?? 0;
  const pendingRepairCount = pendingRepairsData?.pagination?.total ?? 0;
  const acceptedRepairCount = acceptedRepairsData?.pagination?.total ?? 0;
  const rejectedRepairCount = rejectedRepairsData?.pagination?.total ?? 0;
  const allRepairCount = allRepairsData?.pagination?.total ?? 0;
  const pendingCheckCount = pendingChecksData?.pagination?.total ?? 0;

  const recentInvoices = recentInvoicesData?.data ?? [];
  const recentRepairs = recentRepairsData?.data ?? [];
  const pendingRepairs = pendingRepairsData?.data ?? [];

  const statsLoading = isTechnician
    ? pendingRepairsLoading
    : todayLoading || (canAnalytics && analyticsTodayLoading);

  const chartLoading = canAnalytics ? analyticsWeekLoading : weekInvoicesLoading;

  const trendData = useMemo(() => {
    const days: { date: string; revenue: number; count: number; label: string }[] = [];
    if (!weekRange.from || !weekRange.to) return days;

    const byDay = new Map<string, { revenue: number; count: number }>();

    if (canAnalytics && analyticsWeek?.byDay) {
      for (const row of analyticsWeek.byDay) {
        byDay.set(row.date, {
          revenue: row.revenue ?? 0,
          count: row.count ?? 0,
        });
      }
    } else if (weekInvoicesData?.data) {
      for (const inv of weekInvoicesData.data) {
        if (inv.status === 'canceled' || inv.type === 'buy') continue;
        if (inv.type === 'repair' && inv.repairIsConsumable) continue;
        if (!inv.createdDate) continue;
        const key = getTehranDayKey(
          inv.createdDate instanceof Date ? inv.createdDate : new Date(inv.createdDate),
        );
        const cur = byDay.get(key) ?? { revenue: 0, count: 0 };
        cur.count += 1;
        cur.revenue += inv.totalPrice ?? 0;
        byDay.set(key, cur);
      }
    }

    let cursor = weekRange.from;
    while (cursor <= weekRange.to) {
      const point = byDay.get(cursor) ?? { revenue: 0, count: 0 };
      const d = new Date(`${cursor}T12:00:00Z`);
      days.push({
        date: cursor,
        revenue: point.revenue,
        count: point.count,
        label: d.toLocaleDateString('fa-IR', {
          timeZone: 'Asia/Tehran',
          month: 'short',
          day: 'numeric',
        }),
      });
      const next = new Date(`${cursor}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      cursor = next.toISOString().slice(0, 10);
    }
    return days;
  }, [canAnalytics, analyticsWeek, weekInvoicesData, weekRange]);

  const showChart = canInvoices || canAnalytics;

  return (
    <div className="space-y-5 text-right" dir="rtl">
      {/* Cockpit Header */}
      <Card className={cn(sectionCardClass, 'overflow-hidden')}>
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {getGreeting(now.getHours())}
                {user?.name ? `، ${user.name}` : ''}
              </h1>
              {role && (
                <Badge variant="secondary" className="text-[10px]">
                  {getRoleLabel(role)}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              به سیستم مدیریت {displayName} خوش آمدید. خلاصهٔ امروز و میانبرهای پرکاربرد در ادامه است.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {isTechnician ? (
                <>
                  {canCreateRepairRequest && (
                    <Button asChild size="sm" className="gap-1.5">
                      <Link to="/dashboard/repair-requests/new">
                        <RiAddLine className="size-4" />
                        درخواست تعمیر جدید
                      </Link>
                    </Button>
                  )}
                  {canWorkshopCreate && (
                    <Button asChild size="sm" variant="outline" className="gap-1.5">
                      <Link to="/dashboard/workshop-usages/new">
                        <RiHammerLine className="size-4" />
                        ثبت مصرف کارگاه
                      </Link>
                    </Button>
                  )}
                  {canParts && (
                    <Button asChild size="sm" variant="outline" className="gap-1.5">
                      <Link to="/dashboard/parts">قطعات</Link>
                    </Button>
                  )}
                </>
              ) : (
                <>
                  {canInvoices && (
                    <Button asChild size="sm" className="gap-1.5">
                      <Link to="/dashboard/invoices/new">
                        <RiAddLine className="size-4" />
                        فاکتور جدید
                      </Link>
                    </Button>
                  )}
                  {canPurchases && (
                    <Button asChild size="sm" variant="outline" className="gap-1.5">
                      <Link to="/dashboard/purchases/new">
                        <RiShoppingCartLine className="size-4" />
                        خرید جدید
                      </Link>
                    </Button>
                  )}
                  {canChecks && (
                    <Button asChild size="sm" variant="outline" className="gap-1.5">
                      <Link to="/dashboard/checks/new">ثبت چک</Link>
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 px-4 py-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <RiCalendarLine className="size-5" />
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold">{dateLabel}</p>
              <p className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                {timeLabel}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Attention Banner */}
      {canReviewRepairs && pendingRepairCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <div className="flex items-start gap-2.5">
            <RiAlertLine className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-medium text-amber-900 dark:text-amber-200">
                {formatCount(pendingRepairCount)} درخواست تعمیر در انتظار بررسی
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                درخواست‌های تکنسین را بررسی کنید تا به فاکتور تبدیل شوند.
                {pendingRepairs[0] && (
                  <span>
                    {' '}
                    آخرین: #{pendingRepairs[0].id}
                    {pendingRepairs[0].customer?.name
                      ? ` · ${pendingRepairs[0].customer.name}`
                      : ''}
                  </span>
                )}
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link to="/dashboard/repair-requests">بررسی درخواست‌ها</Link>
          </Button>
        </div>
      )}

      {!isTechnician && canInvoices && draftCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/30 p-3 text-sm">
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">{formatCount(draftCount)}</span> فاکتور
            پیش‌نویس آماده نهایی‌سازی است
            {pendingCheckCount > 0 && (
              <>
                {' '}
                ·{' '}
                <span className="font-medium text-foreground">
                  {formatCount(pendingCheckCount)}
                </span>{' '}
                چک در انتظار
              </>
            )}
          </p>
          <Button asChild size="sm" variant="ghost">
            <Link to="/dashboard/invoices">مشاهده فاکتورها</Link>
          </Button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {isTechnician ? (
          <>
            <StatCard
              title="در انتظار بررسی"
              value={formatCount(pendingRepairCount)}
              subtitle="درخواست‌های ارسال‌شده"
              icon={RiTimeLine}
              iconClassName="bg-amber-500/10 text-amber-600 dark:text-amber-400"
              loading={statsLoading}
            />
            <StatCard
              title="پذیرفته‌شده"
              value={formatCount(acceptedRepairCount)}
              subtitle="تبدیل به فاکتور شده"
              icon={RiCheckboxCircleLine}
              iconClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              loading={statsLoading}
            />
            <StatCard
              title="رد شده"
              value={formatCount(rejectedRepairCount)}
              subtitle="نیازمند بازبینی"
              icon={RiCloseCircleLine}
              iconClassName="bg-destructive/10 text-destructive"
              loading={statsLoading}
            />
            <StatCard
              title="کل درخواست‌ها"
              value={formatCount(allRepairCount)}
              subtitle="همه وضعیت‌ها"
              icon={RiBillLine}
              iconClassName="bg-primary/10 text-primary"
              loading={statsLoading}
            />
          </>
        ) : (
          <>
            <StatCard
              title="فاکتورهای امروز"
              value={formatCount(displayCount)}
              subtitle={
                todayCanceled > 0 ? `${formatCount(todayCanceled)} مورد لغوشده` : 'ثبت‌شده در امروز'
              }
              icon={RiBillLine}
              iconClassName="bg-primary/10 text-primary"
              loading={statsLoading}
            />
            <StatCard
              title="فروش و درآمد امروز"
              value={formatCurrency(displayAmount)}
              subtitle="جمع مبلغ (بدون لغوشده)"
              icon={RiFundsLine}
              iconClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              loading={statsLoading}
            />
            <StatCard
              title="دریافتی نقدی امروز"
              value={formatCurrency(displayPaid)}
              subtitle="جمع مبالغ دریافت‌شده"
              icon={RiWallet3Line}
              iconClassName="bg-sky-500/10 text-sky-600 dark:text-sky-400"
              loading={statsLoading}
            />
            <StatCard
              title="مانده تسویه‌نشده"
              value={formatCurrency(displayOutstanding)}
              subtitle={
                displayProfit != null
                  ? `سود تخمینی: ${formatCurrency(displayProfit)}`
                  : 'فاکتورهای باز امروز'
              }
              icon={RiTimeLine}
              iconClassName="bg-amber-500/10 text-amber-600 dark:text-amber-400"
              loading={statsLoading}
            />
          </>
        )}
      </div>

      {/* Main workspace: chart + activity | quick tiles + snapshot */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {/* 7-Day Trend Chart */}
          {showChart && (
            <Card className={sectionCardClass}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="text-sm font-medium">روند ۷ روز اخیر</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {chartMetric === 'revenue' ? 'مبالغ فروش و خدمات' : 'تعداد فاکتور'} · روزانه
                  </p>
                </div>
                <div className="flex gap-1.5" aria-label="معیار نمودار">
                  {(['revenue', 'count'] as const).map((key) => (
                    <Button
                      key={key}
                      size="sm"
                      variant={chartMetric === key ? 'default' : 'outline'}
                      aria-pressed={chartMetric === key}
                      onClick={() => setChartMetric(key)}
                    >
                      {chartConfig[key].label}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                {chartLoading ? (
                  <Skeleton className="h-[240px] w-full" />
                ) : trendData.every((d) => d.revenue === 0 && d.count === 0) ? (
                  <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed border-border/60 bg-muted/20 text-sm text-muted-foreground">
                    داده‌ای برای این بازه وجود ندارد
                  </div>
                ) : (
                  <ChartContainer
                    config={chartConfig}
                    className="h-[240px] w-full"
                    dir="ltr"
                    aria-label={`روند ${chartConfig[chartMetric].label}`}
                  >
                    <AreaChart
                      accessibilityLayer
                      data={trendData}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor={`var(--color-${chartMetric})`}
                            stopOpacity={0.35}
                          />
                          <stop
                            offset="95%"
                            stopColor={`var(--color-${chartMetric})`}
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        minTickGap={24}
                        tickMargin={8}
                      />
                      <YAxis
                        tickFormatter={chartMetric === 'count' ? formatCount : compactMoney}
                        allowDecimals={chartMetric !== 'count'}
                        tickLine={false}
                        axisLine={false}
                        width={56}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            formatter={(value) => formatTrendTooltip(Number(value), chartMetric)}
                          />
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey={chartMetric}
                        stroke={`var(--color-${chartMetric})`}
                        fill={`url(#${gradientId})`}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ChartContainer>
                )}
                {isAdmin && (
                  <div className="mt-3 flex justify-end">
                    <Button asChild variant="outline" size="sm">
                      <Link to="/dashboard/analytics">تحلیل‌های کامل</Link>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Recent Activity Tabs */}
          {(canInvoices || canRepairRequests) && (
            <Card className={sectionCardClass}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">فعالیت اخیر</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Tabs value={activityTab} onValueChange={setActivityTab} dir="rtl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <TabsList>
                      {canInvoices && <TabsTrigger value="invoices">فاکتورهای اخیر</TabsTrigger>}
                      {canRepairRequests && (
                        <TabsTrigger value="repairs">درخواست‌های تعمیر</TabsTrigger>
                      )}
                    </TabsList>
                    {activityTab === 'invoices' && canInvoices && (
                      <Button asChild variant="outline" size="sm">
                        <Link to="/dashboard/invoices">مشاهده همه</Link>
                      </Button>
                    )}
                    {activityTab === 'repairs' && canRepairRequests && (
                      <Button asChild variant="outline" size="sm">
                        <Link to="/dashboard/repair-requests">مشاهده همه</Link>
                      </Button>
                    )}
                  </div>

                  {canInvoices && (
                    <TabsContent value="invoices" className="mt-3">
                      {recentInvoicesLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-10 w-full" />
                          <Skeleton className="h-10 w-full" />
                          <Skeleton className="h-10 w-full" />
                        </div>
                      ) : recentInvoices.length === 0 ? (
                        <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border/60 bg-muted/20 text-sm text-muted-foreground">
                          هنوز فاکتوری ثبت نشده است.
                        </div>
                      ) : (
                        <Table className="border" dir="rtl">
                          <TableHeader>
                            <TableRow>
                              <TableHead className="text-right">#</TableHead>
                              <TableHead className="text-right">نوع</TableHead>
                              <TableHead className="text-right">مشتری</TableHead>
                              <TableHead className="text-right">وضعیت</TableHead>
                              <TableHead className="text-right">مبلغ</TableHead>
                              <TableHead className="w-16 text-right" />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {recentInvoices.map((inv) => (
                              <TableRow key={inv.id}>
                                <TableCell className="text-xs font-medium">{inv.id}</TableCell>
                                <TableCell className="text-xs">
                                  {invoiceTypeLabel(inv.type)}
                                </TableCell>
                                <TableCell className="text-xs">
                                  {inv.customer?.name ?? '—'}
                                </TableCell>
                                <TableCell>
                                  <InvoiceStatusBadge status={inv.status} />
                                </TableCell>
                                <TableCell className="text-xs">
                                  {formatCurrency(inv.totalPrice)}
                                </TableCell>
                                <TableCell>
                                  <Button
                                    asChild
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                  >
                                    <Link to={`/dashboard/invoices/${inv.id}`}>جزئیات</Link>
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </TabsContent>
                  )}

                  {canRepairRequests && (
                    <TabsContent value="repairs" className="mt-3">
                      {recentRepairsLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-10 w-full" />
                          <Skeleton className="h-10 w-full" />
                        </div>
                      ) : recentRepairs.length === 0 ? (
                        <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-border/60 bg-muted/20 text-sm text-muted-foreground">
                          درخواست تعمیری ثبت نشده است.
                        </div>
                      ) : (
                        <Table className="border" dir="rtl">
                          <TableHeader>
                            <TableRow>
                              <TableHead className="text-right">#</TableHead>
                              <TableHead className="text-right">نوع</TableHead>
                              <TableHead className="text-right">مشتری</TableHead>
                              <TableHead className="text-right">وضعیت</TableHead>
                              <TableHead className="text-right">تاریخ</TableHead>
                              <TableHead className="w-16 text-right" />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {recentRepairs.map((req) => (
                              <TableRow key={req.id}>
                                <TableCell className="text-xs font-medium">{req.id}</TableCell>
                                <TableCell className="text-xs">
                                  {req.type === 'service' ? 'سرویس' : 'تعمیر'}
                                </TableCell>
                                <TableCell className="text-xs">
                                  {req.customer?.name ?? '—'}
                                </TableCell>
                                <TableCell>
                                  <RepairStatusBadge status={req.status} />
                                </TableCell>
                                <TableCell className="text-xs" dir="ltr">
                                  {req.createdDate?.toLocaleDateString('fa-IR') ?? '—'}
                                </TableCell>
                                <TableCell>
                                  <Button
                                    asChild
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                  >
                                    <Link to={`/dashboard/repair-requests/${req.id}`}>جزئیات</Link>
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </TabsContent>
                  )}
                </Tabs>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right column: quick tiles + snapshot */}
        <div className="space-y-4 lg:col-span-2">
          <Card className={sectionCardClass}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">میانبرها</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {quickGroups.length === 0 && allQuickLinks.length === 0 ? (
                <p className="text-xs text-muted-foreground">میانبری در دسترس نیست.</p>
              ) : (
                quickGroups.map((group) => (
                  <div key={group.id} className="space-y-2">
                    <p className="text-[11px] font-semibold text-muted-foreground">{group.label}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {group.pages.slice(0, 8).map((page) => (
                        <QuickLinkCard key={page.path} page={page} />
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className={sectionCardClass}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">وضعیت فروشگاه</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 grid-cols-2">
                {canInvoices && (
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">پیش‌نویس‌ها</p>
                    <p className="mt-1 text-lg font-bold">{formatCount(draftCount)}</p>
                  </div>
                )}
                {canCustomers && (
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">مشتریان</p>
                    <p className="mt-1 text-lg font-bold">{formatCount(customerCount)}</p>
                  </div>
                )}
                {canChecks && (
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">چک‌های باز</p>
                    <p className="mt-1 text-lg font-bold">{formatCount(pendingCheckCount)}</p>
                  </div>
                )}
                {canRepairRequests && (
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
                    <p className="text-[11px] text-muted-foreground">تعمیرات در انتظار</p>
                    <p className="mt-1 text-lg font-bold">{formatCount(pendingRepairCount)}</p>
                  </div>
                )}
                <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center col-span-2">
                  <p className="text-[11px] text-muted-foreground">نقش شما</p>
                  <p className="mt-1 text-sm font-semibold">{getRoleLabel(role)}</p>
                </div>
              </div>
              {!isAdmin && !isTechnician && (
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                  به‌عنوان حسابدار به فاکتورها، مشتریان و محصولات دسترسی دارید. بخش تحلیل‌ها و بانک‌ها
                  فقط برای ادمین است.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
