import {
  RiAlertLine,
  RiCheckDoubleLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiRefreshLine,
  RiWallet3Line,
} from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import DashboardTitle from '@/components/dashboard-title';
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
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { JalaliDateField } from '@/components/jalali-date-field';
import { JalaliMonthField } from '@/components/jalali-month-field';
import type { ApiClientOutputs } from '@/server/api/client';
import { apiClient } from '@/server/api/client';
import { cn } from 'cn';
import { PayslipPrintButton } from './payslip-print-button';
import { UnassignedInvoicesDialog } from './unassigned-invoices-dialog';

type OverviewRow = ApiClientOutputs['payroll']['monthOverview']['rows'][number];

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'واریز بانکی',
  cash: 'نقدی',
  other: 'سایر',
};

const fmt = (value: number | null | undefined) =>
  value == null ? '—' : new Intl.NumberFormat('fa-IR').format(value);

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'paid':
      return (
        <Badge
          variant="secondary"
          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
        >
          پرداخت شده
        </Badge>
      );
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

function PayslipDialog({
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
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const [bankId, setBankId] = useState<string>('');
  const [method, setMethod] = useState<'bank_transfer' | 'cash' | 'other'>('bank_transfer');
  const [paidAt, setPaidAt] = useState<Date>(() => new Date());
  const [reference, setReference] = useState('');
  const [loadedId, setLoadedId] = useState<number | null>(null);

  // Confirmation dialogs (replaces window.confirm)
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
    setPayAmount(null);
  }

  // Auto-select first bank if none chosen
  if (banks.length > 0 && !bankId) {
    setBankId(String(banks[0]!.id));
  }

  const paidSoFar = (data?.payments ?? [])
    .filter((p) => p.status === 'active')
    .reduce((sum, p) => sum + p.amount, 0);
  const remaining = slip ? Math.max(0, slip.netAmount - paidSoFar) : 0;

  const refreshAll = () => {
    refetch();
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

  const pay = useMutation(
    apiClient.payroll.pay.mutationOptions({
      onSuccess() {
        toast.success('پرداخت ثبت شد');
        setPayAmount(null);
        setReference('');
        refreshAll();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت پرداخت');
      },
    }),
  );

  const voidPayment = useMutation(
    apiClient.payroll.voidPayment.mutationOptions({
      onSuccess() {
        toast.success('پرداخت باطل شد');
        setConfirmVoidPaymentId(null);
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

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pe-6">
              <span>
                فیش حقوق{slip ? ` #${slip.formNumber}` : ''}
                {data?.employee ? `: ${data.employee.firstName} ${data.employee.lastName}` : ''}
              </span>
            </DialogTitle>
          </DialogHeader>

          {isLoading && (
            <div className="space-y-3 py-6">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          )}

          {!isLoading && slip && (
            <div className="space-y-5">
              {/* Header Info & Print */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={slip.status} />
                  <span className="text-sm font-medium">
                    دوره: {jalaliMonthLabel(slip.periodStart)}
                  </span>
                  {data?.employee?.department && (
                    <span className="text-xs text-muted-foreground">
                      · بخش: {data.employee.department}
                    </span>
                  )}
                </div>
                <PayslipPrintButton payslipId={slip.id} />
              </div>

              {/* Financial Summary KPI Bar */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-md border p-2.5 text-center">
                  <span className="text-xs text-muted-foreground">حقوق پایه</span>
                  <p className="mt-1 font-semibold">{fmt(slip.baseSalary)} ت</p>
                </div>
                <div className="rounded-md border p-2.5 text-center">
                  <span className="text-xs text-muted-foreground">پورسانت‌ها</span>
                  <p className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    +{fmt(slip.commissionTotal)} ت
                  </p>
                </div>
                <div className="rounded-md border p-2.5 text-center">
                  <span className="text-xs text-muted-foreground">پاداش / کسورات</span>
                  <p className="mt-1 font-semibold">
                    {slip.bonus > 0 && <span className="text-emerald-600">+{fmt(slip.bonus)}</span>}
                    {slip.bonus > 0 && slip.deductions > 0 && ' / '}
                    {slip.deductions > 0 && (
                      <span className="text-destructive">-{fmt(slip.deductions)}</span>
                    )}
                    {slip.bonus === 0 && slip.deductions === 0 && '—'}
                  </p>
                </div>
                <div className="rounded-md border bg-primary/5 p-2.5 text-center">
                  <span className="text-xs font-medium text-primary">خالص دریافتی</span>
                  <p className="mt-1 text-base font-bold text-primary">{fmt(slip.netAmount)} ت</p>
                </div>
              </div>

              {/* Commission Lines Table */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground">محاسبه پورسانت‌ها:</h4>
                <div className="rounded-md border">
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
                              ({line.invoiceCount} فاکتور)
                            </span>
                          </TableCell>
                          <TableCell dir="ltr" className="text-end">
                            {line.rateBp / 100}٪
                          </TableCell>
                          <TableCell>{fmt(line.basisAmount)} ت</TableCell>
                          <TableCell className="font-semibold text-start text-emerald-600 dark:text-emerald-400">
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
                <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  <RiAlertLine className="size-5 shrink-0 text-destructive" />
                  <div>
                    <p className="font-medium text-destructive">
                      {data.unknownCostInvoiceIds.length} فاکتور بهای تمام‌شده ندارد و در پورسانت
                      حساب نشده است:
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
                <details className="group rounded-md border p-3 text-xs">
                  <summary className="flex cursor-pointer select-none items-center justify-between font-medium">
                    <span>
                      مشاهده ریز فاکتورهای سودآور این ماه (
                      {data.lines.reduce((s, l) => s + l.invoices.length, 0)} مورد)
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

              {/* Draft Adjustments Form */}
              {slip.status === 'draft' && (
                <div className="space-y-3 rounded-md border bg-muted/20 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">تعدیلات فیش (پاداش / کسورات)</span>
                    <span className="text-xs text-muted-foreground">
                      اختیاری — قبل از نهایی‌سازی وارد کنید
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => setConfirmVoidSlip(true)}
                    >
                      <RiDeleteBinLine className="size-4" /> ابطال پیش‌نویس
                    </Button>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSaving}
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
                        disabled={isSaving}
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

              {/* Payment Processing Section */}
              {(slip.status === 'finalized' || slip.status === 'paid') && (
                <div className="space-y-4 rounded-md border p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">وضعیت تسویه حقوق</span>
                    <div className="text-xs">
                      پرداخت‌شده: <b>{fmt(paidSoFar)} ت</b> · مانده:{' '}
                      <b
                        className={
                          remaining > 0 ? 'text-destructive font-bold' : 'text-emerald-600'
                        }
                      >
                        {fmt(remaining)} ت
                      </b>
                    </div>
                  </div>

                  {remaining > 0 && (
                    <form
                      className="space-y-3 rounded-md bg-muted/30 p-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (!bankId) {
                          toast.error('بانک را انتخاب کنید');
                          return;
                        }
                        pay.mutate({
                          payslipId: slip.id,
                          amount: payAmount ?? remaining,
                          bankId: Number(bankId),
                          method,
                          paidAt,
                          reference: reference || null,
                          clientRequestId: crypto.randomUUID(),
                        });
                      }}
                    >
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Field>
                          <FieldLabel>مبلغ پرداختی (تومان)</FieldLabel>
                          <MoneyInput value={payAmount ?? remaining} onChange={setPayAmount} />
                        </Field>
                        <Field>
                          <FieldLabel>بانک / صندوق</FieldLabel>
                          <Select value={bankId} onValueChange={(val) => setBankId(val ?? '')}>
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="انتخاب کنید" />
                            </SelectTrigger>
                            <SelectContent>
                              {banks.map((b) => (
                                <SelectItem key={b.id} value={String(b.id)}>
                                  {b.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field>
                          <FieldLabel>روش پرداخت</FieldLabel>
                          <Select
                            value={method}
                            onValueChange={(val) => setMethod(val as typeof method)}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Object.entries(METHOD_LABELS).map(([k, label]) => (
                                <SelectItem key={k} value={k}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field>
                          <FieldLabel>تاریخ پرداخت</FieldLabel>
                          <JalaliDateField value={paidAt} onChange={setPaidAt} />
                        </Field>
                      </div>

                      <div className="flex items-end justify-between gap-2">
                        <Field className="max-w-xs">
                          <FieldLabel>شماره پیگیری / ارجاع</FieldLabel>
                          <Input
                            placeholder="اختیاری"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                          />
                        </Field>
                        <Button type="submit" disabled={pay.isPending || !bankId}>
                          <RiWallet3Line className="size-4" /> ثبت پرداخت (
                          {fmt(payAmount ?? remaining)} ت)
                        </Button>
                      </div>
                    </form>
                  )}

                  {/* Payment History List */}
                  {data?.payments && data.payments.length > 0 && (
                    <div className="space-y-1.5 pt-2">
                      <span className="text-xs font-semibold text-muted-foreground">
                        تاریخچه پرداخت‌ها:
                      </span>
                      <div className="divide-y rounded-md border text-xs">
                        {data.payments.map((p) => (
                          <div
                            key={p.id}
                            className={cn(
                              'flex items-center justify-between p-2.5',
                              p.status === 'voided' && 'bg-muted/40 opacity-60',
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{fmt(p.amount)} تومان</span>
                              <span className="text-muted-foreground">·</span>
                              <span>{METHOD_LABELS[p.method] ?? p.method}</span>
                              <span className="text-muted-foreground">·</span>
                              <span>{p.bankName ?? '—'}</span>
                              {p.reference && (
                                <span className="text-muted-foreground">
                                  (پیگیری: {p.reference})
                                </span>
                              )}
                              {p.status === 'voided' && <Badge variant="outline">باطل شده</Badge>}
                            </div>
                            {p.status === 'active' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-destructive hover:bg-destructive/10"
                                onClick={() => setConfirmVoidPaymentId(p.id)}
                              >
                                ابطال
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(slip.status === 'finalized' || slip.status === 'paid') && (
                <div className="space-y-2">
                  <Button
                    variant="outline"
                    disabled={
                      reopen.isPending ||
                      pay.isPending ||
                      (data?.payments ?? []).some((p) => p.status === 'active')
                    }
                    onClick={() => setConfirmReopen(true)}
                  >
                    <RiRefreshLine className="size-4" /> بازگشت به پیش‌نویس
                  </Button>
                  {(data?.payments ?? []).some((p) => p.status === 'active') && (
                    <p className="text-xs text-muted-foreground">
                      این فیش پرداخت فعال دارد و قابل بازگشت نیست.
                    </p>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-2">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  بستن
                </Button>
              </div>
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

      {/* Confirmation Dialog for Voiding Slip */}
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

      {/* Confirmation Dialog for Voiding Payment */}
      <AlertDialog
        open={confirmVoidPaymentId != null}
        onOpenChange={(next) => !next && setConfirmVoidPaymentId(null)}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>ابطال پرداخت حقوق</AlertDialogTitle>
            <AlertDialogDescription>
              با ابطال این پرداخت، مبلغ پرداختی به موجودی حساب بانک بازگردانده شده و وضعیت فیش به
              نهایی بازمی‌گردد.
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

export default function PayrollPage() {
  const [day, setDay] = useState<Date>(() => new Date());
  const [payslipId, setPayslipId] = useState<number | null>(null);
  const [unassignedOpen, setUnassignedOpen] = useState(false);
  const [confirmFinalizeAll, setConfirmFinalizeAll] = useState(false);
  const [confirmReopenAll, setConfirmReopenAll] = useState(false);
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
        } else {
          toast.success('پیش‌نویس فیش‌ها به‌روزرسانی شد');
        }
        refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ساخت فیش‌ها');
      },
    }),
  );

  const finalizeAllMutation = useMutation(
    apiClient.payroll.finalizeAll.mutationOptions({
      onSuccess(result) {
        toast.success(`${result.count} فیش پیش‌نویس با موفقیت نهایی شد`);
        setConfirmFinalizeAll(false);
        refetch();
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
        refetch();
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
  const totalRemaining = rows.reduce(
    (s, r) => s + (r.remainingAmount ?? Math.max(0, r.netAmount - (r.paidAmount ?? 0))),
    0,
  );

  const draftCount = rows.filter((r) => r.status === 'draft').length;
  const finalizedCount = rows.filter((r) => r.status === 'finalized').length;
  const paidCount = rows.filter((r) => r.status === 'paid').length;
  const noneCount = rows.filter((r) => r.status === 'none').length;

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
        description="محاسبه لحظه‌ای حقوق ثابت و پورسانت سود فاکتورهای پرداخت‌شده هر کارمند. بدون نیاز به محاسبه دستی."
      />

      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-3">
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
              نهایی‌سازی همه پیش‌نویس‌ها ({draftCount})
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="py-3">
          <CardContent className="space-y-1 px-4">
            <p className="text-xs text-muted-foreground">کل حقوق و دستمزد این ماه</p>
            <div className="text-xl font-bold">
              {isLoading ? <Skeleton className="h-7 w-28" /> : `${fmt(totalNet)}`}
              <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {fmt(totalBaseSalary)} ثابت + {fmt(totalCommission)} پورسانت
            </p>
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="space-y-1 px-4">
            <p className="text-xs text-muted-foreground">مجموع پرداخت‌شده</p>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {isLoading ? <Skeleton className="h-7 w-28" /> : `${fmt(totalPaid)}`}
              <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
            </div>
            <p className="text-[11px] text-muted-foreground">{paidCount} کارمند تسویه کامل</p>
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="space-y-1 px-4">
            <p className="text-xs text-muted-foreground">مانده پرداخت</p>
            <div
              className={cn(
                'text-xl font-bold',
                totalRemaining > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground',
              )}
            >
              {isLoading ? <Skeleton className="h-7 w-28" /> : `${fmt(totalRemaining)}`}
              <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {rows.length - paidCount} فیش در انتظار پرداخت
            </p>
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="space-y-1 px-4">
            <p className="text-xs text-muted-foreground">وضعیت صدور فیش‌ها</p>
            <div className="text-base font-semibold">
              {isLoading ? (
                <Skeleton className="h-7 w-28" />
              ) : (
                `${rows.length} کارمند (${paidCount + finalizedCount} نهایی)`
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {draftCount > 0 ? `${draftCount} پیش‌نویس` : ''}
              {draftCount > 0 && noneCount > 0 ? ' · ' : ''}
              {noneCount > 0 ? `${noneCount} صادر نشده` : ''}
              {draftCount === 0 && noneCount === 0 ? 'تمامی فیش‌ها آماده و نهایی' : ''}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Unassigned Invoices Banner */}
      {data && data.unassignedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <div className="flex items-center gap-2">
            <RiAlertLine className="size-5 text-amber-600 dark:text-amber-400" />
            <span>
              {data.unassignedCount} فاکتور پرداخت‌شده این ماه بدون کارشناس مسئول ثبت شده و در
              پورسانت محاسبه نمی‌شود.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => setUnassignedOpen(true)}>
            تعیین کارشناس فاکتورها
          </Button>
        </div>
      )}

      {/* Main Staff Payroll Table */}
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>نام کارمند</TableHead>
              <TableHead>حقوق ثابت</TableHead>
              <TableHead>پورسانت</TableHead>
              <TableHead>پاداش / کسورات</TableHead>
              <TableHead>خالص دریافتی</TableHead>
              <TableHead>وضعیت تسویه</TableHead>
              <TableHead>وضعیت فیش</TableHead>
              <TableHead className="text-start">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  در حال محاسبه حقوق کارمندان…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  کارمند فعالی ثبت نشده است
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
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
                    {row.unknownCostCount > 0 && (
                      <Badge variant="destructive" className="text-[10px]">
                        {row.unknownCostCount} بدون هزینه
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
                <TableCell className="text-emerald-600 dark:text-emerald-400 font-medium">
                  {fmt(row.commissionTotal)}
                </TableCell>
                <TableCell>
                  {row.bonus > 0 && (
                    <span className="text-xs text-emerald-600">+{fmt(row.bonus)}</span>
                  )}
                  {row.bonus > 0 && row.deductions > 0 && ' / '}
                  {row.deductions > 0 && (
                    <span className="text-xs text-destructive">-{fmt(row.deductions)}</span>
                  )}
                  {row.bonus === 0 && row.deductions === 0 && (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="font-bold text-foreground">{fmt(row.netAmount)} ت</TableCell>
                <TableCell>
                  {row.status === 'paid' && (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      تسویه کامل
                    </span>
                  )}
                  {row.status !== 'paid' && (row.paidAmount ?? 0) > 0 && (
                    <div className="text-xs">
                      <span>{fmt(row.paidAmount)} پرداخت</span>
                      <span className="block font-medium text-amber-600">
                        {fmt(row.remainingAmount)} مانده
                      </span>
                    </div>
                  )}
                  {row.status !== 'paid' && (row.paidAmount ?? 0) === 0 && (
                    <span className="text-xs text-muted-foreground">پرداخت نشده</span>
                  )}
                </TableCell>
                <TableCell>
                  <StatusBadge status={row.status} />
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
                            ? 'ثبت پرداخت'
                            : 'مشاهده و چاپ'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Payslip Modal */}
      <PayslipDialog
        payslipId={payslipId}
        onOpenChange={(open) => !open && setPayslipId(null)}
        onChanged={() => refetch()}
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

      {/* Batch Finalize Confirmation */}
      <AlertDialog open={confirmFinalizeAll} onOpenChange={setConfirmFinalizeAll}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>نهایی‌سازی تمامی فیش‌های پیش‌نویس</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از نهایی‌سازی همزمان تمام {draftCount} فیش پیش‌نویس برای دوره{' '}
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
