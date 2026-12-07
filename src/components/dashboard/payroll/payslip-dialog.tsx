import {
  RiAddLine,
  RiAlertLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiGiftLine,
  RiRefreshLine,
} from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { MoneyInput } from '@/components/money-input';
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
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
import { cn } from '@/lib/utils';
import { queryClient } from '@/query-client';
import { apiClient } from '@/server/api/client';
import { fmt } from './payroll-format';
import { PayslipPaymentsSection } from './payslip-payments-section';
import { PayslipPrintButton } from './payslip-print-button';

export function StatusBadge({ status, paidAmount = 0 }: { status: string; paidAmount?: number }) {
  if (status === 'paid') {
    return (
      <Badge
        variant="secondary"
        className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
      >
        پرداخت شده
      </Badge>
    );
  }
  if (status === 'finalized' && paidAmount > 0) {
    return (
      <Badge
        variant="secondary"
        className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
      >
        پرداخت جزئی
      </Badge>
    );
  }
  switch (status) {
    case 'finalized':
      return (
        <Badge
          variant="secondary"
          className="border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400"
        >
          نهایی‌شده
        </Badge>
      );
    case 'draft':
      return (
        <Badge
          variant="secondary"
          className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
        >
          پیش‌نویس
        </Badge>
      );
    case 'voided':
      return <Badge variant="destructive">باطل</Badge>;
    default:
      return <Badge variant="outline">بدون فیش</Badge>;
  }
}

function LifecycleStepper({ status, paidAmount }: { status: string; paidAmount: number }) {
  const step = status === 'draft' ? 1 : status === 'finalized' ? 2 : status === 'paid' ? 3 : 0;
  const items = [
    { id: 1, label: '۱. پیش‌نویس و تعدیلات' },
    { id: 2, label: '۲. نهایی‌سازی' },
    {
      id: 3,
      label: status === 'finalized' && paidAmount > 0 ? '۳. در حال تسویه' : '۳. واریز و تسویه',
    },
  ];
  return (
    <div className="grid grid-cols-3 gap-1.5 rounded-lg border bg-muted/20 p-1.5 text-[11px]">
      {items.map((item) => {
        const done = step > item.id || (item.id === 3 && status === 'paid');
        const active = step === item.id && !done;
        return (
          <div
            key={item.id}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors',
              done
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : active
                  ? 'bg-background text-primary shadow-2xs ring-1 ring-primary/30'
                  : 'text-muted-foreground',
            )}
          >
            {done && <RiCheckLine className="size-3.5 shrink-0" />}
            <span className="truncate">{item.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function PayslipDialog({
  payslipId,
  onOpenChange,
  onChanged,
}: {
  payslipId: number | null;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const open = payslipId != null;
  const { data, refetch, isLoading } = useQuery({
    ...apiClient.payroll.get.queryOptions({ input: { id: payslipId ?? 0 } }),
    enabled: open,
  });
  const { data: banksData } = useQuery({
    ...apiClient.banks.getBanks.queryOptions({
      input: { page: 1, pageSize: 100, sort: { field: 'id', direction: 'desc' } },
    }),
    enabled: open,
  });
  const banks = banksData?.data ?? [];

  const [bonus, setBonus] = useState<number | null>(null);
  const [bonusNote, setBonusNote] = useState('');
  const [deductions, setDeductions] = useState<number | null>(null);
  const [deductionNote, setDeductionNote] = useState('');
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [adjustmentsOpen, setAdjustmentsOpen] = useState<boolean | null>(null);

  const [confirmVoidSlip, setConfirmVoidSlip] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [confirmVoidPaymentId, setConfirmVoidPaymentId] = useState<number | null>(null);

  const slip = data?.payslip;
  if (slip && loadedId !== slip.id) {
    setLoadedId(slip.id);
    setBonus(slip.bonus);
    setBonusNote(slip.bonusNote ?? '');
    setDeductions(slip.deductions);
    setDeductionNote(slip.deductionNote ?? '');
    setAdjustmentsOpen(null);
  }

  const activePayments = (data?.payments ?? []).filter((p) => p.status === 'active');
  const salaryPaid = activePayments
    .filter((p) => p.kind !== 'bonus')
    .reduce((sum, p) => sum + p.amount, 0);
  const bonusPaid = activePayments
    .filter((p) => p.kind === 'bonus')
    .reduce((sum, p) => sum + p.amount, 0);

  const refreshAll = () => {
    void refetch();
    onChanged();
  };

  const adjust = useMutation(
    apiClient.payroll.updateAdjustments.mutationOptions({
      onSuccess() {
        toast.success('تغییرات فیش ذخیره شد');
        refreshAll();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ذخیره');
      },
    }),
  );

  const saveAndFinalizeMutation = useMutation(
    apiClient.payroll.saveAndFinalize.mutationOptions({
      onSuccess() {
        toast.success('فیش تأیید و نهایی شد');
        refreshAll();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در نهایی‌سازی');
      },
    }),
  );

  const reopen = useMutation(
    apiClient.payroll.reopen.mutationOptions({
      onSuccess() {
        toast.success('فیش به پیش‌نویس بازگشت؛ برای به‌روزرسانی مبالغ، محاسبه را دوباره اجرا کنید');
        setConfirmReopen(false);
        refreshAll();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در بازگشت به پیش‌نویس');
      },
    }),
  );

  const recalculate = useMutation(
    apiClient.payroll.recalculate.mutationOptions({
      onSuccess() {
        toast.success('محاسبه فیش با آخرین فاکتورهای ماه بروزرسانی شد');
        refreshAll();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در بروزرسانی محاسبه فیش');
      },
    }),
  );

  const voidPayment = useMutation(
    apiClient.payroll.voidPayment.mutationOptions({
      onSuccess() {
        toast.success('پرداخت باطل شد');
        setConfirmVoidPaymentId(null);
        void queryClient.invalidateQueries({ queryKey: apiClient.banks.key() });
        refreshAll();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ابطال پرداخت');
      },
    }),
  );

  const voidSlip = useMutation(
    apiClient.payroll.void.mutationOptions({
      onSuccess() {
        toast.success('فیش باطل شد');
        setConfirmVoidSlip(false);
        onOpenChange(false);
        onChanged();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ابطال فیش');
      },
    }),
  );

  const isSaving = adjust.isPending || saveAndFinalizeMutation.isPending;
  const fullName = data?.employee
    ? `${data.employee.firstName} ${data.employee.lastName}`.trim()
    : '';
  const initials = data?.employee
    ? `${data.employee.firstName?.[0] ?? ''}${data.employee.lastName?.[0] ?? ''}`.trim() || 'ک'
    : 'ک';

  const draftPreviewNet = slip
    ? slip.baseSalary + slip.commissionTotal + (bonus ?? 0) - (deductions ?? 0)
    : 0;
  const showAdjustmentsForm =
    adjustmentsOpen ?? ((slip?.bonus ?? 0) > 0 || (slip?.deductions ?? 0) > 0);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pe-6">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                  {initials}
                </div>
                <div>
                  <div className="text-base font-bold">
                    {fullName || 'فیش حقوق'}
                    {slip ? (
                      <span className="ms-2 text-xs font-normal text-muted-foreground">
                        فیش #{fmt(slip.formNumber)}
                      </span>
                    ) : null}
                  </div>
                  {slip && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground">
                      <span>دوره {jalaliMonthLabel(slip.periodStart)}</span>
                      {data?.employee?.department && <span>· بخش {data.employee.department}</span>}
                    </div>
                  )}
                </div>
              </div>
            </DialogTitle>
          </DialogHeader>

          {isLoading && (
            <div className="space-y-3 py-6">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          )}

          {!isLoading && slip && (
            <div className="space-y-5">
              {/* Top Status & Print Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={slip.status} paidAmount={salaryPaid} />
                  {bonusPaid > 0 && (
                    <Badge
                      variant="secondary"
                      className="border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                    >
                      <RiGiftLine className="size-3" /> +{fmt(bonusPaid)} ت پاداش اضافه
                    </Badge>
                  )}
                </div>
                <PayslipPrintButton payslipId={slip.id} />
              </div>

              <LifecycleStepper status={slip.status} paidAmount={salaryPaid} />

              {/* Financial Summary KPI Bar */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border bg-card p-3 text-center">
                  <span className="text-[11px] text-muted-foreground">حقوق پایه</span>
                  <p className="mt-1 text-sm font-semibold">{fmt(slip.baseSalary)} ت</p>
                </div>
                <div className="rounded-lg border bg-card p-3 text-center">
                  <span className="text-[11px] text-muted-foreground">پورسانت‌ها</span>
                  <p className="mt-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    +{fmt(slip.commissionTotal)} ت
                  </p>
                </div>
                <div className="rounded-lg border bg-card p-3 text-center">
                  <span className="text-[11px] text-muted-foreground">پاداش / کسورات فیش</span>
                  <p className="mt-1 text-sm font-semibold">
                    {slip.bonus > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        +{fmt(slip.bonus)}
                      </span>
                    )}
                    {slip.bonus > 0 && slip.deductions > 0 && ' / '}
                    {slip.deductions > 0 && (
                      <span className="text-destructive">-{fmt(slip.deductions)}</span>
                    )}
                    {slip.bonus === 0 && slip.deductions === 0 && (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </p>
                </div>
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-center">
                  <span className="text-[11px] font-medium text-primary">خالص فیش</span>
                  <p className="mt-1 text-base font-bold text-primary">{fmt(slip.netAmount)} ت</p>
                </div>
              </div>

              {/* Outdated Payslip Sync Banner */}
              {data?.sync?.isOutdated && slip.status !== 'voided' && (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <div className="flex items-start gap-2">
                    <RiAlertLine className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div className="space-y-1">
                      <p className="font-medium text-amber-900 dark:text-amber-200">
                        محاسبه این فیش با آخرین فاکتورهای پرداخت‌شده ماه هماهنگ نیست.
                      </p>
                      {data.sync.addedInvoiceIds.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          فاکتورهای جدید پس از آخرین محاسبه:{' '}
                          {data.sync.addedInvoiceIds
                            .slice(0, 8)
                            .map((id) => `#${id}`)
                            .join('، ')}
                          {data.sync.addedInvoiceIds.length > 8
                            ? ` و ${fmt(data.sync.addedInvoiceIds.length - 8)} مورد دیگر`
                            : ''}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {data.sync.commissionDelta !== 0 && (
                          <>
                            تفاوت پورسانت:{' '}
                            <span className="font-semibold text-foreground">
                              {data.sync.commissionDelta > 0 ? '+' : ''}
                              {fmt(data.sync.commissionDelta)} ت
                            </span>
                            {' · '}
                          </>
                        )}
                        خالص جدید:{' '}
                        <span className="font-semibold text-foreground">
                          {fmt(data.sync.liveNetAmount)} ت
                        </span>
                        . واریزهای قبلی بدون تغییر حفظ می‌شوند
                        {slip.status === 'paid' && data.sync.liveNetAmount > salaryPaid
                          ? ' و وضعیت فیش برای پرداخت مانده به «نهایی‌شده» برمی‌گردد'
                          : ''}
                        .
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={recalculate.isPending}
                    onClick={() => recalculate.mutate({ id: slip.id })}
                  >
                    <RiRefreshLine
                      className={cn('size-4', recalculate.isPending && 'animate-spin')}
                    />
                    بروزرسانی محاسبه این فیش
                  </Button>
                </div>
              )}

              {/* Commission Lines Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground">محاسبه پورسانت‌ها:</h4>
                <div className="overflow-hidden rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>عنوان پورسانت</TableHead>
                        <TableHead>درصد</TableHead>
                        <TableHead>مبنای سود فاکتورها</TableHead>
                        <TableHead className="text-start">مبلغ پورسانت</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data?.lines.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground">
                            طرح این ماه بدون پورسانت است (فقط حقوق ثابت)
                          </TableCell>
                        </TableRow>
                      )}
                      {data?.lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell className="font-medium">
                            {line.label}
                            <span className="ms-1.5 text-xs text-muted-foreground">
                              ({fmt(line.invoiceCount)} فاکتور)
                            </span>
                          </TableCell>
                          <TableCell dir="ltr" className="text-end">
                            {line.rateBp / 100}٪
                          </TableCell>
                          <TableCell>{fmt(line.basisAmount)} ت</TableCell>
                          <TableCell className="text-start font-semibold text-emerald-600 dark:text-emerald-400">
                            {fmt(line.amount)} ت
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* Warning for Missing Costs */}
              {data && data.unknownCostInvoiceIds.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  <RiAlertLine className="size-5 shrink-0 text-destructive" />
                  <div>
                    <p className="font-medium text-destructive">
                      {fmt(data.unknownCostInvoiceIds.length)} فاکتور بهای تمام‌شده ندارد و در
                      پورسانت حساب نشده است:
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      شماره فاکتورها: {data.unknownCostInvoiceIds.map((id) => `#${id}`).join('، ')}.
                      بهای تمام‌شده را در صفحه فاکتورها وارد کنید و دکمه محاسبه مجدد را بزنید.
                    </p>
                  </div>
                </div>
              )}

              {/* Contributing Invoices Accordion */}
              {data?.lines.some((line) => line.invoices.length > 0) && (
                <details className="group rounded-lg border p-3 text-xs">
                  <summary className="flex cursor-pointer select-none items-center justify-between font-medium">
                    <span>
                      مشاهده ریز فاکتورهای سودآور این ماه (
                      {fmt(data.lines.reduce((s, l) => s + l.invoices.length, 0))} مورد)
                    </span>
                    <span className="text-muted-foreground transition-transform group-open:rotate-180">
                      ▼
                    </span>
                  </summary>
                  <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto pt-2">
                    {data.lines.flatMap((line) =>
                      line.invoices.map((row) => (
                        <div
                          key={`${line.id}-${row.invoiceId}`}
                          className="flex items-center justify-between rounded bg-muted/40 p-2"
                        >
                          <div>
                            <span className="font-medium">
                              فاکتور #{row.invoiceId} ({line.label})
                            </span>
                            {row.shareBp < 10000 && (
                              <span className="ms-2 text-muted-foreground">
                                · سهم {row.shareBp / 100}٪
                              </span>
                            )}
                          </div>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            سود: {fmt(row.profit)} ت
                          </span>
                        </div>
                      )),
                    )}
                  </div>
                </details>
              )}

              {/* Draft Adjustments Form (Optional & Collapsible) */}
              {slip.status === 'draft' && (
                <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-semibold">تعدیلات فیش (پاداش / کسورات)</span>
                      <span className="ms-2 text-xs text-muted-foreground">
                        اختیاری — قبل از نهایی‌سازی
                      </span>
                    </div>
                    {!showAdjustmentsForm && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => setAdjustmentsOpen(true)}
                      >
                        <RiAddLine className="size-3.5" /> افزودن پاداش یا کسورات (اختیاری)
                      </Button>
                    )}
                  </div>

                  {showAdjustmentsForm && (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field>
                          <FieldLabel>پاداش (تومان)</FieldLabel>
                          <MoneyInput value={bonus} onChange={setBonus} />
                        </Field>
                        <Field>
                          <FieldLabel>بابت پاداش</FieldLabel>
                          <Input
                            placeholder="مثلاً حسن انجام کار"
                            value={bonusNote}
                            onChange={(e) => setBonusNote(e.target.value)}
                          />
                        </Field>
                        <Field>
                          <FieldLabel>کسورات (تومان)</FieldLabel>
                          <MoneyInput value={deductions} onChange={setDeductions} />
                        </Field>
                        <Field>
                          <FieldLabel>بابت کسورات</FieldLabel>
                          <Input
                            placeholder="مثلاً مساعده یا غیبت"
                            value={deductionNote}
                            onChange={(e) => setDeductionNote(e.target.value)}
                          />
                        </Field>
                      </div>

                      <div className="flex items-center justify-between rounded-md border bg-background px-3 py-2 text-xs">
                        <span className="text-muted-foreground">خالص محاسبه‌شده با تعدیلات:</span>
                        <span
                          className={cn(
                            'font-bold',
                            draftPreviewNet < 0 ? 'text-destructive' : 'text-primary',
                          )}
                        >
                          {fmt(draftPreviewNet)} تومان
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => setConfirmVoidSlip(true)}
                    >
                      <RiDeleteBinLine className="size-4" /> ابطال پیش‌نویس
                    </Button>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSaving || draftPreviewNet < 0}
                        onClick={() =>
                          adjust.mutate({
                            id: slip.id,
                            bonus: bonus ?? 0,
                            bonusNote: bonusNote || null,
                            deductions: deductions ?? 0,
                            deductionNote: deductionNote || null,
                          })
                        }
                      >
                        ذخیره پیش‌نویس
                      </Button>
                      <Button
                        type="button"
                        disabled={isSaving || draftPreviewNet < 0}
                        onClick={() =>
                          saveAndFinalizeMutation.mutate({
                            id: slip.id,
                            bonus: bonus ?? 0,
                            bonusNote: bonusNote || null,
                            deductions: deductions ?? 0,
                            deductionNote: deductionNote || null,
                          })
                        }
                      >
                        <RiCheckLine className="size-4" /> ذخیره و نهایی‌سازی فیش
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Multi-stage Payment & Optional Bonus Section */}
              {(slip.status === 'finalized' || slip.status === 'paid') && (
                <PayslipPaymentsSection
                  key={`${slip.id}-${slip.netAmount}`}
                  slip={slip}
                  payments={data?.payments ?? []}
                  banks={banks}
                  onRefresh={refreshAll}
                  onRequestVoidPayment={(paymentId) => setConfirmVoidPaymentId(paymentId)}
                />
              )}

              {(slip.status === 'finalized' || slip.status === 'paid') && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3">
                  <div className="space-y-0.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reopen.isPending || activePayments.length > 0}
                      onClick={() => setConfirmReopen(true)}
                    >
                      <RiRefreshLine className="size-4" /> بازگشت به پیش‌نویس
                    </Button>
                    {activePayments.length > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        این فیش دارای {fmt(activePayments.length)} واریز فعال است و برای بازگشت به
                        پیش‌نویس ابتدا باید پرداخت‌ها ابطال شوند.
                      </p>
                    )}
                  </div>
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    بستن
                  </Button>
                </div>
              )}

              {slip.status !== 'finalized' && slip.status !== 'paid' && (
                <div className="flex justify-end pt-1">
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    بستن
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmReopen} onOpenChange={setConfirmReopen}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>بازگشت فیش به پیش‌نویس</AlertDialogTitle>
            <AlertDialogDescription>
              قفل نهایی‌سازی این فیش برداشته می‌شود. پاداش، کسورات و توضیحات حفظ می‌شوند. سپس برای
              محاسبهٔ مجدد، «محاسبه و ساخت پیش‌نویس همه» را اجرا کنید.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={reopen.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (slip) reopen.mutate({ id: slip.id });
              }}
            >
              {reopen.isPending ? 'در حال بازگشت…' : 'بازگشت به پیش‌نویس'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmVoidSlip} onOpenChange={setConfirmVoidSlip}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>ابطال فیش پیش‌نویس</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از ابطال این فیش پیش‌نویس اطمینان دارید؟ با ابطال فیش، تمام تعدیلات ثبت‌شده حذف
              می‌شوند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={voidSlip.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (slip) voidSlip.mutate({ id: slip.id });
              }}
            >
              {voidSlip.isPending ? 'در حال ابطال…' : 'ابطال فیش'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmVoidPaymentId != null}
        onOpenChange={(next) => !next && setConfirmVoidPaymentId(null)}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>ابطال پرداخت حقوق</AlertDialogTitle>
            <AlertDialogDescription>
              با ابطال این پرداخت، مبلغ پرداختی به موجودی حساب بانک بازگردانده شده و در صورت لزوم
              وضعیت فیش به نهایی بازمی‌گردد.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={voidPayment.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirmVoidPaymentId) voidPayment.mutate({ paymentId: confirmVoidPaymentId });
              }}
            >
              {voidPayment.isPending ? 'در حال ابطال…' : 'ابطال پرداخت'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
