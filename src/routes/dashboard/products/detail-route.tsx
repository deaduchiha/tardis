import type { ApiClientOutputs } from '@/server/api/client'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { formatRial, getProductCategoryLabel } from '@/components/dashboard/analytics/parts/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { apiClient } from '@/server/api/client'

type ProductStats = ApiClientOutputs['products']['getProductStats']
type Product = ProductStats['product']
type ProductCustomerRow = ProductStats['customers'][number]

function ProductDetailPage() {
  const params = useParams()
  const productId = params.productId ? Number(params.productId) : undefined

  const { data: statsData, isLoading } = useQuery(
    productId
      ? apiClient.products.getProductStats.queryOptions({
          input: { id: productId },
        })
      : {
          queryKey: ['products', 'detail', 'invalid'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const product = statsData?.product as Product | undefined
  const totals = statsData?.totals
  const customers = (statsData?.customers ?? []) as ProductCustomerRow[]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">
            جزئیات محصول
            {product ? ` #${product.id}` : ''}
          </h1>
          <p className="text-xs text-muted-foreground">
            اطلاعات کامل محصول و گزارش فروش / خرید و مشتریان مرتبط.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/products">
            بازگشت به لیست محصولات
          </Link>
        </Button>
      </div>

      <Card className="text-right">
        <CardHeader>
          <CardTitle>اطلاعات محصول</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading && (
            <p className="text-xs text-muted-foreground">در حال بارگذاری اطلاعات محصول...</p>
          )}
          {!isLoading && !product && (
            <p className="text-xs text-destructive">محصول یافت نشد.</p>
          )}
          {product && (
            <div className="grid gap-3 text-xs md:grid-cols-2">
              <div>
                <span className="font-semibold">نام:</span>
                {' '}
                <span>{product.name}</span>
              </div>
              <div>
                <span className="font-semibold">دسته:</span>
                {' '}
                <span>{getProductCategoryLabel(product.category)}</span>
              </div>
              <div>
                <span className="font-semibold">موجودی فعلی:</span>
                {' '}
                <span>{product.qty.toLocaleString('fa-IR')}</span>
              </div>
              <div>
                <span className="font-semibold">قیمت فروش:</span>
                {' '}
                <span>
                  {formatRial(product.price)}
                  {' '}
                  تومان
                </span>
              </div>
              <div>
                <span className="font-semibold">ارزش کل موجودی :</span>
                {' '}
                <span>
                  {formatRial(product.qty * product.price)}
                  {' '}
                  تومان
                </span>
              </div>
              <div>
                <span className="font-semibold">تاریخ ایجاد:</span>
                {' '}
                <span>{product.createdAt.toLocaleDateString('fa-IR')}</span>
              </div>
              <div>
                <span className="font-semibold">آخرین به‌روزرسانی:</span>
                {' '}
                <span>{product.updatedAt.toLocaleDateString('fa-IR')}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="text-right">
        <CardHeader>
          <CardTitle>آمار فروش و خرید محصول</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading && (
            <p className="text-xs text-muted-foreground">در حال محاسبه آمار...</p>
          )}
          {totals && (
            <div className="grid gap-3 text-xs md:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1 rounded-md border p-3">
                <p className="text-[11px] text-muted-foreground">تعداد فروش</p>
                <p className="text-sm font-semibold">
                  {totals.soldQty.toLocaleString('fa-IR')}
                </p>
              </div>
              <div className="space-y-1 rounded-md border p-3">
                <p className="text-[11px] text-muted-foreground">مبلغ فروش</p>
                <p className="text-sm font-semibold">
                  {formatRial(totals.soldAmount)}
                  {' '}
                  <span className="text-[11px] text-muted-foreground">تومان</span>
                </p>
              </div>
              <div className="space-y-1 rounded-md border p-3">
                <p className="text-[11px] text-muted-foreground">تعداد خرید (ورود به انبار)</p>
                <p className="text-sm font-semibold">
                  {totals.boughtQty.toLocaleString('fa-IR')}
                </p>
              </div>
              <div className="space-y-1 rounded-md border p-3">
                <p className="text-[11px] text-muted-foreground">مبلغ خرید</p>
                <p className="text-sm font-semibold">
                  {formatRial(totals.boughtAmount)}
                  {' '}
                  <span className="text-[11px] text-muted-foreground">تومان</span>
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="text-right">
        <CardHeader>
          <CardTitle>مشتریانی که این محصول را خریده‌اند</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading && (
            <p className="text-xs text-muted-foreground">در حال بارگذاری مشتریان...</p>
          )}
          {!isLoading && customers.length === 0 && (
            <p className="text-xs text-muted-foreground">تا کنون فروشی برای این محصول ثبت نشده است.</p>
          )}
          {customers.length > 0 && (
            <Table className="border" dir="rtl">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right text-[11px]">مشتری</TableHead>
                  <TableHead className="text-right text-[11px]">شماره تماس</TableHead>
                  <TableHead className="text-right text-[11px]">تعداد فاکتور</TableHead>
                  <TableHead className="text-right text-[11px]">مبلغ کل</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map(c => (
                  <TableRow key={c.id}>
                    <TableCell className="text-right text-xs">
                      {c.name}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {c.phone ?? '-'}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {c.invoiceCount.toLocaleString('fa-IR')}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {formatRial(c.totalAmount)}
                      {' '}
                      <span className="text-[11px] text-muted-foreground">تومان</span>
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

export default ProductDetailPage
