import type { ApiClientInputs, ApiClientOutputs } from '@/server/api/client'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
} from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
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

  // Load customers/products/banks for selects
  const { data: customersData } = useQuery(
    apiClient.customers.getCustomers.queryOptions({
      input: {
        page: 1,
        pageSize: 200,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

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

  const customers = customersData?.data ?? []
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
            customers={customers}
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

interface InvoiceHeaderFieldsProps {
  customers: ApiClientOutputs['customers']['getCustomers']['data']
  banks: ApiClientOutputs['banks']['getBanks']['data']
  isSubmitting: boolean
  isEdit: boolean
}

function InvoiceHeaderFields({ customers, banks, isSubmitting, isEdit }: InvoiceHeaderFieldsProps) {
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
      <div>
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
            name="customerId"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>مشتری</FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value != null ? String(field.value) : 'none'}
                    onValueChange={(v) => {
                      if (v === 'none') {
                        field.onChange(null)
                        return
                      }
                      field.onChange(Number(v) || null)
                    }}
                  >
                    <SelectTrigger className="w-full text-right">
                      <SelectValue placeholder="انتخاب مشتری" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">بدون مشتری</SelectItem>
                      {customers.map(c => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name}
                          {c.phone ? ` - ${c.phone}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="bankId"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>حساب بانکی</FieldLabel>
                <FieldContent>
                  <Select
                    value={field.value != null ? String(field.value) : ''}
                    onValueChange={(v) => {
                      field.onChange(v ? Number(v) : null)
                    }}
                  >
                    <SelectTrigger className="w-full text-right">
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
                </FieldContent>
              </Field>
            )}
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
  const { control, watch } = useFormContext<InvoiceFormValues>()
  const type = watch('type')

  const serviceArray = useFieldArray({ control, name: 'serviceItems' })
  const repairArray = useFieldArray({ control, name: 'repairItems' })
  const sellArray = useFieldArray({ control, name: 'sellItems' })
  const buyArray = useFieldArray({ control, name: 'buyItems' })

  return (
    <div className="w-full space-y-4 rounded-md border p-3">
      {type === 'service' && (
        <>
          <div className="space-y-1">
            <p className="text-xs font-semibold">آیتم‌های سرویس</p>
            <p className="text-[11px] text-muted-foreground">
              برای هر سرویس نام و مبلغ آن را وارد کنید.
            </p>
          </div>

          <div className="mb-1 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
            <span className="text-right">نام سرویس</span>
            <span className="text-right">قیمت (تومان)</span>
          </div>

          {serviceArray.fields.map((field, index) => (
            <div key={field.id} className="grid grid-cols-2 gap-2">
              <Controller
                name={`serviceItems.${index}.name`}
                control={control}
                render={({ field: f }) => (
                  <Input
                    {...f}
                    placeholder="نام سرویس"
                    className="text-right"
                  />
                )}
              />
              <Controller
                name={`serviceItems.${index}.price`}
                control={control}
                render={({ field: f }) => (
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="قیمت"
                    value={f.value ?? ''}
                    onChange={e => f.onChange(e.target.value === '' ? null : Number(e.target.value))}
                    className="text-right"
                  />
                )}
              />
            </div>
          ))}

          <div className="flex justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => serviceArray.append({ name: '', price: null })}
            >
              افزودن ردیف
            </Button>
            {serviceArray.fields.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => serviceArray.remove(serviceArray.fields.length - 1)}
              >
                حذف آخرین ردیف
              </Button>
            )}
          </div>
        </>
      )}

      {type === 'repair' && (
        <>
          <div className="space-y-1">
            <p className="text-xs font-semibold">آیتم‌های تعمیر</p>
            <p className="text-[11px] text-muted-foreground">
              نوع تعمیر، توضیح کوتاه و مبلغ را مشخص کنید.
            </p>
          </div>

          <div className="mb-1 grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
            <span className="text-right">نام تعمیر</span>
            <span className="text-right">توضیحات</span>
            <span className="text-right">قیمت (تومان)</span>
          </div>

          {repairArray.fields.map((field, index) => (
            <div key={field.id} className="grid grid-cols-3 gap-2">
              <Controller
                name={`repairItems.${index}.name`}
                control={control}
                render={({ field: f }) => (
                  <Input
                    {...f}
                    placeholder="نام تعمیر"
                    className="text-right"
                  />
                )}
              />
              <Controller
                name={`repairItems.${index}.description`}
                control={control}
                render={({ field: f }) => (
                  <Input
                    {...f}
                    placeholder="توضیحات"
                    className="text-right"
                  />
                )}
              />
              <Controller
                name={`repairItems.${index}.price`}
                control={control}
                render={({ field: f }) => (
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="قیمت"
                    value={f.value ?? ''}
                    onChange={e => f.onChange(e.target.value === '' ? null : Number(e.target.value))}
                    className="text-right"
                  />
                )}
              />
            </div>
          ))}

          <div className="flex justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => repairArray.append({ name: '', description: '', price: null })}
            >
              افزودن ردیف
            </Button>
            {repairArray.fields.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => repairArray.remove(repairArray.fields.length - 1)}
              >
                حذف آخرین ردیف
              </Button>
            )}
          </div>
        </>
      )}

      {type === 'sell' && (
        <>
          <div className="space-y-1">
            <p className="text-xs font-semibold">آیتم‌های فروش</p>
            <p className="text-[11px] text-muted-foreground">
              محصول را انتخاب کنید، تعداد و قیمت واحد را وارد کنید. تعداد نباید بیشتر از موجودی باشد.
            </p>
          </div>

          <div className="mb-1 grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
            <span className="text-right">محصول</span>
            <span className="text-right">تعداد</span>
            <span className="text-right">قیمت واحد (تومان)</span>
          </div>

          {sellArray.fields.map((field, index) => {
            const currentProduct = products.find(p => p.id === (field as any).productId)

            return (
              <div key={field.id} className="grid grid-cols-3 gap-2 items-center">
                <Controller
                  name={`sellItems.${index}.productId`}
                  control={control}
                  render={({ field: f }) => (
                    <Select
                      value={f.value != null ? String(f.value) : ''}
                      onValueChange={(v) => {
                        f.onChange(v ? Number(v) : null)
                      }}
                    >
                      <SelectTrigger className="text-right">
                        <SelectValue placeholder="انتخاب محصول" />
                      </SelectTrigger>
                      <SelectContent>
                        {products.map(prod => (
                          <SelectItem key={prod.id} value={String(prod.id)}>
                            {prod.name}
                            {' '}
                            (
                            موجودی:
                            {' '}
                            {prod.qty}
                            )
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />

                <Controller
                  name={`sellItems.${index}.qty`}
                  control={control}
                  render={({ field: f }) => (
                    <Input
                      type="number"
                      inputMode="numeric"
                      placeholder="تعداد"
                      value={f.value ?? ''}
                      onChange={(e) => {
                        f.onChange(e.target.value === '' ? null : Number(e.target.value))
                      }}
                      className="text-right"
                    />
                  )}
                />

                <div className="flex items-center gap-1">
                  <Controller
                    name={`sellItems.${index}.price`}
                    control={control}
                    render={({ field: f }) => (
                      <Input
                        type="number"
                        inputMode="numeric"
                        placeholder="قیمت واحد"
                        value={f.value ?? ''}
                        onChange={(e) => {
                          f.onChange(e.target.value === '' ? null : Number(e.target.value))
                        }}
                        className="text-right"
                      />
                    )}
                  />
                  {currentProduct && (
                    <span className="text-[11px] text-muted-foreground">
                      حداکثر:
                      {' '}
                      {currentProduct.qty}
                    </span>
                  )}
                </div>
              </div>
            )
          })}

          <div className="flex justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => sellArray.append({ productId: null, qty: 1, price: null })}
            >
              افزودن ردیف
            </Button>
            {sellArray.fields.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => sellArray.remove(sellArray.fields.length - 1)}
              >
                حذف آخرین ردیف
              </Button>
            )}
          </div>
        </>
      )}

      {type === 'buy' && (
        <>
          <div className="space-y-1">
            <p className="text-xs font-semibold">آیتم‌های خرید</p>
            <p className="text-[11px] text-muted-foreground">
              محصول خریداری‌شده، تعداد و قیمت واحد را وارد کنید تا موجودی افزایش یابد.
            </p>
          </div>

          <div className="mb-1 grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
            <span className="text-right">محصول</span>
            <span className="text-right">تعداد</span>
            <span className="text-right">قیمت واحد (تومان)</span>
          </div>

          {buyArray.fields.map((field, index) => (
            <div key={field.id} className="grid grid-cols-3 gap-2 items-center">
              <Controller
                name={`buyItems.${index}.productId`}
                control={control}
                render={({ field: f }) => (
                  <Select
                    value={f.value != null ? String(f.value) : ''}
                    onValueChange={(v) => {
                      f.onChange(v ? Number(v) : null)
                    }}
                  >
                    <SelectTrigger className="text-right">
                      <SelectValue placeholder="انتخاب محصول" />
                    </SelectTrigger>
                    <SelectContent>
                      {products.map(prod => (
                        <SelectItem key={prod.id} value={String(prod.id)}>
                          {prod.name}
                          {' '}
                          (
                          موجودی:
                          {' '}
                          {prod.qty}
                          )
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />

              <Controller
                name={`buyItems.${index}.qty`}
                control={control}
                render={({ field: f }) => (
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="تعداد"
                    value={f.value ?? ''}
                    onChange={(e) => {
                      f.onChange(e.target.value === '' ? null : Number(e.target.value))
                    }}
                    className="text-right"
                  />
                )}
              />

              <Controller
                name={`buyItems.${index}.price`}
                control={control}
                render={({ field: f }) => (
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="قیمت واحد"
                    value={f.value ?? ''}
                    onChange={(e) => {
                      f.onChange(e.target.value === '' ? null : Number(e.target.value))
                    }}
                    className="text-right"
                  />
                )}
              />
            </div>
          ))}

          <div className="flex justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => buyArray.append({ productId: null, qty: 1, price: null })}
            >
              افزودن ردیف
            </Button>
            {buyArray.fields.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => buyArray.remove(buyArray.fields.length - 1)}
              >
                حذف آخرین ردیف
              </Button>
            )}
          </div>
        </>
      )}

      <FieldError />
    </div>
  )
}

export default InvoiceForm
