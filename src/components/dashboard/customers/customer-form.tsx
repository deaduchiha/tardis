import type { ApiClientOutputs } from '@/server/api/client'
import { RiArrowDownSLine } from '@remixicon/react'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDateForInput, parseLocalDate, toLocalDateString } from '@/lib/utils'
import { apiClient } from '@/server/api/client'

export type ICustomer = ApiClientOutputs['customers']['getCustomers']['data'][number]

interface CustomerFormProps {
  customer?: ICustomer
  onSuccess?: () => void
}

interface CustomerFormInput {
  id?: number
  firstName: string
  lastName: string
  gender: 'male' | 'female' | null
  phone: string
  birthDate: string
  address: string
  isPartner: boolean
  isSupplier: boolean
}

const genderOptions = [
  { value: 'male', label: 'مرد' },
  { value: 'female', label: 'زن' },
] as const

function CustomerForm({ customer, onSuccess }: CustomerFormProps) {
  const form = useForm<CustomerFormInput>({
    defaultValues: {
      id: customer?.id,
      firstName: customer?.firstName ?? '',
      lastName: customer?.lastName ?? '',
      gender: (customer?.gender === 'male' || customer?.gender === 'female' ? customer.gender : null) ?? null,
      phone: customer?.phone ?? '',
      birthDate: formatDateForInput(customer?.birthDate),
      address: customer?.address ?? '',
      isPartner: customer?.isPartner ?? false,
      isSupplier: customer?.isSupplier ?? false,
    },
  })

  const mutation = useMutation(
    apiClient.customers.createOrUpdateCustomer.mutationOptions({
      onSuccess() {
        toast.success(`مشتری با موفقیت ${customer ? 'به‌روزرسانی' : 'ایجاد'} شد`)
        onSuccess?.()
      },
      onError(error: { message?: string }) {
        if (error.message?.includes('شماره تماس')) {
          form.setError('phone', {
            type: 'server',
            message: error.message,
          })
        }
        toast.error(error.message ?? 'خطا در ثبت مشتری')
      },
      meta: { form },
    }),
  )

  const onSubmit = form.handleSubmit((values) => {
    mutation.mutate({
      id: values.id,
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      gender: values.gender || undefined,
      phone: values.phone.trim() || undefined,
      birthDate: values.birthDate ? new Date(parseLocalDate(values.birthDate).getFullYear(), parseLocalDate(values.birthDate).getMonth(), parseLocalDate(values.birthDate).getDate(), 12, 0, 0) : undefined,
      address: values.address.trim() || undefined,
      isPartner: values.isPartner,
      isSupplier: values.isSupplier,
    })
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>{customer ? 'ویرایش مشتری' : 'افزودن مشتری'}</DialogTitle>
        <DialogDescription>
          {customer ? 'اطلاعات مشتری را ویرایش کنید' : 'اطلاعات مشتری جدید را وارد کنید'}
        </DialogDescription>
      </DialogHeader>

      <form id="customer-form" onSubmit={onSubmit} className="space-y-4">
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              name="firstName"
              control={form.control}
              rules={{ required: 'نام الزامی است' }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="customer-form-first-name">نام</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="customer-form-first-name"
                      aria-invalid={fieldState.invalid}
                      placeholder="نام"
                      className="text-right"
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />

            <Controller
              name="lastName"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="customer-form-last-name">نام خانوادگی</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="customer-form-last-name"
                      aria-invalid={fieldState.invalid}
                      placeholder="نام خانوادگی"
                      className="text-right"
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />
          </div>

          <div className="flex gap-4">
            <Controller
              name="gender"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field className="w-fit" data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="customer-form-gender">جنسیت</FieldLabel>
                  <FieldContent>
                    <Select
                      value={field.value ?? ''}
                      onValueChange={v => field.onChange(v === '' ? null : (v as 'male' | 'female'))}
                    >
                      <SelectTrigger
                        id="customer-form-gender"
                        aria-invalid={fieldState.invalid}
                        className="text-right"
                      >
                        <SelectValue placeholder="انتخاب جنسیت" />
                      </SelectTrigger>
                      <SelectContent>
                        {genderOptions.map(({ value, label }) => (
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
              name="birthDate"
              control={form.control}
              render={({ field, fieldState }) => {
                const selectedDate = field.value ? parseLocalDate(field.value) : undefined

                return (
                  <Field className="w-full" data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="customer-form-birthDate">
                      تاریخ تولد
                    </FieldLabel>
                    <Popover
                      modal={false}

                    >
                      <PopoverTrigger asChild type="button">
                        <Button

                          type="button"
                          variant="outline"
                          id="customer-form-birthDate"
                          className="w-full justify-between font-normal"
                          aria-invalid={fieldState.invalid}
                        >
                          {selectedDate
                            ? selectedDate.toLocaleDateString('fa-IR')
                            : 'تاریخ تولد را انتخاب کنید'}
                          <RiArrowDownSLine className="size-4 text-muted-foreground" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="start"
                        className="w-auto overflow-visible p-0"
                      >
                        <Calendar
                          mode="single"
                          captionLayout="dropdown"
                          selected={selectedDate}
                          onSelect={(date) => {
                            if (!date)
                              return
                            field.onChange(toLocalDateString(date))
                            document.getElementById('customer-form-birthDate')?.click()
                          }}
                        />
                      </PopoverContent>
                    </Popover>

                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )
              }}
            />
          </div>

          <Controller
            name="isPartner"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field className="w-fit" data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="customer-form-isPartner">نوع مشتری</FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value ? 'partner' : 'normal'}
                    onValueChange={(v) => {
                      field.onChange(v === 'partner')
                    }}
                  >
                    <SelectTrigger
                      id="customer-form-isPartner"
                      aria-invalid={fieldState.invalid}
                      className="text-right"
                    >
                      <SelectValue placeholder="نوع مشتری" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal">
                        مشتری عادی
                      </SelectItem>
                      <SelectItem value="partner">
                        مشتری همکار
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="isSupplier"
            control={form.control}
            render={({ field }) => (
              <label className="flex w-fit cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-primary"
                  checked={field.value}
                  onChange={e => field.onChange(e.target.checked)}
                />
                <span>
                  تأمین‌کننده
                  <span className="block text-xs text-muted-foreground">از این شخص کالا می‌خرید (در فرم خرید نمایش داده می‌شود)</span>
                </span>
              </label>
            )}
          />

          <Controller
            name="phone"
            control={form.control}
            rules={{ required: 'شماره تماس الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="customer-form-phone">شماره تماس</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="customer-form-phone"
                    type="tel"
                    aria-invalid={fieldState.invalid}
                    placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                    className="text-right"
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="address"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="customer-form-address">آدرس</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="customer-form-address"
                    aria-invalid={fieldState.invalid}
                    placeholder="آدرس"
                    className="text-right"
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />
        </FieldGroup>

        <Field orientation="horizontal" className="justify-end gap-2">
          <Button type="submit" form="customer-form">
            ثبت مشتری
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              form.reset({
                id: customer?.id,
                firstName: customer?.firstName ?? '',
                lastName: customer?.lastName ?? '',
                gender: (customer?.gender === 'male' || customer?.gender === 'female' ? customer.gender : null) ?? null,
                phone: customer?.phone ?? '',
                birthDate: formatDateForInput(customer?.birthDate),
                address: customer?.address ?? '',
                isPartner: customer?.isPartner ?? false,
                isSupplier: customer?.isSupplier ?? false,
              })}
          >
            بازنشانی
            {' '}
            {customer && '(ویرایش)'}
          </Button>
        </Field>

        <FieldError errors={[form.formState.errors.root]} />
      </form>
    </>
  )
}

export default CustomerForm
