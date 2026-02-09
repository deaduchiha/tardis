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
import { allowedCurrencies } from '@/constants/currencies'
import { apiClient } from '@/server/api/client'

export type ICurrency = ApiClientOutputs['currencies']['getCurrencies']['data'][number]

interface CurrencyFormProps {
  currency?: ICurrency
  onSuccess?: () => void
}

interface CurrencyFormInput {
  id?: number
  currencyId: keyof typeof allowedCurrencies
  price: number
}

function CurrencyForm({ currency, onSuccess }: CurrencyFormProps) {
  // Map existing currency back to currencyId by matching name/symbol
  const getCurrencyIdFromCurrency = (curr?: ICurrency): keyof typeof allowedCurrencies | undefined => {
    if (!curr)
      return undefined
    const entry = Object.entries(allowedCurrencies).find(
      ([, meta]) => meta.name === curr.name && meta.symbol === curr.symbol,
    )
    return entry?.[0] as keyof typeof allowedCurrencies | undefined
  }

  const form = useForm<CurrencyFormInput>({
    defaultValues: {
      id: currency?.id,
      currencyId: getCurrencyIdFromCurrency(currency),
      price: currency?.price ?? 0,
    },
  })

  const mutation = useMutation(apiClient.currencies.createOrUpdateCurrency.mutationOptions({
    onSuccess() {
      toast.success(`ارز با موفقیت ${currency ? 'به‌روزرسانی' : 'ایجاد'} شد`)
      ;(document.querySelector('button[data-slot="dialog-close"]') as HTMLButtonElement)?.click()
      onSuccess?.()
    },
    meta: {
      form,
    },
  }))

  const onSubmit = form.handleSubmit((values) => {
    mutation.mutate({
      id: values.id,
      currencyId: values.currencyId,
      price: values.price,
      // isMainCurrency is controlled only on the backend / seed data
    })
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>{currency ? 'ویرایش ارز' : 'افزودن ارز'}</DialogTitle>
        <DialogDescription>
          {currency ? 'اطلاعات ارز را ویرایش کنید' : 'اطلاعات ارز جدید را وارد کنید'}
        </DialogDescription>
      </DialogHeader>

      <form id="currency-form" onSubmit={onSubmit} className="space-y-4">
        <FieldGroup>
          <Controller
            name="currencyId"
            control={form.control}
            rules={{ required: 'انتخاب ارز الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="currency-form-currencyId">
                  ارز
                </FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger
                      id="currency-form-currencyId"
                      aria-invalid={fieldState.invalid}
                      className="text-right"
                    >
                      <SelectValue placeholder="انتخاب ارز" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(allowedCurrencies).map(([id, meta]) => (
                        <SelectItem key={id} value={id}>
                          {meta.name}
                          {' '}
                          (
                          {meta.symbol}
                          )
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
            name="price"
            control={form.control}
            rules={{
              required: 'قیمت الزامی است',
              validate: value =>
                (value == null || Number.isNaN(Number(value))) ? 'قیمت نامعتبر است' : true,
            }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="currency-form-price">
                  قیمت
                </FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="currency-form-price"
                    type="number"
                    inputMode="decimal"
                    aria-invalid={fieldState.invalid}
                    placeholder="قیمت نسبت به ارز پایه"
                    className="text-right"
                    onChange={(e) => {
                      const value = e.target.value
                      field.onChange(value === '' ? undefined : Number(value))
                    }}
                    value={field.value ?? ''}
                  />

                  {field.value && (
                    <span className="text-xs text-muted-foreground">
                      {field.value.toLocaleString('fa')}
                      {' '}
                      تومان
                    </span>
                  )}

                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

        </FieldGroup>

        <Field orientation="horizontal" className="justify-end gap-2">
          <Button type="submit" form="currency-form">
            ثبت ارز
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => form.reset({
              id: currency?.id,
              currencyId: getCurrencyIdFromCurrency(currency),
              price: currency?.price ?? 0,
            })}
          >
            بازنشانی
            {' '}
            {currency && '(ویرایش)'}
          </Button>
        </Field>

        <FieldError errors={[form.formState.errors.root]} />
      </form>
    </>
  )
}

export default CurrencyForm
