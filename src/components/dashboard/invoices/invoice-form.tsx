import type { ApiClientInputs, ApiClientOutputs } from '@/server/api/client'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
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

interface ServiceItem {
  id: number
  name: string
  price: number
}

interface RepairItem {
  id: number
  name: string
  description: string
  price: number
}

interface TradeItem {
  id: number
  productId: number
  qty: number
  price: number
}

function InvoiceForm({ invoice, onSuccess }: InvoiceFormProps) {
  const [type, setType] = useState<InvoiceType>(invoice?.type as InvoiceType ?? 'sell')
  const [customerId, setCustomerId] = useState<number | undefined>(invoice?.customerId ?? undefined)
  const [bankId, setBankId] = useState<number | undefined>(invoice?.bankId ?? undefined)
  const [discount, setDiscount] = useState<number>(invoice?.discount ?? 0)
  const [paidAmount, setPaidAmount] = useState<number>(invoice?.paidAmount ?? 0)
  const [description, setDescription] = useState<string>(invoice?.description ?? '')

  const [serviceItems, setServiceItems] = useState<ServiceItem[]>([])
  const [repairItems, setRepairItems] = useState<RepairItem[]>([])
  const [sellItems, setSellItems] = useState<TradeItem[]>([])
  const [buyItems, setBuyItems] = useState<TradeItem[]>([])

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

  // Hydrate item arrays on first load for edit mode
  useEffect(() => {
    if (!invoiceDetail?.items)
      return

    const detail: InvoiceDetail = invoiceDetail

    const sItems: ServiceItem[] = []
    const rItems: RepairItem[] = []
    const seItems: TradeItem[] = []
    const bItems: TradeItem[] = []

    for (const item of detail.items) {
      const baseId = item.id ?? Date.now()
      if (item.kind === 'service') {
        sItems.push({
          id: baseId,
          name: item.name ?? '',
          price: item.price ?? 0,
        })
      }
      else if (item.kind === 'repair') {
        rItems.push({
          id: baseId,
          name: item.name ?? '',
          description: item.description ?? '',
          price: item.price ?? 0,
        })
      }
      else if (item.kind === 'sell') {
        if (!item.productId)
          continue
        seItems.push({
          id: baseId,
          productId: item.productId,
          qty: item.qty ?? 1,
          price: item.price ?? 0,
        })
      }
      else if (item.kind === 'buy') {
        if (!item.productId)
          continue
        bItems.push({
          id: baseId,
          productId: item.productId,
          qty: item.qty ?? 1,
          price: item.price ?? 0,
        })
      }
    }

    if (!serviceItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setServiceItems(sItems.length ? sItems : [{ id: Date.now(), name: '', price: 0 }])
    }
    if (!repairItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setRepairItems(rItems.length ? rItems : [{ id: Date.now(), name: '', description: '', price: 0 }])
    }
    if (!sellItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setSellItems(seItems.length ? seItems : [{ id: Date.now(), productId: 0, qty: 1, price: 0 }])
    }
    if (!buyItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setBuyItems(bItems.length ? bItems : [{ id: Date.now(), productId: 0, qty: 1, price: 0 }])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceDetail])

  // Ensure at least one row for the active type in create mode
  useEffect(() => {
    if (type === 'service' && !serviceItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setServiceItems([{ id: Date.now(), name: '', price: 0 }])
    }
    if (type === 'repair' && !repairItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setRepairItems([{ id: Date.now(), name: '', description: '', price: 0 }])
    }
    if (type === 'sell' && !sellItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setSellItems([{ id: Date.now(), productId: 0, qty: 1, price: 0 }])
    }
    if (type === 'buy' && !buyItems.length) {
      // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
      setBuyItems([{ id: Date.now(), productId: 0, qty: 1, price: 0 }])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type])

  const customers = customersData?.data ?? []
  const products = productsData?.data ?? []
  const banksList = banksData?.data ?? []

  const itemsTotal = useMemo(() => {
    const sTotal = serviceItems.reduce((sum, i) => sum + (i.price || 0), 0)
    const rTotal = repairItems.reduce((sum, i) => sum + (i.price || 0), 0)
    const seTotal = sellItems.reduce((sum, i) => sum + (i.price || 0) * (i.qty || 0), 0)
    const bTotal = buyItems.reduce((sum, i) => sum + (i.price || 0) * (i.qty || 0), 0)
    return sTotal + rTotal + seTotal + bTotal
  }, [serviceItems, repairItems, sellItems, buyItems])

  const invoiceTotal = useMemo(() => {
    const d = discount || 0
    return Math.max(0, itemsTotal - d)
  }, [itemsTotal, discount])

  const remainingAmount = useMemo(() => {
    const total = invoiceTotal || 0
    const paid = paidAmount || 0
    return Math.max(0, total - paid)
  }, [invoiceTotal, paidAmount])

  const mutation = useMutation(
    apiClient.invoices.createOrUpdateInvoice.mutationOptions({
      onSuccess() {
        toast.success(`فاکتور با موفقیت ${invoice ? 'به‌روزرسانی' : 'ایجاد'} شد`)
        onSuccess?.()
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ثبت فاکتور')
      },
    }),
  )

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!bankId) {
      toast.error('انتخاب حساب بانکی الزامی است')
      return
    }

    const payload: CreateOrUpdateInvoiceInput = {
      id: invoice?.id,
      type,
      customerId,
      bankId,
      discount: discount || 0,
      paidAmount: paidAmount || 0,
      description: description?.trim() || undefined,
    }

    if (type === 'service') {
      const items = serviceItems
        .filter(i => i.name.trim())
        .map(i => ({
          name: i.name.trim(),
          price: i.price || 0,
        }))
      payload.serviceItems = items
    }
    else if (type === 'repair') {
      const items = repairItems
        .filter(i => i.name.trim())
        .map(i => ({
          name: i.name.trim(),
          description: i.description.trim(),
          price: i.price || 0,
        }))
      payload.repairItems = items
    }
    else if (type === 'sell') {
      const items = sellItems
        .filter(i => i.productId && i.qty > 0)
        .map(i => ({
          productId: i.productId,
          qty: i.qty || 1,
          price: i.price || 0,
        }))
      payload.sellItems = items
    }
    else if (type === 'buy') {
      const items = buyItems
        .filter(i => i.productId && i.qty > 0)
        .map(i => ({
          productId: i.productId,
          qty: i.qty || 1,
          price: i.price || 0,
        }))
      payload.buyItems = items
    }

    mutation.mutate(payload)
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4 flex gap-4 mt-4">
        <FieldGroup className="w-1/3">
          <div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel>نوع فاکتور</FieldLabel>
                <FieldContent>
                  <Select
                    value={type}
                    onValueChange={v => setType(v as InvoiceType)}
                  >
                    <SelectTrigger className="text-right w-full">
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

              <Field>
                <FieldLabel>مشتری</FieldLabel>
                <FieldContent>
                  <Select
                    value={customerId ? String(customerId) : 'none'}
                    onValueChange={(v) => {
                      if (v === 'none') {
                        setCustomerId(undefined)
                        return
                      }
                      setCustomerId(Number(v) || undefined)
                    }}
                  >
                    <SelectTrigger className="text-right w-full">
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

              <Field>
                <FieldLabel>حساب بانکی</FieldLabel>
                <FieldContent>
                  <Select
                    value={bankId ? String(bankId) : ''}
                    onValueChange={(v) => {
                      setBankId(v ? Number(v) : undefined)
                    }}
                  >
                    <SelectTrigger className="text-right w-full">
                      <SelectValue placeholder="انتخاب حساب بانکی" />
                    </SelectTrigger>
                    <SelectContent>
                      {banksList.map(b => (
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
            </div>

            <Field className="mt-2">
              <FieldLabel>توضیحات</FieldLabel>
              <FieldContent>
                <Textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="توضیحات کلی فاکتور (اختیاری)"
                  className="text-right"
                  rows={3}
                />
              </FieldContent>
            </Field>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <Field>
                <FieldLabel>تخفیف</FieldLabel>
                <FieldContent>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={discount}
                    onChange={e => setDiscount(Number(e.target.value) || 0)}
                    className="text-right"
                  />
                </FieldContent>
              </Field>

              <Field>
                <FieldLabel>مبلغ پرداخت‌شده</FieldLabel>
                <FieldContent>
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={paidAmount}
                    onChange={e => setPaidAmount(Number(e.target.value) || 0)}
                    className="text-right"
                  />
                </FieldContent>
              </Field>
            </div>

            <Field className="border mt-4 p-2">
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
                    <strong>{new Intl.NumberFormat('fa-IR').format(remainingAmount)}</strong>
                    {' '}
                    تومان
                  </span>
                </div>
              </FieldContent>
            </Field>
          </div>

          <Field orientation="horizontal" className="gap-2">
            <Button type="submit" disabled={mutation.isPending}>
              {invoice ? 'ثبت تغییرات' : 'ثبت فاکتور'}
            </Button>
          </Field>
        </FieldGroup>

        {/* Items by type */}
        <div className="space-y-4 rounded-md border p-3 w-full">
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
              {serviceItems.map((item, index) => (
                <div key={item.id} className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="نام سرویس"
                    value={item.name}
                    onChange={(e) => {
                      const next = [...serviceItems]
                      next[index] = { ...next[index], name: e.target.value }
                      setServiceItems(next)
                    }}
                    className="text-right"
                  />
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="قیمت"
                    value={item.price}
                    onChange={(e) => {
                      const next = [...serviceItems]
                      next[index] = { ...next[index], price: Number(e.target.value) || 0 }
                      setServiceItems(next)
                    }}
                    className="text-right"
                  />
                </div>
              ))}
              <div className="flex justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setServiceItems(items => [...items, { id: Date.now(), name: '', price: 0 }])}
                >
                  افزودن ردیف
                </Button>
                {serviceItems.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setServiceItems(items => items.slice(0, -1))}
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
              {repairItems.map((item, index) => (
                <div key={item.id} className="grid grid-cols-3 gap-2">
                  <Input
                    placeholder="نام تعمیر"
                    value={item.name}
                    onChange={(e) => {
                      const next = [...repairItems]
                      next[index] = { ...next[index], name: e.target.value }
                      setRepairItems(next)
                    }}
                    className="text-right"
                  />
                  <Input
                    placeholder="توضیحات"
                    value={item.description}
                    onChange={(e) => {
                      const next = [...repairItems]
                      next[index] = { ...next[index], description: e.target.value }
                      setRepairItems(next)
                    }}
                    className="text-right"
                  />
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="قیمت"
                    value={item.price}
                    onChange={(e) => {
                      const next = [...repairItems]
                      next[index] = { ...next[index], price: Number(e.target.value) || 0 }
                      setRepairItems(next)
                    }}
                    className="text-right"
                  />
                </div>
              ))}
              <div className="flex justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRepairItems(items => [...items, { id: Date.now(), name: '', description: '', price: 0 }])}
                >
                  افزودن ردیف
                </Button>
                {repairItems.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRepairItems(items => items.slice(0, -1))}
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
              {sellItems.map((item, index) => {
                const p = products.find(prod => prod.id === item.productId)
                return (
                  <div key={item.id} className="grid grid-cols-3 gap-2 items-center">
                    <Select
                      value={item.productId ? String(item.productId) : ''}
                      onValueChange={(v) => {
                        const next = [...sellItems]
                        next[index] = { ...next[index], productId: Number(v) || 0 }
                        setSellItems(next)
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
                    <Input
                      type="number"
                      inputMode="numeric"
                      placeholder="تعداد"
                      value={item.qty}
                      onChange={(e) => {
                        const next = [...sellItems]
                        next[index] = { ...next[index], qty: Number(e.target.value) || 0 }
                        setSellItems(next)
                      }}
                      className="text-right"
                    />
                    <div className="flex items-center gap-1">
                      <Input
                        type="number"
                        inputMode="numeric"
                        placeholder="قیمت واحد"
                        value={item.price}
                        onChange={(e) => {
                          const next = [...sellItems]
                          next[index] = { ...next[index], price: Number(e.target.value) || 0 }
                          setSellItems(next)
                        }}
                        className="text-right"
                      />
                      {p && (
                        <span className="text-[11px] text-muted-foreground">
                          حداکثر:
                          {' '}
                          {p.qty}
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
                  onClick={() => setSellItems(items => [...items, { id: Date.now(), productId: 0, qty: 1, price: 0 }])}
                >
                  افزودن ردیف
                </Button>
                {sellItems.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSellItems(items => items.slice(0, -1))}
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
              {buyItems.map((item, index) => (
                <div key={item.id} className="grid grid-cols-3 gap-2 items-center">
                  <Select
                    value={item.productId ? String(item.productId) : ''}
                    onValueChange={(v) => {
                      const next = [...buyItems]
                      next[index] = { ...next[index], productId: Number(v) || 0 }
                      setBuyItems(next)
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
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="تعداد"
                    value={item.qty}
                    onChange={(e) => {
                      const next = [...buyItems]
                      next[index] = { ...next[index], qty: Number(e.target.value) || 0 }
                      setBuyItems(next)
                    }}
                    className="text-right"
                  />
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="قیمت واحد"
                    value={item.price}
                    onChange={(e) => {
                      const next = [...buyItems]
                      next[index] = { ...next[index], price: Number(e.target.value) || 0 }
                      setBuyItems(next)
                    }}
                    className="text-right"
                  />
                </div>
              ))}
              <div className="flex justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBuyItems(items => [...items, { id: Date.now(), productId: 0, qty: 1, price: 0 }])}
                >
                  افزودن ردیف
                </Button>
                {buyItems.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setBuyItems(items => items.slice(0, -1))}
                  >
                    حذف آخرین ردیف
                  </Button>
                )}
              </div>
            </>
          )}
        </div>

        <FieldError />
      </form>
    </>
  )
}

export default InvoiceForm
