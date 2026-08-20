import type { ColumnDef, OnChangeFn, PaginationState } from '@tanstack/react-table'
import type { ApiClientOutputs } from '@/server/api/client'
import { RiEyeLine, RiPencilLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { formatRial } from '@/components/dashboard/analytics/parts/utils'
import DeleteDialog from '@/components/delete-dialog'
import TablePagination from '@/components/table-pagination'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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

type ProductInvoiceRow = ApiClientOutputs['products']['getProductInvoices']['items'][number]

type KindFilter = 'all' | 'sell' | 'buy'
type StatusFilter = 'all' | 'draft' | 'paid' | 'canceled'

interface ProductInvoicesSectionProps {
  productId: number
  onChanged?: () => void
}

function invoiceTypeLabel(type: string) {
  if (type === 'sell')
    return 'فروش'
  if (type === 'buy')
    return 'خرید'
  if (type === 'service')
    return 'خدمات'
  if (type === 'repair')
    return 'تعمیر'
  return type
}

function statusMeta(status: string): { label: string, variant: 'outline' | 'default' | 'destructive' | 'secondary' } {
  if (status === 'paid')
    return { label: 'تسویه شده', variant: 'default' }
  if (status === 'canceled')
    return { label: 'لغو شده', variant: 'destructive' }
  return { label: 'پیش‌نویس', variant: 'outline' }
}

function getColumns(opts: {
  isCanceling: boolean
  onCancel: (_id: number) => void
}): ColumnDef<ProductInvoiceRow>[] {
  return [
    {
      accessorKey: 'id',
      header: '#',
      cell: ({ row }) => (
        <div className="text-right text-xs font-arad-en" dir="ltr">
          {row.original.id}
        </div>
      ),
    },
    {
      accessorKey: 'type',
      header: 'نوع',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {invoiceTypeLabel(row.original.type)}
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'وضعیت',
      cell: ({ row }) => {
        const meta = statusMeta(row.original.status)
        return (
          <Badge variant={meta.variant} className="text-[11px]">
            {meta.label}
          </Badge>
        )
      },
    },
    {
      accessorKey: 'createdDate',
      header: 'تاریخ',
      cell: ({ row }) => {
        const d = row.original.createdDate
        const label = d instanceof Date
          ? d.toLocaleDateString('fa-IR')
          : d
            ? new Date(d).toLocaleDateString('fa-IR')
            : '—'
        return <div className="text-right text-xs">{label}</div>
      },
    },
    {
      id: 'customer',
      header: 'مشتری',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.original.customer?.name?.trim() || '—'}
        </div>
      ),
    },
    {
      accessorKey: 'productQty',
      header: 'تعداد این محصول',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.original.productQty.toLocaleString('fa-IR')}
        </div>
      ),
    },
    {
      accessorKey: 'productAmount',
      header: 'مبلغ این محصول',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatRial(row.original.productAmount)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      accessorKey: 'totalPrice',
      header: 'مبلغ فاکتور',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatRial(row.original.totalPrice ?? 0)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: ({ row }) => {
        const inv = row.original
        const isCanceled = inv.status === 'canceled'
        return (
          <div className="flex items-center gap-2 text-xs">
            <Button asChild variant="outline" size="icon-sm" title="مشاهده">
              <Link to={`/dashboard/invoices/${inv.id}`}>
                <RiEyeLine className="size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="icon-sm" title="ویرایش">
              <Link to={`/dashboard/invoices/${inv.id}/edit`}>
                <RiPencilLine className="size-4" />
              </Link>
            </Button>
            {!isCanceled && (
              <DeleteDialog
                isPending={opts.isCanceling}
                title="لغو فاکتور"
                description={() => (
                  <span>
                    آیا می‌خواهید فاکتور شماره
                    {' '}
                    <strong>{inv.id}</strong>
                    {' '}
                    را لغو کنید؟
                  </span>
                )}
                onConfirm={() => opts.onCancel(inv.id)}
              />
            )}
          </div>
        )
      },
    },
  ]
}

export function ProductInvoicesSection({ productId, onChanged }: ProductInvoicesSectionProps) {
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  })

  const { data, isLoading, refetch } = useQuery(
    apiClient.products.getProductInvoices.queryOptions({
      input: {
        productId,
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
        kind: kindFilter,
        status: statusFilter,
      },
    }),
  )

  const { mutate: cancelInvoice, isPending: isCanceling } = useMutation(
    apiClient.invoices.cancelInvoice.mutationOptions({
      onSuccess() {
        toast.success('فاکتور لغو شد')
        void refetch()
        onChanged?.()
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'لغو فاکتور ناموفق بود')
      },
    }),
  )

  const columns = useMemo(
    () => getColumns({
      isCanceling,
      onCancel: id => cancelInvoice({ id }),
    }),
    [isCanceling, cancelInvoice],
  )

  const items = data?.items ?? []
  const pageCount = data?.pagination?.totalPages ?? 1
  const rowCount = data?.pagination?.total ?? 0

  const table = useReactTable({
    columns,
    data: items,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount,
    rowCount,
    state: { pagination },
    onPaginationChange: setPagination as OnChangeFn<PaginationState>,
  })

  return (
    <Card className="text-right">
      <CardHeader>
        <CardTitle>فاکتورهای مرتبط</CardTitle>
        <p className="text-xs text-muted-foreground">
          فاکتورهای فروش و خریدی که این محصول در آن‌ها ثبت شده است.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={kindFilter}
            onValueChange={(v) => {
              setKindFilter(v as KindFilter)
              setPagination(prev => ({ ...prev, pageIndex: 0 }))
            }}
          >
            <SelectTrigger className="w-full text-right sm:w-40" aria-label="فیلتر نوع فاکتور">
              <SelectValue placeholder="نوع" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه انواع</SelectItem>
              <SelectItem value="sell">فروش</SelectItem>
              <SelectItem value="buy">خرید</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v as StatusFilter)
              setPagination(prev => ({ ...prev, pageIndex: 0 }))
            }}
          >
            <SelectTrigger className="w-full text-right sm:w-40" aria-label="فیلتر وضعیت فاکتور">
              <SelectValue placeholder="وضعیت" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="draft">پیش‌نویس</SelectItem>
              <SelectItem value="paid">تسویه شده</SelectItem>
              <SelectItem value="canceled">لغو شده</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading && (
          <p className="text-xs text-muted-foreground">در حال بارگذاری فاکتورها...</p>
        )}
        {!isLoading && items.length === 0 && (
          <p className="text-xs text-muted-foreground">فاکتوری برای این محصول یافت نشد.</p>
        )}
        {!isLoading && items.length > 0 && (
          <>
            <Table className="border" dir="rtl">
              <TableHeader>
                {table.getHeaderGroups().map(headerGroup => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map(header => (
                      <TableHead key={header.id} className="text-right text-[11px]">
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
                {table.getRowModel().rows.map(row => (
                  <TableRow
                    key={row.id}
                    className={row.original.status === 'canceled' ? 'bg-muted/30 text-muted-foreground' : undefined}
                  >
                    {row.getVisibleCells().map(cell => (
                      <TableCell key={cell.id} className="text-right text-xs">
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePagination
              table={table}
              id="product-invoices-table"
              limits={[5, 10, 25, 50]}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}
