import type { Path } from 'react-hook-form'
import type { InvoiceFormValues } from './types'
import type { FieldArrayTableColumn } from '@/components/field-array-table'
import { Controller, useFormContext } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export function useRepairColumns(): FieldArrayTableColumn[] {
  const { control } = useFormContext<InvoiceFormValues>()
  return [
    {
      header: 'نام تعمیر',
      render: ({ index, namePrefix }) => {
        const errorId = `repair-${index}-name-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.name` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (typeof v === 'string' && v.trim() !== '') ? true : 'نام تعمیر را وارد کنید',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1 min-w-[120px]">
                <Input
                  ref={f.ref}
                  name={f.name}
                  onBlur={f.onBlur}
                  onChange={f.onChange}
                  value={typeof f.value === 'string' ? f.value : ''}
                  placeholder="نام تعمیر"
                  className="text-right w-full"
                  aria-invalid={fieldState.invalid}
                  aria-describedby={fieldState.error ? errorId : undefined}
                />
                {fieldState.error?.message && (
                  <p id={errorId} className="text-destructive text-[11px]" role="alert">
                    {fieldState.error.message}
                  </p>
                )}
              </div>
            )}
          />
        )
      },
    },
    {
      header: 'توضیحات',
      render: ({ index, namePrefix }) => {
        const errorId = `repair-${index}-description-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.description` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (typeof v === 'string' && v.trim() !== '') ? true : 'توضیحات را وارد کنید',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1 min-w-[180px]">
                <Textarea
                  ref={f.ref}
                  name={f.name}
                  onBlur={f.onBlur}
                  onChange={e => f.onChange(e.target.value)}
                  value={typeof f.value === 'string' ? f.value : ''}
                  placeholder="شرح تعمیر یا قطعات تعویض‌شده..."
                  rows={3}
                  className="text-right w-full min-h-18 resize-y placeholder:text-muted-foreground"
                  aria-invalid={fieldState.invalid}
                  aria-describedby={fieldState.error ? errorId : undefined}
                />
                {fieldState.error?.message && (
                  <p id={errorId} className="text-destructive text-[11px]" role="alert">
                    {fieldState.error.message}
                  </p>
                )}
              </div>
            )}
          />
        )
      },
    },
    {
      header: 'قیمت (تومان)',
      render: ({ index, namePrefix }) => {
        const errorId = `repair-${index}-price-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.price` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (v != null && v !== '') ? true : 'قیمت را وارد کنید',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1 min-w-[100px]">
                <Input
                  type="number"
                  inputMode="numeric"
                  placeholder="قیمت"
                  value={f.value == null ? '' : (typeof f.value === 'number' ? f.value : Number(f.value))}
                  onChange={e => f.onChange(e.target.value === '' ? null : Number(e.target.value))}
                  className="text-right w-full"
                  aria-invalid={fieldState.invalid}
                  aria-describedby={fieldState.error ? errorId : undefined}
                />
                {fieldState.error?.message && (
                  <p id={errorId} className="text-destructive text-[11px]" role="alert">
                    {fieldState.error.message}
                  </p>
                )}
              </div>
            )}
          />
        )
      },
    },
  ]
}
