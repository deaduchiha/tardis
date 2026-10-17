import type { OnChangeFn, PaginationState } from '@tanstack/react-table'
import type { ProductUnitRow } from './product-units-table'
import type { ApiClientOutputs } from '@/server/api/client'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { formatRial, getProductCategoryLabel } from '@/components/dashboard/analytics/parts/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { usePermission } from '@/hooks/use-permission'
import { apiClient } from '@/server/api/client'
import { ProductInvoicesSection } from './product-invoices-table'
import { ProductUnitForm } from './product-unit-form'
import { ProductUnitsTable } from './product-units-table'

type ProductStats = ApiClientOutputs['products']['getProductStats']
type Product = ProductStats['product']
type ProductUnitsResponse = ApiClientOutputs['products']['getProductUnits']
type ProductUnit = ProductUnitsResponse['items'][number]

type UnitsStockFilter = 'all' | 'in_stock' | 'sold'

function ProductDetailPage() {
  const params = useParams()
  const productId = params.productId ? Number(params.productId) : undefined
  const canWrite = usePermission('page:products:write')
  const canViewInvoice = usePermission('page:invoices')

  const { data: statsData, isLoading, refetch: refetchStats } = useQuery(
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

  const [unitsSearch, setUnitsSearch] = useState('')
  const [debouncedUnitsSearch, setDebouncedUnitsSearch] = useState('')
  const [unitsStockFilter, setUnitsStockFilter] = useState<UnitsStockFilter>('all')
  const [unitsPage, setUnitsPage] = useState(1)
  const [unitsPageSize, setUnitsPageSize] = useState(10)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedUnitsSearch(unitsSearch.trim()), 300)
    return () => clearTimeout(t)
    // un clear timeout when component unmounts
  }, [unitsSearch])

  const {
    data: unitsData,
    isLoading: isLoadingUnits,
    refetch: refetchUnits,
  } = useQuery(
    productId
      ? apiClient.products.getProductUnits.queryOptions({
          input: {
            productId,
            search: debouncedUnitsSearch || undefined,
            stockFilter: unitsStockFilter,
            page: unitsPage,
            pageSize: unitsPageSize,
          },
        })
      : {
          queryKey: ['products', 'units', 'invalid'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const units = (unitsData?.items ?? []) as (ProductUnit & { isSold?: boolean })[]
  const unitsPagination = unitsData?.pagination

  const unitCountInStock = product?.hasSubProducts
    ? totals?.unitCountInStock ?? 0
    : product?.qty ?? 0

  const inventoryValue = totals?.inventoryValue
    ?? (product ? product.qty * product.price : 0)

  const tablePagination: PaginationState = {
    pageIndex: unitsPage - 1,
    pageSize: unitsPageSize,
  }
  const handleTablePaginationChange: OnChangeFn<PaginationState> = (updaterOrValue) => {
    const next = typeof updaterOrValue === 'function'
      ? updaterOrValue(tablePagination)
      : updaterOrValue
    if (next) {
      setUnitsPage(next.pageIndex + 1)
      setUnitsPageSize(next.pageSize)
    }
  }

  const [unitDialogOpen, setUnitDialogOpen] = useState(false)
  const [editingUnit, setEditingUnit] = useState<ProductUnitRow | null>(null)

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
                <span>{unitCountInStock.toLocaleString('fa-IR')}</span>
              </div>
              <div>
                <span className="font-semibold">میانگین قیمت خرید:</span>
                {' '}
                <span>
                  {`${formatRial(product.boughtPrice)} تومان`}
                  {product.hasSubProducts && <span className="text-muted-foreground"> (هر واحد بهای خودش را دارد)</span>}
                </span>
              </div>
              <div>
                <span className="font-semibold">آخرین خرید:</span>
                {' '}
                <span>
                  {product.lastBoughtPrice != null
                    ? `${formatRial(product.lastBoughtPrice)} تومان${product.lastBoughtAt ? ` · ${new Date(product.lastBoughtAt).toLocaleDateString('fa-IR')}` : ''}`
                    : '—'}
                </span>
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
                <span className="font-semibold">ارزش فروش موجودی:</span>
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

      {canViewInvoice && productId != null && (
        <ProductInvoicesSection
          productId={productId}
          onChanged={() => {
            void refetchStats()
            void refetchUnits()
          }}
        />
      )}

      <Card className="text-right">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>زیرمحصول‌ها / سریال‌ها</CardTitle>
            {canWrite && product && product.hasSubProducts && productId && (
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
                <DialogContent dir="rtl" className="max-w-lg">
                  <DialogHeader>
                    <DialogTitle>{editingUnit ? 'ویرایش زیرمحصول' : 'افزودن زیرمحصول جدید'}</DialogTitle>
                  </DialogHeader>
                  <ProductUnitForm
                    productId={productId}
                    unit={editingUnit as ProductUnit}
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
        <CardContent className="space-y-3">
          {product && product.hasSubProducts && productId && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="search"
                placeholder="جستجو بر اساس سریال یا توضیحات..."
                value={unitsSearch}
                onChange={(e) => {
                  setUnitsSearch(e.target.value)
                  setUnitsPage(1)
                }}
                className="max-w-xs min-w-48 flex-1 text-right sm:flex-none"
                aria-label="جستجو زیرمحصول‌ها"
              />
              <Select
                value={unitsStockFilter}
                onValueChange={(value) => {
                  setUnitsStockFilter(value as UnitsStockFilter)
                  setUnitsPage(1)
                }}
              >
                <SelectTrigger
                  className="w-full text-right sm:w-44"
                  aria-label="فیلتر وضعیت زیرمحصول"
                >
                  <SelectValue placeholder="وضعیت" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">همه</SelectItem>
                  <SelectItem value="in_stock">در انبار</SelectItem>
                  <SelectItem value="sold">فروخته‌شده</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {product && product.hasSubProducts && productId && (
            <ProductUnitsTable
              units={units as ProductUnitRow[]}
              isLoading={isLoadingUnits}
              pageCount={unitsPagination?.totalPages ?? 1}
              rowCount={unitsPagination?.total ?? 0}
              pagination={tablePagination}
              onPaginationChange={handleTablePaginationChange}
              onEditUnit={(u) => {
                setEditingUnit(u)
                setUnitDialogOpen(true)
              }}
              onDeleteUnit={id => deleteUnitMutation.mutate({ id })}
              deleteMutationIsPending={deleteUnitMutation.isPending}
              canWrite={canWrite}
              canViewInvoice={canViewInvoice}
              emptyMessage={
                debouncedUnitsSearch
                  ? 'نتیجه‌ای یافت نشد.'
                  : unitsStockFilter === 'sold'
                    ? 'زیرمحصول فروخته‌شده‌ای یافت نشد.'
                    : unitsStockFilter === 'in_stock'
                      ? 'زیرمحصولی در انبار نیست.'
                      : undefined
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default ProductDetailPage
