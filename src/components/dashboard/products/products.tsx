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
import { Dialog, DialogContent } from '@/components/ui/dialog'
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
import { usePermission } from '@/hooks/use-permission'
import { apiClient } from '@/server/api/client'
import { BulkPriceDialog } from './bulk-price-dialog'
import ProductForm from './product-form'

function getColumns(refetch: () => void, canWrite: boolean): ColumnDef<IProduct>[] {
  return [
    ...(canWrite
      ? [{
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
      } satisfies ColumnDef<IProduct>]
      : []),
    {
      accessorKey: 'name',
      header: 'نام محصول',
      cell: ({ row }) => (
        <div className="text-right font-arad-en text-xs">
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
      accessorKey: 'hasSubProducts',
      header: 'زیرمحصول / سریال',
      cell: ({ row }) => {
        const hasSubProducts = Boolean((row.original as { hasSubProducts?: boolean | number }).hasSubProducts)
        return (
          <div className="text-right text-xs">
            {hasSubProducts
              ? (
                <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  بله
                </span>
              )
              : (
                <span className="text-muted-foreground">خیر</span>
              )}
          </div>
        )
      },
    },
    {
      accessorKey: 'qty',
      header: 'موجودی',
      cell: ({ row }) => {
        const hasSubProducts = Boolean((row.original as { hasSubProducts?: boolean | number }).hasSubProducts)
        const quantity = hasSubProducts
          ? (row.original as { unitCount?: number }).unitCount ?? 0
          : row.original.qty ?? 0

        return (
          <div className="text-right text-xs">
            {quantity.toLocaleString('fa-IR')}
          </div>
        )
      },
    },
    {
      accessorKey: 'boughtPrice',
      header: 'قیمت خرید',
      cell: ({ row }) => {
        const hasSubProducts = Boolean(row.original.hasSubProducts)
        return (
          <div className="text-right text-xs">
            {hasSubProducts ? 'بر اساس زیرمحصول' : new Intl.NumberFormat('fa-IR').format(row.original.boughtPrice ?? 0)}
          </div>
        )
      },
    },
    {
      accessorKey: 'price',
      header: 'قیمت فروش',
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
      header: 'ارزش خرید موجودی',
      cell: ({ row }) => {
        const hasSubProducts = (row.original as any).hasSubProducts
        const inventoryValue = (row.original as any).inventoryValue ?? 0
        const qty = row.original.qty ?? 0
        const boughtPrice = row.original.boughtPrice ?? 0
        const total = hasSubProducts ? inventoryValue : qty * boughtPrice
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
        const setDialogOpen = table.options.meta!.setDialogOpen!

        const { mutate, isPending } = useMutation(
          apiClient.products.deleteProduct.mutationOptions({
            onSuccess() {
              toast.success('محصول با موفقیت حذف شد')
              refetch()
            },
            onError(error) {
              toast.error(error.message || 'حذف محصول ناموفق بود')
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

            {canWrite && (
              <>
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={() => {
                    setEditProduct(row.original)
                    setDialogOpen(true)
                  }}
                >
                  <RiPencilLine className="size-4" />
                </Button>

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
              </>
            )}
          </div>
        )
      },
    },
  ]
}

function Products() {
  const canWrite = usePermission('page:products:write')
  const [rowSelection, setRowSelection] = useState({})
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editProduct, setEditProduct] = useState<IProduct | undefined>(undefined)
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false)
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 50,
  })
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'secondHand' | 'new' | 'accessory'>('all')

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

  const columns = useMemo(() => getColumns(refetch, canWrite), [refetch, canWrite])

  const handleSearchChange = (value: string) => {
    setSearchTerm(value)
    setPagination({ ...pagination, pageIndex: 0 })
  }

  const table = useReactTable({
    columns,
    data: productsData?.data ?? [],
    enableRowSelection: canWrite,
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
    meta: { setEditProduct, setDialogOpen },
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

  const selectedProductIds = table.getSelectedRowModel().rows.map(r => r.original.id)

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
              <CardTitle>{canWrite ? 'مدیریت محصولات' : 'محصولات'}</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                {canWrite
                  ? 'محصولات فروشگاه را تعریف، دسته‌بندی و موجودی را مدیریت کنید.'
                  : 'فهرست محصولات و موجودی فروشگاه.'}
              </p>
            </div>

            {canWrite && (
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
                <Button
                  size="sm"
                  onClick={() => {
                    setEditProduct(undefined)
                    setDialogOpen(true)
                  }}
                >
                  <RiAddLine className="size-4" />
                  <span className="mr-2">افزودن محصول</span>
                </Button>
              </div>
            )}
          </CardHeader>

          <CardContent className="space-y-4">
            {canWrite && (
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
            )}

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

      {canWrite && (
        <BulkPriceDialog
          open={bulkPriceOpen}
          onOpenChange={setBulkPriceOpen}
          selectedProductIds={selectedProductIds}
          onSuccess={() => {
            refetch()
          }}
        />
      )}
    </>
  )
}

export default Products

declare module '@tanstack/react-table' {
  export interface TableMeta<TData extends RowData> {

    setEditProduct?: (product: TData) => void
    setDialogOpen?: (open: boolean) => void
  }
}
