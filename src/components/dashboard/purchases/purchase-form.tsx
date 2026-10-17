import type { FieldErrors } from 'react-hook-form'
import type { ProductOption, SupplierOption } from './pickers'
import type { ApiClientOutputs } from '@/server/api/client'
import { RiAddLine, RiArrowDownSLine, RiDeleteBinLine, RiHistoryLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { MoneyInput } from '@/components/money-input'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatMoney, normalizeDigits } from '@/lib/purchases/money'
import { parseSerials, serialIssueMessage, validateSerials } from '@/lib/purchases/serials'
import { lineTotal, purchaseTotals, TOTALS_ERROR_MESSAGES } from '@/lib/purchases/totals'
import { marginPercent } from '@/lib/purchases/weighted-cost'
import { cn, formatDateForInput, parseLocalDate, toLocalDateString } from '@/lib/utils'
import { queryClient } from '@/query-client'
import { api, apiClient } from '@/server/api/client'
import { ProductPicker, SupplierPicker } from './pickers'

type Purchase = ApiClientOutputs['purchases']['get']

interface LineValues {
  product: ProductOption | null
  qty: number | null
  unitCost: number | null
  newSellPrice: number | null
  serialsText: string
}

interface PurchaseFormValues {
  supplier: SupplierOption | null
  bankId: number | null
  createdDate: string
  description: string
  discount: number | null
  paidAmount: number | null
  payFull: boolean
  lines: LineValues[]
}

const emptyLine = (): LineValues => ({ product: null, qty: 1, unitCost: null, newSellPrice: null, serialsText: '' })

function emptyValues(): PurchaseFormValues {
  return {
    supplier: null,
    bankId: null,
    createdDate: formatDateForInput(new Date()),
    description: '',
    discount: null,
    paidAmount: null,
    payFull: false,
    lines: [emptyLine()],
  }
}

type CostInfo = ApiClientOutputs['purchases']['costInfo'][number]

function toOption(info: CostInfo): ProductOption {
  return {
    id: info.productId,
    name: info.name,
    hasSubProducts: info.hasSubProducts,
    onHand: info.onHand,
    avgCost: info.avgCost,
    lastBoughtPrice: info.lastBoughtPrice,
    sellPrice: info.sellPrice,
  }
}

/** Build form values from a saved purchase (edit) or a previous one (repeat). */
function valuesFromPurchase(p: Purchase, info: CostInfo[], mode: 'edit' | 'repeat'): PurchaseFormValues {
  const infoMap = new Map(info.map(i => [i.productId, i]))
  return {
    supplier: p.supplier ? { id: p.supplier.id, name: p.supplier.name, phone: p.supplier.phone } : null,
    bankId: p.bank?.id ?? null,
    createdDate: mode === 'edit' ? formatDateForInput(p.createdDate) : formatDateForInput(new Date()),
    description: mode === 'edit' ? (p.description ?? '') : '',
    discount: mode === 'edit' && p.discount ? p.discount : null,
    paidAmount: mode === 'edit' && p.paidAmount ? p.paidAmount : null,
    payFull: mode === 'edit' && p.paidAmount > 0 && p.paidAmount === p.totalPrice,
    lines: p.lines.map((l) => {
      const i = infoMap.get(l.productId)
      return {
        product: i ? toOption(i) : { id: l.productId, name: l.productName, hasSubProducts: l.hasSubProducts, onHand: 0, avgCost: 0, lastBoughtPrice: null, sellPrice: l.currentSellPrice ?? 0 },
        qty: l.qty,
        unitCost: l.unitCost,
        newSellPrice: i?.sellPrice ?? l.currentSellPrice ?? null,
        serialsText: mode === 'edit' ? l.units.map(u => u.serialNumber).filter(Boolean).join('\n') : '',
      }
    }),
  }
}

export interface PurchaseFormProps {
  purchase?: Purchase
  /** New purchase pre-filled from an earlier one («تکرار خرید») */
  repeatFrom?: Purchase
  onSaved: (id: number, next: 'view' | 'new') => void
}

export function PurchaseForm({ purchase, repeatFrom, onSaved }: PurchaseFormProps) {
  const formId = useId()
  const isEdit = !!purchase
  const summaryRef = useRef<HTMLDivElement>(null)
  const submitIntentRef = useRef<'view' | 'new'>('view')
  const [errorList, setErrorList] = useState<{ id: string, message: string }[]>([])

  const form = useForm<PurchaseFormValues>({ defaultValues: emptyValues(), mode: 'onSubmit' })
  const { control, handleSubmit, setValue, getValues, reset, formState } = form
  const lines = useFieldArray({ control, name: 'lines' })

  const { data: banksData } = useQuery(apiClient.banks.getBanks.queryOptions({
    input: { page: 1, pageSize: 100, sort: { field: 'id', direction: 'desc' } },
  }))
  const banks = useMemo(() => banksData?.data ?? [], [banksData])

  // Edit / repeat: load cost hints for the products on the source purchase, then fill the form
  const source = purchase ?? repeatFrom
  const sourceProductIds = source?.lines.map(l => l.productId) ?? []
  const { data: sourceInfo } = useQuery({
    ...apiClient.purchases.costInfo.queryOptions({ input: { productIds: sourceProductIds } }),
    enabled: sourceProductIds.length > 0,
  })
  useEffect(() => {
    if (source && sourceInfo)
      reset(valuesFromPurchase(source, sourceInfo, purchase ? 'edit' : 'repeat'))
  }, [source, sourceInfo, purchase, reset])

  // Default bank: the only / first account
  useEffect(() => {
    if (!isEdit && getValues('bankId') == null && banks[0])
      setValue('bankId', banks[0].id)
  }, [banks, isEdit, getValues, setValue])

  const watched = useWatch({ control })
  const totals = useMemo(() => {
    const amounts = (watched.lines ?? []).map(l => ({ qty: l?.qty ?? 0, unitCost: l?.unitCost ?? 0 }))
    return purchaseTotals(amounts, watched.discount ?? 0, watched.paidAmount ?? 0)
  }, [watched.lines, watched.discount, watched.paidAmount])
  const subtotal = (watched.lines ?? []).reduce((s, l) => s + lineTotal({ qty: l?.qty ?? 0, unitCost: l?.unitCost ?? 0 }), 0)
  const total = Math.max(0, subtotal - (watched.discount ?? 0))

  // «پرداخت کامل» keeps the paid amount equal to the total
  useEffect(() => {
    if (watched.payFull && watched.paidAmount !== total)
      setValue('paidAmount', total)
  }, [watched.payFull, total, watched.paidAmount, setValue])

  const supplier = watched.supplier
  const { refetch: fetchLast, isFetching: loadingLast } = useQuery({
    ...apiClient.purchases.lastForSupplier.queryOptions({ input: { supplierId: supplier?.id ?? 0 } }),
    enabled: false,
  })

  const repeatLast = async () => {
    const { data: last } = await fetchLast()
    if (!last) {
      toast.info('خرید قبلی از این تأمین‌کننده پیدا نشد')
      return
    }
    const info = await queryClient.fetchQuery(apiClient.purchases.costInfo.queryOptions({ input: { productIds: last.lines.map(l => l.productId) } }))
    const values = valuesFromPurchase(last, info, 'repeat')
    reset({ ...values, bankId: getValues('bankId') ?? values.bankId })
    toast.success(`اقلام خرید #${last.id} کپی شد — تعداد و قیمت‌ها را بررسی کنید`)
  }

  const save = useMutation({
    mutationFn: (values: PurchaseFormValues) => api.purchases.save({
      id: purchase?.id,
      supplierId: values.supplier?.id ?? null,
      bankId: values.bankId!,
      createdDate: parseLocalDate(values.createdDate),
      description: values.description.trim() || undefined,
      discount: values.discount ?? 0,
      paidAmount: values.paidAmount ?? 0,
      lines: values.lines.map((l) => {
        const serials = l.product?.hasSubProducts ? parseSerials(l.serialsText).serials : []
        return {
          productId: l.product!.id,
          qty: l.qty ?? 0,
          unitCost: l.unitCost ?? 0,
          newSellPrice: l.newSellPrice != null && l.newSellPrice !== l.product!.sellPrice ? l.newSellPrice : null,
          ...(serials.length ? { serials } : {}),
        }
      }),
    }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: apiClient.purchases.key() })
      void queryClient.invalidateQueries({ queryKey: apiClient.products.key() })
      void queryClient.invalidateQueries({ queryKey: apiClient.banks.key() })
      void queryClient.invalidateQueries({ queryKey: apiClient.invoices.key() })
      toast.success(isEdit ? `خرید #${result.id} به‌روزرسانی شد` : `خرید #${result.id} ثبت شد؛ موجودی و قیمت‌ها به‌روز شد`)
      if (submitIntentRef.current === 'new' && !isEdit) {
        reset({ ...emptyValues(), bankId: getValues('bankId') })
        requestAnimationFrame(() => document.getElementById(`${formId}-supplier`)?.focus())
      }
      onSaved(result.id, submitIntentRef.current)
    },
    onError: (err: Error) => {
      setErrorList([{ id: `${formId}-lines`, message: err.message || 'ثبت خرید ناموفق بود' }])
      requestAnimationFrame(() => summaryRef.current?.focus())
    },
  })

  const onValid = (values: PurchaseFormValues) => {
    if (!totals.ok) {
      setErrorList([{ id: `${formId}-discount`, message: TOTALS_ERROR_MESSAGES[totals.error] }])
      requestAnimationFrame(() => summaryRef.current?.focus())
      return
    }
    setErrorList([])
    save.mutate(values)
  }

  const onInvalid = (errs: FieldErrors<PurchaseFormValues>) => {
    const list: { id: string, message: string }[] = []
    if (errs.bankId)
      list.push({ id: `${formId}-bank`, message: errs.bankId.message ?? 'حساب بانکی را انتخاب کنید' })
    errs.lines?.forEach?.((lineErr, i) => {
      if (!lineErr)
        return
      for (const key of ['product', 'qty', 'unitCost', 'serialsText'] as const) {
        const e = lineErr[key]
        if (e?.message)
          list.push({ id: `${formId}-line-${i}-${key}`, message: `ردیف ${(i + 1).toLocaleString('fa-IR')}: ${e.message}` })
      }
    })
    setErrorList(list)
    requestAnimationFrame(() => summaryRef.current?.focus())
  }

  const submit = (intent: 'view' | 'new') => {
    submitIntentRef.current = intent
    void handleSubmit(onValid, onInvalid)()
  }

  // Ctrl/⌘+Enter = save, +Shift = save and start a new purchase — anywhere on the page
  const submitRef = useRef(submit)
  submitRef.current = submit
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !document.querySelector('[role=dialog][data-state=open]')) {
        e.preventDefault()
        submitRef.current(e.shiftKey && !isEdit ? 'new' : 'view')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isEdit])

  const addLine = () => {
    lines.append(emptyLine())
    requestAnimationFrame(() => document.getElementById(`${formId}-line-${lines.fields.length}-product`)?.focus())
  }

  const totalsError = !totals.ok ? TOTALS_ERROR_MESSAGES[totals.error] : null
  const remaining = Math.max(0, total - (watched.paidAmount ?? 0))

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        submit('view')
      }}
      className="space-y-4 pb-24"
      aria-describedby={`${formId}-shortcuts`}
    >
      {errorList.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"
        >
          <p className="font-medium">لطفاً این موارد را اصلاح کنید:</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs">
            {errorList.map(err => (
              <li key={err.id + err.message}>
                <a
                  href={`#${err.id}`}
                  className="underline underline-offset-2"
                  onClick={(e) => {
                    e.preventDefault()
                    document.getElementById(err.id)?.focus()
                  }}
                >
                  {err.message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Header */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">اطلاعات خرید</CardTitle>
          {!isEdit && supplier && (
            <Button type="button" size="sm" variant="outline" onClick={repeatLast} disabled={loadingLast}>
              <RiHistoryLine className="size-4" aria-hidden="true" />
              <span className="ms-1">{loadingLast ? 'در حال بارگذاری…' : 'تکرار آخرین خرید از این تأمین‌کننده'}</span>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Controller
              control={control}
              name="supplier"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor={`${formId}-supplier`}>تأمین‌کننده</FieldLabel>
                  <SupplierPicker
                    id={`${formId}-supplier`}
                    value={field.value}
                    onChange={field.onChange}
                    onClosed={() => requestAnimationFrame(() => document.getElementById(`${formId}-line-0-product`)?.focus())}
                  />
                  <FieldDescription>اختیاری؛ برای گزارش بدهی به تأمین‌کننده‌ها مفید است.</FieldDescription>
                </Field>
              )}
            />
            <Controller
              control={control}
              name="createdDate"
              rules={{ required: 'تاریخ الزامی است' }}
              render={({ field, fieldState }) => {
                const date = field.value ? parseLocalDate(field.value) : undefined
                return (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={`${formId}-date`}>تاریخ خرید</FieldLabel>
                    <Popover modal={false}>
                      <PopoverTrigger asChild>
                        <Button id={`${formId}-date`} type="button" variant="outline" className="w-full justify-between font-normal" aria-invalid={fieldState.invalid || undefined}>
                          {date ? date.toLocaleDateString('fa-IR', { dateStyle: 'medium' }) : 'انتخاب تاریخ'}
                          <RiArrowDownSLine className="size-4 text-muted-foreground" aria-hidden="true" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-auto p-0">
                        <Calendar mode="single" captionLayout="dropdown" selected={date} onSelect={d => d && field.onChange(toLocalDateString(d))} />
                      </PopoverContent>
                    </Popover>
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </Field>
                )
              }}
            />
            <Controller
              control={control}
              name="bankId"
              rules={{ required: 'حساب پرداخت را انتخاب کنید' }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`${formId}-bank`}>پرداخت از حساب</FieldLabel>
                  <Select value={field.value ? String(field.value) : ''} onValueChange={v => field.onChange(Number(v))}>
                    <SelectTrigger id={`${formId}-bank`} className="w-full text-right" aria-invalid={fieldState.invalid || undefined}>
                      <SelectValue placeholder="انتخاب حساب" />
                    </SelectTrigger>
                    <SelectContent>
                      {banks.map(b => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          {b.name}
                          <span className="ms-2 text-[11px] text-muted-foreground">
                            (موجودی
                            {' '}
                            {formatMoney(b.balance)}
                            )
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </Field>
              )}
            />
            <Controller
              control={control}
              name="description"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor={`${formId}-desc`}>یادداشت</FieldLabel>
                  <Input id={`${formId}-desc`} {...field} placeholder="مثلاً شماره فاکتور فروشنده" />
                </Field>
              )}
            />
          </FieldGroup>
        </CardContent>
      </Card>

      {/* Lines */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle id={`${formId}-lines`} tabIndex={-1} className="text-base outline-none">اقلام خرید</CardTitle>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {lines.fields.length.toLocaleString('fa-IR')}
            {' '}
            ردیف
          </span>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="space-y-3" aria-labelledby={`${formId}-lines`}>
            {lines.fields.map((row, index) => (
              <PurchaseLine
                key={row.id}
                baseId={`${formId}-line-${index}`}
                index={index}
                control={control}
                setValue={setValue}
                canRemove={lines.fields.length > 1}
                onRemove={() => lines.remove(index)}
                isLast={index === lines.fields.length - 1}
                onAddLine={addLine}
              />
            ))}
          </ul>
          <Button type="button" variant="outline" className="w-full border-dashed" onClick={addLine}>
            <RiAddLine className="size-4" aria-hidden="true" />
            <span className="ms-1">افزودن ردیف کالا</span>
          </Button>
        </CardContent>
      </Card>

      {/* Totals & payment */}
      <Card>
        <CardContent className="grid gap-4 pt-6 md:grid-cols-[1fr_1fr_1.2fr]">
          <Controller
            control={control}
            name="discount"
            render={({ field }) => (
              <Field data-invalid={totals.ok ? undefined : totals.error === 'DISCOUNT_EXCEEDS_SUBTOTAL'}>
                <FieldLabel htmlFor={`${formId}-discount`}>تخفیف (تومان)</FieldLabel>
                <MoneyInput id={`${formId}-discount`} value={field.value} onChange={field.onChange} />
              </Field>
            )}
          />
          <Controller
            control={control}
            name="paidAmount"
            render={({ field }) => (
              <Field data-invalid={totals.ok ? undefined : totals.error === 'PAID_EXCEEDS_TOTAL'}>
                <FieldLabel htmlFor={`${formId}-paid`}>مبلغ پرداخت‌شده (تومان)</FieldLabel>
                <MoneyInput
                  id={`${formId}-paid`}
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v)
                    if (getValues('payFull') && v !== total)
                      setValue('payFull', false)
                  }}
                />
                <Controller
                  control={control}
                  name="payFull"
                  render={({ field: pf }) => (
                    <label className="mt-1 flex cursor-pointer items-center gap-2 text-xs">
                      <input type="checkbox" className="size-4 accent-primary" checked={pf.value} onChange={e => pf.onChange(e.target.checked)} />
                      پرداخت کامل
                    </label>
                  )}
                />
                <FieldDescription>باقی‌مانده به‌عنوان بدهی به تأمین‌کننده ثبت می‌شود و بعداً قابل پرداخت است.</FieldDescription>
              </Field>
            )}
          />
          <dl className="space-y-1.5 rounded-lg border bg-muted/30 p-3 text-sm" aria-live="polite" aria-atomic="true">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">جمع اقلام</dt>
              <dd className=" s">{formatMoney(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">تخفیف</dt>
              <dd className=" s">{formatMoney(watched.discount ?? 0)}</dd>
            </div>
            <div className="flex justify-between border-t pt-1.5 font-semibold">
              <dt>مبلغ نهایی</dt>
              <dd className=" s">
                {formatMoney(total)}
                {' '}
                تومان
              </dd>
            </div>
            <div className={cn('flex justify-between', remaining > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400')}>
              <dt>باقی‌مانده</dt>
              <dd className=" s">{formatMoney(remaining)}</dd>
            </div>
            {totalsError && <p role="alert" className="text-xs text-destructive">{totalsError}</p>}
          </dl>
        </CardContent>
      </Card>

      {/* Sticky action bar */}
      <div className="sticky bottom-0 z-10 -mx-2 flex flex-wrap items-center justify-between gap-2 border-t bg-background/95 px-2 py-3 backdrop-blur">
        <p id={`${formId}-shortcuts`} className="text-[11px] text-muted-foreground">
          میان‌بر:
          {' '}
          <kbd className="rounded border px-1 font-mono">Ctrl</kbd>
          +
          <kbd className="rounded border px-1 font-mono">Enter</kbd>
          {' '}
          ثبت
          {!isEdit && (
            <>
              {' · '}
              <kbd className="rounded border px-1 font-mono">Ctrl</kbd>
              +
              <kbd className="rounded border px-1 font-mono">Shift</kbd>
              +
              <kbd className="rounded border px-1 font-mono">Enter</kbd>
              {' '}
              ثبت و خرید بعدی
            </>
          )}
        </p>
        <div className="flex gap-2">
          {!isEdit && (
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => submit('new')}>
              ثبت و خرید بعدی
            </Button>
          )}
          <Button type="submit" disabled={save.isPending || formState.isSubmitting}>
            {save.isPending ? 'در حال ثبت…' : isEdit ? 'ذخیره تغییرات' : 'ثبت خرید'}
          </Button>
        </div>
      </div>
    </form>
  )
}

function PurchaseLine({ baseId, index, control, setValue, canRemove, onRemove, isLast, onAddLine }: {
  baseId: string
  index: number
  control: ReturnType<typeof useForm<PurchaseFormValues>>['control']
  setValue: ReturnType<typeof useForm<PurchaseFormValues>>['setValue']
  canRemove: boolean
  onRemove: () => void
  isLast: boolean
  onAddLine: () => void
}) {
  const line = useWatch({ control, name: `lines.${index}` })
  const product = line?.product ?? null
  const isSerial = !!product?.hasSubProducts
  const parsed = useMemo(() => parseSerials(line?.serialsText), [line?.serialsText])
  const total = lineTotal({ qty: line?.qty ?? 0, unitCost: line?.unitCost ?? 0 })
  const margin = marginPercent(line?.newSellPrice ?? product?.sellPrice, line?.unitCost)
  const lineLabel = `ردیف ${(index + 1).toLocaleString('fa-IR')}`
  // Where focus goes after picking a product (serial products → serials box)
  const focusAfterPickRef = useRef<'qty' | 'serialsText'>('qty')

  // Enter in the last numeric field of the last row adds a new row (fast keyboard entry)
  const enterAddsRow = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && isLast) {
      e.preventDefault()
      onAddLine()
    }
  }

  return (
    <li className="rounded-lg border p-3" aria-label={lineLabel}>
      <div className="grid gap-3 md:grid-cols-[minmax(220px,2fr)_90px_minmax(140px,1fr)_minmax(140px,1fr)_auto] md:items-start">
        <Controller
          control={control}
          name={`lines.${index}.product`}
          rules={{ validate: v => (v ? true : 'کالا را انتخاب کنید') }}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${baseId}-product`}>
                کالا
                <span className="sr-only">{` ${lineLabel}`}</span>
              </FieldLabel>
              <ProductPicker
                id={`${baseId}-product`}
                value={field.value}
                invalid={fieldState.invalid}
                describedBy={`${baseId}-hint`}
                onChange={(p) => {
                  field.onChange(p)
                  focusAfterPickRef.current = p.hasSubProducts ? 'serialsText' : 'qty'
                  // Prefill with the last purchase price (not the sell price)
                  const suggested = p.lastBoughtPrice ?? (p.avgCost || null)
                  setValue(`lines.${index}.unitCost`, suggested, { shouldValidate: false })
                  setValue(`lines.${index}.newSellPrice`, p.sellPrice || null)
                  if (!p.hasSubProducts)
                    setValue(`lines.${index}.serialsText`, '')
                }}
                onClosed={() => setTimeout(() => document.getElementById(`${baseId}-${focusAfterPickRef.current}`)?.focus(), 30)}
              />
              <p id={`${baseId}-hint`} className="text-[11px] text-muted-foreground">
                {product
                  ? (
                    <>
                      موجودی فعلی
                      {' '}
                      {formatMoney(product.onHand)}
                      {' · '}
                      میانگین بها
                      {' '}
                      {formatMoney(product.avgCost)}
                      {product.lastBoughtPrice != null && (
                        <>
                          {' · '}
                          آخرین خرید
                          {' '}
                          {formatMoney(product.lastBoughtPrice)}
                        </>
                      )}
                    </>
                  )
                  : 'نام کالا را جستجو کنید؛ اگر نبود همان‌جا اضافه‌اش کنید.'}
              </p>
              <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
            </Field>
          )}
        />

        <Controller
          control={control}
          name={`lines.${index}.qty`}
          rules={{ validate: v => ((v ?? 0) >= 1 ? true : 'تعداد باید حداقل ۱ باشد') }}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${baseId}-qty`}>
                تعداد
                <span className="sr-only">{` ${lineLabel}`}</span>
              </FieldLabel>
              <Input
                id={`${baseId}-qty`}
                inputMode="numeric"
                dir="ltr"
                className="text-center  s"
                value={field.value ?? ''}
                readOnly={isSerial && parsed.serials.length > 0}
                aria-describedby={isSerial && parsed.serials.length > 0 ? `${baseId}-serial-status` : undefined}
                onChange={(e) => {
                  const n = Number(normalizeDigits(e.target.value).replace(/\D/g, ''))
                  field.onChange(e.target.value.trim() === '' ? null : n)
                }}
                aria-invalid={fieldState.invalid || undefined}
              />
              <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
            </Field>
          )}
        />

        <Controller
          control={control}
          name={`lines.${index}.unitCost`}
          rules={{ validate: v => (v != null ? true : 'قیمت خرید را وارد کنید') }}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${baseId}-unitCost`}>
                قیمت خرید واحد
                <span className="sr-only">{` ${lineLabel}`}</span>
              </FieldLabel>
              <MoneyInput
                id={`${baseId}-unitCost`}
                value={field.value}
                onChange={field.onChange}
                aria-invalid={fieldState.invalid || undefined}
                onKeyDown={enterAddsRow}
              />
              <p className="text-[11px] text-muted-foreground">
                جمع ردیف:
                {' '}
                <span className=" s font-medium text-foreground">{formatMoney(total)}</span>
              </p>
              <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
            </Field>
          )}
        />

        <Controller
          control={control}
          name={`lines.${index}.newSellPrice`}
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor={`${baseId}-sell`}>
                قیمت فروش
                <span className="sr-only">{` ${lineLabel}`}</span>
              </FieldLabel>
              <MoneyInput id={`${baseId}-sell`} value={field.value} onChange={field.onChange} onKeyDown={enterAddsRow} disabled={!product} />
              <p className={cn('text-[11px]', margin != null && margin < 0 ? 'text-destructive' : 'text-muted-foreground')}>
                {margin != null
                  ? `حاشیه سود ${margin.toLocaleString('fa-IR')}٪`
                  : 'اختیاری'}
                {product && line?.newSellPrice != null && line.newSellPrice !== product.sellPrice && ' · قیمت کالا به‌روز می‌شود'}
              </p>
            </Field>
          )}
        />

        <div className="flex md:pt-6">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={!canRemove}
            onClick={onRemove}
            aria-label={`حذف ${lineLabel}`}
            title="حذف ردیف"
          >
            <RiDeleteBinLine className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {isSerial && (
        <Controller
          control={control}
          name={`lines.${index}.serialsText`}
          rules={{
            validate: (text) => {
              const p = parseSerials(text)
              if (!p.serials.length)
                return true // units without serial are allowed
              const issue = validateSerials(p, p.serials.length)[0]
              return issue ? serialIssueMessage(issue) : true
            },
          }}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="mt-3">
              <FieldLabel htmlFor={`${baseId}-serialsText`}>
                شماره سریال‌ها
                <span className="sr-only">{` ${lineLabel}`}</span>
              </FieldLabel>
              <Textarea
                id={`${baseId}-serialsText`}
                dir="ltr"
                rows={3}
                className="text-left font-mono text-xs"
                placeholder="هر سریال در یک خط — با بارکدخوان اسکن کنید یا از اکسل paste کنید"
                value={field.value}
                aria-describedby={`${baseId}-serial-status`}
                aria-invalid={fieldState.invalid || undefined}
                onChange={(e) => {
                  field.onChange(e.target.value)
                  const count = parseSerials(e.target.value).serials.length
                  if (count > 0)
                    setValue(`lines.${index}.qty`, count, { shouldValidate: true })
                }}
              />
              <p id={`${baseId}-serial-status`} className="text-[11px] text-muted-foreground" aria-live="polite">
                {parsed.serials.length
                  ? `${parsed.serials.length.toLocaleString('fa-IR')} سریال — تعداد خودکار تنظیم شد`
                  : 'بدون سریال هم می‌توانید ثبت کنید؛ واحدها بدون شماره سریال ساخته می‌شوند.'}
                {parsed.duplicates.length > 0 && <span className="text-destructive">{` · تکراری: ${parsed.duplicates.join('، ')}`}</span>}
              </p>
              <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
            </Field>
          )}
        />
      )}
    </li>
  )
}
