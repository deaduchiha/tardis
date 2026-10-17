import type { ApiClientOutputs } from '@/server/api/client';
import { useMutation } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { formatRial } from '@/components/dashboard/analytics/parts/utils';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldContent, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/server/api/client';

type PartItemsResponse = ApiClientOutputs['parts']['getPartItems'];
export type PartItemRow = PartItemsResponse['items'][number];

interface PartItemFormProps {
  partId: number;
  item?: PartItemRow | null;
  onSuccess: () => void;
}

interface PartItemFormValues {
  serial: string;
  cost: string;
  sellPrice: string;
  quantity: string;
}

export function PartItemForm({ partId, item, onSuccess }: PartItemFormProps) {
  const form = useForm<PartItemFormValues>({
    defaultValues: {
      serial: item?.serial ?? '',
      cost: item != null ? String(item.cost ?? 0) : '',
      sellPrice: item != null ? String(item.sellPrice ?? 0) : '',
      quantity: item != null ? String(item.quantity ?? 1) : '1',
    },
  });

  const costWatch = useWatch({ control: form.control, name: 'cost' });
  const sellWatch = useWatch({ control: form.control, name: 'sellPrice' });
  const qtyWatch = useWatch({ control: form.control, name: 'quantity' });

  const preview = useMemo(() => {
    const cost = Number(costWatch);
    const sellPrice = Number(sellWatch);
    const qty = Number(qtyWatch);
    if (
      Number.isNaN(cost) ||
      Number.isNaN(sellPrice) ||
      Number.isNaN(qty) ||
      cost < 0 ||
      sellPrice < 0 ||
      qty < 0
    ) {
      return null;
    }
    return {
      boughtTotal: cost * qty,
      sellTotal: sellPrice * qty,
    };
  }, [costWatch, sellWatch, qtyWatch]);

  const mutation = useMutation(
    apiClient.parts.createOrUpdatePartItem.mutationOptions({
      onSuccess() {
        toast.success(item ? 'زیرقطعه با موفقیت ویرایش شد' : 'زیرقطعه جدید اضافه شد');
        onSuccess();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ذخیره زیرقطعه');
      },
      meta: { form },
    }),
  );

  const onSubmit = form.handleSubmit((values) => {
    const cost = Number(values.cost);
    if (values.cost.trim() === '' || Number.isNaN(cost) || cost < 0) {
      form.setError('cost', { message: 'قیمت خرید معتبر وارد کنید' });
      return;
    }

    const sellPrice = Number(values.sellPrice);
    if (values.sellPrice.trim() === '' || Number.isNaN(sellPrice) || sellPrice < 0) {
      form.setError('sellPrice', { message: 'قیمت فروش معتبر وارد کنید' });
      return;
    }

    const quantity = Number(values.quantity);
    if (
      values.quantity.trim() === '' ||
      Number.isNaN(quantity) ||
      quantity < (item?.sourceInvoiceItemId ? 0 : 1)
    ) {
      form.setError('quantity', { message: 'تعداد باید حداقل ۱ باشد' });
      return;
    }

    mutation.mutate({
      id: item?.id,
      partId,
      serial: values.serial.trim() || null,
      cost,
      sellPrice,
      quantity,
    });
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{item ? 'ویرایش زیرقطعه' : 'افزودن زیرقطعه'}</DialogTitle>
        <DialogDescription>
          قیمت خرید و فروش هر واحد را وارد کنید؛ جمع‌ها از ضرب در تعداد محاسبه می‌شوند.
        </DialogDescription>
      </DialogHeader>

      {item?.sourceInvoiceId && (
        <p className="text-xs text-muted-foreground">
          موجودی و بهای خرید از{' '}
          <Link className="underline" to={`/dashboard/purchases/${item.sourceInvoiceId}`}>
            خرید #{item.sourceInvoiceId}
          </Link>{' '}
          مدیریت می‌شود.
        </p>
      )}
      <form id="part-item-form" onSubmit={onSubmit} className="space-y-4">
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Controller
            name="serial"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="sm:col-span-2">
                <FieldLabel htmlFor="part-item-serial">شماره سریال (اختیاری)</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="part-item-serial"
                    readOnly={!!item?.sourceInvoiceItemId}
                    className="text-right font-arad-en"
                    placeholder="مثلاً SN-001"
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="cost"
            control={form.control}
            rules={{ required: 'قیمت خرید الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="part-item-cost">قیمت خرید واحد</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="part-item-cost"
                    readOnly={!!item?.sourceInvoiceItemId}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    className="text-right"
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="sellPrice"
            control={form.control}
            rules={{ required: 'قیمت فروش الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="part-item-sell">قیمت فروش واحد</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="part-item-sell"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    className="text-right"
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="quantity"
            control={form.control}
            rules={{ required: 'تعداد الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="sm:col-span-2">
                <FieldLabel htmlFor="part-item-qty">تعداد</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="part-item-qty"
                    readOnly={!!item?.sourceInvoiceItemId}
                    type="number"
                    inputMode="numeric"
                    min={item?.sourceInvoiceItemId ? 0 : 1}
                    className="text-right"
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />
        </FieldGroup>

        <div className="space-y-1 text-xs text-muted-foreground text-right">
          <p>
            جمع خرید:{' '}
            <strong dir="ltr">{preview != null ? formatRial(preview.boughtTotal) : '—'}</strong>{' '}
            تومان
          </p>
          <p>
            جمع فروش:{' '}
            <strong dir="ltr">{preview != null ? formatRial(preview.sellTotal) : '—'}</strong> تومان
          </p>
        </div>
      </form>

      <DialogFooter>
        <Button type="submit" form="part-item-form" disabled={mutation.isPending}>
          {mutation.isPending
            ? item
              ? 'در حال ذخیره…'
              : 'در حال ایجاد…'
            : item
              ? 'ذخیره تغییرات'
              : 'افزودن زیرقطعه'}
        </Button>
      </DialogFooter>
    </>
  );
}
