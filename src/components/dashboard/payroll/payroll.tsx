import {
  RiAlertLine,
  RiBankCardLine,
  RiCalendarCheckLine,
  RiCheckDoubleLine,
  RiFileList3Line,
  RiGiftLine,
  RiMoneyDollarCircleLine,
  RiRefreshLine,
  RiTimeLine,
} from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import DashboardTitle from '@/components/dashboard-title';
import { JalaliMonthField } from '@/components/jalali-month-field';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { jalaliMonthLabel } from '@/lib/purchases/jalali-months';
import type { ApiClientOutputs } from '@/server/api/client';
import { apiClient } from '@/server/api/client';
import { cn } from 'cn';
import { fmt, fmtJalaliDate } from './payroll-format';
import { PayslipDialog, StatusBadge } from './payslip-dialog';
import { UnassignedInvoicesDialog } from './unassigned-invoices-dialog';

type OverviewRow = ApiClientOutputs['payroll']['monthOverview']['rows'][number];

export default function PayrollPage() {
  const [day, setDay] = useState<Date>(() => new Date());
  const [payslipId, setPayslipId] = useState<number | null>(null);
  const [unassignedOpen, setUnassignedOpen] = useState(false);
  const [confirmFinalizeAll, setConfirmFinalizeAll] = useState(false);
  const [confirmReopenAll, setConfirmReopenAll] = useState(false);
  const [confirmRecalculatePaid, setConfirmRecalculatePaid] = useState(false);
  const [reopenSkipped, setReopenSkipped] = useState<
    { id: number; formNumber: number; reason: string }[]
  >([]);
  const [generatingForEmployeeId, setGeneratingForEmployeeId] = useState<number | null>(null);

  const { data, refetch, isLoading } = useQuery(
    apiClient.payroll.monthOverview.queryOptions({ input: { day } }),
  );

  const generate = useMutation(
    apiClient.payroll.generateDrafts.mutationOptions({
      onSuccess(result) {
        const failed = result.results.filter((r) => !r.ok);
        if (failed.length > 0) {
          const reason = failed
            .map((f) => f.message)
            .filter(Boolean)
            .join(' · ');
          toast.error(reason || `${failed.length} فیش ساخته نشد؛ جزئیات را بررسی کنید`);
        } else if ((result.skippedOutdatedCount ?? 0) > 0) {
          toast.warning(
            `پیش‌نویس‌ها به‌روزرسانی شد، اما ${fmt(result.skippedOutdatedCount)} فیش نهایی‌شده دارای فاکتورهای جدید است — برای اعمال آن‌ها دکمه «بروزرسانی محاسبه فیش‌ها» را بزنید`,
          );
        } else {
          toast.success('پیش‌نویس فیش‌ها به‌روزرسانی شد');
        }
        void refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ساخت فیش‌ها');
      },
    }),
  );

  const recalculateOutdated = useMutation(
    apiClient.payroll.recalculateOutdated.mutationOptions({
      onSuccess(result) {
        setConfirmRecalculatePaid(false);
        const failed = result.results.filter((r) => !r.ok);
        if (failed.length > 0) {
          const reason = failed
            .map((f) => f.message)
            .filter(Boolean)
            .join(' · ');
          if (result.updatedCount > 0) {
            toast.warning(
              `${fmt(result.updatedCount)} فیش بروزرسانی شد، اما ${fmt(failed.length)} فیش خطا داشت: ${reason}`,
            );
          } else {
            toast.error(reason || 'خطا در بروزرسانی محاسبه فیش‌ها');
          }
        } else if (result.updatedCount > 0) {
          toast.success(
            `محاسبه ${fmt(result.updatedCount)} فیش با آخرین فاکتورهای ماه بروزرسانی شد`,
          );
        } else {
          toast.success('تمامی فیش‌ها با فاکتورهای ماه هماهنگ هستند');
        }
        void refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در بروزرسانی محاسبه فیش‌ها');
      },
    }),
  );

  const finalizeAllMutation = useMutation(
    apiClient.payroll.finalizeAll.mutationOptions({
      onSuccess(result) {
        toast.success(`${result.count} فیش پیش‌نویس با موفقیت نهایی شد`);
        setConfirmFinalizeAll(false);
        void refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در نهایی‌سازی گروهی');
      },
    }),
  );

  const reopenAll = useMutation(
    apiClient.payroll.reopenAll.mutationOptions({
      onSuccess(result) {
        toast.success(
          `${result.count} فیش به پیش‌نویس بازگشت؛ ${result.skipped.length} فیش دارای پرداخت کنار گذاشته شد`,
        );
        setReopenSkipped(result.skipped);
        setConfirmReopenAll(false);
        void refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در بازگشت گروهی به پیش‌نویس');
      },
    }),
  );

  const rows = data?.rows ?? [];

  // Summary KPI Aggregations
  const totalBaseSalary = rows.reduce((s, r) => s + r.baseSalary, 0);
  const totalCommission = rows.reduce((s, r) => s + r.commissionTotal, 0);
  const totalNet = rows.reduce((s, r) => s + r.netAmount, 0);
  const totalPaid = rows.reduce((s, r) => s + (r.paidAmount ?? 0), 0);
  const totalBonusPaid = rows.reduce((s, r) => s + (r.bonusPaidAmount ?? 0), 0);
  const totalPaymentCount = rows.reduce((s, r) => s + (r.paymentCount ?? 0), 0);
  const totalRemaining = rows.reduce(
    (s, r) => s + (r.remainingAmount ?? Math.max(0, r.netAmount - (r.paidAmount ?? 0))),
    0,
  );
  const partialCount = rows.filter(
    (r) => r.status === 'finalized' && (r.paidAmount ?? 0) > 0,
  ).length;

  const draftCount = rows.filter((r) => r.status === 'draft').length;
  const finalizedCount = rows.filter((r) => r.status === 'finalized').length;
  const paidCount = rows.filter((r) => r.status === 'paid').length;
  const noneCount = rows.filter((r) => r.status === 'none').length;

  const outdatedRows = rows.filter((r) => r.isOutdated);
  const outdatedPaidRows = outdatedRows.filter((r) => r.status === 'paid');
  const outdatedCommissionDelta = outdatedRows.reduce((s, r) => s + r.commissionDelta, 0);

  /** Instant 1-Click Opener: if no draft exists, creates it seamlessly and opens modal immediately */
  const handleOpenSlip = async (row: OverviewRow) => {
    if (row.payslipId) {
      setPayslipId(row.payslipId);
      return;
    }
    setGeneratingForEmployeeId(row.employee.id);
    try {
      const res = await generate.mutateAsync({ day, employeeIds: [row.employee.id] });
      const target = res.results.find((r) => r.employeeId === row.employee.id);
      if (target?.payslipId) {
        setPayslipId(target.payslipId);
      }
    } finally {
      setGeneratingForEmployeeId(null);
    }
  };

  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <DashboardTitle
        title="فیش حقوق و پورسانت"
        description="محاسبه لحظه‌ای حقوق ثابت و پورسانت سود فاکتورهای پرداخت‌شده هر کارمند، با امکان واریز چندمرحله‌ای و ثبت پاداش."
      />

      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-card p-3 shadow-2xs">
        <div className="flex flex-wrap items-end gap-3">
          <Field className="w-56">
            <FieldLabel>دوره حقوق و دستمزد</FieldLabel>
            <JalaliMonthField
              value={day}
              onChange={(value) => {
                setDay(value);
                setReopenSkipped([]);
              }}
              className="w-48"
            />
          </Field>
          <Button
            variant="outline"
            onClick={() => generate.mutate({ day })}
            disabled={generate.isPending || reopenAll.isPending}
            title="به‌روزرسانی و ساخت پیش‌نویس همه کارمندان"
          >
            <RiRefreshLine className={cn('size-4', generate.isPending && 'animate-spin')} />
            محاسبه و ساخت پیش‌نویس همه
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {finalizedCount + paidCount > 0 && (
            <Button
              variant="outline"
              onClick={() => setConfirmReopenAll(true)}
              disabled={reopenAll.isPending || finalizeAllMutation.isPending || generate.isPending}
            >
              <RiRefreshLine className="size-4" /> بازگشت فیش‌های ماه به پیش‌نویس
            </Button>
          )}
          {draftCount > 0 && (
            <Button
              className="bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-700"
              onClick={() => setConfirmFinalizeAll(true)}
              disabled={finalizeAllMutation.isPending || reopenAll.isPending}
            >
              <RiCheckDoubleLine className="size-4" />
              نهایی‌سازی همه پیش‌نویس‌ها ({fmt(draftCount)})
            </Button>
          )}
        </div>
      </div>

      {reopenSkipped.length > 0 && (
        <div className="rounded-lg border p-3 text-sm" role="status">
          <p>فیش‌های زیر به پیش‌نویس برنگشتند:</p>
          <ul className="mt-2 list-inside list-disc">
            {reopenSkipped.map((slip) => (
              <li key={slip.id}>
                فیش #{fmt(slip.formNumber)}: {slip.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-3.5">
          <CardContent className="space-y-1.5 px-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">کل حقوق و دستمزد این ماه</p>
              <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <RiMoneyDollarCircleLine className="size-4" />
              </span>
            </div>
            <div className="text-xl font-bold">
              {isLoading ? <Skeleton className="h-7 w-28" /> : fmt(totalNet)}
              <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {fmt(totalBaseSalary)} ثابت + {fmt(totalCommission)} پورسانت
            </p>
          </CardContent>
        </Card>

        <Card className="py-3.5">
          <CardContent className="space-y-1.5 px-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">مجموع پرداخت‌شده</p>
              <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <RiBankCardLine className="size-4" />
              </span>
            </div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {isLoading ? <Skeleton className="h-7 w-28" /> : fmt(totalPaid + totalBonusPaid)}
              <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {fmt(paidCount)} تسویه کامل
              {totalPaymentCount > 0 ? ` · ${fmt(totalPaymentCount)} مرحله واریز` : ''}
              {totalBonusPaid > 0 ? ` · +${fmt(totalBonusPaid)} پاداش` : ''}
            </p>
          </CardContent>
        </Card>

        <Card className="py-3.5">
          <CardContent className="space-y-1.5 px-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">مانده پرداخت</p>
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-lg',
                  totalRemaining > 0
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                <RiTimeLine className="size-4" />
              </span>
            </div>
            <div
              className={cn(
                'text-xl font-bold',
                totalRemaining > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground',
              )}
            >
              {isLoading ? <Skeleton className="h-7 w-28" /> : fmt(totalRemaining)}
              <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {fmt(rows.length - paidCount)} فیش در انتظار تسویه
              {partialCount > 0 ? ` (${fmt(partialCount)} پرداخت جزئی)` : ''}
            </p>
          </CardContent>
        </Card>

        <Card className="py-3.5">
          <CardContent className="space-y-1.5 px-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">وضعیت صدور فیش‌ها</p>
              <span className="flex size-7 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <RiFileList3Line className="size-4" />
              </span>
            </div>
            <div className="text-base font-semibold">
              {isLoading ? (
                <Skeleton className="h-7 w-28" />
              ) : (
                `${fmt(rows.length)} کارمند (${fmt(paidCount + finalizedCount)} نهایی)`
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {draftCount > 0 ? `${fmt(draftCount)} پیش‌نویس` : ''}
              {draftCount > 0 && noneCount > 0 ? ' · ' : ''}
              {noneCount > 0 ? `${fmt(noneCount)} صادر نشده` : ''}
              {draftCount === 0 && noneCount === 0 ? 'تمامی فیش‌ها آماده و نهایی' : ''}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Outdated Payslips Banner */}
      {outdatedRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <div className="flex items-start gap-2">
            <RiAlertLine className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-medium">
                {fmt(outdatedRows.length)} فیش این ماه با آخرین فاکتورهای پرداخت‌شده هماهنگ نیست
                {outdatedCommissionDelta !== 0 && (
                  <span className="ms-1.5 font-semibold text-amber-700 dark:text-amber-300">
                    ({outdatedCommissionDelta > 0 ? '+' : ''}
                    {fmt(outdatedCommissionDelta)} ت تفاوت پورسانت)
                  </span>
                )}
                .
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                با بروزرسانی محاسبه، فاکتورهای جدید ماه بدون تغییر در واریزهای قبلی به فیش اضافه
                می‌شوند.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={recalculateOutdated.isPending}
            onClick={() => {
              if (outdatedPaidRows.length > 0) {
                setConfirmRecalculatePaid(true);
              } else {
                recalculateOutdated.mutate({ day, includePaid: false });
              }
            }}
          >
            <RiRefreshLine
              className={cn('size-4', recalculateOutdated.isPending && 'animate-spin')}
            />
            بروزرسانی محاسبه فیش‌ها ({fmt(outdatedRows.length)})
          </Button>
        </div>
      )}

      {/* Unassigned Invoices Banner */}
      {data && data.unassignedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <div className="flex items-center gap-2">
            <RiAlertLine className="size-5 text-amber-600 dark:text-amber-400" />
            <span>
              {fmt(data.unassignedCount)} فاکتور پرداخت‌شده این ماه بدون کارشناس مسئول ثبت شده و در
              پورسانت محاسبه نمی‌شود.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => setUnassignedOpen(true)}>
            تعیین کارشناس فاکتورها
          </Button>
        </div>
      )}

      {/* Main Staff Payroll Table */}
      <div className="overflow-hidden rounded-xl border bg-card shadow-2xs">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>نام کارمند</TableHead>
              <TableHead>حقوق ثابت</TableHead>
              <TableHead>پورسانت</TableHead>
              <TableHead>پاداش / کسورات</TableHead>
              <TableHead>خالص فیش</TableHead>
              <TableHead className="min-w-44">وضعیت تسویه و مراحل</TableHead>
              <TableHead>وضعیت فیش</TableHead>
              <TableHead className="text-start">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  در حال محاسبه حقوق کارمندان…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  کارمند فعالی ثبت نشده است
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => {
              const paidAmount = row.paidAmount ?? 0;
              const bonusPaidAmount = row.bonusPaidAmount ?? 0;
              const paymentCount = row.paymentCount ?? 0;
              const salaryPaymentCount = row.salaryPaymentCount ?? 0;
              const remaining = row.remainingAmount ?? Math.max(0, row.netAmount - paidAmount);
              const pct =
                row.netAmount > 0
                  ? Math.min(100, Math.round((paidAmount / row.netAmount) * 100))
                  : 100;

              return (
                <TableRow
                  key={row.employee.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => handleOpenSlip(row)}
                >
                  <TableCell className="font-medium">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>
                        {row.employee.firstName} {row.employee.lastName}
                      </span>
                      {!row.hasPlan && (
                        <Badge variant="outline" className="text-[10px]">
                          بدون طرح
                        </Badge>
                      )}
                      {row.isOutdated && (
                        <Badge
                          variant="secondary"
                          className="border-amber-500/40 bg-amber-500/15 text-[10px] text-amber-800 dark:text-amber-300"
                        >
                          {row.addedInvoiceCount > 0
                            ? `${fmt(row.addedInvoiceCount)} فاکتور جدید${
                                row.commissionDelta !== 0
                                  ? ` (${row.commissionDelta > 0 ? '+' : ''}${fmt(row.commissionDelta)} ت)`
                                  : ''
                              }`
                            : 'نیاز به بروزرسانی'}
                        </Badge>
                      )}
                      {row.unknownCostCount > 0 && (
                        <Badge variant="destructive" className="text-[10px]">
                          {fmt(row.unknownCostCount)} بدون هزینه
                        </Badge>
                      )}
                    </div>
                    {row.employee.department && (
                      <span className="block text-xs text-muted-foreground">
                        {row.employee.department}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{fmt(row.baseSalary)}</TableCell>
                  <TableCell className="font-medium text-emerald-600 dark:text-emerald-400">
                    {fmt(row.commissionTotal)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1">
                      {row.bonus > 0 && (
                        <span className="text-xs text-emerald-600 dark:text-emerald-400">
                          +{fmt(row.bonus)}
                        </span>
                      )}
                      {row.bonus > 0 && row.deductions > 0 && ' / '}
                      {row.deductions > 0 && (
                        <span className="text-xs text-destructive">-{fmt(row.deductions)}</span>
                      )}
                      {row.bonus === 0 && row.deductions === 0 && bonusPaidAmount === 0 && (
                        <span className="text-muted-foreground">—</span>
                      )}
                      {bonusPaidAmount > 0 && (
                        <Badge
                          variant="secondary"
                          className="border-violet-500/30 bg-violet-500/10 text-[10px] text-violet-700 dark:text-violet-300"
                        >
                          <RiGiftLine className="size-2.5" /> +{fmt(bonusPaidAmount)}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-bold text-foreground">
                    {fmt(row.netAmount)} ت
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      {row.status === 'paid' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            تسویه کامل
                          </span>
                          {salaryPaymentCount > 1 && (
                            <Badge variant="outline" className="text-[10px]">
                              {fmt(salaryPaymentCount)} مرحله
                            </Badge>
                          )}
                        </div>
                      )}
                      {row.status !== 'paid' && paidAmount > 0 && (
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">
                              {fmt(paidAmount)} واریز
                            </span>
                            <span className="font-medium text-amber-600 dark:text-amber-400">
                              {fmt(remaining)} مانده
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-amber-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          {paymentCount > 0 && (
                            <span className="block text-[10px] text-muted-foreground">
                              {fmt(paymentCount)} واریزی ({fmt(pct)}٪)
                            </span>
                          )}
                        </div>
                      )}
                      {row.status !== 'paid' && paidAmount === 0 && (
                        <span className="text-xs text-muted-foreground">پرداخت نشده</span>
                      )}
                      {row.lastPaidAt && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                          <RiCalendarCheckLine className="size-3" />
                          آخرین: {fmtJalaliDate(row.lastPaidAt)}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={row.status} paidAmount={paidAmount} />
                  </TableCell>
                  <TableCell className="text-start" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant={
                        row.status === 'finalized'
                          ? 'default'
                          : row.status === 'paid'
                            ? 'ghost'
                            : 'outline'
                      }
                      disabled={generatingForEmployeeId === row.employee.id}
                      onClick={() => handleOpenSlip(row)}
                    >
                      {generatingForEmployeeId === row.employee.id
                        ? 'در حال صدور…'
                        : row.status === 'none'
                          ? 'صدور و مشاهده'
                          : row.status === 'draft'
                            ? 'بررسی و نهایی‌سازی'
                            : row.status === 'finalized'
                              ? paidAmount > 0
                                ? 'ثبت مرحله بعد'
                                : 'ثبت پرداخت'
                              : 'مشاهده و چاپ'}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Payslip Modal */}
      <PayslipDialog
        payslipId={payslipId}
        onOpenChange={(open) => !open && setPayslipId(null)}
        onChanged={() => void refetch()}
      />

      {/* Unassigned Invoices Dialog */}
      <UnassignedInvoicesDialog day={day} open={unassignedOpen} onOpenChange={setUnassignedOpen} />

      <AlertDialog open={confirmReopenAll} onOpenChange={setConfirmReopenAll}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>بازگشت فیش‌های ماه به پیش‌نویس</AlertDialogTitle>
            <AlertDialogDescription>
              فیش‌های نهایی‌شدهٔ دوره {jalaliMonthLabel(day)} که پرداخت فعال ندارند به پیش‌نویس
              برمی‌گردند. فیش‌های دارای پرداخت کنار گذاشته می‌شوند. پاداش، کسورات و توضیحات حفظ می‌شوند.
              سپس «محاسبه و ساخت پیش‌نویس همه» را اجرا کنید.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={reopenAll.isPending}
              onClick={(e) => {
                e.preventDefault();
                reopenAll.mutate({ day });
              }}
            >
              {reopenAll.isPending ? 'در حال بازگشت…' : 'بازگشت به پیش‌نویس'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Recalculate Outdated Paid Confirmation */}
      <AlertDialog open={confirmRecalculatePaid} onOpenChange={setConfirmRecalculatePaid}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>بروزرسانی محاسبه فیش‌های تسویه‌شده</AlertDialogTitle>
            <AlertDialogDescription>
              در میان فیش‌های نیازمند بروزرسانی، {fmt(outdatedPaidRows.length)} فیش با وضعیت
              «پرداخت‌شده» وجود دارد. با بروزرسانی محاسبه، پرداخت‌های قبلی حفظ می‌شوند و در صورت افزایش
              مبلغ خالص، وضعیت این فیش‌ها برای پرداخت مانده به «نهایی‌شده» برمی‌گردد.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={recalculateOutdated.isPending}
              onClick={(e) => {
                e.preventDefault();
                recalculateOutdated.mutate({ day, includePaid: true });
              }}
            >
              {recalculateOutdated.isPending ? 'در حال بروزرسانی…' : 'بروزرسانی همه فیش‌ها'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Batch Finalize Confirmation */}
      <AlertDialog open={confirmFinalizeAll} onOpenChange={setConfirmFinalizeAll}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>نهایی‌سازی تمامی فیش‌های پیش‌نویس</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از نهایی‌سازی همزمان تمام {fmt(draftCount)} فیش پیش‌نویس برای دوره{' '}
              {jalaliMonthLabel(day)} اطمینان دارید؟ پس از نهایی‌سازی، فیش‌ها قفل شده و آماده ثبت
              پرداخت می‌شوند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={finalizeAllMutation.isPending || reopenAll.isPending}
              onClick={(e) => {
                e.preventDefault();
                finalizeAllMutation.mutate({ day });
              }}
            >
              {finalizeAllMutation.isPending ? 'در حال نهایی‌سازی…' : 'تأیید و نهایی‌سازی همه'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
