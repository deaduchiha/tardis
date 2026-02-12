import type { ColumnDef, PaginationState, RowData } from '@tanstack/react-table'
import type { IProduct } from './product-form'
import { RiAddLine, RiPencilLine, RiPriceTag3Line } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import DeleteDialog from '@/components/delete-dialog'
import TablePagination from '@/components/table-pagination'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Field,
  FieldContent,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { apiClient } from '@/server/api/client'
import ProductForm from './product-form'

function getColumns(): ColumnDef<IProduct>[] {
  return [
    {
      id: 'select',
      header: ({ table }) => (
        <input
          type="checkbox"
          checked={table.getIsAllPageRowsSelected()}
          ref={(el) => {
            if (el)
              el.indeterminate = table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected()
          }}
          onChange={e => table.toggleAllPageRowsSelected(e.target.checked)}
          className="h-4 w-4 rounded border-input cursor-pointer"
          aria-label="انتخاب همه"
        />
      ),
      cell: ({ row }) => (
        <input
          type="checkbox"
          checked={row.getIsSelected()}
          onChange={e => row.toggleSelected(e.target.checked)}
          onClick={e => e.stopPropagation()}
          className="h-4 w-4 rounded border-input cursor-pointer"
          aria-label={`انتخاب ردیف ${row.original.name}`}
        />
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: 'name',
      header: 'نام محصول',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue('name')}
        </div>
      ),
    },
    {
      accessorKey: 'category',
      header: 'دسته',
      cell: ({ row }) => {
        const c = row.getValue<'secondHand' | 'new' | 'accessory'>('category')
        return (
          <div className="text-right text-xs">
            {c === 'secondHand' ? 'دسته دوم' : c === 'new' ? 'نو' : 'لوازم جانبی'}
          </div>
        )
      },
    },
    {
      accessorKey: 'qty',
      header: 'موجودی',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue<number>('qty')?.toLocaleString('fa-IR') ?? 0}
        </div>
      ),
    },
    {
      accessorKey: 'price',
      header: 'قیمت',
      cell: ({ row }) => {
        const hasSubProducts = (row.original as any).hasSubProducts
        const price = row.getValue<number>('price')
        return (
          <div className="text-right text-xs">
            {hasSubProducts
              ? '۰'
              : (price != null
                  ? new Intl.NumberFormat('fa-IR').format(price)
                  : '-')}
          </div>
        )
      },
    },
    {
      id: 'totalPrice',
      header: 'ارزش کل',
      cell: ({ row }) => {
        const hasSubProducts = (row.original as any).hasSubProducts
        const inventoryValue = (row.original as any).inventoryValue ?? 0
        const qty = row.original.qty ?? 0
        const price = row.original.price ?? 0
        const total = hasSubProducts ? inventoryValue : qty * price
        return (
          <div className="text-right text-xs">
            {new Intl.NumberFormat('fa-IR').format(total)}
            {' '}
            <span className="text-[11px] text-muted-foreground">تومان</span>
          </div>
        )
      },
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: function Cell({ row, table }) {
        const setEditProduct = table.options.meta!.setEditProduct!

        const { mutate, isPending } = useMutation(
          apiClient.products.deleteProduct.mutationOptions({
            onSuccess() {
              toast.success('محصول با موفقیت حذف شد')
            },
          }),
        )

        return (
          <div className="flex items-center gap-2 text-xs">
            <Button asChild variant="outline" size="xs">
              <Link to={`/dashboard/products/${row.original.id}`}>
                مشاهده
              </Link>
            </Button>

            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => setEditProduct(row.original)}
              >
                <RiPencilLine className="size-4" />
              </Button>
            </DialogTrigger>

            <DeleteDialog
              isPending={isPending}
              title="حذف محصول"
              description={() => (
                <span>
                  آیا می‌خواهید محصول
                  {' '}
                  <strong>{row.original.name}</strong>
                  {' '}
                  را حذف کنید؟
                </span>
              )}
              onConfirm={() => {
                mutate({ id: row.original.id })
              }}
            />
          </div>
        )
      },
    },
  ]
}

type BulkScope = 'all' | 'selected' | 'category'
type BulkMode = 'percent' | 'fixed'
type BulkDirection = 'increase' | 'decrease'

function Products() {
  const [rowSelection, setRowSelection] = useState({})
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editProduct, setEditProduct] = useState<IProduct | undefined>(undefined)
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false)
  const [bulkScope, setBulkScope] = useState<BulkScope>('all')
  const [bulkCategory, setBulkCategory] = useState<'secondHand' | 'new' | 'accessory'>('secondHand')
  const [bulkMode, setBulkMode] = useState<BulkMode>('percent')
  const [bulkDirection, setBulkDirection] = useState<BulkDirection>('increase')
  const [bulkValue, setBulkValue] = useState('')
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'secondHand' | 'new' | 'accessory'>('all')

  const columns = useMemo(() => getColumns(), [])

  const filters = useMemo(() => {
    if (categoryFilter === 'all')
      return undefined
    return {
      category: { eq: categoryFilter },
    } as const
  }, [categoryFilter])

  const { data: productsData, refetch } = useQuery(
    apiClient.products.getProducts.queryOptions({
      input: {
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
        sort: { field: 'id', direction: 'desc' },
        search: searchTerm.trim() || undefined,
        filters,
      },
    }),
  )

  const handleSearchChange = (value: string) => {
    setSearchTerm(value)
    setPagination({ ...pagination, pageIndex: 0 })
  }

  const table = useReactTable({
    columns,
    data: productsData?.data ?? [],
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    onRowSelectionChange: setRowSelection,
    manualPagination: true,
    pageCount: productsData?.pagination?.totalPages ?? -1,
    rowCount: productsData?.pagination?.total ?? 0,
    state: {
      rowSelection,
      pagination,
    },
    onPaginationChange: setPagination,
    meta: { setEditProduct },
  })

  // Count products per category for quick overview (based on ALL matching products, not just current page)
  const totalsByCategory = useMemo(() => {
    const base = {
      secondHand: 0,
      new: 0,
      accessory: 0,
    }

    const apiTotals = (productsData as any)?.totalsByCategory
    if (apiTotals) {
      return {
        secondHand: apiTotals.secondHand ?? 0,
        new: apiTotals.new ?? 0,
        accessory: apiTotals.accessory ?? 0,
      }
    }

    // Fallback: compute from current page only (older backend without totalsByCategory)
    for (const p of productsData?.data ?? []) {
      if (p.category in base) {
        base[p.category as keyof typeof base] += 1
      }
    }
    return base
  }, [productsData])

  const bulkPriceMutation = useMutation(
    apiClient.products.bulkUpdatePrices.mutationOptions({
      onSuccess(data) {
        toast.success(`${data.updatedCount.toLocaleString('fa-IR')} محصول به‌روزرسانی شد`)
        refetch()
        setBulkPriceOpen(false)
        setBulkValue('')
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در به‌روزرسانی گروهی قیمت')
      },
    }),
  )

  const selectedProductIds = table.getSelectedRowModel().rows.map(r => r.original.id)

  const handleBulkPriceSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const valueNum = bulkMode === 'percent' ? Number(bulkValue) : Math.round(Number(bulkValue))
    if (Number.isNaN(valueNum) || valueNum < 0) {
      toast.error('مقدار معتبر وارد کنید')
      return
    }
    if (bulkScope === 'selected' && selectedProductIds.length === 0) {
      toast.error('حداقل یک محصول را در جدول انتخاب کنید')
      return
    }
    bulkPriceMutation.mutate({
      scope: bulkScope,
      productIds: bulkScope === 'selected' ? selectedProductIds : undefined,
      category: bulkScope === 'category' ? bulkCategory : undefined,
      mode: bulkMode,
      direction: bulkDirection,
      value: valueNum,
    })
  }

  return (
    <>
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open)
            setEditProduct(undefined)
        }}
      >
        <Card className="w-full text-right">
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>مدیریت محصولات</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                محصولات فروشگاه را تعریف، دسته‌بندی و موجودی را مدیریت کنید.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setBulkPriceOpen(true)}
              >
                <RiPriceTag3Line className="size-4" />
                <span className="mr-2">قیمت‌گذاری گروهی</span>
              </Button>
              <DialogTrigger asChild>
                <Button size="sm">
                  <RiAddLine className="size-4" />
                  <span className="mr-2">افزودن محصول</span>
                </Button>
              </DialogTrigger>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <DialogContent className="sm:max-w-md">
              <ProductForm
                product={editProduct}
                onSuccess={() => {
                  refetch()
                  setDialogOpen(false)
                  setEditProduct(undefined)
                }}
              />
            </DialogContent>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="search"
                placeholder="جستجو نام محصول..."
                value={searchTerm}
                onChange={e => handleSearchChange(e.target.value)}
                className="max-w-xs text-right"
                aria-label="جستجو محصولات"
              />
              <Select
                value={categoryFilter}
                onValueChange={(value) => {
                  setCategoryFilter(value as typeof categoryFilter)
                  setPagination(prev => ({ ...prev, pageIndex: 0 }))
                }}
              >
                <SelectTrigger className="w-44 text-right">
                  <SelectValue placeholder="فیلتر دسته محصول" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">همه دسته‌ها</SelectItem>
                  <SelectItem value="secondHand">دسته دوم</SelectItem>
                  <SelectItem value="new">نو</SelectItem>
                  <SelectItem value="accessory">لوازم جانبی</SelectItem>
                </SelectContent>
              </Select>

              <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                <span>
                  دسته دوم:
                  {' '}
                  <strong>{totalsByCategory.secondHand.toLocaleString('fa-IR')}</strong>
                </span>
                <span>
                  نو:
                  {' '}
                  <strong>{totalsByCategory.new.toLocaleString('fa-IR')}</strong>
                </span>
                <span>
                  لوازم جانبی:
                  {' '}
                  <strong>{totalsByCategory.accessory.toLocaleString('fa-IR')}</strong>
                </span>
              </div>
            </div>

            <Table className="border" dir="rtl">
              <TableHeader>
                {table.getHeaderGroups().map(headerGroup => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map(header => (
                      <TableHead key={header.id}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows?.length
                  ? (
                      table.getRowModel().rows.map(row => (
                        <TableRow
                          data-state={row.getIsSelected() && 'selected'}
                          key={row.id}
                        >
                          {row.getVisibleCells().map(cell => (
                            <TableCell key={cell.id}>
                              {flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext(),
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))
                    )
                  : (
                      <TableRow>
                        <TableCell
                          className="h-24 text-center text-xs text-muted-foreground"
                          colSpan={columns.length}
                        >
                          محصولی یافت نشد
                        </TableCell>
                      </TableRow>
                    )}
              </TableBody>
            </Table>
            <TablePagination table={table} id="products-table" />
          </CardContent>
        </Card>
      </Dialog>

      <Dialog open={bulkPriceOpen} onOpenChange={setBulkPriceOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>قیمت‌گذاری گروهی</DialogTitle>
            <DialogDescription>
              قیمت همه محصولات، محصولات انتخاب‌شده در جدول، یا محصولات یک دسته را به‌صورت درصد یا مبلغ ثابت افزایش یا کاهش دهید.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBulkPriceSubmit} className="space-y-4">
            <FieldGroup>
              <Field>
                <FieldLabel>اعمال روی</FieldLabel>
                <FieldContent>
                  <Select
                    value={bulkScope}
                    onValueChange={v => setBulkScope(v as BulkScope)}
                  >
                    <SelectTrigger className="text-right w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">همه محصولات</SelectItem>
                      <SelectItem value="selected">
                        محصولات انتخاب‌شده
                        {selectedProductIds.length > 0 && ` (${selectedProductIds.length})`}
                      </SelectItem>
                      <SelectItem value="category">بر اساس دسته</SelectItem>
                    </SelectContent>
                  </Select>
                </FieldContent>
              </Field>

              {bulkScope === 'category' && (
                <Field>
                  <FieldLabel>دسته</FieldLabel>
                  <FieldContent>
                    <Select
                      value={bulkCategory}
                      onValueChange={v => setBulkCategory(v as typeof bulkCategory)}
                    >
                      <SelectTrigger className="text-right w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="secondHand">دست دوم</SelectItem>
                        <SelectItem value="new">نو</SelectItem>
                        <SelectItem value="accessory">لوازم جانبی</SelectItem>
                      </SelectContent>
                    </Select>
                  </FieldContent>
                </Field>
              )}

              <Field>
                <FieldLabel>نوع تغییر</FieldLabel>
                <FieldContent>
                  <Select
                    value={bulkMode}
                    onValueChange={v => setBulkMode(v as BulkMode)}
                  >
                    <SelectTrigger className="text-right w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent">درصد</SelectItem>
                      <SelectItem value="fixed">مبلغ ثابت (تومان)</SelectItem>
                    </SelectContent>
                  </Select>
                </FieldContent>
              </Field>

              <Field>
                <FieldLabel>افزایش یا کاهش</FieldLabel>
                <FieldContent>
                  <Select
                    value={bulkDirection}
                    onValueChange={v => setBulkDirection(v as BulkDirection)}
                  >
                    <SelectTrigger className="text-right w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="increase">افزایش</SelectItem>
                      <SelectItem value="decrease">کاهش</SelectItem>
                    </SelectContent>
                  </Select>
                </FieldContent>
              </Field>

              <Field>
                <FieldLabel>
                  {bulkMode === 'percent' ? 'درصد' : 'مبلغ (تومان)'}
                </FieldLabel>
                <FieldContent>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={bulkMode === 'percent' ? 1 : 1000}
                    value={bulkValue}
                    onChange={e => setBulkValue(e.target.value)}
                    placeholder={bulkMode === 'percent' ? 'مثلاً 10' : 'مثلاً 50000'}
                    className="text-right"
                    required
                  />
                </FieldContent>
              </Field>
            </FieldGroup>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkPriceOpen(false)}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={bulkPriceMutation.isPending}>
                {bulkPriceMutation.isPending ? 'در حال اعمال...' : 'اعمال تغییر'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

export default Products

declare module '@tanstack/react-table' {
  export interface TableMeta<TData extends RowData> {
    // eslint-disable-next-line unused-imports/no-unused-vars
    setEditProduct?: (product: TData) => void
  }
}
