import type { InvoiceFormValues } from '@/components/dashboard/invoices/parts/types';
import type { ApiClientOutputs } from '@/server/api/client';
import { RiArrowDownSLine, RiArrowRightLine, RiToolsLine } from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { CustomerPicker } from '@/components/dashboard/invoices/parts/customer-picker';
import { InvoiceItemsSection } from '@/components/dashboard/invoices/parts/invoice-items-section';
import { sanitizeNumber } from '@/components/dashboard/invoices/parts/types';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldContent, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn, formatDateForInput, parseLocalDate, toLocalDateString } from '@/lib/utils';
import { apiClient } from '@/server/api/client';

type RepairRequestDetail = ApiClientOutputs['repairRequests']['get'];

function emptyValues(): InvoiceFormValues {
  return {
    type: 'repair',
    repairIsConsumable: false,
    customerId: null,
    staff: [],
    bankId: null,
    createdDate: formatDateForInput(new Date()),
    discount: 0,
    paidAmount: 0,
    costAmount: null,
    internalCostAmount: null,
    internalCostSupplier: null,
    internalCostDescription: '',
    description: '',
    serviceItems: [],
    repairItems: [{ name: '', description: '', price: null }],
    repairToolItems: [],
    sellItems: [],
  };
}

function mapDetailToValues(detail: RepairRequestDetail): InvoiceFormValues {
  const type = detail.request.type === 'service' ? 'service' : 'repair';
  const mappedItems = detail.items.length
    ? detail.items.map((i) => ({
        name: i.name,
        description: i.description,
        price: i.price,
      }))
    : [];

  return {
    type,
    repairIsConsumable: !!detail.request.repairIsConsumable,
    customerId: detail.request.customerId ?? null,
    staff: [],
    bankId: detail.request.bankId ?? null,
    createdDate: formatDateForInput(detail.request.createdDate ?? new Date()),
    discount: detail.request.discount ?? 0,
    paidAmount: detail.request.paidAmount ?? 0,
    costAmount: detail.request.costAmount ?? null,
    internalCostAmount: null,
    internalCostSupplier: null,
    internalCostDescription: '',
    description: detail.request.description ?? '',
    serviceItems:
      type === 'service'
        ? mappedItems.length
          ? mappedItems.map((i) => ({ name: i.name, price: i.price }))
          : [{ name: '', price: null }]
        : [],
    repairItems:
      type === 'repair'
        ? mappedItems.length
          ? mappedItems.map((i) => ({
              name: i.name,
              description: i.description,
              price: i.price,
            }))
          : [{ name: '', description: '', price: null }]
        : [],
    repairToolItems:
      type === 'repair'
        ? (detail.repairToolItems ?? []).map((t) => ({
            partItemId: t.partItemId,
            quantity: t.quantity,
            unitPrice: t.unitPrice,
            unitCost: t.cost ?? null,
            serial: t.serial,
            partLabel: t.partLabel,
          }))
        : [],
    sellItems: [],
  };
}

function formatMoney(value: number) {
  return value.toLocaleString('fa-IR');
}

interface RepairRequestFormProps {
  requestId?: number;
  onSuccess?: (id: number) => void;
}

export function RepairRequestForm({ requestId, onSuccess }: RepairRequestFormProps) {
  const { data: detail } = useQuery(
    requestId
      ? apiClient.repairRequests.get.queryOptions({ input: { id: requestId } })
      : {
          queryKey: ['repair-requests', 'new'],
          queryFn: async () => undefined,
          enabled: false,
        },
  );

  const { data: banksData } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 100,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  );
  const banks = banksData?.data ?? [];

  const form = useForm<InvoiceFormValues>({
    defaultValues: emptyValues(),
  });
  const { handleSubmit, reset, control, setValue } = form;
  const values = useWatch({ control }) as InvoiceFormValues;
  const requestType = values.type === 'service' ? 'service' : 'repair';

  useEffect(() => {
    if (detail) reset(mapDetailToValues(detail));
  }, [detail, reset]);

  const mutation = useMutation(
    apiClient.repairRequests.createOrUpdate.mutationOptions({
      onSuccess(data) {
        toast.success(requestId ? 'درخواست به‌روزرسانی شد' : 'درخواست ثبت شد');
        onSuccess?.(data.request.id);
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ثبت درخواست');
      },
      meta: { form },
    }),
  );

  const { itemsTotal, costValue, invoiceTotal, remaining } = useMemo(() => {
    const repairSum = (values.repairItems ?? []).reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0),
      0,
    );
    const serviceSum = (values.serviceItems ?? []).reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0),
      0,
    );
    const items = values.type === 'service' ? serviceSum : repairSum;
    const discount = sanitizeNumber(values.discount) ?? 0;
    const paid = sanitizeNumber(values.paidAmount) ?? 0;
    const cost = sanitizeNumber(values.costAmount) ?? 0;
    const total = Math.max(0, items - discount);
    return {
      itemsTotal: items,
      costValue: cost,
      invoiceTotal: total,
      remaining: Math.max(0, total - paid),
    };
  }, [
    values.type,
    values.repairItems,
    values.serviceItems,
    values.discount,
    values.paidAmount,
    values.costAmount,
  ]);

  const onSubmit = handleSubmit((formValues) => {
    if (!formValues.bankId) {
      toast.error('انتخاب حساب بانکی الزامی است');
      return;
    }
    if (!formValues.customerId) {
      toast.error('انتخاب مشتری الزامی است');
      return;
    }

    const type = formValues.type === 'service' ? ('service' as const) : ('repair' as const);

    const repairItems =
      type === 'repair'
        ? formValues.repairItems
            .filter((i) => i.name.trim())
            .map((i) => ({
              name: i.name.trim(),
              description: i.description.trim(),
              price: sanitizeNumber(i.price) ?? 0,
            }))
        : undefined;

    const serviceItems =
      type === 'service'
        ? formValues.serviceItems
            .filter((i) => i.name.trim())
            .map((i) => ({
              name: i.name.trim(),
              price: sanitizeNumber(i.price) ?? 0,
            }))
        : undefined;

    if (type === 'repair' && !repairItems?.length) {
      toast.error('حداقل یک آیتم تعمیر وارد کنید');
      return;
    }
    if (type === 'service' && !serviceItems?.length) {
      toast.error('حداقل یک آیتم سرویس وارد کنید');
      return;
    }

    mutation.mutate({
      id: requestId,
      type,
      bankId: formValues.bankId,
      customerId: formValues.customerId ?? undefined,
      repairIsConsumable: type === 'repair' ? (formValues.repairIsConsumable ?? false) : false,
      discount: sanitizeNumber(formValues.discount) ?? 0,
      paidAmount: sanitizeNumber(formValues.paidAmount) ?? 0,
      costAmount: sanitizeNumber(formValues.costAmount),
      description: formValues.description.trim() || undefined,
      createdDate: (() => {
        const ymd = formValues.createdDate || toLocalDateString(new Date());
        const d = parseLocalDate(ymd);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
      })(),
      repairItems,
      serviceItems,
      repairToolItems:
        type === 'repair'
          ? formValues.repairToolItems
              .filter((i) => i.partItemId != null && (i.quantity ?? 0) > 0)
              .map((i) => ({
                partItemId: i.partItemId!,
                quantity: sanitizeNumber(i.quantity) ?? 1,
                unitPrice: sanitizeNumber(i.unitPrice) ?? 0,
              }))
          : undefined,
    });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-4 pb-20" dir="rtl">
        <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
          {/* Side A — info + amounts */}
          <div className="space-y-3 col-span-1">
            <Card className="border border-border/60 shadow-none ring-1 ring-border/40">
              <CardHeader className="space-y-0 px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <RiToolsLine className="size-4" />
                  </div>
                  <CardTitle className="text-sm">اطلاعات درخواست</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
                <Controller
                  name="type"
                  control={control}
                  render={({ field }) => (
                    <Field className="gap-1.5">
                      <FieldLabel className="text-xs">نوع</FieldLabel>
                      <Select
                        value={field.value === 'service' ? 'service' : 'repair'}
                        onValueChange={(v) => {
                          const next = v === 'service' ? 'service' : 'repair';
                          field.onChange(next);
                          if (next === 'service') {
                            setValue('repairItems', []);
                            setValue('repairToolItems', []);
                            setValue('repairIsConsumable', false);
                            setValue(
                              'serviceItems',
                              values.serviceItems?.length
                                ? values.serviceItems
                                : [{ name: '', price: null }],
                            );
                          } else {
                            setValue('serviceItems', []);
                            setValue(
                              'repairItems',
                              values.repairItems?.length
                                ? values.repairItems
                                : [{ name: '', description: '', price: null }],
                            );
                          }
                        }}
                      >
                        <SelectTrigger className="h-9 w-full text-right">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="repair">تعمیر</SelectItem>
                          <SelectItem value="service">سرویس</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                />

                <Controller
                  name="createdDate"
                  control={control}
                  render={({ field }) => {
                    const selectedDate = field.value ? parseLocalDate(field.value) : undefined;
                    return (
                      <Field className="gap-1.5">
                        <FieldLabel className="text-xs">تاریخ</FieldLabel>
                        <Popover modal={false}>
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-9 w-full justify-between font-normal"
                            >
                              {selectedDate ? selectedDate.toLocaleDateString('fa-IR') : 'انتخاب'}
                              <RiArrowDownSLine className="size-4 text-muted-foreground" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent align="start" className="w-auto overflow-hidden p-0">
                            <Calendar
                              mode="single"
                              captionLayout="dropdown"
                              selected={selectedDate}
                              onSelect={(date) => {
                                if (!date) return;
                                field.onChange(toLocalDateString(date));
                              }}
                            />
                          </PopoverContent>
                        </Popover>
                      </Field>
                    );
                  }}
                />

                <div className="sm:col-span-2">
                  <CustomerPicker />
                </div>

                <Controller
                  name="bankId"
                  control={control}
                  rules={{ required: 'انتخاب حساب بانکی الزامی است' }}
                  render={({ field, fieldState }) => (
                    <Field className="gap-1.5 sm:col-span-2" data-invalid={fieldState.invalid}>
                      <FieldLabel className="text-xs">حساب بانکی</FieldLabel>
                      <FieldContent>
                        <Select
                          value={field.value != null ? String(field.value) : ''}
                          onValueChange={(v) => field.onChange(v ? Number(v) : null)}
                        >
                          <SelectTrigger
                            className="h-9 w-full text-right"
                            aria-invalid={fieldState.invalid}
                          >
                            <SelectValue placeholder="انتخاب حساب بانکی" />
                          </SelectTrigger>
                          <SelectContent>
                            {banks.map((b) => (
                              <SelectItem key={b.id} value={String(b.id)}>
                                {b.name}
                                {b.balance != null && ` (${formatMoney(b.balance)})`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                      </FieldContent>
                    </Field>
                  )}
                />

                {requestType === 'repair' && !!detail?.request.repairIsConsumable && (
                  <Controller
                    name="repairIsConsumable"
                    control={control}
                    render={({ field }) => (
                      <label
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 sm:col-span-2',
                          field.value
                            ? 'border-amber-500/40 bg-amber-500/5'
                            : 'border-border/60 bg-muted/15',
                        )}
                      >
                        <span className="text-xs font-medium">تعمیر مصرفی</span>
                        <input
                          type="checkbox"
                          disabled
                          checked={field.value}
                          onChange={(e) => field.onChange(e.target.checked)}
                          className="size-4 shrink-0 rounded border-input accent-primary"
                        />
                      </label>
                    )}
                  />
                )}

                <Controller
                  name="description"
                  control={control}
                  render={({ field }) => (
                    <Field className="gap-1.5 sm:col-span-2">
                      <FieldLabel className="text-xs">توضیحات</FieldLabel>
                      <Textarea
                        {...field}
                        rows={2}
                        className="min-h-[64px] text-right text-sm"
                        placeholder="اختیاری"
                      />
                    </Field>
                  )}
                />
              </CardContent>
            </Card>

            <Card className="border border-border/60 shadow-none ring-1 ring-border/40">
              <CardHeader className="space-y-0 px-4 py-3">
                <CardTitle className="text-sm">مبالغ</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 px-4 pb-4 sm:grid-cols-3">
                <Controller
                  name="discount"
                  control={control}
                  render={({ field }) => (
                    <Field className="gap-1.5">
                      <FieldLabel className="text-xs">تخفیف</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        dir="ltr"
                        className="h-9 text-left"
                        value={field.value ?? ''}
                        onChange={(e) =>
                          field.onChange(e.target.value === '' ? null : Number(e.target.value))
                        }
                      />
                    </Field>
                  )}
                />

                <Controller
                  name="paidAmount"
                  control={control}
                  rules={{
                    validate: (v) => {
                      const paid = sanitizeNumber(v) ?? 0;
                      if (paid < 0) return 'مبلغ پرداخت نمی‌تواند منفی باشد';
                      if (paid > invoiceTotal)
                        return `نباید بیشتر از مبلغ نهایی (${formatMoney(invoiceTotal)}) باشد`;
                      return true;
                    },
                  }}
                  render={({ field, fieldState }) => (
                    <Field className="gap-1.5" data-invalid={fieldState.invalid}>
                      <FieldLabel className="text-xs">پرداخت‌شده</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        dir="ltr"
                        className="h-9 text-left"
                        aria-invalid={fieldState.invalid}
                        value={field.value ?? ''}
                        onChange={(e) =>
                          field.onChange(e.target.value === '' ? null : Number(e.target.value))
                        }
                      />
                      <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                    </Field>
                  )}
                />

                <Controller
                  name="costAmount"
                  control={control}
                  render={({ field }) => (
                    <Field className="gap-1.5">
                      <FieldLabel className="text-xs">
                        هزینه‌شده
                        {requestType === 'repair' ? ' (قطعات)' : ''}
                      </FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        dir="ltr"
                        className="h-9 text-left"
                        value={field.value ?? ''}
                        onChange={(e) =>
                          field.onChange(e.target.value === '' ? null : Number(e.target.value))
                        }
                      />
                    </Field>
                  )}
                />

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/60 bg-muted/20 p-2.5 sm:col-span-3 sm:grid-cols-4">
                  <SummaryCell label="جمع آیتم‌ها" value={itemsTotal} />
                  <SummaryCell label="نهایی" value={invoiceTotal} emphasize />
                  <SummaryCell label="مانده" value={remaining} />
                  <SummaryCell label="هزینه" value={costValue} />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Side B — line items */}
          <div className="space-y-2 col-span-2 lg:sticky lg:top-4">
            <div className="flex items-baseline justify-between gap-2 px-1">
              <h2 className="text-sm font-semibold">اقلام</h2>
              <p className="text-[11px] text-muted-foreground">
                {requestType === 'repair' ? 'تعمیر + قطعات مصرفی' : 'سرویس (نام و مبلغ)'}
              </p>
            </div>
            <InvoiceItemsSection />
          </div>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/60 bg-background/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <div className="text-sm">
              <span className="text-muted-foreground">نهایی:</span>{' '}
              <strong className=" ">{formatMoney(invoiceTotal)}</strong>{' '}
              <span className="text-xs text-muted-foreground">تومان</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild type="button" variant="outline" size="sm">
                <Link to="/dashboard/repair-requests" className="gap-1.5">
                  <RiArrowRightLine className="size-4" />
                  انصراف
                </Link>
              </Button>
              <Button type="submit" size="sm" disabled={mutation.isPending}>
                {mutation.isPending ? 'در حال ثبت…' : requestId ? 'ذخیره تغییرات' : 'ثبت درخواست'}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </FormProvider>
  );
}

function SummaryCell({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: number;
  emphasize?: boolean;
}) {
  return (
    <div className="text-right">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn('text-sm  ', emphasize && 'font-semibold')}>
        {formatMoney(value)}{' '}
        <span className="text-[10px] font-normal text-muted-foreground">تومان</span>
      </p>
    </div>
  );
}
