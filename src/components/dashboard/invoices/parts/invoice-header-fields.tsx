import type { InvoiceFormValues, InvoiceType } from './types';
import type { ApiClientOutputs } from '@/server/api/client';
import { RiArrowDownSLine } from '@remixicon/react';
import { useMemo } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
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
import { parseLocalDate, toLocalDateString } from '@/lib/utils';
import { SupplierPicker } from '@/components/dashboard/purchases/pickers';
import { CustomerPicker } from './customer-picker';
import { sanitizeNumber } from './types';

interface InvoiceHeaderFieldsProps {
  banks: ApiClientOutputs['banks']['getBanks']['data'];
  isSubmitting: boolean;
  isEdit: boolean;
  onSubmitIntent?: (intent: 'save' | 'saveAndPrint') => void;
}

export function InvoiceHeaderFields({
  banks,
  isSubmitting,
  isEdit,
  onSubmitIntent,
}: InvoiceHeaderFieldsProps) {
  const { control, reset } = useFormContext<InvoiceFormValues>();
  const values = useWatch({ control }) as InvoiceFormValues;

  const {
    serviceItems = [],
    repairItems = [],
    sellItems = [],
    buyItems = [],
    discount,
    paidAmount,
  } = values;

  const showCostAmount = values.type === 'sell' || values.costSource === 'manual';

  const itemsTotal = useMemo(() => {
    const sTotal = serviceItems.reduce((sum, i) => sum + (sanitizeNumber(i.price) ?? 0), 0);
    const rTotal = repairItems.reduce((sum, i) => sum + (sanitizeNumber(i.price) ?? 0), 0);
    const seTotal = sellItems.reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0) * (sanitizeNumber(i.qty) ?? 0),
      0,
    );
    const bTotal = buyItems.reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0) * (sanitizeNumber(i.qty) ?? 0),
      0,
    );
    return sTotal + rTotal + seTotal + bTotal;
  }, [serviceItems, repairItems, sellItems, buyItems]);

  const discountValue = sanitizeNumber(discount) ?? 0;
  const invoiceTotal = Math.max(0, itemsTotal - discountValue);
  const paidValue = sanitizeNumber(paidAmount) ?? 0;
  const remaining = Math.max(0, invoiceTotal - paidValue);

  return (
    <>
      <div className="border p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <Controller
              name="type"
              control={control}
              render={({ field }) => (
                <Field>
                  <FieldLabel>نوع فاکتور</FieldLabel>
                  <FieldContent>
                    <Select
                      value={field.value}
                      onValueChange={(v) => {
                        const newType = v as InvoiceType;

                        // Preserve current header fields, but reset item lists based on new type
                        reset({
                          ...values,
                          type: newType,
                          costAmount:
                            newType === 'sell' || newType === 'service' || newType === 'repair'
                              ? values.costAmount
                              : null,
                          serviceItems:
                            newType === 'service'
                              ? values.serviceItems?.length
                                ? values.serviceItems
                                : [{ name: '', price: null }]
                              : [],
                          repairItems:
                            newType === 'repair'
                              ? values.repairItems?.length
                                ? values.repairItems
                                : [{ name: '', description: '', price: null }]
                              : [],
                          repairToolItems:
                            newType === 'repair' ? (values.repairToolItems ?? []) : [],
                          sellItems:
                            newType === 'sell'
                              ? values.sellItems?.length
                                ? values.sellItems
                                : [
                                    {
                                      productId: null,
                                      isCustom: false,
                                      customName: null,
                                      qty: 1,
                                      price: null,
                                    },
                                  ]
                              : [],
                          buyItems:
                            newType === 'buy'
                              ? values.buyItems?.length
                                ? values.buyItems
                                : [{ productId: null, qty: 1, price: null }]
                              : [],
                        });
                      }}
                    >
                      <SelectTrigger className="w-full text-right">
                        <SelectValue placeholder="انتخاب نوع فاکتور" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sell">فروش</SelectItem>
                        <SelectItem value="service">سرویس</SelectItem>
                        <SelectItem value="repair">تعمیر</SelectItem>
                      </SelectContent>
                    </Select>
                  </FieldContent>
                </Field>
              )}
            />
            {values.type === 'repair' && isEdit && values.repairIsConsumable && (
              <Controller
                name="repairIsConsumable"
                control={control}
                render={({ field }) => (
                  <label
                    htmlFor="invoice-repair-consumable"
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-border/60 bg-muted/30 px-3 py-2 text-xs transition-colors hover:bg-muted/50"
                  >
                    <input
                      type="checkbox"
                      disabled
                      id="invoice-repair-consumable"
                      checked={field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                      className="h-4 w-4 rounded border-input"
                    />
                    <span>تعمیر مصرفی</span>
                  </label>
                )}
              />
            )}
          </div>

          <Controller
            name="bankId"
            control={control}
            rules={{ required: 'انتخاب حساب بانکی الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>حساب بانکی</FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value != null ? String(field.value) : ''}
                    onValueChange={(v) => {
                      field.onChange(v ? Number(v) : null);
                    }}
                  >
                    <SelectTrigger
                      className="w-full text-right"
                      aria-invalid={fieldState.invalid}
                      aria-describedby={fieldState.error ? 'bankId-error' : undefined}
                    >
                      <SelectValue placeholder="انتخاب حساب بانکی" />
                    </SelectTrigger>
                    <SelectContent>
                      {banks.map((b) => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          {b.name} ({new Intl.NumberFormat('fa-IR').format(b.balance)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError
                    errors={fieldState.error ? [fieldState.error] : undefined}
                    id="bankId-error"
                  />
                </FieldContent>
              </Field>
            )}
          />

          <CustomerPicker />

          <Controller
            name="createdDate"
            control={control}
            render={({ field, fieldState }) => {
              const selectedDate = field.value ? parseLocalDate(field.value) : undefined;
              return (
                <Field className="w-full" data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="invoice-form-createdDate">تاریخ ایجاد</FieldLabel>
                  <Popover modal={false}>
                    <PopoverTrigger asChild type="button">
                      <Button
                        type="button"
                        variant="outline"
                        id="invoice-form-createdDate"
                        className="w-full justify-between font-normal"
                        aria-invalid={fieldState.invalid}
                      >
                        {selectedDate
                          ? selectedDate.toLocaleDateString('fa-IR')
                          : 'تاریخ ایجاد را انتخاب کنید'}
                        <RiArrowDownSLine className="size-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-auto overflow-visible p-0">
                      <Calendar
                        mode="single"
                        captionLayout="dropdown"
                        selected={selectedDate}
                        onSelect={(date) => {
                          if (!date) return;
                          field.onChange(toLocalDateString(date));
                          document.getElementById('invoice-form-createdDate')?.click();
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                  {fieldState.invalid && <FieldError errors={[fieldState.error!]} />}
                </Field>
              );
            }}
          />
        </div>

        <Field className="mt-2">
          <FieldLabel>توضیحات</FieldLabel>
          <FieldContent>
            <Controller
              name="description"
              control={control}
              render={({ field }) => (
                <Textarea
                  {...field}
                  placeholder="توضیحات کلی فاکتور (اختیاری)"
                  className="text-right"
                  rows={3}
                />
              )}
            />
          </FieldContent>
        </Field>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <Controller
            name="discount"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>تخفیف</FieldLabel>
                <FieldContent>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={field.value ?? ''}
                    onChange={(e) =>
                      field.onChange(e.target.value === '' ? null : Number(e.target.value))
                    }
                    className="text-right"
                  />
                  {field.value && (
                    <p className="text-[11px] text-muted-foreground text-right">
                      {field.value.toLocaleString('fa')} <span>تومان</span>
                    </p>
                  )}
                </FieldContent>
              </Field>
            )}
          />

          {!showCostAmount && (values.type === 'service' || values.type === 'repair') && (
            <p className="text-xs text-muted-foreground">
              هزینه قطعات و خدمات تأمین‌کننده به‌صورت خودکار در جزئیات فاکتور محاسبه می‌شود. قطعات
              فعلی:{' '}
              {(values.repairToolItems ?? [])
                .reduce((sum, l) => sum + (l.quantity ?? 0) * (l.unitCost ?? 0), 0)
                .toLocaleString('fa-IR')}{' '}
              تومان
            </p>
          )}
          {showCostAmount && (
            <Controller
              name="costAmount"
              control={control}
              render={({ field }) => (
                <Field>
                  <FieldLabel>مبلغ هزینه‌شده (اختیاری)</FieldLabel>
                  <FieldContent>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={field.value ?? ''}
                      onChange={(e) =>
                        field.onChange(e.target.value === '' ? null : Number(e.target.value))
                      }
                      className="text-right"
                      placeholder="مثلاً هزینه خرید یا تعمیر"
                    />
                    {field.value != null && (
                      <p className="text-[11px] text-muted-foreground text-right">
                        {field.value.toLocaleString('fa')} <span>تومان</span>
                      </p>
                    )}
                  </FieldContent>
                </Field>
              )}
            />
          )}

          {(values.type === 'service' || values.type === 'repair') &&
            values.costSource !== 'manual' && (
              <div className="grid gap-3 rounded-lg border border-dashed p-3 sm:col-span-2">
                <p className="text-xs font-medium">
                  هزینه تأمین‌کننده (داخلی — روی فاکتور مشتری نمایش داده نمی‌شود)
                </p>
                <Controller
                  name="internalCostAmount"
                  control={control}
                  render={({ field }) => (
                    <Field>
                      <FieldLabel>مبلغ هزینه داخلی</FieldLabel>
                      <FieldContent>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={field.value ?? ''}
                          onChange={(e) =>
                            field.onChange(e.target.value === '' ? null : Number(e.target.value))
                          }
                          className="text-right"
                          placeholder="مثلاً هزینه بیرون‌سپاری"
                        />
                      </FieldContent>
                    </Field>
                  )}
                />
                <Controller
                  name="internalCostSupplier"
                  control={control}
                  render={({ field }) => (
                    <Field>
                      <FieldLabel>تأمین‌کننده (اختیاری)</FieldLabel>
                      <FieldContent>
                        <SupplierPicker
                          id="internal-cost-supplier"
                          value={field.value}
                          onChange={field.onChange}
                        />
                      </FieldContent>
                    </Field>
                  )}
                />
                <Controller
                  name="internalCostDescription"
                  control={control}
                  render={({ field }) => (
                    <Field>
                      <FieldLabel>شرح</FieldLabel>
                      <FieldContent>
                        <Input
                          value={field.value}
                          onChange={field.onChange}
                          className="text-right"
                          placeholder="مثلاً رنگ‌کاری بدنه"
                        />
                      </FieldContent>
                    </Field>
                  )}
                />
              </div>
            )}

          <Controller
            name="paidAmount"
            control={control}
            rules={{
              validate: (v) => {
                const paid = sanitizeNumber(v) ?? 0;
                if (paid < 0) return 'مبلغ پرداخت نمی‌تواند منفی باشد';
                if (paid > invoiceTotal)
                  return `مبلغ پرداخت نمی‌تواند بیشتر از مبلغ نهایی (${invoiceTotal.toLocaleString('fa-IR')}) باشد`;
                return true;
              },
            }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="invoice-paidAmount">مبلغ پرداخت‌شده</FieldLabel>
                <FieldContent>
                  <Input
                    id="invoice-paidAmount"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={invoiceTotal}
                    value={field.value ?? ''}
                    onChange={(e) =>
                      field.onChange(e.target.value === '' ? null : Number(e.target.value))
                    }
                    className="text-right"
                    aria-invalid={fieldState.invalid}
                    aria-describedby={fieldState.error ? 'invoice-paidAmount-error' : undefined}
                  />
                  {field.value && (
                    <p className="text-[11px] text-muted-foreground text-right">
                      {field.value.toLocaleString('fa')} <span>تومان</span>
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    حداکثر: <span dir="ltr">{invoiceTotal.toLocaleString('fa-IR')}</span> تومان
                  </p>
                  {fieldState.error?.message && (
                    <p
                      id="invoice-paidAmount-error"
                      className="mt-1 text-[11px] text-destructive"
                      role="alert"
                    >
                      {fieldState.error.message}
                    </p>
                  )}
                </FieldContent>
              </Field>
            )}
          />
        </div>

        <Field className="mt-4 border p-3">
          <FieldLabel>خلاصه مبالغ فاکتور</FieldLabel>
          <FieldContent className="space-y-2">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] md:text-xs">
              <span>
                جمع آیتم‌ها: <strong dir="ltr">{itemsTotal.toLocaleString('fa-IR')}</strong> تومان
              </span>
              <span>
                مبلغ نهایی (بعد از تخفیف):{' '}
                <strong dir="ltr">{invoiceTotal.toLocaleString('fa-IR')}</strong> تومان
              </span>
              <span>
                مانده پرداخت:{' '}
                <strong className={paidValue > invoiceTotal ? 'text-destructive' : ''} dir="ltr">
                  {remaining.toLocaleString('fa-IR')}
                </strong>{' '}
                تومان
              </span>
            </div>
            {paidValue > invoiceTotal && (
              <p className="text-[11px] text-destructive" role="alert">
                مبلغ پرداخت‌شده بیشتر از مبلغ نهایی است. لطفاً مبلغ پرداخت را کاهش دهید.
              </p>
            )}
          </FieldContent>
        </Field>
      </div>

      <Field orientation="horizontal" className="mt-4 gap-2">
        <Button type="submit" disabled={isSubmitting} onClick={() => onSubmitIntent?.('save')}>
          {isEdit ? 'ثبت تغییرات' : 'ثبت فاکتور'}
        </Button>
        <Button
          type="submit"
          variant="outline"
          disabled={isSubmitting}
          onClick={() => onSubmitIntent?.('saveAndPrint')}
        >
          {isEdit ? 'ثبت و پرینت' : 'ثبت فاکتور و پرینت'}
        </Button>
      </Field>
    </>
  );
}
