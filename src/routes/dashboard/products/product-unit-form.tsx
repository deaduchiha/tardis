import type { ApiClientOutputs } from '@/server/api/client'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldContent,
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
  price: string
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
      price: unit ? String(unit.price ?? 0) : '',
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
    const priceNum = Number(values.price)
    if (Number.isNaN(priceNum) || priceNum < 0) {
      form.setError('price', { message: 'قیمت معتبر وارد کنید' })
      return
    }

    mutation.mutate({
      id: unit?.id,
      productId,
      serialNumber: values.serialNumber.trim() || null,
      price: priceNum,
      description: values.description.trim() || null,
    })
  })

  const rootError = form.formState.errors.root

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-right">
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

      <Controller
        name="price"
        control={form.control}
        rules={{
          validate: (v) => {
            const n = Number(v)
            if (v === '' || Number.isNaN(n) || n < 0)
              return 'قیمت معتبر وارد کنید'
            return true
          },
        }}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="unit-price">قیمت (تومان)</FieldLabel>
            <FieldContent>
              <Input
                {...field}
                id="unit-price"
                type="number"
                inputMode="numeric"
                dir="ltr"
                className=""
                placeholder="مثلاً 12000000"
              />
              {!!field.value && (
                <span className="text-xs text-muted-foreground mt-1 text-left" dir="ltr">
                  {Number(field.value).toLocaleString('fa')}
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
                placeholder="مثلاً رنگ، وضعیت فیزیکی، لوازم همراه ..."
              />
            </FieldContent>
          </Field>
        )}
      />

      {rootError && (
        <FieldError id="unit-error" errors={[{ message: rootError.message }]} />
      )}

      <div className="flex justify-end gap-2 pt-2">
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
