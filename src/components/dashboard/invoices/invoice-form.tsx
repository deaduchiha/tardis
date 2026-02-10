import type { Path } from 'react-hook-form'
import type { FieldArrayTableColumn } from '@/components/field-array-table'
import type { ApiClientInputs, ApiClientOutputs } from '@/server/api/client'
import { RiArrowDownSLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
} from 'react-hook-form'
import { toast } from 'sonner'
import { FieldArrayTable } from '@/components/field-array-table'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatDateForInput, parseLocalDate, toLocalDateString } from '@/lib/utils'
import { apiClient } from '@/server/api/client'

type InvoiceListItem = ApiClientOutputs['invoices']['getInvoices']['data'][number]
type InvoiceDetail = ApiClientOutputs['invoices']['getInvoice']
type CreateOrUpdateInvoiceInput = ApiClientInputs['invoices']['createOrUpdateInvoice']

interface InvoiceFormProps {
  invoice?: InvoiceListItem
  onSuccess?: () => void
}

type InvoiceType = CreateOrUpdateInvoiceInput['type']

interface ServiceItemValue {
  name: string
  price: number | null
}

interface RepairItemValue {
  name: string
  description: string
  price: number | null
}

interface TradeItemValue {
  productId: number | null
  qty: number | null
  price: number | null
}

interface InvoiceFormValues {
  type: InvoiceType
  customerId: number | null
  bankId: number | null
  createdDate: string
  discount: number | null
  paidAmount: number | null
  description: string
  serviceItems: ServiceItemValue[]
  repairItems: RepairItemValue[]
  sellItems: TradeItemValue[]
  buyItems: TradeItemValue[]
}

function mapDetailToValues(
  invoice: InvoiceListItem | undefined,
  detail: InvoiceDetail | undefined,
): InvoiceFormValues {
  const baseType = (invoice?.type as InvoiceType) ?? 'sell'

  const base: InvoiceFormValues = {
    type: baseType,
    customerId: invoice?.customerId ?? null,
    bankId: invoice?.bankId ?? null,
    createdDate: formatDateForInput(invoice?.createdDate ?? new Date()),
    discount: invoice?.discount ?? 0,
    paidAmount: invoice?.paidAmount ?? 0,
    description: invoice?.description ?? '',
    serviceItems: [],
    repairItems: [],
    sellItems: baseType === 'sell' ? [{ productId: null, qty: 1, price: null }] : [],
    buyItems: [],
  }

  if (!detail)
    return base

  const serviceItems: ServiceItemValue[] = []
  const repairItems: RepairItemValue[] = []
  const sellItems: TradeItemValue[] = []
  const buyItems: TradeItemValue[] = []

  for (const item of detail.items) {
    if (item.kind === 'service') {
      serviceItems.push({
        name: item.name ?? '',
        price: item.price ?? 0,
      })
    }
    else if (item.kind === 'repair') {
      repairItems.push({
        name: item.name ?? '',
        description: item.description ?? '',
        price: item.price ?? 0,
      })
    }
    else if (item.kind === 'sell') {
      sellItems.push({
        productId: item.productId ?? null,
        qty: item.qty ?? 1,
        price: item.price ?? 0,
      })
    }
    else if (item.kind === 'buy') {
      buyItems.push({
        productId: item.productId ?? null,
        qty: item.qty ?? 1,
        price: item.price ?? 0,
      })
    }
  }

  return {
    ...base,
    serviceItems,
    repairItems,
    sellItems: sellItems.length ? sellItems : base.sellItems,
    buyItems,
  }
}

function sanitizeNumber(value: number | null | undefined): number | undefined {
  if (value == null)
    return undefined
  const n = Number(value)
  return Number.isNaN(n) ? undefined : n
}

function InvoiceForm({ invoice, onSuccess }: InvoiceFormProps) {
  // Load invoice detail (items) when editing
  const { data: invoiceDetail } = useQuery(
    invoice
      ? apiClient.invoices.getInvoice.queryOptions({
          input: { id: invoice.id },
        })
      : {
          queryKey: ['invoices', 'detail', 'new'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  // Load products/banks for selects (customers loaded via CustomerPicker search)
  const { data: productsData } = useQuery(
    apiClient.products.getProducts.queryOptions({
      input: {
        page: 1,
        pageSize: 200,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const { data: banksData } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 100,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const products = productsData?.data ?? []
  const banksList = banksData?.data ?? []

  const form = useForm<InvoiceFormValues>({
    defaultValues: mapDetailToValues(invoice, invoiceDetail),
  })

  const { handleSubmit, reset } = form

  // Hydrate form when detail loads / changes
  useEffect(() => {
    if (!invoice && !invoiceDetail)
      return
    reset(mapDetailToValues(invoice, invoiceDetail))
  }, [invoice, invoiceDetail, reset])

  const mutation = useMutation(
    apiClient.invoices.createOrUpdateInvoice.mutationOptions({
      onSuccess() {
        toast.success(`فاکتور با موفقیت ${invoice ? 'به‌روزرسانی' : 'ایجاد'} شد`)
        onSuccess?.()
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ثبت فاکتور')
      },
      meta: { form },
    }),
  )

  const onSubmit = handleSubmit((values) => {
    if (!values.bankId) {
      toast.error('انتخاب حساب بانکی الزامی است')
      return
    }

    const payload: CreateOrUpdateInvoiceInput = {
      id: invoice?.id,
      type: values.type,
      customerId: values.customerId ?? undefined,
      bankId: values.bankId ?? undefined,
      createdDate: (() => {
        const ymd = values.createdDate || toLocalDateString(new Date())
        const d = parseLocalDate(ymd)
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0)
      })(),
      discount: sanitizeNumber(values.discount) ?? 0,
      paidAmount: sanitizeNumber(values.paidAmount) ?? 0,
      description: values.description.trim() || undefined,
    }

    if (values.type === 'service') {
      payload.serviceItems = values.serviceItems
        .filter(i => i.name.trim())
        .map(i => ({
          name: i.name.trim(),
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }
    else if (values.type === 'repair') {
      payload.repairItems = values.repairItems
        .filter(i => i.name.trim())
        .map(i => ({
          name: i.name.trim(),
          description: i.description.trim(),
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }
    else if (values.type === 'sell') {
      payload.sellItems = values.sellItems
        .filter(i => i.productId && (i.qty ?? 0) > 0)
        .map(i => ({
          productId: i.productId!,
          qty: sanitizeNumber(i.qty) ?? 1,
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }
    else if (values.type === 'buy') {
      payload.buyItems = values.buyItems
        .filter(i => i.productId && (i.qty ?? 0) > 0)
        .map(i => ({
          productId: i.productId!,
          qty: sanitizeNumber(i.qty) ?? 1,
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }

    mutation.mutate(payload)
  })

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="mt-4 flex gap-4">
        <FieldGroup className="w-full max-w-sm space-y-4">
          <InvoiceHeaderFields
            banks={banksList}
            isSubmitting={mutation.isPending}
            isEdit={!!invoice}
          />
        </FieldGroup>

        <FieldGroup className="w-full space-y-4">
          <InvoiceItemsSection products={products} />
        </FieldGroup>
      </form>
    </FormProvider>
  )
}

type Customer = ApiClientOutputs['customers']['getCustomers']['data'][number]

interface CustomerPickerProps {
  value: number | null
  onChange: (_customerId: number | null) => void
  invalid: boolean
  errorId: string | undefined
  error: { message?: string } | undefined
}

function CustomerPicker({ value, onChange, invalid, errorId, error }: CustomerPickerProps) {
  const [open, setOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300)
    return () => clearTimeout(t)
  }, [searchTerm])

  useEffect(() => {
    if (!open)
      return
    const id = requestAnimationFrame(() => searchInputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])

  const { data: selectedCustomerData } = useQuery({
    ...apiClient.customers.getCustomer.queryOptions({ input: { id: value! } }),
    enabled: value != null && value > 0,
  })

  const { data: searchData, isFetching: searchLoading } = useQuery({
    ...apiClient.customers.getCustomers.queryOptions({
      input: {
        page: 1,
        pageSize: 20,
        sort: { field: 'id', direction: 'desc' },
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      },
    }),
    enabled: open,
  })

  const searchResults = searchData?.data ?? []
  const displayName = selectedCustomerData?.customer
    ? `${selectedCustomerData.customer.name}${selectedCustomerData.customer.phone ? ` - ${selectedCustomerData.customer.phone}` : ''}`
    : null
  const triggerLabel = value == null
    ? 'انتخاب مشتری'
    : (displayName ?? 'در حال بارگذاری...')

  return (
    <Field className="col-span-2" data-invalid={invalid}>
      <FieldLabel>مشتری</FieldLabel>
      <FieldContent>
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next)
            if (!next)
              return
            setSearchTerm('')
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              aria-invalid={invalid}
              aria-describedby={errorId}
              className="w-full justify-between text-right font-normal"
            >
              <span className="truncate">
                {triggerLabel}
              </span>
              <RiArrowDownSLine className="size-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
            <div className="border-b p-2">
              <Input
                ref={searchInputRef}
                type="search"
                placeholder="جستجو با نام یا تلفن..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="h-8 text-right"
                autoComplete="off"
              />
            </div>
            <div className="max-h-64 overflow-auto p-1">
              <button
                type="button"
                className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                onClick={() => {
                  onChange(null)
                  setOpen(false)
                }}
              >
                بدون مشتری
              </button>
              {searchLoading && searchResults.length === 0 && (
                <p className="py-2 text-center text-muted-foreground text-[11px]">در حال بارگذاری...</p>
              )}
              {!searchLoading && searchResults.length === 0 && debouncedSearch && (
                <p className="py-2 text-center text-muted-foreground text-[11px]">نتیجه‌ای یافت نشد</p>
              )}
              {searchResults.map((c: Customer) => (
                <button
                  key={c.id}
                  type="button"
                  className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                  onClick={() => {
                    onChange(c.id)
                    setOpen(false)
                  }}
                >
                  {c.name}
                  {c.phone ? ` - ${c.phone}` : ''}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <FieldError errors={error ? [error] : undefined} id={errorId} />
      </FieldContent>
    </Field>
  )
}

interface InvoiceHeaderFieldsProps {
  banks: ApiClientOutputs['banks']['getBanks']['data']
  isSubmitting: boolean
  isEdit: boolean
}

function InvoiceHeaderFields({ banks, isSubmitting, isEdit }: InvoiceHeaderFieldsProps) {
  const { control } = useFormContext<InvoiceFormValues>()

  const values = useWatch({ control }) as InvoiceFormValues

  const {
    serviceItems = [],
    repairItems = [],
    sellItems = [],
    buyItems = [],
    discount,
    paidAmount,
  } = values

  const itemsTotal = useMemo(() => {
    const sTotal = serviceItems.reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0),
      0,
    )
    const rTotal = repairItems.reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0),
      0,
    )
    const seTotal = sellItems.reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0) * (sanitizeNumber(i.qty) ?? 0),
      0,
    )
    const bTotal = buyItems.reduce(
      (sum, i) => sum + (sanitizeNumber(i.price) ?? 0) * (sanitizeNumber(i.qty) ?? 0),
      0,
    )
    return sTotal + rTotal + seTotal + bTotal
  }, [serviceItems, repairItems, sellItems, buyItems])

  const discountValue = sanitizeNumber(discount) ?? 0
  const invoiceTotal = Math.max(0, itemsTotal - discountValue)
  const paidValue = sanitizeNumber(paidAmount) ?? 0
  const remaining = Math.max(0, invoiceTotal - paidValue)

  return (
    <>
      <div className="border p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Controller
            name="type"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>نوع فاکتور</FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value}
                    onValueChange={v => field.onChange(v as InvoiceType)}
                  >
                    <SelectTrigger className="w-full text-right">
                      <SelectValue placeholder="انتخاب نوع فاکتور" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sell">فروش</SelectItem>
                      <SelectItem value="service">سرویس</SelectItem>
                      <SelectItem value="repair">تعمیر</SelectItem>
                      <SelectItem value="buy">خرید</SelectItem>
                    </SelectContent>
                  </Select>
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="bankId"
            control={control}
            rules={{ required: 'انتخاب حساب بانکی الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>حساب بانکی</FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value != null ? String(field.value) : ''}
                    onValueChange={(v) => {
                      field.onChange(v ? Number(v) : null)
                    }}
                  >
                    <SelectTrigger
                      className="w-full text-right"
                      aria-invalid={fieldState.invalid}
                      aria-describedby={fieldState.error ? 'bankId-error' : undefined}
                    >
                      <SelectValue placeholder="انتخاب حساب بانکی" />
                    </SelectTrigger>
                    <SelectContent>
                      {banks.map(b => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          {b.name}
                          {' '}
                          (
                          {new Intl.NumberFormat('fa-IR').format(b.balance)}
                          )
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} id="bankId-error" />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="customerId"
            control={control}
            rules={{ required: 'انتخاب مشتری الزامی است' }}
            render={({ field, fieldState }) => (
              <CustomerPicker
                value={field.value}
                onChange={field.onChange}
                invalid={fieldState.invalid}
                errorId={fieldState.error ? 'customerId-error' : undefined}
                error={fieldState.error}
              />
            )}
          />

          <Controller
            name="createdDate"
            control={control}
            render={({ field, fieldState }) => {
              const selectedDate = field.value ? parseLocalDate(field.value) : undefined
              return (
                <Field className="w-full" data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="invoice-form-createdDate">تاریخ ایجاد</FieldLabel>
                  <Popover modal={false}>
                    <PopoverTrigger asChild type="button">
                      <Button
                        type="button"
                        variant="outline"
                        id="invoice-form-createdDate"
                        className="w-full justify-between font-normal"
                        aria-invalid={fieldState.invalid}
                      >
                        {selectedDate
                          ? selectedDate.toLocaleDateString('fa-IR')
                          : 'تاریخ ایجاد را انتخاب کنید'}
                        <RiArrowDownSLine className="size-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-auto overflow-hidden p-0">
                      <Calendar
                        mode="single"
                        captionLayout="dropdown"
                        selected={selectedDate}
                        onSelect={(date) => {
                          if (!date)
                            return
                          field.onChange(toLocalDateString(date))
                          document.getElementById('invoice-form-createdDate')?.click()
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )
            }}
          />
        </div>

        <Field className="mt-2">
          <FieldLabel>توضیحات</FieldLabel>
          <FieldContent>
            <Controller
              name="description"
              control={control}
              render={({ field }) => (
                <Textarea
                  {...field}
                  placeholder="توضیحات کلی فاکتور (اختیاری)"
                  className="text-right"
                  rows={3}
                />
              )}
            />
          </FieldContent>
        </Field>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <Controller
            name="discount"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>تخفیف</FieldLabel>
                <FieldContent>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={field.value ?? ''}
                    onChange={e => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                    className="text-right"
                  />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="paidAmount"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>مبلغ پرداخت‌شده</FieldLabel>
                <FieldContent>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={field.value ?? ''}
                    onChange={e => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                    className="text-right"
                  />
                </FieldContent>
              </Field>
            )}
          />
        </div>

        <Field className="mt-4 border p-2">
          <FieldLabel>خلاصه مبالغ فاکتور</FieldLabel>
          <FieldContent>
            <div className="flex flex-wrap gap-4 text-[11px] md:text-xs">
              <span>
                جمع آیتم‌ها:
                {' '}
                <strong>{new Intl.NumberFormat('fa-IR').format(itemsTotal)}</strong>
                {' '}
                تومان
              </span>
              <span>
                مبلغ نهایی (بعد از تخفیف):
                {' '}
                <strong>{new Intl.NumberFormat('fa-IR').format(invoiceTotal)}</strong>
                {' '}
                تومان
              </span>
              <span>
                مانده پرداخت:
                {' '}
                <strong>{new Intl.NumberFormat('fa-IR').format(remaining)}</strong>
                {' '}
                تومان
              </span>
            </div>
          </FieldContent>
        </Field>
      </div>

      <Field orientation="horizontal" className="mt-4 gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {isEdit ? 'ثبت تغییرات' : 'ثبت فاکتور'}
        </Button>
      </Field>
    </>
  )
}

interface InvoiceItemsSectionProps {
  products: ApiClientOutputs['products']['getProducts']['data']
}

function InvoiceItemsSection({ products }: InvoiceItemsSectionProps) {
  const { control, watch, getValues, trigger, formState: { errors } } = useFormContext<InvoiceFormValues>()
  const type = watch('type')

  const serviceArray = useFieldArray({ control, name: 'serviceItems' })
  const repairArray = useFieldArray({ control, name: 'repairItems' })
  const sellArray = useFieldArray({ control, name: 'sellItems' })
  const buyArray = useFieldArray({ control, name: 'buyItems' })

  const serviceColumns: FieldArrayTableColumn[] = [
    {
      header: 'نام سرویس',
      render: ({ index, namePrefix }) => {
        const fieldKey = 'name'
        const errorId = `service-${index}-${fieldKey}-error`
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
        const fieldKey = 'price'
        const errorId = `service-${index}-${fieldKey}-error`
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

  const repairColumns: FieldArrayTableColumn[] = [
    {
      header: 'نام تعمیر',
      render: ({ index, namePrefix }) => {
        const fieldKey = 'name'
        const errorId = `repair-${index}-${fieldKey}-error`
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
        const fieldKey = 'description'
        const errorId = `repair-${index}-${fieldKey}-error`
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
        const fieldKey = 'price'
        const errorId = `repair-${index}-${fieldKey}-error`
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

  const sellColumns: FieldArrayTableColumn[] = [
    {
      header: 'محصول',
      render: ({ index, namePrefix }) => {
        const fieldKey = 'productId'
        const errorId = `sell-${index}-${fieldKey}-error`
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
        const fieldKey = 'price'
        const errorId = `sell-${index}-${fieldKey}-error`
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

  const buyColumns: FieldArrayTableColumn[] = [
    {
      header: 'محصول',
      render: ({ index, namePrefix }) => {
        const fieldKey = 'productId'
        const errorId = `buy-${index}-${fieldKey}-error`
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
        const fieldKey = 'qty'
        const errorId = `buy-${index}-${fieldKey}-error`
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
        const fieldKey = 'price'
        const errorId = `buy-${index}-${fieldKey}-error`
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

  return (
    <div className="w-full space-y-4 border p-3">
      {type === 'service' && (
        <FieldArrayTable
          title="آیتم‌های سرویس"
          description="برای هر سرویس نام و مبلغ آن را وارد کنید."
          namePrefix="serviceItems"
          columns={serviceColumns}
          fields={serviceArray.fields}
          onAppend={() => serviceArray.append({ name: '', price: null })}
          onRemoveLast={() => serviceArray.remove(serviceArray.fields.length - 1)}
          getRowInvalid={i => !!errors.serviceItems?.[i] && Object.keys(errors.serviceItems[i]).length > 0}
        />
      )}

      {type === 'repair' && (
        <FieldArrayTable
          title="آیتم‌های تعمیر"
          description="نوع تعمیر، توضیح کوتاه و مبلغ را مشخص کنید."
          namePrefix="repairItems"
          columns={repairColumns}
          fields={repairArray.fields}
          onAppend={() => repairArray.append({ name: '', description: '', price: null })}
          onRemoveLast={() => repairArray.remove(repairArray.fields.length - 1)}
          getRowInvalid={i => !!errors.repairItems?.[i] && Object.keys(errors.repairItems[i]).length > 0}
        />
      )}

      {type === 'sell' && (
        <FieldArrayTable
          title="آیتم‌های فروش"
          description="محصول را انتخاب کنید، تعداد و قیمت واحد را وارد کنید. تعداد نباید بیشتر از موجودی باشد."
          namePrefix="sellItems"
          columns={sellColumns}
          fields={sellArray.fields}
          onAppend={() => sellArray.append({ productId: null, qty: 1, price: null })}
          onRemoveLast={() => sellArray.remove(sellArray.fields.length - 1)}
          getRowInvalid={i => !!errors.sellItems?.[i] && Object.keys(errors.sellItems[i]).length > 0}
        />
      )}

      {type === 'buy' && (
        <FieldArrayTable
          title="آیتم‌های خرید"
          description="محصول خریداری‌شده، تعداد و قیمت واحد را وارد کنید تا موجودی افزایش یابد."
          namePrefix="buyItems"
          columns={buyColumns}
          fields={buyArray.fields}
          onAppend={() => buyArray.append({ productId: null, qty: 1, price: null })}
          onRemoveLast={() => buyArray.remove(buyArray.fields.length - 1)}
          getRowInvalid={i => !!errors.buyItems?.[i] && Object.keys(errors.buyItems[i]).length > 0}
        />
      )}

      <FieldError />
    </div>
  )
}

export default InvoiceForm
