import type { ApiClientOutputs } from '@/server/api/client';
import {
  RiAddLine,
  RiArrowRightLine,
  RiDeleteBinLine,
  RiLockLine,
  RiPencilLine,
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  jalaliMonthKey,
  jalaliMonthLabel,
  setJalaliYearMonth,
  startOfJalaliMonth,
} from '@/lib/purchases/jalali-months';
import { JalaliMonthField } from '@/components/jalali-month-field';
import { apiClient } from '@/server/api/client';

type EmployeeRow = ApiClientOutputs['employees']['list']['data'][number];
type PlanRow = ApiClientOutputs['employees']['get']['plans'][number];
type InvoiceType = 'sell' | 'service' | 'repair';

const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  sell: 'فروش',
  service: 'سرویس / نصب',
  repair: 'تعمیر',
};

const fmtMoney = (value: number) => new Intl.NumberFormat('fa-IR').format(value);

const BASE_DATE = new Date(2025, 0, 1);

/** «مهر ۱۴۰۵» from a `YYYY-MM` key. */
function periodKeyLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return jalaliMonthLabel(setJalaliYearMonth(BASE_DATE, year!, month!));
}

function periodKeyToDate(key: string): Date {
  const [year, month] = key.split('-').map(Number);
  return setJalaliYearMonth(BASE_DATE, year!, month!);
}

function planTimingBadge(
  planId: number,
  effectiveFrom: string,
  activePlanId: number | null,
  currentKey: string,
): { label: string; variant: 'default' | 'secondary' | 'outline' } {
  if (planId === activePlanId) return { label: 'طرح جاری', variant: 'default' };
  if (effectiveFrom > currentKey) return { label: 'طرح آینده', variant: 'secondary' };
  return { label: 'طرح گذشته', variant: 'outline' };
}

interface EmployeeForm {
  firstName: string;
  lastName: string;
  fatherName: string;
  nationalId: string;
  phone: string;
  department: string;
  notes: string;
}

interface RuleForm {
  key?: string;
  label: string;
  invoiceTypes: InvoiceType[];
  percent: number | null;
}

const NONE = 'none';

const EMPTY_EMPLOYEE: EmployeeForm = {
  firstName: '',
  lastName: '',
  fatherName: '',
  nationalId: '',
  phone: '',
  department: '',
  notes: '',
};

function Badges({ active }: { active: boolean }) {
  return active ? (
    <Badge variant="secondary">فعال</Badge>
  ) : (
    <Badge variant="outline">غیرفعال</Badge>
  );
}

function EmployeeDialog({
  open,
  onOpenChange,
  editing,
  linkedUserIds,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: EmployeeRow | null;
  /** Users already attached to some employee, so the same person is not added twice */
  linkedUserIds: Set<number>;
  onSaved: () => void;
}) {
  const { data: usersData } = useQuery(apiClient.user.listUsers.queryOptions({ input: undefined }));
  const [userId, setUserId] = useState<string>(editing?.userId ? String(editing.userId) : NONE);
  // Editing loads the full record: the list does not carry every field (father name, notes…)
  const detail = useQuery({
    ...apiClient.employees.get.queryOptions({ input: { id: editing?.id ?? 0 } }),
    enabled: editing != null,
  });
  const [loaded, setLoaded] = useState(editing == null);
  const [isActive, setIsActive] = useState(true);
  const [form, setForm] = useState<EmployeeForm>(EMPTY_EMPLOYEE);
  if (detail.data && !loaded) {
    const e = detail.data.employee;
    setLoaded(true);
    setIsActive(e.isActive);
    setUserId(e.userId ? String(e.userId) : NONE);
    setForm({
      firstName: e.firstName,
      lastName: e.lastName,
      fatherName: e.fatherName ?? '',
      nationalId: e.nationalId ?? '',
      phone: e.phone ?? '',
      department: e.department ?? '',
      notes: e.notes ?? '',
    });
  }
  const set = (key: keyof EmployeeForm) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const createEmployee = useMutation(
    apiClient.employees.create.mutationOptions({
      onSuccess() {
        toast.success('کارمند ثبت شد');
        onOpenChange(false);
        onSaved();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت کارمند');
      },
    }),
  );
  const updateEmployee = useMutation(
    apiClient.employees.update.mutationOptions({
      onSuccess() {
        toast.success('کارمند به‌روزرسانی شد');
        onOpenChange(false);
        onSaved();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ذخیره کارمند');
      },
    }),
  );
  const saving = createEmployee.isPending || updateEmployee.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle>{editing ? 'ویرایش کارمند' : 'کارمند جدید'}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!form.firstName.trim()) {
              toast.error('نام الزامی است');
              return;
            }
            const payload = {
              ...form,
              lastName: form.lastName,
              fatherName: form.fatherName || null,
              phone: form.phone || null,
              department: form.department || null,
              notes: form.notes || null,
              nationalId: form.nationalId || null,
              // Linking the login account lets technician jobs count toward this person's commission
              userId: userId === NONE ? null : Number(userId),
            };
            if (editing) updateEmployee.mutate({ id: editing.id, ...payload, isActive });
            else createEmployee.mutate(payload);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel>نام</FieldLabel>
              <Input value={form.firstName} onChange={(e) => set('firstName')(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>نام خانوادگی</FieldLabel>
              <Input value={form.lastName} onChange={(e) => set('lastName')(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>نام پدر</FieldLabel>
              <Input value={form.fatherName} onChange={(e) => set('fatherName')(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>کد ملی</FieldLabel>
              <Input
                inputMode="numeric"
                value={form.nationalId}
                onChange={(e) => set('nationalId')(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>تلفن</FieldLabel>
              <Input value={form.phone} onChange={(e) => set('phone')(e.target.value)} />
            </Field>
            <Field className="col-span-2">
              <FieldLabel>حساب کاربری مرتبط</FieldLabel>
              <Select
                value={userId}
                onValueChange={(value) => {
                  const next = value ?? NONE;
                  setUserId(next);
                  const account = (usersData?.data ?? []).find((user) => String(user.id) === next);
                  if (!account) return;
                  // Fill the staff fields from the account so the same person is not typed twice
                  const [first = '', ...rest] = account.name.trim().split(/\s+/);
                  setForm((f) => ({
                    ...f,
                    firstName: first,
                    lastName: rest.join(' '),
                    phone: account.phoneNumber ?? f.phone,
                  }));
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="بدون حساب کاربری" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>بدون حساب کاربری</SelectItem>
                  {(usersData?.data ?? [])
                    .filter((user) => !linkedUserIds.has(user.id) || user.id === editing?.userId)
                    .map((user) => (
                      <SelectItem key={user.id} value={String(user.id)}>
                        {user.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>بخش</FieldLabel>
              <Input
                placeholder="مثلاً فروش یا سرویس"
                value={form.department}
                onChange={(e) => set('department')(e.target.value)}
              />
            </Field>
          </div>
          {editing && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              کارمند فعال است (غیرفعال‌ها از فیش‌های ماه جدید حذف می‌شوند)
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              انصراف
            </Button>
            <Button type="submit" disabled={saving || !loaded}>
              ذخیره
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type PlanEditorMode = { kind: 'list' } | { kind: 'create' } | { kind: 'edit'; plan: PlanRow };

function PlanDialog({
  employeeId,
  onOpenChange,
}: {
  employeeId: number | null;
  onOpenChange: (open: boolean) => void;
}) {
  const open = employeeId != null;
  const { data, refetch, isLoading } = useQuery({
    ...apiClient.employees.get.queryOptions({ input: { id: employeeId ?? 0 } }),
    enabled: open,
  });
  const [mode, setMode] = useState<PlanEditorMode>({ kind: 'list' });
  const [deleteTarget, setDeleteTarget] = useState<PlanRow | null>(null);
  const [sessionFor, setSessionFor] = useState<number | null>(null);

  // Reset to the timeline whenever a different employee is opened
  if (open && employeeId != null && sessionFor !== employeeId) {
    setSessionFor(employeeId);
    setMode({ kind: 'list' });
    setDeleteTarget(null);
  }
  if (!open && sessionFor != null) {
    setSessionFor(null);
  }

  const [currentKey] = useState(() => jalaliMonthKey(startOfJalaliMonth(new Date())));
  // Active plan = latest with effectiveFrom <= current month
  const activePlanId = data?.plans.find((plan) => plan.effectiveFrom <= currentKey)?.id ?? null;

  const save = useMutation(
    apiClient.employees.savePlan.mutationOptions({
      onSuccess() {
        toast.success('طرح حقوق ذخیره شد');
        refetch();
        setMode({ kind: 'list' });
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ذخیره طرح');
      },
    }),
  );

  const remove = useMutation(
    apiClient.employees.deletePlan.mutationOptions({
      onSuccess() {
        toast.success('طرح حذف شد');
        setDeleteTarget(null);
        refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در حذف طرح');
      },
    }),
  );

  const startCreate = () => setMode({ kind: 'create' });

  const employeeName = data ? `${data.employee.firstName} ${data.employee.lastName}`.trim() : '';

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) setMode({ kind: 'list' });
          onOpenChange(value);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {mode.kind === 'list' && `طرح حقوق${employeeName ? `: ${employeeName}` : ''}`}
              {mode.kind === 'create' && 'ثبت طرح حقوق جدید'}
              {mode.kind === 'edit' && `ویرایش طرح ${periodKeyLabel(mode.plan.effectiveFrom)}`}
            </DialogTitle>
          </DialogHeader>

          {mode.kind === 'list' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  طرح‌های دارای فیش نهایی قفل می‌شوند. پیش‌نویس‌ها قابل ویرایش‌اند.
                </p>
                <Button type="button" size="sm" onClick={startCreate} disabled={!data}>
                  <RiAddLine className="size-4" /> تعریف طرح جدید
                </Button>
              </div>

              {isLoading && <p className="text-sm text-muted-foreground">در حال بارگذاری…</p>}
              {!isLoading && data && data.plans.length === 0 && (
                <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  هنوز طرحی ثبت نشده است. با «تعریف طرح جدید» شروع کنید.
                </p>
              )}
              {data && data.plans.length > 0 && (
                <div className="space-y-3">
                  {data.plans.map((plan) => {
                    const badge = planTimingBadge(
                      plan.id,
                      plan.effectiveFrom,
                      activePlanId,
                      currentKey,
                    );
                    return (
                      <div key={plan.id} className="space-y-3 rounded-md border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">
                                {periodKeyLabel(plan.effectiveFrom)}
                              </span>
                              <Badge variant={badge.variant}>{badge.label}</Badge>
                              {plan.isLocked ? (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="inline-flex">
                                      <Badge variant="outline" className="gap-1">
                                        <RiLockLine className="size-3" />
                                        قفل‌شده
                                      </Badge>
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    دارای فیش نهایی یا پرداخت‌شده؛ برای تغییر، طرح جدید از ماه بعد
                                    بسازید
                                  </TooltipContent>
                                </Tooltip>
                              ) : (
                                <Badge variant="secondary">قابل ویرایش</Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground">
                              حقوق ثابت: {fmtMoney(plan.baseSalary)} تومان
                              {plan.hasDraftPayslips ? ' · دارای فیش پیش‌نویس' : ''}
                            </p>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={plan.isLocked}
                              onClick={() => setMode({ kind: 'edit', plan })}
                            >
                              <RiPencilLine className="size-4" /> ویرایش
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={plan.isLocked}
                              aria-label="حذف طرح"
                              onClick={() => setDeleteTarget(plan)}
                            >
                              <RiDeleteBinLine className="size-4" />
                            </Button>
                          </div>
                        </div>
                        {plan.rules.length === 0 ? (
                          <p className="text-xs text-muted-foreground">بدون پورسانت</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {plan.rules.map((rule) => (
                              <Badge key={rule.id} variant="outline">
                                {rule.label}: {fmtMoney(rule.percent)}٪
                                {rule.invoiceTypes.length > 0 &&
                                  ` (${rule.invoiceTypes
                                    .map((t) => INVOICE_TYPE_LABELS[t as InvoiceType] ?? t)
                                    .join('، ')})`}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  بستن
                </Button>
              </div>
            </div>
          )}

          {(mode.kind === 'create' || mode.kind === 'edit') && employeeId != null && (
            <PlanForm
              key={mode.kind === 'edit' ? mode.plan.id : 'create'}
              employeeId={employeeId}
              editing={mode.kind === 'edit' ? mode.plan : null}
              prefillFrom={mode.kind === 'create' ? (data?.plans[0] ?? null) : null}
              saving={save.isPending}
              onCancel={() => setMode({ kind: 'list' })}
              onSubmit={(payload) => save.mutate(payload)}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteTarget != null}
        onOpenChange={(next) => !next && setDeleteTarget(null)}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              حذف طرح {deleteTarget ? periodKeyLabel(deleteTarget.effectiveFrom) : ''}
            </AlertDialogTitle>
            <AlertDialogDescription>
              این طرح و قوانین پورسانت آن حذف می‌شوند. فیش‌های پیش‌نویس مربوط دوباره با طرح قبلی محاسبه
              می‌شوند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) remove.mutate({ id: deleteTarget.id });
              }}
            >
              {remove.isPending ? 'در حال حذف…' : 'حذف طرح'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PlanForm({
  employeeId,
  editing,
  prefillFrom,
  saving,
  onCancel,
  onSubmit,
}: {
  employeeId: number;
  editing: PlanRow | null;
  /** Latest plan used to seed a brand-new plan form */
  prefillFrom: PlanRow | null;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (payload: {
    employeeId: number;
    planId?: number;
    baseSalary: number;
    effectiveFrom: string;
    rules: { label: string; invoiceTypes: InvoiceType[]; percent: number }[];
  }) => void;
}) {
  const seed = editing ?? prefillFrom;
  const [planMonth, setPlanMonth] = useState<Date>(() =>
    editing ? periodKeyToDate(editing.effectiveFrom) : new Date(),
  );
  const effectiveFrom = jalaliMonthKey(startOfJalaliMonth(planMonth));
  const [baseSalary, setBaseSalary] = useState<number | null>(seed?.baseSalary ?? 0);
  const [rules, setRules] = useState<RuleForm[]>(() =>
    (seed?.rules ?? []).map((rule, index) => ({
      key: rule.id ? String(rule.id) : `seed-${index}`,
      label: rule.label,
      invoiceTypes: rule.invoiceTypes as InvoiceType[],
      percent: rule.percent,
    })),
  );

  const updateRule = (index: number, patch: Partial<RuleForm>) =>
    setRules((list) => list.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)));

  const toggleType = (index: number, type: InvoiceType) => {
    const current = rules[index]!.invoiceTypes;
    const next = current.includes(type) ? current.filter((t) => t !== type) : [...current, type];
    updateRule(index, { invoiceTypes: next });
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (rules.some((rule) => rule.invoiceTypes.length === 0 || !rule.label.trim())) {
          toast.error('هر پورسانت به یک عنوان و حداقل یک نوع فاکتور نیاز دارد');
          return;
        }
        onSubmit({
          employeeId,
          ...(editing ? { planId: editing.id } : {}),
          baseSalary: baseSalary ?? 0,
          effectiveFrom,
          rules: rules.map((rule) => ({
            label: rule.label,
            invoiceTypes: rule.invoiceTypes,
            percent: rule.percent ?? 0,
          })),
        });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel>حقوق ثابت (تومان)</FieldLabel>
          <MoneyInput value={baseSalary} onChange={setBaseSalary} />
        </Field>
        <Field>
          <FieldLabel>اعمال از ماه (شمسی)</FieldLabel>
          <JalaliMonthField value={planMonth} onChange={setPlanMonth} />
        </Field>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-sm font-medium">پورسانت‌ها</span>
            <p className="text-xs text-muted-foreground">
              هر کارمند فقط از فاکتورهایی پورسانت می‌گیرد که روی آن‌ها کار کرده است، آن هم به اندازه
              سهم خودش از هر کار (اگر چند نفر روی یک کار بوده‌اند، سود بین‌شان تقسیم می‌شود).
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setRules((list) => [
                ...list,
                {
                  key: `rule-${list.length}-${Date.now()}`,
                  label: '',
                  invoiceTypes: ['service'],
                  percent: 0,
                },
              ])
            }
          >
            <RiAddLine className="size-4" /> افزودن پورسانت
          </Button>
        </div>
        {rules.length === 0 && (
          <p className="text-sm text-muted-foreground">بدون پورسانت (فقط حقوق ثابت)</p>
        )}
        {rules.map((rule, index) => (
          <div key={rule.key ?? index} className="space-y-2 rounded-md border p-3">
            <div className="flex gap-2">
              <Input
                placeholder="عنوان، مثلاً پورسانت سرویس"
                value={rule.label}
                onChange={(e) => updateRule(index, { label: e.target.value })}
              />
              <Input
                className="w-24"
                type="number"
                min={0}
                max={100}
                step={0.01}
                dir="ltr"
                placeholder="٪"
                value={rule.percent ?? ''}
                onChange={(e) =>
                  updateRule(index, {
                    percent: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="حذف"
                onClick={() => setRules((list) => list.filter((_, i) => i !== index))}
              >
                <RiDeleteBinLine className="size-4" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(INVOICE_TYPE_LABELS) as InvoiceType[]).map((type) => (
                <Button
                  key={type}
                  type="button"
                  size="sm"
                  variant={rule.invoiceTypes.includes(type) ? 'default' : 'outline'}
                  onClick={() => toggleType(index, type)}
                >
                  {INVOICE_TYPE_LABELS[type]}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          <RiArrowRightLine className="size-4" /> انصراف
        </Button>
        <Button type="submit" disabled={saving}>
          ذخیره طرح
        </Button>
      </div>
    </form>
  );
}

export default function StaffList() {
  const [includeInactive, setIncludeInactive] = useState(false);
  const { data, isLoading, refetch } = useQuery(
    apiClient.employees.list.queryOptions({ input: { includeInactive } }),
  );
  const [employeeDialog, setEmployeeDialog] = useState<{
    open: boolean;
    editing: EmployeeRow | null;
  }>({
    open: false,
    editing: null,
  });
  const [planFor, setPlanFor] = useState<number | null>(null);
  const rows = data?.data ?? [];

  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <DashboardTitle
        title="کارمندان و طرح حقوق"
        description="هر کارمند تاریخچه‌ای از طرح‌های حقوق دارد. فیش‌های نهایی قفل می‌مانند؛ پیش‌نویس‌ها با ویرایش طرح به‌روز می‌شوند."
      />
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
          />
          نمایش غیرفعال‌ها
        </label>
        <Button onClick={() => setEmployeeDialog({ open: true, editing: null })}>
          <RiAddLine className="size-4" /> کارمند جدید
        </Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>نام</TableHead>
              <TableHead>بخش</TableHead>
              <TableHead>تلفن</TableHead>
              <TableHead>حساب کاربری</TableHead>
              <TableHead>وضعیت</TableHead>
              <TableHead className="text-start">عملیات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  در حال بارگذاری…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  کارمندی ثبت نشده است
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium">
                  {row.firstName} {row.lastName}
                </TableCell>
                <TableCell>{row.department ?? '—'}</TableCell>
                <TableCell className="text-start">{row.phone ?? '—'}</TableCell>
                <TableCell>{row.userName ?? '—'}</TableCell>
                <TableCell>
                  <Badges active={row.isActive} />
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEmployeeDialog({ open: true, editing: row })}
                    >
                      <RiPencilLine className="size-4" /> ویرایش
                    </Button>
                    <Button size="sm" onClick={() => setPlanFor(row.id)}>
                      طرح حقوق
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {employeeDialog.open && (
        <EmployeeDialog
          open
          editing={employeeDialog.editing}
          linkedUserIds={new Set(rows.flatMap((row) => (row.userId == null ? [] : [row.userId])))}
          onOpenChange={(open) => setEmployeeDialog((s) => ({ ...s, open }))}
          onSaved={() => refetch()}
        />
      )}
      <PlanDialog employeeId={planFor} onOpenChange={(open) => !open && setPlanFor(null)} />
    </div>
  );
}
