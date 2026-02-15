import type { ApiClientOutputs } from '@/server/api/client'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { formatRial, getProductCategoryLabel } from '@/components/dashboard/analytics/parts/utils'
import DeleteDialog from '@/components/delete-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { apiClient } from '@/server/api/client'
import { ProductUnitForm } from './product-unit-form'

type ProductStats = ApiClientOutputs['products']['getProductStats']
type Product = ProductStats['product']
type ProductUnitsResponse = ApiClientOutputs['products']['getProductUnits']
type ProductUnit = ProductUnitsResponse['items'][number]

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

  const {
    data: unitsData,
    isLoading: isLoadingUnits,
    refetch: refetchUnits,
  } = useQuery(
    productId
      ? apiClient.products.getProductUnits.queryOptions({
          input: { productId },
        })
      : {
          queryKey: ['products', 'units', 'invalid'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const units = (unitsData?.items ?? []) as (ProductUnit & { isSold?: boolean })[]
  const inStockUnits = units.filter(u => !u.isSold)
  const unitCountInStock = inStockUnits.length
  const inventoryValue = inStockUnits.reduce((sum, u) => sum + (u.price ?? 0), 0)

  const [unitDialogOpen, setUnitDialogOpen] = useState(false)
  const [editingUnit, setEditingUnit] = useState<ProductUnit | null>(null)

  const deleteUnitMutation = useMutation(
    apiClient.products.deleteProductUnit.mutationOptions({
      onSuccess() {
        toast.success('زیرمحصول با موفقیت حذف شد')
        refetchUnits()
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در حذف زیرمحصول')
      },
    }),
  )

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
                <span className="font-semibold">موجودی فعلی (کلی):</span>
                {' '}
                <span>{product.qty.toLocaleString('fa-IR')}</span>
              </div>
              <div>
                <span className="font-semibold">قیمت پیشنهادی فروش:</span>
                {' '}
                <span>
                  {formatRial(product.price)}
                  {' '}
                  تومان
                </span>
              </div>
              <div>
                <span className="font-semibold">تعداد واحدهای در انبار (بر اساس سریال):</span>
                {' '}
                <span>{unitCountInStock.toLocaleString('fa-IR')}</span>
              </div>
              <div>
                <span className="font-semibold">ارزش واقعی موجودی (بر اساس زیرمحصول‌ها):</span>
                {' '}
                <span>
                  {formatRial(inventoryValue)}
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
          <div className="flex items-center justify-between gap-2">
            <CardTitle>زیرمحصول‌ها / سریال‌ها</CardTitle>
            {product && product.hasSubProducts && productId && (
              <Dialog
                open={unitDialogOpen}
                onOpenChange={(open) => {
                  setUnitDialogOpen(open)
                  if (!open)
                    setEditingUnit(null)
                }}
              >
                <DialogTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingUnit(null)
                    }}
                  >
                    افزودن زیرمحصول
                  </Button>
                </DialogTrigger>
                <DialogContent dir="rtl" className="max-w-md">
                  <DialogHeader>
                    <DialogTitle>{editingUnit ? 'ویرایش زیرمحصول' : 'افزودن زیرمحصول جدید'}</DialogTitle>
                  </DialogHeader>
                  <ProductUnitForm
                    productId={productId}
                    unit={editingUnit}
                    onSuccess={() => {
                      setUnitDialogOpen(false)
                      setEditingUnit(null)
                      refetchUnits()
                    }}
                    onCancel={() => {
                      setUnitDialogOpen(false)
                      setEditingUnit(null)
                    }}
                  />
                </DialogContent>
              </Dialog>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isLoadingUnits && (
            <p className="text-xs text-muted-foreground">در حال بارگذاری زیرمحصول‌ها...</p>
          )}
          {!isLoadingUnits && units.length === 0 && (
            <p className="text-xs text-muted-foreground">
              هنوز هیچ زیرمحصول/سریالی برای این محصول ثبت نشده است.
            </p>
          )}
          {units.length > 0 && (
            <Table className="border" dir="rtl">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right text-[11px]">شماره سریال</TableHead>
                  <TableHead className="text-right text-[11px]">وضعیت</TableHead>
                  <TableHead className="text-right text-[11px]">قیمت</TableHead>
                  <TableHead className="text-right text-[11px]">توضیحات</TableHead>
                  <TableHead className="text-right text-[11px]">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {units.map((u) => {
                  const isSold = u.isSold === true
                  return (
                    <TableRow
                      key={u.id}
                      className={isSold ? 'bg-muted/30 text-muted-foreground' : undefined}
                    >
                      <TableCell className="text-right text-xs font-arad-en">
                        {u.serialNumber ?? '-'}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {isSold
                          ? (
                              <span className="inline-flex items-center rounded-md bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                                فروخته شده
                              </span>
                            )
                          : (
                              <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                                در انبار
                              </span>
                            )}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatRial(u.price)}
                        {' '}
                        <span className="text-[11px] text-muted-foreground">تومان</span>
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {u.description ?? '-'}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        <div className="flex items-center gap-2">
                          {isSold
                            ? (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )
                            : (
                                <>
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() => {
                                      setEditingUnit(u)
                                      setUnitDialogOpen(true)
                                    }}
                                  >
                                    ویرایش
                                  </Button>
                                  <DeleteDialog
                                    title="حذف زیرمحصول"
                                    description={() => (
                                      <span>
                                        آیا از حذف این زیرمحصول
                                        {' '}
                                        <strong>{u.serialNumber ?? `#${u.id}`}</strong>
                                        {' '}
                                        مطمئن هستید؟
                                      </span>
                                    )}
                                    isPending={deleteUnitMutation.isPending}
                                    onConfirm={() => {
                                      deleteUnitMutation.mutate({ id: u.id })
                                    }}
                                  />
                                </>
                              )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default ProductDetailPage
