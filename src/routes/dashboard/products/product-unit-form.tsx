import type { ApiClientOutputs } from '@/server/api/client'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { apiClient } from '@/server/api/client'

type ProductUnitsResponse = ApiClientOutputs['products']['getProductUnits']
type ProductUnit = ProductUnitsResponse['items'][number]

interface ProductUnitFormProps {
  productId: number
  unit?: ProductUnit | null
  onSuccess: () => void
  onCancel: () => void
}

interface ProductUnitFormValues {
  serialNumber: string
  boughtPrice: string
  price: string
  partnerPrice: string
  description: string
}

export function ProductUnitForm({
  productId,
  unit,
  onSuccess,
  onCancel,
}: ProductUnitFormProps) {
  const form = useForm<ProductUnitFormValues>({
    defaultValues: {
      serialNumber: unit?.serialNumber ?? '',
      boughtPrice: unit != null ? String(unit.boughtPrice ?? 0) : '',
      price: unit ? String(unit.price ?? 0) : '',
      partnerPrice:
        unit != null && unit.partnerPrice != null
          ? String(unit.partnerPrice)
          : '',
      description: unit?.description ?? '',
    },
  })

  const mutation = useMutation(
    apiClient.products.createOrUpdateProductUnit.mutationOptions({
      onSuccess() {
        toast.success(unit ? 'زیرمحصول با موفقیت ویرایش شد' : 'زیرمحصول جدید اضافه شد')
        onSuccess()
      },
      onError(err: { message?: string }) {
        form.setError('root', { message: err.message ?? 'خطا در ذخیره زیرمحصول' })
      },
      meta: { form },
    }),
  )

  const handleSubmit = form.handleSubmit((values) => {
    const boughtNum = Number(values.boughtPrice)
    if (values.boughtPrice.trim() === '' || Number.isNaN(boughtNum) || boughtNum < 0) {
      form.setError('boughtPrice', { message: 'قیمت خرید معتبر وارد کنید' })
      return
    }

    const priceNum = Number(values.price)
    if (Number.isNaN(priceNum) || priceNum < 0) {
      form.setError('price', { message: 'قیمت فروش معتبر وارد کنید' })
      return
    }

    let partnerPrice: number | null = null
    if (values.partnerPrice.trim() !== '') {
      const pn = Number(values.partnerPrice)
      if (Number.isNaN(pn) || pn < 0) {
        form.setError('partnerPrice', { message: 'قیمت همکار معتبر وارد کنید' })
        return
      }
      partnerPrice = Math.trunc(pn)
    }

    mutation.mutate({
      id: unit?.id,
      productId,
      serialNumber: values.serialNumber.trim() || null,
      boughtPrice: Math.trunc(boughtNum),
      price: Math.trunc(priceNum),
      partnerPrice,
      description: values.description.trim() || null,
    })
  })

  const rootError = form.formState.errors.root

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-right">
      <Controller
        name="serialNumber"
        control={form.control}
        render={({ field }) => (
          <Field>
            <FieldLabel htmlFor="unit-serial">شماره سریال (اختیاری)</FieldLabel>
            <FieldContent>
              <Input
                {...field}
                id="unit-serial"
                dir="ltr"
                className="font-arad-en placeholder:text-right"
                placeholder="S/N-123456"
              />
            </FieldContent>
          </Field>
        )}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Controller
          name="boughtPrice"
          control={form.control}
          rules={{
            validate: (v) => {
              if (typeof v !== 'string' || v.trim() === '')
                return 'قیمت خرید الزامی است'
              const n = Number(v)
              if (Number.isNaN(n) || n < 0)
                return 'قیمت خرید معتبر وارد کنید'
              return true
            },
          }}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="unit-bought">قیمت خرید (تومان)</FieldLabel>
              <FieldContent>
                <Input
                  {...field}
                  id="unit-bought"
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="بهای تمام‌شده"
                />
                {!!field.value?.trim() && !fieldState.invalid && (
                  <span className="text-xs text-muted-foreground mt-0.5 block text-left" dir="ltr">
                    {Number(field.value).toLocaleString('fa-IR')}
                    {' '}
                    تومان
                  </span>
                )}
                <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
              </FieldContent>
            </Field>
          )}
        />

        <Controller
          name="price"
          control={form.control}
          rules={{
            validate: (v) => {
              const n = Number(v)
              if (v === '' || Number.isNaN(n) || n < 0)
                return 'قیمت فروش معتبر وارد کنید'
              return true
            },
          }}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="unit-price">قیمت فروش (تومان)</FieldLabel>
              <FieldContent>
                <Input
                  {...field}
                  id="unit-price"
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="مثلاً ۱۲٬۰۰۰٬۰۰۰"
                />
                {!!field.value && !fieldState.invalid && (
                  <span className="text-xs text-muted-foreground mt-0.5 block text-left" dir="ltr">
                    {Number(field.value).toLocaleString('fa-IR')}
                    {' '}
                    تومان
                  </span>
                )}
                <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
              </FieldContent>
            </Field>
          )}
        />
      </div>

      <Controller
        name="partnerPrice"
        control={form.control}
        rules={{
          validate: (v) => {
            if (typeof v !== 'string' || v.trim() === '')
              return true
            const n = Number(v)
            if (Number.isNaN(n) || n < 0)
              return 'عدد معتبر وارد کنید'
            return true
          },
        }}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="unit-partner">قیمت همکار (تومان)</FieldLabel>
            <FieldContent>
              <Input
                {...field}
                id="unit-partner"
                type="number"
                inputMode="numeric"
                dir="ltr"
                placeholder="اختیاری"
              />
              {!!field.value?.trim() && !fieldState.invalid && (
                <span className="text-xs text-muted-foreground mt-0.5 block text-left" dir="ltr">
                  {Number(field.value).toLocaleString('fa-IR')}
                  {' '}
                  تومان
                </span>
              )}
              <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
            </FieldContent>
          </Field>
        )}
      />

      <Controller
        name="description"
        control={form.control}
        render={({ field }) => (
          <Field>
            <FieldLabel htmlFor="unit-description">توضیحات (اختیاری)</FieldLabel>
            <FieldContent>
              <Textarea
                {...field}
                id="unit-description"
                className="text-right"
                placeholder="مثلاً رنگ، وضعیت فیزیکی، لوازم همراه …"
              />
            </FieldContent>
          </Field>
        )}
      />

      {rootError && (
        <FieldError id="unit-error" errors={[{ message: rootError.message }]} />
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
        >
          انصراف
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          ذخیره
        </Button>
      </div>
    </form>
  )
}
