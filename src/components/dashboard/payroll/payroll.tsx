import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import DashboardTitle from '@/components/dashboard-title';
import { MoneyInput } from '@/components/money-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { apiClient } from '@/server/api/client';
import { PayslipPrintButton } from './payslip-print-button';
import { UnassignedInvoicesDialog } from './unassigned-invoices-dialog';

const STATUS_LABELS: Record<string, string> = {
  none: 'پیش‌نویس نشده',
  draft: 'پیش‌نویس',
  finalized: 'نهایی',
  paid: 'پرداخت شده',
  voided: 'باطل',
};

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'واریز بانکی',
  cash: 'نقدی',
  other: 'سایر',
};

const fmt = (value: number | null | undefined) =>
  value == null ? '—' : new Intl.NumberFormat('fa-IR').format(value);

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
  const { data, refetch } = useQuery({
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

  const slip = data?.payslip;
  if (slip && loadedId !== slip.id) {
    setLoadedId(slip.id);
    setBonus(slip.bonus);
    setBonusNote(slip.bonusNote ?? '');
    setDeductions(slip.deductions);
    setDeductionNote(slip.deductionNote ?? '');
  }

  const paidSoFar = (data?.payments ?? [])
    .filter((p) => p.status === 'active')
    .reduce((sum, p) => sum + p.amount, 0);
  const remaining = slip ? slip.netAmount - paidSoFar : 0;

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
  const finalize = useMutation(
    apiClient.payroll.finalize.mutationOptions({
      onSuccess() {
        toast.success('فیش نهایی شد');
        refreshAll();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در نهایی‌سازی');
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
        onOpenChange(false);
        onChanged();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ابطال فیش');
      },
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(value) => onOpenChange(value)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" dir="rtl">
        <DialogHeader>
          <DialogTitle>
            فیش حقوق{slip ? ` #${slip.formNumber}` : ''}
            {data?.employee ? `: ${data.employee.firstName} ${data.employee.lastName}` : ''}
          </DialogTitle>
        </DialogHeader>

        {slip && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{STATUS_LABELS[slip.status] ?? slip.status}</Badge>
              <span className="text-sm text-muted-foreground">
                {jalaliMonthLabel(slip.periodStart)}
              </span>
              <div className="ms-auto">
                <PayslipPrintButton payslipId={slip.id} />
              </div>
            </div>

            <div className="rounded-md border">
              <Table>
                <TableBody>
                  <TableRow>
                    <TableCell>حقوق ثابت</TableCell>
                    <TableCell className="text-start">{fmt(slip.baseSalary)} ت</TableCell>
                  </TableRow>
                  {data?.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell>
                        {line.label} ({line.rateBp / 100}٪ از سود {fmt(line.basisAmount)} ت ·{' '}
                        {line.invoiceCount} فاکتور)
                      </TableCell>
                      <TableCell className="text-start">{fmt(line.amount)} ت</TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell>پاداش</TableCell>
                    <TableCell className="text-start">{fmt(slip.bonus)} ت</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>کسورات</TableCell>
                    <TableCell className="text-start">-{fmt(slip.deductions)} ت</TableCell>
                  </TableRow>
                  <TableRow className="font-semibold">
                    <TableCell>مجموع کل دریافتی</TableCell>
                    <TableCell className="text-start">{fmt(slip.netAmount)} ت</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            {data && data.unknownCostInvoiceIds.length > 0 && (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <p className="font-medium">
                  {data.unknownCostInvoiceIds.length} فاکتور بهای تمام‌شده ندارد و در پورسانت حساب
                  نشده:
                </p>
                <p className="mt-1 text-muted-foreground">
                  شماره فاکتورها: {data.unknownCostInvoiceIds.map((id) => `#${id}`).join('، ')}.
                  بهای تمام‌شده را در فاکتور وارد کنید و فیش را دوباره بسازید.
                </p>
              </div>
            )}
            {data?.lines.some((line) => line.invoices.length > 0) && (
              <details className="text-sm">
                <summary className="cursor-pointer">فاکتورهای مبنای محاسبه</summary>
                <ul className="mt-2 space-y-1">
                  {data.lines.flatMap((line) =>
                    line.invoices.map((row) => (
                      <li
                        key={`${line.id}-${row.invoiceId}`}
                        className="flex justify-between gap-2"
                      >
                        <span>
                          {line.label}: فاکتور #{row.invoiceId}
                          {row.shareBp < 10000 && (
                            <span className="text-muted-foreground">
                              {' '}
                              · سهم {new Intl.NumberFormat('fa-IR').format(row.shareBp / 100)}٪ از
                              کار
                            </span>
                          )}
                        </span>
                        <span>سود {fmt(row.profit)} ت</span>
                      </li>
                    )),
                  )}
                </ul>
              </details>
            )}

            {slip.status === 'draft' && (
              <form
                className="space-y-3 rounded-md border p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  adjust.mutate({
                    id: slip.id,
                    bonus: bonus ?? 0,
                    bonusNote: bonusNote || null,
                    deductions: deductions ?? 0,
                    deductionNote: deductionNote || null,
                  });
                }}
              >
                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel>پاداش (تومان)</FieldLabel>
                    <MoneyInput value={bonus} onChange={setBonus} />
                  </Field>
                  <Field>
                    <FieldLabel>بابت</FieldLabel>
                    <Input value={bonusNote} onChange={(e) => setBonusNote(e.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel>کسورات (تومان)</FieldLabel>
                    <MoneyInput value={deductions} onChange={setDeductions} />
                  </Field>
                  <Field>
                    <FieldLabel>بابت</FieldLabel>
                    <Input
                      value={deductionNote}
                      onChange={(e) => setDeductionNote(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="flex justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (window.confirm('فیش پیش‌نویس باطل شود؟')) voidSlip.mutate({ id: slip.id });
                    }}
                  >
                    ابطال فیش
                  </Button>
                  <div className="flex gap-2">
                    <Button type="submit" variant="outline" disabled={adjust.isPending}>
                      ذخیره تغییرات
                    </Button>
                    <Button
                      type="button"
                      disabled={finalize.isPending}
                      onClick={() => {
                        if (window.confirm('پس از نهایی‌سازی فیش قفل می‌شود. ادامه می‌دهید؟'))
                          finalize.mutate({ id: slip.id });
                      }}
                    >
                      نهایی‌سازی
                    </Button>
                  </div>
                </div>
              </form>
            )}

            {(slip.status === 'finalized' || slip.status === 'paid') && (
              <div className="space-y-3">
                <div className="text-sm">
                  پرداخت‌شده: {fmt(paidSoFar)} ت · مانده: <b>{fmt(remaining)} ت</b>
                </div>
                {remaining > 0 && (
                  <form
                    className="grid grid-cols-2 gap-3 rounded-md border p-3"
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
                    <Field>
                      <FieldLabel>مبلغ (تومان)</FieldLabel>
                      <MoneyInput value={payAmount ?? remaining} onChange={setPayAmount} />
                    </Field>
                    <Field>
                      <FieldLabel>بانک / صندوق</FieldLabel>
                      <Select value={bankId} onValueChange={(value) => setBankId(value ?? '')}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="انتخاب کنید" />
                        </SelectTrigger>
                        <SelectContent>
                          {banks.map((bank) => (
                            <SelectItem key={bank.id} value={String(bank.id)}>
                              {bank.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel>روش پرداخت</FieldLabel>
                      <Select
                        value={method}
                        onValueChange={(value) => setMethod(value as typeof method)}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(METHOD_LABELS).map(([value, label]) => (
                            <SelectItem key={value} value={value}>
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
                    <Field className="col-span-2">
                      <FieldLabel>شماره پیگیری</FieldLabel>
                      <Input value={reference} onChange={(e) => setReference(e.target.value)} />
                    </Field>
                    <div className="col-span-2 flex justify-end">
                      <Button type="submit" disabled={pay.isPending}>
                        ثبت پرداخت
                      </Button>
                    </div>
                  </form>
                )}
                {data?.payments.length ? (
                  <ul className="space-y-1 text-sm">
                    {data.payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2">
                        <span>
                          {fmt(p.amount)} ت · {METHOD_LABELS[p.method] ?? p.method} ·{' '}
                          {p.bankName ?? '—'}{' '}
                          {p.status === 'voided' && <Badge variant="outline">باطل</Badge>}
                        </span>
                        {p.status === 'active' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              if (window.confirm('این پرداخت باطل و مبلغ به بانک برگردانده شود؟'))
                                voidPayment.mutate({ paymentId: p.id });
                            }}
                          >
                            ابطال
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function PayrollPage() {
  const [day, setDay] = useState<Date>(() => new Date());
  const [payslipId, setPayslipId] = useState<number | null>(null);
  const [unassignedOpen, setUnassignedOpen] = useState(false);
  const { data, refetch, isLoading } = useQuery(
    apiClient.payroll.monthOverview.queryOptions({ input: { day } }),
  );
  const generate = useMutation(
    apiClient.payroll.generateDrafts.mutationOptions({
      onSuccess(result) {
        const failed = result.results.filter((r) => !r.ok);
        if (failed.length) toast.error(`${failed.length} فیش ساخته نشد؛ جزئیات را بررسی کنید`);
        else toast.success('پیش‌نویس فیش‌ها ساخته شد');
        refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ساخت فیش‌ها');
      },
    }),
  );

  const rows = data?.rows ?? [];

  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <DashboardTitle
        title="فیش حقوق و پورسانت"
        description="حقوق ثابت به‌علاوه پورسانت سود فاکتورهای پرداخت‌شده همان ماه. فیش نهایی‌شده قفل می‌شود."
      />

      <div className="flex flex-wrap items-end gap-3">
        <Field className="w-56">
          <FieldLabel>ماه حقوق</FieldLabel>
          <JalaliMonthField value={day} onChange={setDay} className="w-48" />
        </Field>
        <div className="ms-auto">
          <Button onClick={() => generate.mutate({ day })} disabled={generate.isPending}>
            ساخت پیش‌نویس همه کارمندان
          </Button>
        </div>
      </div>

      {data && data.unassignedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <span>
            {data.unassignedCount} فاکتور پرداخت‌شده این ماه کارشناس ندارد و در پورسانت هیچ‌کس حساب
            نمی‌شود.
          </span>
          <Button size="sm" variant="outline" onClick={() => setUnassignedOpen(true)}>
            تعیین کارشناس
          </Button>
        </div>
      )}

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>کارمند</TableHead>
              <TableHead>حقوق ثابت</TableHead>
              <TableHead>پورسانت</TableHead>
              <TableHead>پاداش</TableHead>
              <TableHead>کسورات</TableHead>
              <TableHead>خالص</TableHead>
              <TableHead>وضعیت</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  در حال بارگذاری…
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
              <TableRow key={row.employee.id}>
                <TableCell className="font-medium">
                  {row.employee.firstName} {row.employee.lastName}
                  {!row.hasPlan && (
                    <Badge variant="outline" className="ms-2">
                      بدون طرح
                    </Badge>
                  )}
                  {row.unknownCostCount > 0 && (
                    <Badge variant="destructive" className="ms-2">
                      {row.unknownCostCount} فاکتور بدون بهای تمام‌شده
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{fmt(row.baseSalary)}</TableCell>
                <TableCell>{fmt(row.commissionTotal)}</TableCell>
                <TableCell>{fmt(row.bonus)}</TableCell>
                <TableCell>{fmt(row.deductions)}</TableCell>
                <TableCell className="font-semibold">{fmt(row.netAmount)}</TableCell>
                <TableCell>{STATUS_LABELS[row.status] ?? row.status}</TableCell>
                <TableCell>
                  {row.payslipId ? (
                    <Button size="sm" variant="outline" onClick={() => setPayslipId(row.payslipId)}>
                      جزئیات
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => generate.mutate({ day, employeeIds: [row.employee.id] })}
                    >
                      ساخت فیش
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <UnassignedInvoicesDialog day={day} open={unassignedOpen} onOpenChange={setUnassignedOpen} />
      <PayslipDialog
        payslipId={payslipId}
        onOpenChange={(open) => !open && setPayslipId(null)}
        onChanged={() => refetch()}
      />
    </div>
  );
}
