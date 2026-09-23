import type { ApiClientOutputs } from '@/server/api/client'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiClient } from '@/server/api/client'

export type IProduct = ApiClientOutputs['products']['getProducts']['data'][number]

interface ProductFormProps {
  product?: IProduct
  onSuccess?: () => void
}

interface ProductFormInput {
  id?: number
  name: string
  category: 'secondHand' | 'new' | 'accessory'
  hasSubProducts: boolean
  qty: number
  boughtPrice: number
  price: number
}

const categoryOptions: { value: ProductFormInput['category'], label: string }[] = [
  { value: 'secondHand', label: 'دسته دوم' },
  { value: 'new', label: 'نو' },
  { value: 'accessory', label: 'لوازم جانبی' },
]

function ProductForm({ product, onSuccess }: ProductFormProps) {
  const form = useForm<ProductFormInput>({
    defaultValues: {
      id: product?.id,
      name: product?.name ?? '',
      category: (product?.category as ProductFormInput['category']) ?? 'secondHand',
      hasSubProducts: !!(product as any)?.hasSubProducts,
      qty: product?.qty ?? 0,
      boughtPrice: product?.boughtPrice ?? 0,
      price: product?.price ?? 0,
    },
  })

  const mutation = useMutation(
    apiClient.products.createOrUpdateProduct.mutationOptions({
      onSuccess() {
        toast.success(`محصول با موفقیت ${product ? 'به‌روزرسانی' : 'ایجاد'} شد`)
        onSuccess?.()
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ثبت محصول')
      },
      meta: { form },
    }),
  )

  const onSubmit = form.handleSubmit((values) => {
    mutation.mutate({
      id: values.id,
      name: values.name.trim(),
      category: values.category,
      hasSubProducts: values.hasSubProducts ?? false,
      qty: Number(values.qty) || 0,
      boughtPrice: Number(values.boughtPrice) || 0,
      price: Number(values.price) || 0,
    })
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>{product ? 'ویرایش محصول' : 'افزودن محصول'}</DialogTitle>
        <DialogDescription>
          {product ? 'اطلاعات محصول را ویرایش کنید' : 'اطلاعات محصول جدید را وارد کنید'}
        </DialogDescription>
      </DialogHeader>

      <form id="product-form" onSubmit={onSubmit} className="space-y-4">
        <FieldGroup>
          <Controller
            name="name"
            control={form.control}
            rules={{ required: 'نام محصول الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="product-form-name">نام محصول</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="product-form-name"
                    aria-invalid={fieldState.invalid}
                    placeholder="نام محصول"
                    className="text-right font-arad-en"
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="category"
            control={form.control}
            rules={{ required: 'دسته محصول الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="product-form-category">دسته محصول</FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value}
                    onValueChange={v => field.onChange(v as ProductFormInput['category'])}
                  >
                    <SelectTrigger
                      id="product-form-category"
                      aria-invalid={fieldState.invalid}
                      className="text-right"
                    >
                      <SelectValue placeholder="انتخاب دسته" />
                    </SelectTrigger>
                    <SelectContent>
                      {categoryOptions.map(({ value, label }) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="hasSubProducts"
            control={form.control}
            render={({ field }) => (
              <Field>
                <FieldLabel>این محصول زیرمحصول / سریال دارد؟</FieldLabel>
                <FieldContent>
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={e => field.onChange(e.target.checked)}
                      className="h-4 w-4 rounded border-input"
                    />
                    <span className="text-xs text-muted-foreground">
                      در صورت فعال بودن، موجودی و ارزش واقعی بر اساس زیرمحصول‌ها (سریال‌ها) مدیریت می‌شود.
                    </span>
                  </label>
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="qty"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="product-form-qty">موجودی</FieldLabel>
                <FieldContent>
                  <Input
                    id="product-form-qty"
                    type="number"
                    inputMode="numeric"
                    value={field.value ?? 0}
                    onChange={e => field.onChange(Number(e.target.value) || 0)}
                    disabled={form.watch('hasSubProducts')}
                    aria-invalid={fieldState.invalid}
                    className="text-right"
                  />
                  {form.watch('hasSubProducts') && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      برای این محصول، موجودی واقعی از تعداد زیرمحصول‌های «در انبار» محاسبه می‌شود.
                    </p>
                  )}
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="boughtPrice"
            control={form.control}
            rules={{ min: { value: 0, message: 'قیمت خرید نمی‌تواند منفی باشد' } }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="product-form-bought-price">قیمت خرید (تومان)</FieldLabel>
                <FieldContent>
                  <Input
                    dir="ltr"
                    id="product-form-bought-price"
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={field.value ?? 0}
                    onChange={e => field.onChange(Number(e.target.value) || 0)}
                    disabled={form.watch('hasSubProducts')}
                    aria-invalid={fieldState.invalid}
                  />
                  {!!field.value && (
                    <span className="text-xs text-muted-foreground mt-1" dir="ltr">
                      {field.value.toLocaleString('fa')}
                      {' '}
                      تومان
                    </span>
                  )}
                  {form.watch('hasSubProducts') && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      قیمت خرید این محصول برای هر زیرمحصول جداگانه ثبت می‌شود.
                    </p>
                  )}
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="price"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="product-form-price">قیمت فروش (تومان)</FieldLabel>
                <FieldContent>
                  <Input
                    id="product-form-price"
                    type="number"
                    inputMode="numeric"
                    value={field.value ?? 0}
                    onChange={e => field.onChange(Number(e.target.value) || 0)}
                    disabled={form.watch('hasSubProducts')}
                    aria-invalid={fieldState.invalid}
                    dir="ltr"
                    placeholder="قیمت فروش"
                  />
                  {!form.watch('hasSubProducts') && !!field.value && (
                    <span className="text-xs text-muted-foreground mt-1" dir="ltr">
                      {field.value.toLocaleString('fa')}
                      {' '}
                      تومان
                    </span>
                  )}
                  {form.watch('hasSubProducts') && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      برای این محصول، قیمت هر زیرمحصول در تب «زیرمحصول‌ها / سریال‌ها» تنظیم می‌شود.
                    </p>
                  )}

                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />
        </FieldGroup>

        <Field orientation="horizontal" className="justify-end gap-2">
          <Button type="submit" form="product-form">
            ثبت محصول
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              form.reset({
                id: product?.id,
                name: product?.name ?? '',
                category: (product?.category as ProductFormInput['category']) ?? 'secondHand',
                hasSubProducts: !!product?.hasSubProducts,
                qty: product?.qty ?? 0,
                boughtPrice: product?.boughtPrice ?? 0,
                price: product?.price ?? 0,
              })}
          >
            بازنشانی
            {' '}
            {product && '(ویرایش)'}
          </Button>
        </Field>

        <FieldError errors={[form.formState.errors.root]} />
      </form>
    </>
  )
}

export default ProductForm
