import {
  RiAddLine,
  RiBankLine,
  RiCalendarLine,
  RiCheckDoubleLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiEqualizerLine,
  RiFileTextLine,
  RiGiftLine,
  RiHashtag,
  RiHistoryLine,
  RiWallet3Line,
} from '@remixicon/react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { JalaliDateField } from '@/components/jalali-date-field';
import { MoneyInput } from '@/components/money-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { queryClient } from '@/query-client';
import type { ApiClientOutputs } from '@/server/api/client';
import { apiClient } from '@/server/api/client';
import { cn } from 'cn';
import {
  BONUS_NOTE_PRESETS,
  METHOD_LABELS,
  SALARY_NOTE_PRESETS,
  fmt,
  fmtJalaliDate,
  splitAmountEqually,
} from './payroll-format';

type PayslipDetail = Pick<
  ApiClientOutputs['payroll']['get']['payslip'],
  'id' | 'netAmount' | 'status'
>;
type PayslipPaymentRow = Pick<
  ApiClientOutputs['payroll']['get']['payments'][number],
  | 'id'
  | 'amount'
  | 'kind'
  | 'method'
  | 'bankId'
  | 'bankName'
  | 'paidAt'
  | 'reference'
  | 'notes'
  | 'status'
>;
type BankRow = Pick<
  ApiClientOutputs['banks']['getBanks']['data'][number],
  'id' | 'name' | 'balance'
>;
type PayMethod = 'bank_transfer' | 'cash' | 'other';
type PaymentKind = 'salary' | 'bonus';

interface BatchDraftStage {
  localKey: string;
  clientRequestId: string;
  kind: PaymentKind;
  amount: number | null;
  bankId: string;
  method: PayMethod;
  paidAt: Date;
  notes: string;
  reference: string;
}

function createBatchStage(
  defaultBankId: string,
  amount: number | null,
  kind: PaymentKind = 'salary',
  notes = '',
): BatchDraftStage {
  return {
    localKey: crypto.randomUUID(),
    clientRequestId: crypto.randomUUID(),
    kind,
    amount,
    bankId: defaultBankId,
    method: 'bank_transfer',
    paidAt: new Date(),
    notes,
    reference: '',
  };
}

export function PayslipPaymentsSection({
  slip,
  payments,
  banks,
  onRefresh,
  onRequestVoidPayment,
}: {
  slip: PayslipDetail;
  payments: PayslipPaymentRow[];
  banks: BankRow[];
  onRefresh: () => void;
  onRequestVoidPayment: (paymentId: number) => void;
}) {
  const defaultBankId = banks[0] ? String(banks[0].id) : '';

  const activePayments = payments.filter((p) => p.status === 'active');
  const voidedPayments = payments.filter((p) => p.status === 'voided');

  const salaryPaid = activePayments
    .filter((p) => p.kind === 'salary')
    .reduce((sum, p) => sum + p.amount, 0);
  const bonusPaid = activePayments
    .filter((p) => p.kind === 'bonus')
    .reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, slip.netAmount - salaryPaid);
  const salaryStageCount = activePayments.filter((p) => p.kind === 'salary').length;
  const settlementPct =
    slip.netAmount > 0 ? Math.min(100, Math.round((salaryPaid / slip.netAmount) * 100)) : 100;

  // Single-stage composer state
  const [composerMode, setComposerMode] = useState<'single' | 'batch'>('single');
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const [bankId, setBankId] = useState<string>('');
  const [method, setMethod] = useState<PayMethod>('bank_transfer');
  const [paidAt, setPaidAt] = useState<Date>(() => new Date());
  const [notes, setNotes] = useState('');
  const [reference, setReference] = useState('');
  const [singleRequestId, setSingleRequestId] = useState(() => crypto.randomUUID());

  // Batch multi-stage composer state
  const [batchRows, setBatchRows] = useState<BatchDraftStage[]>(() => {
    const splits = remaining > 1 ? splitAmountEqually(remaining, 2) : [remaining || null];
    return splits.map((amt, idx) =>
      createBatchStage(
        defaultBankId,
        amt,
        'salary',
        splits.length > 1 ? `مرحله ${fmt(idx + 1)}` : '',
      ),
    );
  });

  // Optional separate bonus payout state (available both while finalized and after paid)
  const [bonusFormOpen, setBonusFormOpen] = useState(false);
  const [bonusAmount, setBonusAmount] = useState<number | null>(null);
  const [bonusBankId, setBonusBankId] = useState<string>('');
  const [bonusMethod, setBonusMethod] = useState<PayMethod>('bank_transfer');
  const [bonusPaidAt, setBonusPaidAt] = useState<Date>(() => new Date());
  const [bonusNotes, setBonusNotes] = useState('');
  const [bonusReference, setBonusReference] = useState('');
  const [bonusRequestId, setBonusRequestId] = useState(() => crypto.randomUUID());

  const [showVoided, setShowVoided] = useState(false);

  const effectiveBankId = bankId || defaultBankId;
  const effectiveBonusBankId = bonusBankId || defaultBankId;
  const effectiveSingleAmount = payAmount ?? remaining;

  const invalidateAfterPayment = () => {
    void queryClient.invalidateQueries({ queryKey: apiClient.banks.key() });
    onRefresh();
  };

  const paySingle = useMutation(
    apiClient.payroll.pay.mutationOptions({
      onSuccess(_data, variables) {
        if (variables.kind === 'bonus') {
          toast.success('پاداش با موفقیت ثبت و از حساب کسر شد');
          setBonusAmount(null);
          setBonusNotes('');
          setBonusReference('');
          setBonusRequestId(crypto.randomUUID());
          setBonusFormOpen(false);
        } else {
          toast.success('مرحله پرداخت ثبت شد');
          setPayAmount(null);
          setNotes('');
          setReference('');
          setSingleRequestId(crypto.randomUUID());
        }
        invalidateAfterPayment();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت پرداخت');
      },
    }),
  );

  const payBatch = useMutation(
    apiClient.payroll.payBatch.mutationOptions({
      onSuccess(result) {
        toast.success(`${fmt(result.createdCount)} مرحله واریز با موفقیت ثبت شد`);
        const nextRem = result.remainingAmount;
        const splits = nextRem > 1 ? splitAmountEqually(nextRem, 2) : [nextRem || null];
        setBatchRows(
          splits.map((amt, idx) =>
            createBatchStage(
              defaultBankId,
              amt,
              'salary',
              splits.length > 1 ? `مرحله ${fmt(idx + 1)}` : '',
            ),
          ),
        );
        setComposerMode('single');
        invalidateAfterPayment();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت مراحل پرداخت');
      },
    }),
  );

  // Batch totals reconciliation
  const batchSalaryTotal = batchRows.reduce(
    (sum, r) => (r.kind === 'salary' ? sum + (r.amount ?? 0) : sum),
    0,
  );
  const batchBonusTotal = batchRows.reduce(
    (sum, r) => (r.kind === 'bonus' ? sum + (r.amount ?? 0) : sum),
    0,
  );
  const batchExceedsRemaining = batchSalaryTotal > remaining;
  const batchHasInvalidRow = batchRows.some(
    (r) => !(r.bankId || defaultBankId) || r.amount == null || r.amount <= 0,
  );

  const handleSwitchMode = (nextMode: 'single' | 'batch') => {
    setComposerMode(nextMode);
    if (nextMode === 'batch' && remaining > 0) {
      // Refresh split suggestions against current remaining if user hasn't edited amounts yet
      const splits = remaining > 1 ? splitAmountEqually(remaining, 2) : [remaining];
      setBatchRows(
        splits.map((amt, idx) =>
          createBatchStage(
            effectiveBankId || defaultBankId,
            amt,
            'salary',
            splits.length > 1 ? `مرحله ${fmt(idx + 1)}` : '',
          ),
        ),
      );
    }
  };

  const handleEqualSplit = () => {
    const salaryIndices = batchRows
      .map((row, idx) => (row.kind === 'salary' ? idx : -1))
      .filter((idx) => idx >= 0);
    if (!salaryIndices.length || remaining <= 0) return;
    const parts = splitAmountEqually(remaining, salaryIndices.length);
    let cursor = 0;
    setBatchRows((prev) =>
      prev.map((row) => {
        if (row.kind !== 'salary') return row;
        const amount = parts[cursor] ?? 0;
        cursor += 1;
        return { ...row, amount };
      }),
    );
  };

  const timelineItems = activePayments.reduce<
    Array<{ payment: PayslipPaymentRow; stageNumber: number | null }>
  >((acc, payment) => {
    const prevCount = acc.filter((item) => item.stageNumber != null).length;
    acc.push({
      payment,
      stageNumber: payment.kind === 'bonus' ? null : prevCount + 1,
    });
    return acc;
  }, []);

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4 shadow-xs">
      {/* A. Settlement Progress Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <RiWallet3Line className="size-4" />
            </span>
            <div>
              <h4 className="text-sm font-semibold">وضعیت تسویه و مراحل واریز</h4>
              <p className="text-[11px] text-muted-foreground">
                امکان پرداخت یکجا، چند مرحله‌ای با تاریخ‌های مختلف و ثبت پاداش اختیاری
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {activePayments.length > 0 && (
              <Badge variant="outline" className="text-xs font-medium">
                {fmt(activePayments.length)} واریزی ثبت‌شده
              </Badge>
            )}
            <Badge
              variant="secondary"
              className={cn(
                'text-xs font-semibold',
                remaining === 0
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : salaryPaid > 0
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                    : 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400',
              )}
            >
              {remaining === 0
                ? 'تسویه کامل'
                : salaryPaid > 0
                  ? `${fmt(settlementPct)}٪ تسویه‌شده`
                  : 'در انتظار پرداخت'}
            </Badge>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={settlementPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={cn(
                'h-full rounded-full transition-all duration-300',
                remaining === 0 ? 'bg-emerald-500' : 'bg-primary',
              )}
              style={{ width: `${settlementPct}%` }}
            />
          </div>
        </div>

        {/* Settlement Summary Strip */}
        <div
          className={cn('grid gap-2', bonusPaid > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3')}
        >
          <div className="rounded-lg border bg-muted/20 px-3 py-2">
            <span className="text-[11px] text-muted-foreground">خالص حقوق فیش</span>
            <p className="mt-0.5 text-sm font-bold">{fmt(slip.netAmount)} ت</p>
          </div>
          <div className="rounded-lg border bg-emerald-500/5 px-3 py-2">
            <span className="text-[11px] text-muted-foreground">
              واریز حقوق ({fmt(salaryStageCount)} مرحله)
            </span>
            <p className="mt-0.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
              {fmt(salaryPaid)} ت
            </p>
          </div>
          <div
            className={cn(
              'rounded-lg border px-3 py-2',
              remaining > 0 ? 'border-amber-500/30 bg-amber-500/5' : 'bg-muted/20',
            )}
          >
            <span className="text-[11px] text-muted-foreground">مانده تسویه</span>
            <p
              className={cn(
                'mt-0.5 text-sm font-bold',
                remaining > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400',
              )}
            >
              {remaining > 0 ? `${fmt(remaining)} ت` : 'تسویه شده ✓'}
            </p>
          </div>
          {bonusPaid > 0 && (
            <div className="rounded-lg border border-violet-500/30 bg-violet-500/5 px-3 py-2">
              <span className="text-[11px] text-violet-700 dark:text-violet-300">پاداش اضافه</span>
              <p className="mt-0.5 text-sm font-bold text-violet-700 dark:text-violet-300">
                +{fmt(bonusPaid)} ت
              </p>
            </div>
          )}
        </div>
      </div>

      {/* B. Chronological Payment Stages Timeline */}
      {activePayments.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">مراحل واریز ثبت‌شده</span>
            <span className="text-[11px] text-muted-foreground">به ترتیب تاریخ واریز</span>
          </div>

          <div className="relative space-y-2.5 before:absolute before:top-4 before:bottom-4 before:start-3.5 before:w-px before:bg-border">
            {timelineItems.map(({ payment: p, stageNumber }) => {
              const isBonus = p.kind === 'bonus';
              const stageLabel = isBonus ? 'پاداش اضافه' : `مرحله ${fmt(stageNumber ?? 1)}`;

              return (
                <div key={p.id} className="relative flex items-start gap-3">
                  <div
                    className={cn(
                      'relative z-10 mt-1 flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold shadow-2xs',
                      isBonus
                        ? 'border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
                    )}
                  >
                    {isBonus ? <RiGiftLine className="size-3.5" /> : fmt(stageNumber ?? 1)}
                  </div>

                  <div
                    className={cn(
                      'flex-1 rounded-lg border p-3 transition-colors',
                      isBonus
                        ? 'border-violet-500/25 bg-violet-500/[0.03]'
                        : 'bg-muted/20 hover:bg-muted/35',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="secondary"
                          className={cn(
                            'text-[11px]',
                            isBonus
                              ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                              : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
                          )}
                        >
                          {stageLabel}
                        </Badge>
                        <span className="text-sm font-bold text-foreground">
                          {fmt(p.amount)} تومان
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => onRequestVoidPayment(p.id)}
                      >
                        ابطال
                      </Button>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground/85">
                        <RiCalendarLine className="size-3.5 text-muted-foreground" />
                        {fmtJalaliDate(p.paidAt)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <RiBankLine className="size-3.5" />
                        {p.bankName ?? '—'}
                      </span>
                      <span>{METHOD_LABELS[p.method] ?? p.method}</span>
                      {p.reference && (
                        <span className="inline-flex items-center gap-0.5" dir="ltr">
                          <RiHashtag className="size-3" />
                          {p.reference}
                        </span>
                      )}
                    </div>

                    {p.notes && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-md bg-background/80 px-2.5 py-1.5 text-xs text-foreground/90 border border-border/60">
                        <RiFileTextLine className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                        <span>{p.notes}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Voided payments collapsible disclosure */}
      {voidedPayments.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowVoided((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <RiHistoryLine className="size-3.5" />
            <span>
              {showVoided ? 'پنهان کردن' : 'مشاهده'} پرداخت‌های باطل‌شده ({fmt(voidedPayments.length)}
              )
            </span>
          </button>
          {showVoided && (
            <div className="mt-2 divide-y rounded-lg border bg-muted/20 text-xs">
              {voidedPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 opacity-65"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold line-through">{fmt(p.amount)} تومان</span>
                    <span>·</span>
                    <span>{fmtJalaliDate(p.paidAt)}</span>
                    <span>·</span>
                    <span>{p.bankName ?? '—'}</span>
                    {p.notes && <span className="text-muted-foreground">({p.notes})</span>}
                  </div>
                  <Badge variant="outline">باطل شده</Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* C. Payment Recording Workspace */}
      {remaining > 0 ? (
        <div className="space-y-3 rounded-xl border bg-muted/25 p-3.5">
          {/* Segmented Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="حالت ثبت واریز"
              className="inline-flex rounded-lg border bg-background p-0.5 shadow-2xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={composerMode === 'single'}
                onClick={() => handleSwitchMode('single')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  composerMode === 'single'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                واریز جدید (مرحله {fmt(salaryStageCount + 1)})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={composerMode === 'batch'}
                onClick={() => handleSwitchMode('batch')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  composerMode === 'batch'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                ثبت چند مرحله هم‌زمان
              </button>
            </div>

            <span className="text-xs text-muted-foreground">
              مانده قابل تسویه: <strong className="text-foreground">{fmt(remaining)} تومان</strong>
            </span>
          </div>

          {composerMode === 'single' ? (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!effectiveBankId) {
                  toast.error('حساب یا صندوق را انتخاب کنید');
                  return;
                }
                if (effectiveSingleAmount <= 0 || effectiveSingleAmount > remaining) {
                  toast.error('مبلغ پرداختی باید بین ۱ تا مانده فیش باشد');
                  return;
                }
                paySingle.mutate({
                  payslipId: slip.id,
                  kind: 'salary',
                  amount: effectiveSingleAmount,
                  bankId: Number(effectiveBankId),
                  method,
                  paidAt,
                  notes: notes.trim() || null,
                  reference: reference.trim() || null,
                  clientRequestId: singleRequestId,
                });
              }}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field>
                  <div className="flex items-center justify-between gap-1">
                    <FieldLabel>مبلغ پرداختی (تومان)</FieldLabel>
                  </div>
                  <MoneyInput value={payAmount ?? remaining} onChange={setPayAmount} />
                  <div className="flex flex-wrap gap-1 pt-1">
                    <Button
                      type="button"
                      size="xs"
                      variant={effectiveSingleAmount === remaining ? 'secondary' : 'outline'}
                      onClick={() => setPayAmount(remaining)}
                    >
                      کل مانده
                    </Button>
                    {remaining >= 2 && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => setPayAmount(Math.floor(remaining / 2))}
                      >
                        نصف (۵۰٪)
                      </Button>
                    )}
                    {remaining >= 3 && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => setPayAmount(Math.floor(remaining / 3))}
                      >
                        یک‌سوم
                      </Button>
                    )}
                  </div>
                </Field>

                <Field>
                  <FieldLabel>تاریخ واریز</FieldLabel>
                  <JalaliDateField value={paidAt} onChange={setPaidAt} />
                </Field>

                <Field>
                  <FieldLabel>بانک / صندوق</FieldLabel>
                  <Select value={effectiveBankId} onValueChange={(val) => setBankId(val ?? '')}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="انتخاب کنید" />
                    </SelectTrigger>
                    <SelectContent>
                      {banks.map((b) => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          {b.name} ({fmt(b.balance)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel>روش پرداخت</FieldLabel>
                  <Select value={method} onValueChange={(val) => setMethod(val as PayMethod)}>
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
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field className="sm:col-span-2">
                  <FieldLabel>توضیحات مرحله / بابت (اختیاری)</FieldLabel>
                  <Input
                    placeholder="مثلاً علی‌الحساب، مرحله اول یا قسط آخر"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-1 pt-1">
                    {SALARY_NOTE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setNotes(preset)}
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[11px] transition-colors',
                          notes === preset
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </Field>

                <Field>
                  <FieldLabel>شماره پیگیری (اختیاری)</FieldLabel>
                  <Input
                    placeholder="مثلاً شماره کارت به کارت"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </Field>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <div className="text-xs">
                  {effectiveSingleAmount > remaining ? (
                    <span className="font-medium text-destructive">
                      مبلغ واردشده از مانده فیش بیشتر است
                    </span>
                  ) : effectiveSingleAmount === remaining && effectiveSingleAmount > 0 ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                      <RiCheckLine className="size-4" /> با ثبت این واریز، فیش به‌طور کامل تسویه
                      می‌شود
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      مانده پس از این مرحله:{' '}
                      <strong className="text-foreground">
                        {fmt(Math.max(0, remaining - effectiveSingleAmount))} تومان
                      </strong>
                    </span>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={
                    paySingle.isPending ||
                    !effectiveBankId ||
                    effectiveSingleAmount <= 0 ||
                    effectiveSingleAmount > remaining
                  }
                >
                  <RiWallet3Line className="size-4" />
                  {paySingle.isPending
                    ? 'در حال ثبت…'
                    : effectiveSingleAmount === remaining
                      ? `تسویه کامل فیش (${fmt(effectiveSingleAmount)} ت)`
                      : `ثبت مرحله ${fmt(salaryStageCount + 1)} (${fmt(effectiveSingleAmount)} ت)`}
                </Button>
              </div>
            </form>
          ) : (
            /* Multi-Stage Batch Composer */
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (batchHasInvalidRow || batchExceedsRemaining) return;
                payBatch.mutate({
                  payslipId: slip.id,
                  payments: batchRows.map((row) => ({
                    amount: row.amount!,
                    kind: row.kind,
                    bankId: Number(row.bankId || defaultBankId),
                    method: row.method,
                    paidAt: row.paidAt,
                    notes: row.notes.trim() || null,
                    reference: row.reference.trim() || null,
                    clientRequestId: row.clientRequestId,
                  })),
                });
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  مراحل پرداخت با تاریخ، مبلغ و توضیح دلخواه را وارد و یکجا ثبت کنید
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={handleEqualSplit}
                    disabled={remaining <= 0}
                  >
                    <RiEqualizerLine className="size-3.5" /> تقسیم مساوی مانده
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={batchRows.length >= 24}
                    onClick={() => {
                      const nextStageIdx = batchRows.filter((r) => r.kind === 'salary').length + 1;
                      const unallocated = Math.max(0, remaining - batchSalaryTotal);
                      setBatchRows((prev) => [
                        ...prev,
                        createBatchStage(
                          effectiveBankId || defaultBankId,
                          unallocated > 0 ? unallocated : null,
                          'salary',
                          `مرحله ${fmt(nextStageIdx)}`,
                        ),
                      ]);
                    }}
                  >
                    <RiAddLine className="size-3.5" /> افزودن مرحله حقوق
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="border-violet-500/30 text-violet-700 hover:bg-violet-500/10 dark:text-violet-300"
                    disabled={batchRows.length >= 24}
                    onClick={() =>
                      setBatchRows((prev) => [
                        ...prev,
                        createBatchStage(
                          effectiveBankId || defaultBankId,
                          null,
                          'bonus',
                          'پاداش عملکرد',
                        ),
                      ])
                    }
                  >
                    <RiGiftLine className="size-3.5" /> + پاداش (اختیاری)
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5">
                {batchRows.map((row, idx) => {
                  const isBonusRow = row.kind === 'bonus';
                  const rowSalaryNumber = batchRows
                    .slice(0, idx + 1)
                    .filter((r) => r.kind === 'salary').length;
                  return (
                    <div
                      key={row.localKey}
                      className={cn(
                        'space-y-2.5 rounded-lg border bg-background p-3 shadow-2xs',
                        isBonusRow && 'border-violet-500/30 bg-violet-500/[0.02]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="secondary"
                            className={cn(
                              'text-[11px]',
                              isBonusRow
                                ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                                : 'bg-primary/10 text-primary',
                            )}
                          >
                            {isBonusRow ? 'پاداش اضافه (اختیاری)' : `مرحله ${fmt(rowSalaryNumber)}`}
                          </Badge>
                        </div>
                        {batchRows.length > 1 && (
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            className="h-6 px-1.5 text-destructive hover:bg-destructive/10"
                            onClick={() =>
                              setBatchRows((prev) =>
                                prev.filter((item) => item.localKey !== row.localKey),
                              )
                            }
                          >
                            <RiDeleteBinLine className="size-3.5" /> حذف
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        <Field>
                          <FieldLabel>مبلغ (تومان)</FieldLabel>
                          <MoneyInput
                            value={row.amount}
                            onChange={(val) =>
                              setBatchRows((prev) =>
                                prev.map((item) =>
                                  item.localKey === row.localKey ? { ...item, amount: val } : item,
                                ),
                              )
                            }
                          />
                        </Field>

                        <Field>
                          <FieldLabel>تاریخ واریز</FieldLabel>
                          <JalaliDateField
                            value={row.paidAt}
                            onChange={(date) =>
                              setBatchRows((prev) =>
                                prev.map((item) =>
                                  item.localKey === row.localKey ? { ...item, paidAt: date } : item,
                                ),
                              )
                            }
                          />
                        </Field>

                        <Field>
                          <FieldLabel>بانک / صندوق</FieldLabel>
                          <Select
                            value={row.bankId || defaultBankId}
                            onValueChange={(val) =>
                              setBatchRows((prev) =>
                                prev.map((item) =>
                                  item.localKey === row.localKey
                                    ? { ...item, bankId: val ?? '' }
                                    : item,
                                ),
                              )
                            }
                          >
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
                          <FieldLabel>روش</FieldLabel>
                          <Select
                            value={row.method}
                            onValueChange={(val) =>
                              setBatchRows((prev) =>
                                prev.map((item) =>
                                  item.localKey === row.localKey
                                    ? { ...item, method: val as PayMethod }
                                    : item,
                                ),
                              )
                            }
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
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <Field className="sm:col-span-2">
                          <Input
                            placeholder={
                              isBonusRow
                                ? 'توضیح پاداش (اختیاری، مثلاً پاداش فروش)'
                                : 'توضیح مرحله (اختیاری، مثلاً قسط اول)'
                            }
                            value={row.notes}
                            onChange={(e) =>
                              setBatchRows((prev) =>
                                prev.map((item) =>
                                  item.localKey === row.localKey
                                    ? { ...item, notes: e.target.value }
                                    : item,
                                ),
                              )
                            }
                          />
                        </Field>
                        <Field>
                          <Input
                            placeholder="شماره پیگیری (اختیاری)"
                            value={row.reference}
                            onChange={(e) =>
                              setBatchRows((prev) =>
                                prev.map((item) =>
                                  item.localKey === row.localKey
                                    ? { ...item, reference: e.target.value }
                                    : item,
                                ),
                              )
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live Batch Reconciliation Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    جمع مراحل حقوق: <strong>{fmt(batchSalaryTotal)} ت</strong>
                  </span>
                  {batchBonusTotal > 0 && (
                    <span className="text-violet-700 dark:text-violet-300">
                      + پاداش: <strong>{fmt(batchBonusTotal)} ت</strong>
                    </span>
                  )}
                  <span className="text-muted-foreground">·</span>
                  {batchExceedsRemaining ? (
                    <span className="font-semibold text-destructive">
                      مجموع مراحل از مانده فیش ({fmt(remaining)} ت) بیشتر است
                    </span>
                  ) : batchSalaryTotal === remaining ? (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      تسویه کامل فیش ✓
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      مانده پس از ثبت: <strong>{fmt(remaining - batchSalaryTotal)} ت</strong>
                    </span>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={payBatch.isPending || batchExceedsRemaining || batchHasInvalidRow}
                >
                  <RiCheckDoubleLine className="size-4" />
                  {payBatch.isPending
                    ? 'در حال ثبت مراحل…'
                    : `ثبت ${fmt(batchRows.length)} مرحله (${fmt(batchSalaryTotal + batchBonusTotal)} ت)`}
                </Button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2 font-medium">
            <RiCheckDoubleLine className="size-4 shrink-0" />
            <span>حقوق ثابت و پورسانت این ماه به‌طور کامل تسویه شده است.</span>
          </div>
        </div>
      )}

      {/* D. Optional Separate Bonus Payout */}
      <div className="space-y-2.5">
        {!bonusFormOpen ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full border-dashed border-violet-500/40 text-violet-700 hover:bg-violet-500/5 hover:text-violet-800 dark:text-violet-300"
            onClick={() => setBonusFormOpen(true)}
          >
            <RiGiftLine className="size-4" />
            ثبت پاداش یا واریز اضافه (اختیاری)
          </Button>
        ) : (
          <form
            className="space-y-3 rounded-xl border border-violet-500/30 bg-violet-500/[0.04] p-3.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!effectiveBonusBankId) {
                toast.error('حساب یا صندوق را انتخاب کنید');
                return;
              }
              if (!bonusAmount || bonusAmount <= 0) {
                toast.error('مبلغ پاداش را وارد کنید');
                return;
              }
              paySingle.mutate({
                payslipId: slip.id,
                kind: 'bonus',
                amount: bonusAmount,
                bankId: Number(effectiveBonusBankId),
                method: bonusMethod,
                paidAt: bonusPaidAt,
                notes: bonusNotes.trim() || null,
                reference: bonusReference.trim() || null,
                clientRequestId: bonusRequestId,
              });
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RiGiftLine className="size-4 text-violet-700 dark:text-violet-300" />
                <span className="text-xs font-semibold text-violet-800 dark:text-violet-200">
                  ثبت پاداش جداگانه (اختیاری — مازاد بر خالص فیش)
                </span>
              </div>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => setBonusFormOpen(false)}
              >
                بستن
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field>
                <FieldLabel>مبلغ پاداش (تومان)</FieldLabel>
                <MoneyInput value={bonusAmount} onChange={setBonusAmount} />
              </Field>

              <Field>
                <FieldLabel>تاریخ واریز پاداش</FieldLabel>
                <JalaliDateField value={bonusPaidAt} onChange={setBonusPaidAt} />
              </Field>

              <Field>
                <FieldLabel>بانک / صندوق</FieldLabel>
                <Select
                  value={effectiveBonusBankId}
                  onValueChange={(val) => setBonusBankId(val ?? '')}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    {banks.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {b.name} ({fmt(b.balance)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel>روش پرداخت</FieldLabel>
                <Select
                  value={bonusMethod}
                  onValueChange={(val) => setBonusMethod(val as PayMethod)}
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
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field className="sm:col-span-2">
                <FieldLabel>بابت / شرح پاداش (اختیاری)</FieldLabel>
                <Input
                  placeholder="مثلاً پاداش فروش ویژه یا حسن انجام کار"
                  value={bonusNotes}
                  onChange={(e) => setBonusNotes(e.target.value)}
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  {BONUS_NOTE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBonusNotes(preset)}
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-[11px] transition-colors',
                        bonusNotes === preset
                          ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                          : 'bg-background text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </Field>

              <Field>
                <FieldLabel>شماره پیگیری (اختیاری)</FieldLabel>
                <Input
                  placeholder="اختیاری"
                  value={bonusReference}
                  onChange={(e) => setBonusReference(e.target.value)}
                />
              </Field>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="submit"
                disabled={
                  paySingle.isPending || !effectiveBonusBankId || !bonusAmount || bonusAmount <= 0
                }
                className="bg-violet-600 text-white hover:bg-violet-700 dark:bg-violet-600 dark:hover:bg-violet-700"
              >
                <RiGiftLine className="size-4" />
                {paySingle.isPending
                  ? 'در حال ثبت…'
                  : `ثبت پاداش${bonusAmount ? ` (${fmt(bonusAmount)} ت)` : ''}`}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
