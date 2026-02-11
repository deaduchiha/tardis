import type { ColumnDef, PaginationState, RowData } from '@tanstack/react-table'
import type { IProduct } from './product-form'
import { RiAddLine, RiPencilLine } from '@remixicon/react'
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
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog'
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
        const price = row.getValue<number>('price')
        return (
          <div className="text-right text-xs">
            {price != null
              ? new Intl.NumberFormat('fa-IR').format(price)
              : '-'}
          </div>
        )
      },
    },
    {
      id: 'totalPrice',
      header: 'ارزش کل',
      cell: ({ row }) => {
        const qty = row.original.qty ?? 0
        const price = row.original.price ?? 0
        const total = qty * price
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

function Products() {
  const [rowSelection, setRowSelection] = useState({})
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editProduct, setEditProduct] = useState<IProduct | undefined>(undefined)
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

  // Count products (number of products) per category for quick overview
  const totalsByCategory = useMemo(() => {
    const totals = {
      secondHand: 0,
      new: 0,
      accessory: 0,
    }
    for (const p of productsData?.data ?? []) {
      if (p.category in totals) {
        totals[p.category as keyof typeof totals] += 1
      }
    }
    return totals
  }, [productsData])

  return (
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

          <DialogTrigger asChild>
            <Button size="sm">
              <RiAddLine className="size-4" />
              <span className="mr-2">افزودن محصول</span>
            </Button>
          </DialogTrigger>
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
  )
}

export default Products

declare module '@tanstack/react-table' {
  export interface TableMeta<TData extends RowData> {
    // eslint-disable-next-line unused-imports/no-unused-vars
    setEditProduct?: (product: TData) => void
  }
}
