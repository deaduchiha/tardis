import type { Path } from 'react-hook-form'
import type { InvoiceFormValues } from './types'
import type { FieldArrayTableColumn } from '@/components/field-array-table'
import { useQuery } from '@tanstack/react-query'
import { Controller, useFormContext, useWatch } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { apiClient } from '@/server/api/client'
import { ProductPicker } from './product-picker'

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

function SellQtyCell({ index, namePrefix }: { index: number, namePrefix: string }) {
  const { control } = useFormContext<InvoiceFormValues>()
  const productId = useWatch({ control, name: `${namePrefix}.${index}.productId` as Path<InvoiceFormValues> }) as number | null
  const { data: productData } = useQuery({
    ...apiClient.products.getProduct.queryOptions({ input: { id: productId! } }),
    enabled: productId != null && productId > 0,
  })
  const product = productData?.product
  const initialQty = useWatch({
    control,
    name: `${namePrefix}.${index}.initialQty` as Path<InvoiceFormValues>,
  }) as number | null
  const qtyFieldName = `${namePrefix}.${index}.qty` as Path<InvoiceFormValues>
  const errorId = `sell-${index}-qty-error`
  return (
    <Controller
      name={qtyFieldName}
      control={control}
      rules={{
        validate: (value) => {
          if (!product)
            return true
          if (value == null || value === '')
            return 'تعداد را وارد کنید'
          const baseStock = product.qty ?? 0
          const reservedByThisInvoice = initialQty ?? 0
          const maxQty = baseStock + reservedByThisInvoice
          const qty = Number(value)
          if (qty <= 0)
            return 'تعداد را وارد کنید'
          if (qty > maxQty)
            return `حداکثر موجودی ${maxQty} است`
          return true
        },
      }}
      render={({ field: f, fieldState }) => {
        const baseStock = product?.qty ?? 0
        const reservedByThisInvoice = initialQty ?? 0
        const maxQty = baseStock + reservedByThisInvoice
        return (
          <div className="space-y-1">
            <Input
              type="number"
              inputMode="numeric"
              placeholder="تعداد"
              value={f.value == null ? '' : (typeof f.value === 'number' ? f.value : Number(f.value))}
              onChange={e => f.onChange(e.target.value === '' ? null : Number(e.target.value))}
              onBlur={f.onBlur}
              className="text-right w-16 md:w-20"
              aria-invalid={fieldState.invalid}
              aria-describedby={fieldState.error ? errorId : undefined}
            />
            {product && (
              <p className="text-[11px] text-muted-foreground">
                موجودی فعلی:
                {' '}
                <span dir="ltr">{baseStock.toLocaleString('fa-IR')}</span>
                {' '}
                | حداکثر قابل فروش در این فاکتور:
                {' '}
                <span dir="ltr">{maxQty.toLocaleString('fa-IR')}</span>
              </p>
            )}
            {fieldState.error?.message && (
              <p id={errorId} className="text-destructive text-[11px]" role="alert">
                {fieldState.error.message}
              </p>
            )}
          </div>
        )
      }}
    />
  )
}

function SellPriceCell({ index, namePrefix }: { index: number, namePrefix: string }) {
  const { control } = useFormContext<InvoiceFormValues>()
  const productId = useWatch({ control, name: `${namePrefix}.${index}.productId` as Path<InvoiceFormValues> }) as number | null
  const { data: productData } = useQuery({
    ...apiClient.products.getProduct.queryOptions({ input: { id: productId! } }),
    enabled: productId != null && productId > 0,
  })
  const currentProduct = productData?.product
  const errorId = `sell-${index}-price-error`
  return (
    <Controller
      name={`${namePrefix}.${index}.price` as Path<InvoiceFormValues>}
      control={control}
      rules={{
        validate: v => (v != null && v !== '') ? true : 'قیمت واحد را وارد کنید',
      }}
      render={({ field: f, fieldState }) => {
        const priceNum = f.value != null && f.value !== '' ? Number(f.value) : Number.NaN
        const hasPrice = !Number.isNaN(priceNum) && priceNum > 0
        return (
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
                  {currentProduct.qty ?? 0}
                </span>
              )}
            </div>
            {hasPrice && (
              <p className="text-[11px] text-muted-foreground text-right" dir="ltr">
                {priceNum.toLocaleString('fa')}
                <span>تومان</span>

              </p>
            )}
            {fieldState.error?.message && (
              <p id={errorId} className="text-destructive text-[11px]" role="alert">
                {fieldState.error.message}
              </p>
            )}
          </div>
        )
      }}
    />
  )
}

export function useSellColumns(): FieldArrayTableColumn[] {
  const { setValue, trigger } = useFormContext<InvoiceFormValues>()
  return [
    {
      header: 'محصول',
      render: ({ index, namePrefix }) => (
        <ProductPicker
          name={`${namePrefix}.${index}.productId` as Path<InvoiceFormValues>}
          errorId={`sell-${index}-productId-error`}
          onProductSelect={product => setValue(`${namePrefix}.${index}.price` as Path<InvoiceFormValues>, product.price)}
          onSelect={() => trigger(`${namePrefix}.${index}.qty` as Path<InvoiceFormValues>)}
        />
      ),
    },
    {
      header: 'تعداد',
      render: ({ index, namePrefix }) => (
        <SellQtyCell index={index} namePrefix={namePrefix} />
      ),
    },
    {
      header: 'قیمت واحد (تومان)',
      render: ({ index, namePrefix }) => (
        <SellPriceCell index={index} namePrefix={namePrefix} />
      ),
    },
  ]
}

export function useBuyColumns(): FieldArrayTableColumn[] {
  const { control, setValue } = useFormContext<InvoiceFormValues>()
  return [
    {
      header: 'محصول',
      render: ({ index, namePrefix }) => (
        <ProductPicker
          name={`${namePrefix}.${index}.productId` as Path<InvoiceFormValues>}
          errorId={`buy-${index}-productId-error`}
          onProductSelect={product => setValue(`${namePrefix}.${index}.price` as Path<InvoiceFormValues>, product.price)}
        />
      ),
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
                  className="text-right w-16 md:w-20"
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
            render={({ field: f, fieldState }) => {
              const priceNum = f.value != null && f.value !== '' ? Number(f.value) : Number.NaN
              const hasPrice = !Number.isNaN(priceNum) && priceNum > 0
              return (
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
                  {hasPrice && (
                    <p className="text-[11px] text-muted-foreground text-right" dir="ltr">
                      {priceNum.toLocaleString('fa')}
                      <span>تومان</span>
                    </p>
                  )}
                  {fieldState.error?.message && (
                    <p id={errorId} className="text-destructive text-[11px]" role="alert">
                      {fieldState.error.message}
                    </p>
                  )}
                </div>
              )
            }}
          />
        )
      },
    },
  ]
}
