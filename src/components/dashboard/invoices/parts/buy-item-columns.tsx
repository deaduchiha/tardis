import type { Path } from 'react-hook-form'
import type { InvoiceFormValues } from './types'
import type { FieldArrayTableColumn } from '@/components/field-array-table'
import { useMemo } from 'react'
import { Controller, useFormContext, useWatch } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { ProductPicker } from './product-picker'

export function getBuyColumns(): FieldArrayTableColumn[] {
  return [
    {
      header: 'محصول',
      render: ({ index, namePrefix }) => (
        <BuyProductCell index={index} namePrefix={namePrefix} />
      ),
    },
    {
      header: 'تعداد',
      render: ({ index, namePrefix }) => (
        <BuyQtyCell index={index} namePrefix={namePrefix} />
      ),
    },
    {
      header: 'قیمت واحد (تومان)',
      render: ({ index, namePrefix }) => (
        <BuyPriceCell index={index} namePrefix={namePrefix} />
      ),
    },
  ]
}

function BuyProductCell({ index, namePrefix }: { index: number, namePrefix: string }) {
  const { setValue, control } = useFormContext<InvoiceFormValues>()

  const productFieldName = `${namePrefix}.${index}.productId` as Path<InvoiceFormValues>
  const hasSubFieldName = `${namePrefix}.${index}.hasSubProducts` as Path<InvoiceFormValues>
  const unitsMetaFieldName = `${namePrefix}.${index}.unitsMeta` as Path<InvoiceFormValues>
  const qtyFieldName = `${namePrefix}.${index}.qty` as Path<InvoiceFormValues>

  const hasSubProducts = Boolean(useWatch({
    control,
    name: hasSubFieldName,
  }) as boolean | null)

  const qty = useWatch({
    control,
    name: qtyFieldName,
  }) as number | null

  const unitsMeta = useWatch({
    control,
    name: unitsMetaFieldName,
  }) as { serialNumber: string | null, description: string | null }[] | undefined

  const effectiveUnits = useMemo(() => {
    if (!hasSubProducts || !qty || qty <= 0)
      return [] as { serialNumber: string | null, description: string | null }[]
    const base = unitsMeta ?? []
    const next: { serialNumber: string | null, description: string | null }[] = []
    for (let i = 0; i < qty; i++) {
      next.push(base[i] ?? { serialNumber: null, description: null })
    }
    return next
  }, [hasSubProducts, qty, unitsMeta])

  return (
    <div className="space-y-2">
      <ProductPicker
        name={productFieldName}
        errorId={`buy-${index}-productId-error`}
        onProductSelect={(product) => {
          setValue(`${namePrefix}.${index}.price` as Path<InvoiceFormValues>, product.price)
          setValue(hasSubFieldName, (product as any).hasSubProducts as any)
          setValue(unitsMetaFieldName, undefined as any)
        }}
      />

      {hasSubProducts && (
        <div className="rounded-none border border-dashed border-border bg-muted/30 px-3 py-2 text-[11px] space-y-2">
          <p className="text-[11px] text-muted-foreground">
            برای این خرید می‌توانید برای هر واحد، شماره سریال و توضیحات را وارد کنید.
            تعداد ردیف‌ها بر اساس تعداد خرید (تعداد) تعیین می‌شود.
          </p>
          {(!qty || qty <= 0) && (
            <p className="text-[11px] text-destructive">
              ابتدا تعداد خرید را مشخص کنید تا بتوانید زیرمحصول‌ها را وارد کنید.
            </p>
          )}
          {qty && qty > 0 && (
            <div className="space-y-1">
              {effectiveUnits.map((unit, i) => (
                <div
                  key={`${namePrefix}-${index}-${i}`}
                  className="flex flex-col gap-1 border border-border/60 bg-background px-2 py-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium">
                      واحد
                      {' '}
                      {i + 1}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 sm:flex-row">
                    <Input
                      placeholder="شماره سریال (اختیاری)"
                      className="text-right font-arad-en text-[11px]"
                      value={unit.serialNumber ?? ''}
                      onChange={(e) => {
                        const next = [...effectiveUnits]
                        next[i] = {
                          ...next[i],
                          serialNumber: e.target.value || null,
                        }
                        setValue(unitsMetaFieldName, next as any)
                      }}
                    />
                    <Input
                      placeholder="توضیحات (اختیاری)"
                      className="text-right text-[11px]"
                      value={unit.description ?? ''}
                      onChange={(e) => {
                        const next = [...effectiveUnits]
                        next[i] = {
                          ...next[i],
                          description: e.target.value || null,
                        }
                        setValue(unitsMetaFieldName, next as any)
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function BuyQtyCell({ index, namePrefix }: { index: number, namePrefix: string }) {
  const { control } = useFormContext<InvoiceFormValues>()
  const errorId = `buy-${index}-qty-error`
  const hasSubProducts = useWatch({
    control,
    name: `${namePrefix}.${index}.hasSubProducts` as Path<InvoiceFormValues>,
  }) as boolean | null

  return (
    <Controller
      name={`${namePrefix}.${index}.qty` as Path<InvoiceFormValues>}
      control={control}
      rules={{
        validate: (v) => {
          if (hasSubProducts) {
            if (v == null || v === '')
              return 'برای زیرمحصول‌ها، تعداد هر ردیف باید ۱ باشد'
            const qty = Number(v)
            if (qty !== 1)
              return 'برای زیرمحصول‌ها، تعداد هر ردیف باید ۱ باشد'
            return true
          }
          if (v == null || v === '')
            return 'تعداد را وارد کنید'
          const qty = Number(v)
          if (Number.isNaN(qty) || qty <= 0)
            return 'تعداد را وارد کنید'
          return true
        },
      }}
      render={({ field: f, fieldState }) => {
        if (hasSubProducts) {
          if (f.value !== 1) {
            f.onChange(1)
          }
          return (
            <div className="space-y-1">
              <Input
                type="number"
                inputMode="numeric"
                value={1}
                disabled
                className="text-right w-16 md:w-20 bg-muted/50"
              />
              <p className="text-[11px] text-muted-foreground">
                برای زیرمحصول‌ها، تعداد هر ردیف همیشه ۱ است.
              </p>
            </div>
          )
        }

        return (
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
        )
      }}
    />
  )
}

function BuyPriceCell({ index, namePrefix }: { index: number, namePrefix: string }) {
  const { control } = useFormContext<InvoiceFormValues>()
  const errorId = `buy-${index}-price-error`
  const hasSubProducts = useWatch({
    control,
    name: `${namePrefix}.${index}.hasSubProducts` as Path<InvoiceFormValues>,
  }) as boolean | null

  return (
    <Controller
      name={`${namePrefix}.${index}.price` as Path<InvoiceFormValues>}
      control={control}
      rules={{
        validate: (v) => {
          if (hasSubProducts)
            return true
          return (v != null && v !== '') ? true : 'قیمت واحد را وارد کنید'
        },
      }}
      render={({ field: f, fieldState }) => {
        const priceNum = f.value != null && f.value !== '' ? Number(f.value) : Number.NaN
        const hasPrice = !Number.isNaN(priceNum) && priceNum > 0
        if (hasSubProducts) {
          return (
            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground text-right">
                قیمت هر واحد از روی زیرمحصول‌ها تعیین می‌شود.
              </p>
              {hasPrice && (
                <p className="text-[11px] text-muted-foreground text-right" dir="ltr">
                  {priceNum.toLocaleString('fa')}
                  <span> تومان</span>
                </p>
              )}
            </div>
          )
        }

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
                <span> تومان</span>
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
