import type { ApiClientOutputs } from '@/server/api/client'
import { RiArrowRightLine, RiPencilLine, RiPrinterLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { printInvoiceArgs } from '@/lib/print-invoice'
import { apiClient } from '@/server/api/client'

type InvoiceDetail = ApiClientOutputs['invoices']['getInvoice']
type DetailItem = InvoiceDetail['items'][number]

function formatCurrency(value: number | null | undefined) {
  if (value == null)
    return '—'
  return `${new Intl.NumberFormat('fa-IR').format(value)} تومان`
}

function formatDate(d: Date | null | undefined) {
  if (!d)
    return '—'
  return d.toLocaleDateString('fa-IR', { dateStyle: 'medium' })
}

function invoiceTypeLabel(type: string) {
  const map: Record<string, string> = {
    sell: 'فروش',
    service: 'سرویس',
    repair: 'تعمیر',
    buy: 'خرید',
  }
  return map[type] ?? type
}

function statusBadge(status: string) {
  const map: Record<string, { label: string, variant: 'outline' | 'default' | 'destructive' | 'secondary' }> = {
    draft: { label: 'پیش‌نویس', variant: 'outline' },
    paid: { label: 'تسویه شده', variant: 'default' },
    canceled: { label: 'لغو شده', variant: 'destructive' },
  }
  const m = map[status] ?? map.draft
  return <Badge variant={m.variant} className="text-[11px]">{m.label}</Badge>
}

function itemTitle(item: DetailItem): string {
  if (item.kind === 'service' || item.kind === 'repair')
    return item.name?.trim() || '—'
  return (item as { productName?: string | null }).productName?.trim() || '—'
}

/** API merges unit fields on each line; tolerate missing hasSubProducts or empty serial. */
type DetailItemWithUnits = DetailItem & {
  unitId?: number | null
  unitSerialNumber?: string | null
  unitDescription?: string | null
  unitPrice?: number | null
  hasSubProducts?: boolean
  units?: {
    id?: number
    serialNumber?: string | null
    description?: string | null
    price?: number | null
  }[]
}

function getSellSubProductDetail(item: DetailItem): null | {
  serialLabel: string
  description: string | null
  unitPrice: number | null
} {
  if (item.kind !== 'sell')
    return null
  const ext = item as DetailItemWithUnits
  const units = Array.isArray(ext.units) ? ext.units : []
  const first = units[0]
  const unitId = ext.unitId ?? first?.id ?? null
  const serialRaw = ext.unitSerialNumber ?? first?.serialNumber ?? null
  const serial = typeof serialRaw === 'string' ? serialRaw.trim() : ''
  const descriptionRaw = ext.unitDescription ?? first?.description ?? null
  const description = typeof descriptionRaw === 'string' ? descriptionRaw.trim() || null : null
  const unitPrice = ext.unitPrice ?? first?.price ?? null

  const hasLinkedUnit = unitId != null || units.length > 0
  const hasText = serial.length > 0 || !!description
  const hasUnitPrice = unitPrice != null && !Number.isNaN(Number(unitPrice))

  if (!hasLinkedUnit && !hasText && !hasUnitPrice)
    return null

  const serialLabel = serial.length > 0
    ? serial
    : unitId != null
      ? `واحد #${unitId}`
      : 'زیرمحصول'

  return {
    serialLabel,
    description,
    unitPrice: hasUnitPrice ? Number(unitPrice) : null,
  }
}

export function InvoiceDetailView({ invoiceId }: { invoiceId: number }) {
  const { data, isLoading, isError, error } = useQuery(
    apiClient.invoices.getInvoice.queryOptions({
      input: { id: invoiceId },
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

  const banks = banksData?.data ?? []
  const inv = data?.invoice
  const items = data?.items ?? []
  const bank = inv?.bankId != null ? banks.find(b => b.id === inv.bankId) : undefined

  const printMutation = useMutation(
    apiClient.invoices.printInvoice.mutationOptions({
      onSuccess() {
        toast.success('فاکتور برای چاپ ارسال شد')
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در چاپ فاکتور')
      },
    }),
  )

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground" dir="rtl">
        در حال بارگذاری فاکتور...
      </div>
    )
  }

  if (isError || !inv) {
    return (
      <div className="space-y-4" dir="rtl">
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/invoices" className="gap-2">
            <RiArrowRightLine className="size-4" />
            بازگشت به فاکتورها
          </Link>
        </Button>
        <Card className="border-destructive/40">
          <CardContent className="pt-6 text-sm text-destructive">
            {(error as { message?: string })?.message ?? 'فاکتور یافت نشد.'}
          </CardContent>
        </Card>
      </div>
    )
  }

  const customer = inv.customer
  const costAmount = (inv as { costAmount?: number | null }).costAmount

  return (
    <div className="mx-auto space-y-6 pb-10" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">
              فاکتور #
              {inv.id}
            </h1>
            <Badge variant="secondary" className="text-[11px]">
              {invoiceTypeLabel(inv.type)}
            </Badge>
            {statusBadge(inv.status)}
          </div>
          <p className="text-sm text-muted-foreground">
            مشاهدهٔ خلاصه، اقلام و توضیحات — بدون امکان ویرایش در این صفحه.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/invoices" className="gap-2">
              <RiArrowRightLine className="size-4" />
              لیست فاکتورها
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={printMutation.isPending}
            onClick={() => printMutation.mutate(printInvoiceArgs(inv.id))}
          >
            <RiPrinterLine className="size-4" />
            <span className="mr-1">
              {printMutation.isPending ? 'در حال چاپ…' : 'چاپ فاکتور'}
            </span>
          </Button>
          <Button asChild size="sm">
            <Link to={`/dashboard/invoices/${inv.id}/edit`} className="gap-2">
              <RiPencilLine className="size-4" />
              ویرایش
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">مشتری</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {customer
              ? (
                  <div className="space-y-1">
                    <p className="font-semibold">{customer.name}</p>
                    <p className="text-muted-foreground font-arad-en">{customer.phone ?? '—'}</p>
                    {inv.customerId != null && (
                      <Button asChild variant="link" className="h-auto px-0 text-xs">
                        <Link to={`/dashboard/customers/${inv.customerId}`}>پروفایل مشتری</Link>
                      </Button>
                    )}
                  </div>
                )
              : <span className="text-muted-foreground">بدون مشتری</span>}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">حساب بانکی</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {bank
              ? <p className="font-semibold">{bank.name}</p>
              : <span className="text-muted-foreground">—</span>}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">تاریخ‌ها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">تاریخ ایجاد</span>
              <span dir="ltr" className="font-medium">{formatDate(inv.createdDate)}</span>
            </div>
            <Separator />
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">تاریخ تحویل</span>
              <span dir="ltr" className="font-medium">{formatDate(inv.deliveryDate)}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">مبالغ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">جمع قبل از تخفیف</span>
              <span className=" font-medium">{formatCurrency(inv.totalPrice + (inv.discount ?? 0))}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">تخفیف</span>
              <span className="">{formatCurrency(inv.discount)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">مبلغ نهایی</span>
              <span className=" font-semibold">{formatCurrency(inv.totalPrice)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">پرداخت‌شده</span>
              <span className="">{formatCurrency(inv.paidAmount)}</span>
            </div>
            {inv.type !== 'buy' && costAmount != null && costAmount > 0 && (
              <>
                <Separator />
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">بهای تمام‌شده</span>
                  <span className="">{formatCurrency(costAmount)}</span>
                </div>
              </>
            )}
            {inv.type === 'repair' && (
              <>
                <Separator />
                <p className="text-[11px] text-muted-foreground">
                  نوع تعمیر:
                  {' '}
                  {inv.repairIsConsumable ? 'مصرفی / هزینه' : 'درآمد'}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {inv.description?.trim() && (
        <Card className="shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">توضیحات فاکتور</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{inv.description.trim()}</p>
          </CardContent>
        </Card>
      )}

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">اقلام فاکتور</CardTitle>
          <p className="text-xs text-muted-foreground">
            {items.length}
            {' '}
            ردیف
          </p>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <Table dir="rtl">
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">شرح</TableHead>
                <TableHead className="w-20 text-center">تعداد</TableHead>
                <TableHead className="w-28 text-left">قیمت واحد</TableHead>
                <TableHead className="w-28 text-left">جمع ردیف</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const ext = item as DetailItemWithUnits
                const sellSub = getSellSubProductDetail(item)
                const buyUnits = item.kind === 'buy' && Array.isArray(ext.units) ? ext.units : []

                return (
                  <TableRow key={item.id}>
                    <TableCell className="align-top text-right">
                      <div className="space-y-1">
                        <p className="font-medium">{itemTitle(item)}</p>
                        {item.kind === 'repair' && item.description?.trim() && (
                          <p className="text-[11px] text-muted-foreground whitespace-pre-wrap">
                            {item.description}
                          </p>
                        )}
                        {sellSub && (
                          <div className="rounded-md border border-dashed border-border bg-muted/30 px-2 py-1.5 text-[11px]">
                            <p className="font-arad-en font-medium">
                              سریال / زیرمحصول:
                              {' '}
                              {sellSub.serialLabel}
                            </p>
                            {sellSub.description && (
                              <p className="mt-0.5 text-muted-foreground">{sellSub.description}</p>
                            )}
                            {sellSub.unitPrice != null && (
                              <p className="mt-0.5 text-muted-foreground">
                                قیمت ثبت‌شده برای این واحد:
                                {' '}
                                {formatCurrency(sellSub.unitPrice)}
                              </p>
                            )}
                          </div>
                        )}
                        {buyUnits.length > 0 && (
                          <ul className="mt-1 space-y-1 border-r-2 border-muted pr-2 text-[11px] text-muted-foreground">
                            {buyUnits.map((u, i) => (
                              <li
                                key={(u as { id?: number }).id ?? `${item.id}-u-${u.serialNumber ?? ''}-${i}`}
                                className="font-arad-en"
                              >
                                {u.serialNumber ?? `#${i + 1}`}
                                {u.description?.trim() ? ` — ${u.description}` : ''}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-center ">{item.qty ?? '—'}</TableCell>
                    <TableCell className="text-left  text-xs">{formatCurrency(item.price)}</TableCell>
                    <TableCell className="text-left  text-xs font-medium">
                      {formatCurrency(item.totalPrice ?? (item.qty ?? 0) * (item.price ?? 0))}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
