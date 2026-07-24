import type { ApiClientOutputs } from '@/server/api/client'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatCustomerName } from '@/lib/customer-name'
import { apiClient } from '@/server/api/client'

type Customer = ApiClientOutputs['customers']['getCustomer']['customer']
type InvoiceRow = ApiClientOutputs['invoices']['getInvoices']['data'][number]

function formatCurrency(value: number | null | undefined) {
  if (value == null)
    return '-'
  return new Intl.NumberFormat('fa-IR').format(value)
}

function CustomerDetailPage() {
  const params = useParams()
  const customerId = params.customerId ? Number(params.customerId) : undefined

  const { data: customerData, isLoading: customerLoading } = useQuery(
    customerId
      ? apiClient.customers.getCustomer.queryOptions({
          input: { id: customerId },
        })
      : {
          queryKey: ['customers', 'detail', 'invalid'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const { data: invoicesData, isLoading: invoicesLoading } = useQuery(
    customerId
      ? apiClient.invoices.getInvoices.queryOptions({
          input: {
            page: 1,
            pageSize: 20,
            sort: { field: 'id', direction: 'desc' },
            filters: {
              customerId: { eq: customerId },
            } as any,
          },
        })
      : {
          queryKey: ['invoices', 'for-customer', 'invalid'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const customer = customerData?.customer as Customer | undefined
  const invoices = (invoicesData?.data ?? []) as InvoiceRow[]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">
            جزئیات مشتری
            {customer ? ` #${customer.id}` : ''}
          </h1>
          <p className="text-xs text-muted-foreground">
            اطلاعات کامل مشتری و فاکتورهای مرتبط.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/customers">
            بازگشت به لیست مشتریان
          </Link>
        </Button>
      </div>

      <Card className="text-right">
        <CardHeader>
          <CardTitle>اطلاعات مشتری</CardTitle>
        </CardHeader>
        <CardContent>
          {customerLoading && (
            <p className="text-xs text-muted-foreground">در حال بارگذاری اطلاعات مشتری...</p>
          )}
          {!customerLoading && !customer && (
            <p className="text-xs text-destructive">مشتری یافت نشد.</p>
          )}
          {customer && (
            <div className="grid gap-3 text-xs md:grid-cols-2">
              <div>
                <span className="font-semibold">نام:</span>
                {' '}
                <span>{customer.firstName}</span>
              </div>
              <div>
                <span className="font-semibold">نام خانوادگی:</span>
                {' '}
                <span>{customer.lastName?.trim() || '-'}</span>
              </div>
              <div className="md:col-span-2">
                <span className="font-semibold">نام کامل:</span>
                {' '}
                <span>{formatCustomerName(customer)}</span>
              </div>
              <div>
                <span className="font-semibold">شماره تماس:</span>
                {' '}
                <span>{customer.phone ?? '-'}</span>
              </div>
              <div>
                <span className="font-semibold">جنسیت:</span>
                {' '}
                <span>
                  {customer.gender === 'male'
                    ? 'مرد'
                    : customer.gender === 'female'
                      ? 'زن'
                      : '-'}
                </span>
              </div>
              <div>
                <span className="font-semibold">تاریخ تولد:</span>
                {' '}
                <span>{customer.birthDate ? customer.birthDate.toLocaleDateString('fa-IR') : '-'}</span>
              </div>
              <div className="md:col-span-2">
                <span className="font-semibold">آدرس:</span>
                {' '}
                <span>{customer.address ?? '-'}</span>
              </div>
              <div>
                <span className="font-semibold">نوع مشتری:</span>
                {' '}
                <span>{customer.isPartner ? 'همکار' : 'عادی'}</span>
              </div>
              <div>
                <span className="font-semibold">تاریخ ایجاد:</span>
                {' '}
                <span>{customer.createdAt.toLocaleDateString('fa')}</span>
              </div>
              <div>
                <span className="font-semibold">آخرین به‌روزرسانی:</span>
                {' '}
                <span>{customer.updatedAt.toLocaleDateString('fa')}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="text-right">
        <CardHeader>
          <CardTitle>فاکتورهای این مشتری</CardTitle>
        </CardHeader>
        <CardContent>
          {invoicesLoading && (
            <p className="text-xs text-muted-foreground">در حال بارگذاری فاکتورها...</p>
          )}
          {!invoicesLoading && invoices.length === 0 && (
            <p className="text-xs text-muted-foreground">فاکتوری برای این مشتری ثبت نشده است.</p>
          )}
          {invoices.length > 0 && (
            <Table className="border" dir="rtl">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-center text-[11px]">شماره</TableHead>
                  <TableHead className="text-right text-[11px]">نوع</TableHead>
                  <TableHead className="text-right text-[11px]">تاریخ ایجاد</TableHead>
                  <TableHead className="text-right text-[11px]">مبلغ کل</TableHead>
                  <TableHead className="text-right text-[11px]">وضعیت</TableHead>
                  <TableHead className="text-right text-[11px]">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map(inv => (
                  <TableRow key={inv.id}>
                    <TableCell className="text-center text-xs">
                      {inv.id}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {inv.type === 'sell'
                        ? 'فروش'
                        : inv.type === 'service'
                          ? 'سرویس'
                          : inv.type === 'repair'
                            ? 'تعمیر'
                            : 'خرید'}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {inv.createdDate.toLocaleDateString('fa-IR')}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {formatCurrency(inv.totalPrice)}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {inv.status === 'draft'
                        ? 'پیش‌نویس'
                        : inv.status === 'paid'
                          ? 'پرداخت‌شده'
                          : 'لغوشده'}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      <Button asChild variant="outline" size="xs">
                        <Link to={`/dashboard/invoices/${inv.id}`}>
                          مشاهده فاکتور
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default CustomerDetailPage
