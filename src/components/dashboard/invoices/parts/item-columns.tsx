import type { Path } from 'react-hook-form'
import type { InvoiceFormValues } from './types'
import type { FieldArrayTableColumn } from '@/components/field-array-table'
import type { ApiClientOutputs } from '@/server/api/client'
import { Controller, useFormContext } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

type Product = ApiClientOutputs['products']['getProducts']['data'][number]

export function useServiceColumns(): FieldArrayTableColumn[] {
  const { control } = useFormContext<InvoiceFormValues>()
  return [
    {
      header: 'نام سرویس',
      render: ({ index, namePrefix }) => {
        const errorId = `service-${index}-name-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.name` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (typeof v === 'string' && v.trim() !== '') ? true : 'نام سرویس را وارد کنید',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
                <Input
                  ref={f.ref}
                  name={f.name}
                  onBlur={f.onBlur}
                  onChange={f.onChange}
                  value={typeof f.value === 'string' ? f.value : ''}
                  placeholder="نام سرویس"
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
      header: 'قیمت (تومان)',
      render: ({ index, namePrefix }) => {
        const errorId = `service-${index}-price-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.price` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (v != null && v !== '') ? true : 'قیمت را وارد کنید',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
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
              <div className="space-y-1">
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
              <div className="space-y-1">
                <Input
                  ref={f.ref}
                  name={f.name}
                  onBlur={f.onBlur}
                  onChange={f.onChange}
                  value={typeof f.value === 'string' ? f.value : ''}
                  placeholder="توضیحات"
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
              <div className="space-y-1">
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

export function useSellColumns(products: Product[]): FieldArrayTableColumn[] {
  const { control, getValues, trigger } = useFormContext<InvoiceFormValues>()
  return [
    {
      header: 'محصول',
      render: ({ index, namePrefix }) => {
        const errorId = `sell-${index}-productId-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.productId` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (v != null && v !== '') ? true : 'انتخاب محصول الزامی است',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
                <Select
                  value={f.value != null ? String(f.value) : ''}
                  onValueChange={(v) => {
                    f.onChange(v ? Number(v) : null)
                    trigger(`${namePrefix}.${index}.qty` as Path<InvoiceFormValues>)
                  }}
                >
                  <SelectTrigger
                    className="text-right w-full"
                    aria-invalid={fieldState.invalid}
                    aria-describedby={fieldState.error ? errorId : undefined}
                  >
                    <SelectValue placeholder="انتخاب محصول" />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map(prod => (
                      <SelectItem key={prod.id} value={String(prod.id)}>
                        {prod.name}
                        {' '}
                        (موجودی:
                        {prod.qty}
                        )
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
      header: 'تعداد',
      render: ({ index, namePrefix }) => {
        const qtyFieldName = `${namePrefix}.${index}.qty` as Path<InvoiceFormValues>
        const errorId = `sell-${index}-qty-error`
        return (
          <Controller
            name={qtyFieldName}
            control={control}
            rules={{
              validate: (value) => {
                const productId = getValues(`${namePrefix}.${index}.productId` as Path<InvoiceFormValues>)
                const product = products.find(p => p.id === productId)
                if (!product)
                  return true
                if (value == null || value === '')
                  return 'تعداد را وارد کنید'
                const maxQty = product.qty ?? 0
                const qty = Number(value)
                if (qty <= 0)
                  return 'تعداد را وارد کنید'
                if (qty > maxQty)
                  return `حداکثر موجودی ${maxQty} است`
                return true
              },
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
                <Input
                  type="number"
                  inputMode="numeric"
                  placeholder="تعداد"
                  value={f.value == null ? '' : (typeof f.value === 'number' ? f.value : Number(f.value))}
                  onChange={e => f.onChange(e.target.value === '' ? null : Number(e.target.value))}
                  onBlur={f.onBlur}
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
      header: 'قیمت واحد (تومان)',
      render: ({ index, namePrefix, field }) => {
        const errorId = `sell-${index}-price-error`
        const currentProduct = products.find(p => p.id === (field as { productId?: number }).productId)
        return (
          <Controller
            name={`${namePrefix}.${index}.price` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (v != null && v !== '') ? true : 'قیمت واحد را وارد کنید',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="قیمت واحد"
                    value={f.value == null ? '' : (typeof f.value === 'number' ? f.value : Number(f.value))}
                    onChange={e => f.onChange(e.target.value === '' ? null : Number(e.target.value))}
                    className="text-right w-full"
                    aria-invalid={fieldState.invalid}
                    aria-describedby={fieldState.error ? errorId : undefined}
                  />
                  {currentProduct != null && (
                    <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                      حداکثر:
                      {' '}
                      {currentProduct.qty}
                    </span>
                  )}
                </div>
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

export function useBuyColumns(products: Product[]): FieldArrayTableColumn[] {
  const { control } = useFormContext<InvoiceFormValues>()
  return [
    {
      header: 'محصول',
      render: ({ index, namePrefix }) => {
        const errorId = `buy-${index}-productId-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.productId` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (v != null && v !== '') ? true : 'انتخاب محصول الزامی است',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
                <Select
                  value={f.value != null ? String(f.value) : ''}
                  onValueChange={v => f.onChange(v ? Number(v) : null)}
                >
                  <SelectTrigger
                    className="text-right w-full"
                    aria-invalid={fieldState.invalid}
                    aria-describedby={fieldState.error ? errorId : undefined}
                  >
                    <SelectValue placeholder="انتخاب محصول" />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map(prod => (
                      <SelectItem key={prod.id} value={String(prod.id)}>
                        {prod.name}
                        {' '}
                        (موجودی:
                        {prod.qty}
                        )
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
      header: 'تعداد',
      render: ({ index, namePrefix }) => {
        const errorId = `buy-${index}-qty-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.qty` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: (v) => {
                if (v == null || v === '')
                  return 'تعداد را وارد کنید'
                const qty = Number(v)
                if (Number.isNaN(qty) || qty <= 0)
                  return 'تعداد را وارد کنید'
                return true
              },
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
                <Input
                  type="number"
                  inputMode="numeric"
                  placeholder="تعداد"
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
    {
      header: 'قیمت واحد (تومان)',
      render: ({ index, namePrefix }) => {
        const errorId = `buy-${index}-price-error`
        return (
          <Controller
            name={`${namePrefix}.${index}.price` as Path<InvoiceFormValues>}
            control={control}
            rules={{
              validate: v => (v != null && v !== '') ? true : 'قیمت واحد را وارد کنید',
            }}
            render={({ field: f, fieldState }) => (
              <div className="space-y-1">
                <Input
                  type="number"
                  inputMode="numeric"
                  placeholder="قیمت واحد"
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
