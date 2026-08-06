import type { Path } from 'react-hook-form'
import type { InvoiceFormValues } from './types'
import type { FieldArrayTableColumn } from '@/components/field-array-table'
import { RiSearchLine } from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useFormContext, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { apiClient } from '@/server/api/client'
import { ProductPicker } from './product-picker'

interface SellSubUnit {
  id: number
  serialNumber: string | null
  description: string | null
  price: number
  boughtPrice?: number | null
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

function foldDigits(s: string) {
  return s
    .replace(/[\u06F0-\u06F9]/g, ch => String(FA_DIGITS.indexOf(ch)))
    .replace(/[\u0660-\u0669]/g, ch => String(AR_DIGITS.indexOf(ch)))
}

/** Sum selected sell sub-product bought prices into invoice costAmount. */
function syncSellCostAmountFromUnits(
  getValues: () => InvoiceFormValues,
  setValue: ReturnType<typeof useFormContext<InvoiceFormValues>>['setValue'],
) {
  const values = getValues()
  if (values.type !== 'sell')
    return

  const sellItems = values.sellItems ?? []
  const hasSubSelection = sellItems.some(i => i?.hasSubProducts && i.unitId != null)
  if (!hasSubSelection)
    return

  const total = sellItems.reduce((sum, item) => {
    if (!item?.hasSubProducts || item.unitId == null)
      return sum
    const bought = Number(item.unitBoughtPrice)
    return sum + (Number.isFinite(bought) && bought > 0 ? bought : 0)
  }, 0)

  setValue('costAmount', total, { shouldDirty: true })
}

function SellSubProductSelectDialog({
  units,
  triggerDisabled,
  hasValue,
  onPick,
}: {
  units: SellSubUnit[]
  triggerDisabled: boolean
  hasValue: boolean
  onPick: (u: SellSubUnit) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => {
    const q = foldDigits(search.trim()).toLowerCase()
    if (!q)
      return units
    return units.filter((u) => {
      const serial = foldDigits(u.serialNumber ?? '').toLowerCase()
      const desc = foldDigits(u.description ?? '').toLowerCase()
      const idStr = foldDigits(String(u.id))
      const hashId = foldDigits(`#${u.id}`).toLowerCase()
      return serial.includes(q) || desc.includes(q) || idStr.includes(q) || hashId.includes(q)
    })
  }, [units, search])

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setSearch('')
          requestAnimationFrame(() => searchRef.current?.focus())
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={triggerDisabled}
        >
          {hasValue ? 'تغییر زیرمحصول' : 'انتخاب زیرمحصول / سریال'}
        </Button>
      </DialogTrigger>
      <DialogContent dir="rtl" className="max-w-md gap-3">
        <DialogHeader>
          <DialogTitle>انتخاب زیرمحصول / سریال</DialogTitle>
        </DialogHeader>
        {!units.length
          ? (
              <p className="text-xs text-muted-foreground">
                زیرمحصول آزاد برای این محصول یافت نشد.
              </p>
            )
          : (
              <>
                <div className="relative">
                  <RiSearchLine
                    className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    ref={searchRef}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="جستجو سریال، توضیح یا شناسه…"
                    className="h-9 pe-9 text-right text-xs"
                    dir="auto"
                    aria-label="جستجوی زیرمحصول"
                  />
                </div>
                <div className="max-h-72 overflow-auto rounded-none border border-border">
                  {filtered.length === 0
                    ? (
                        <p className="px-3 py-6 text-center text-[11px] text-muted-foreground">
                          موردی با این عبارت یافت نشد
                        </p>
                      )
                    : (
                        <ul className="divide-y divide-border">
                          {filtered.map(u => (
                            <li
                              key={u.id}
                              role="button"
                              tabIndex={0}
                              className="cursor-pointer bg-background px-3 py-2 text-[11px] outline-none transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                              onClick={() => {
                                onPick(u)
                                setOpen(false)
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  onPick(u)
                                  setOpen(false)
                                }
                              }}
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="font-medium font-arad-en">
                                  {u.serialNumber ?? `#${u.id}`}
                                </span>
                                <span className="text-xs">
                                  قیمت فروش:
                                  {' '}
                                  {u.price.toLocaleString('fa-IR')}
                                  {' '}
                                  تومان
                                </span>
                              </div>
                              {(u.boughtPrice ?? 0) > 0 && (
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  بهای تمام‌شده:
                                  {' '}
                                  {(u.boughtPrice ?? 0).toLocaleString('fa-IR')}
                                  {' '}
                                  تومان
                                </p>
                              )}
                              {u.description && (
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                  {u.description}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                </div>
              </>
            )}
      </DialogContent>
    </Dialog>
  )
}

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
                {f.value && (
                  <p className="text-[11px] text-muted-foreground text-right">
                    {f.value.toLocaleString('fa')}
                    {' '}
                    <span>تومان</span>
                  </p>
                )}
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
                {f.value && (
                  <p className="text-[11px] text-muted-foreground text-right">
                    {f.value.toLocaleString('fa')}
                    {' '}
                    <span>تومان</span>
                  </p>
                )}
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
  const isCustom = Boolean(useWatch({
    control,
    name: `${namePrefix}.${index}.isCustom` as Path<InvoiceFormValues>,
  }))
  const hasSubProducts = useWatch({
    control,
    name: `${namePrefix}.${index}.hasSubProducts` as Path<InvoiceFormValues>,
  }) as boolean | null
  const { data: productData } = useQuery({
    ...apiClient.products.getProduct.queryOptions({ input: { id: productId! } }),
    enabled: !isCustom && productId != null && productId > 0,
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
          if (isCustom) {
            if (value == null || value === '')
              return 'تعداد را وارد کنید'
            if (Number(value) <= 0)
              return 'تعداد را وارد کنید'
            return true
          }
          if (hasSubProducts) {
            // For serial-based products, each row is always quantity 1
            if (value == null || value === '')
              return 'برای زیرمحصول‌ها، تعداد هر ردیف باید ۱ باشد'
            const qty = Number(value)
            if (qty !== 1)
              return 'برای زیرمحصول‌ها، تعداد هر ردیف باید ۱ باشد'
            return true
          }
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
        if (!isCustom && hasSubProducts) {
          // Force value to 1 in the form state for serial-based products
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
              onBlur={f.onBlur}
              className="text-right w-16 md:w-20"
              aria-invalid={fieldState.invalid}
              aria-describedby={fieldState.error ? errorId : undefined}
            />
            {!isCustom && product && (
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

export function getSellColumns(): FieldArrayTableColumn[] {
  return [
    {
      header: 'محصول / زیرمحصول',
      render: ({ index, namePrefix }) => (
        <SellProductCell index={index} namePrefix={namePrefix} />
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

function SellProductCell({ index, namePrefix }: { index: number, namePrefix: string }) {
  const { setValue, trigger, control, getValues } = useFormContext<InvoiceFormValues>()

  const productFieldName = `${namePrefix}.${index}.productId` as Path<InvoiceFormValues>
  const customNameFieldName = `${namePrefix}.${index}.customName` as Path<InvoiceFormValues>
  const isCustomFieldName = `${namePrefix}.${index}.isCustom` as Path<InvoiceFormValues>
  const unitFieldName = `${namePrefix}.${index}.unitId` as Path<InvoiceFormValues>
  const qtyFieldName = `${namePrefix}.${index}.qty` as Path<InvoiceFormValues>
  const hasSubFieldName = `${namePrefix}.${index}.hasSubProducts` as Path<InvoiceFormValues>
  const unitSerialSnapName = `${namePrefix}.${index}.unitSerialNumber` as Path<InvoiceFormValues>
  const unitDescSnapName = `${namePrefix}.${index}.unitDescription` as Path<InvoiceFormValues>
  const unitBoughtFieldName = `${namePrefix}.${index}.unitBoughtPrice` as Path<InvoiceFormValues>

  const isCustom = Boolean(useWatch({
    control,
    name: isCustomFieldName,
  }))
  const productId = useWatch({
    control,
    name: productFieldName,
  }) as number | null
  const requiresUnit = useWatch({
    control,
    name: hasSubFieldName,
  }) as boolean | null
  const hasSubProducts = Boolean(requiresUnit)
  const watchedUnitId = useWatch({
    control,
    name: unitFieldName,
  }) as number | null | undefined
  const snapshotSerial = useWatch({
    control,
    name: unitSerialSnapName,
  }) as string | null | undefined
  const snapshotDesc = useWatch({
    control,
    name: unitDescSnapName,
  }) as string | null | undefined

  const { data: unitsData } = useQuery({
    ...apiClient.products.getProductUnits.queryOptions({
      input: {
        productId: productId ?? 0,
        onlyAvailable: true,
        ...(watchedUnitId
          ? { includeUnitIds: [watchedUnitId] }
          : {}),
      },
    }),
    enabled: !isCustom && productId != null && productId > 0,
  })
  const units = unitsData?.items ?? []
  const selectableUnits = units

  // When editing, hydrate boughtPrice from the loaded unit list.
  useEffect(() => {
    if (isCustom || !watchedUnitId || !unitsData?.items?.length)
      return
    const selected = unitsData.items.find(u => u.id === watchedUnitId)
    if (!selected)
      return
    const bought = Number(selected.boughtPrice ?? 0)
    const current = Number(getValues(unitBoughtFieldName) ?? Number.NaN)
    if (current === bought)
      return
    setValue(unitBoughtFieldName, bought as any)
    syncSellCostAmountFromUnits(getValues, setValue)
  }, [isCustom, watchedUnitId, unitsData?.items, setValue, getValues, unitBoughtFieldName])

  const switchToCustom = () => {
    setValue(isCustomFieldName, true as any)
    setValue(productFieldName, null as any)
    setValue(unitFieldName, null as any)
    setValue(hasSubFieldName, false as any)
    setValue(unitSerialSnapName, null as any)
    setValue(unitDescSnapName, null as any)
    setValue(unitBoughtFieldName, null as any)
    setValue(qtyFieldName, 1 as any)
    syncSellCostAmountFromUnits(getValues, setValue)
  }

  const switchToCatalog = () => {
    setValue(isCustomFieldName, false as any)
    setValue(customNameFieldName, null as any)
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={isCustom ? 'secondary' : 'outline'}
          size="sm"
          className="h-7 text-[11px]"
          onClick={() => {
            if (isCustom)
              switchToCatalog()
            else
              switchToCustom()
          }}
        >
          {isCustom ? 'انتخاب از کاتالوگ' : 'محصول متفرقه'}
        </Button>
        {isCustom && (
          <span className="text-[11px] text-muted-foreground">
            بدون کسر موجودی
          </span>
        )}
      </div>

      {isCustom
        ? (
            <Controller
              name={customNameFieldName}
              control={control}
              rules={{
                validate: (v) => {
                  if (typeof v === 'string' && v.trim())
                    return true
                  return 'نام محصول متفرقه را وارد کنید'
                },
              }}
              render={({ field, fieldState }) => (
                <div className="space-y-1">
                  <Input
                    placeholder="نام محصول متفرقه"
                    value={typeof field.value === 'string' ? field.value : ''}
                    onChange={e => field.onChange(e.target.value)}
                    onBlur={field.onBlur}
                    className="text-right"
                    aria-invalid={fieldState.invalid}
                    aria-describedby={fieldState.error ? `sell-${index}-customName-error` : undefined}
                  />
                  {fieldState.error?.message && (
                    <p id={`sell-${index}-customName-error`} className="text-destructive text-[11px]" role="alert">
                      {fieldState.error.message}
                    </p>
                  )}
                </div>
              )}
            />
          )
        : (
            <>
              <ProductPicker
                name={productFieldName}
                errorId={`sell-${index}-productId-error`}
                onProductSelect={(p) => {
                  setValue(isCustomFieldName, false as any)
                  setValue(customNameFieldName, null as any)
                  setValue(`${namePrefix}.${index}.price` as Path<InvoiceFormValues>, p.price)
                  setValue(hasSubFieldName, (p as any).hasSubProducts as any)
                  // Reset unit and qty when switching product
                  setValue(unitFieldName, null as any)
                  setValue(unitSerialSnapName, null as any)
                  setValue(unitDescSnapName, null as any)
                  setValue(unitBoughtFieldName, null as any)
                  setValue(qtyFieldName, 1 as any)
                  syncSellCostAmountFromUnits(getValues, setValue)
                }}
                onSelect={() => trigger(qtyFieldName)}
              />

              {hasSubProducts && productId && (
                <Controller
                  name={unitFieldName}
                  rules={{
                    validate: (v) => {
                      if (!hasSubProducts)
                        return true
                      if (v == null || v === '')
                        return 'برای این محصول باید یک زیرمحصول / سریال انتخاب کنید'
                      return true
                    },
                  }}
                  render={({ field, fieldState }) => (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <SellSubProductSelectDialog
                          units={selectableUnits}
                          triggerDisabled={!units.length}
                          hasValue={field.value != null && field.value !== ''}
                          onPick={(u) => {
                            field.onChange(u.id)
                            setValue(qtyFieldName, 1 as any)
                            setValue(`${namePrefix}.${index}.price` as Path<InvoiceFormValues>, u.price as any)
                            setValue(unitSerialSnapName, (u.serialNumber ?? null) as any)
                            setValue(unitDescSnapName, (u.description ?? null) as any)
                            setValue(unitBoughtFieldName, (u.boughtPrice ?? 0) as any)
                            syncSellCostAmountFromUnits(getValues, setValue)
                          }}
                        />

                        <span className="text-[11px] text-muted-foreground">
                          برای محصولات سریال‌دار، هر ردیف فقط یک زیرمحصول و تعداد ۱ دارد.
                        </span>
                      </div>
                      {field.value
                        ? (() => {
                            const selected = selectableUnits.find(u => u.id === field.value)
                            const body = selected
                              ? (
                                  <>
                                    <div className="flex flex-wrap items-baseline justify-between gap-1">
                                      <span className="font-arad-en font-medium">
                                        سریال:
                                        {' '}
                                        {selected.serialNumber ?? `#${selected.id}`}
                                      </span>
                                      <span>
                                        قیمت:
                                        {' '}
                                        {selected.price.toLocaleString('fa-IR')}
                                        {' '}
                                        تومان
                                      </span>
                                    </div>
                                    {(selected.boughtPrice ?? 0) > 0 && (
                                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                                        بهای تمام‌شده:
                                        {' '}
                                        {(selected.boughtPrice ?? 0).toLocaleString('fa-IR')}
                                        {' '}
                                        تومان
                                      </p>
                                    )}
                                    {selected.description && (
                                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                                        {selected.description}
                                      </p>
                                    )}
                                  </>
                                )
                              : (snapshotSerial || snapshotDesc)
                                  ? (
                                      <>
                                        <div className="flex flex-wrap items-baseline justify-between gap-1">
                                          <span className="font-arad-en font-medium">
                                            سریال:
                                            {' '}
                                            {snapshotSerial ?? `#${field.value}`}
                                          </span>
                                        </div>
                                        {snapshotDesc?.trim() && (
                                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                                            {snapshotDesc}
                                          </p>
                                        )}
                                      </>
                                    )
                                  : null
                            return body
                              ? (
                                  <div className="rounded-none border border-dashed border-border bg-muted/40 px-2 py-1.5 text-[11px] leading-relaxed">
                                    {body}
                                  </div>
                                )
                              : null
                          })()
                        : null}
                      {fieldState.error?.message && (
                        <p className="text-destructive text-[11px]" role="alert">
                          {fieldState.error.message}
                        </p>
                      )}
                    </div>
                  )}
                />
              )}
            </>
          )}
    </div>
  )
}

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
                  // Rows are positional (qty slots), not a reorderable list
                  // eslint-disable-next-line react/no-array-index-key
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
}
