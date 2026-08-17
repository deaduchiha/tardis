import type { ColumnDef, OnChangeFn, PaginationState } from '@tanstack/react-table'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useMemo } from 'react'
import { Link } from 'react-router'
import { formatRial } from '@/components/dashboard/analytics/parts/utils'
import DeleteDialog from '@/components/delete-dialog'
import TablePagination from '@/components/table-pagination'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export interface ProductUnitRow {
  id: number
  productId: number
  serialNumber: string | null
  price: number
  boughtPrice: number
  partnerPrice: number | null
  description: string | null
  invoiceItemId: number | null
  invoiceId?: number | null
  invoiceKind?: 'sell' | 'buy' | null
  isSold?: boolean
  createdAt?: Date
  updatedAt?: Date
}

interface ProductUnitsTableProps {
  units: ProductUnitRow[]
  isLoading: boolean
  pageCount: number
  rowCount: number
  pagination: PaginationState
  onPaginationChange: OnChangeFn<PaginationState>
  onEditUnit: (_unit: ProductUnitRow) => void
  onDeleteUnit: (_id: number) => void
  deleteMutationIsPending: boolean
  emptyMessage?: string
  canWrite?: boolean
  canViewInvoice?: boolean
}

function invoiceLinkLabel(kind: 'sell' | 'buy' | null | undefined) {
  if (kind === 'sell')
    return 'فاکتور فروش'
  if (kind === 'buy')
    return 'فاکتور خرید'
  return 'مشاهده فاکتور'
}

function getColumns(props: {
  onEditUnit: (_unit: ProductUnitRow) => void
  onDeleteUnit: (_id: number) => void
  deleteMutationIsPending: boolean
  canWrite: boolean
  canViewInvoice: boolean
}): ColumnDef<ProductUnitRow>[] {
  return [
    {
      accessorKey: 'serialNumber',
      header: 'شماره سریال',
      cell: ({ row }) => (
        <div className="text-right text-xs font-arad-en">
          {row.original.serialNumber ?? '-'}
        </div>
      ),
    },
    {
      id: 'status',
      header: 'وضعیت',
      cell: ({ row }) => {
        const isSold = row.original.isSold === true
        return (
          <div className="text-right text-xs">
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
          </div>
        )
      },
    },
    {
      id: 'invoice',
      header: 'فاکتور',
      cell: ({ row }) => {
        const invoiceId = row.original.invoiceId
        if (invoiceId == null || !props.canViewInvoice) {
          return (
            <div className="text-right text-xs text-muted-foreground">—</div>
          )
        }
        return (
          <div className="text-right text-xs">
            <Button asChild variant="link" size="xs" className="h-auto px-0">
              <Link to={`/dashboard/invoices/${invoiceId}`}>
                {invoiceLinkLabel(row.original.invoiceKind)}
                {' '}
                <span className="font-arad-en" dir="ltr">
                  #
                  {invoiceId}
                </span>
              </Link>
            </Button>
          </div>
        )
      },
    },
    {
      accessorKey: 'boughtPrice',
      header: 'خرید',
      cell: ({ row }) => (
        <div className="text-right text-xs ">
          {formatRial(row.original.boughtPrice)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      accessorKey: 'price',
      header: 'فروش',
      cell: ({ row }) => (
        <div className="text-right text-xs ">
          {formatRial(row.original.price)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      accessorKey: 'partnerPrice',
      header: 'همکار',
      cell: ({ row }) => {
        const p = row.original.partnerPrice
        return (
          <div className="text-right text-xs  text-muted-foreground">
            {p != null
              ? (
                  <>
                    {formatRial(p)}
                    {' '}
                    <span className="text-[11px]">تومان</span>
                  </>
                )
              : '—'}
          </div>
        )
      },
    },
    {
      accessorKey: 'description',
      header: 'توضیحات',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.original.description ?? '-'}
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: ({ row }) => {
        const u = row.original
        const isSold = u.isSold === true
        return (
          <div className="flex items-center gap-2 text-right text-xs">
            {isSold
              ? (
                  u.invoiceId != null && props.canViewInvoice
                    ? (
                        <Button asChild size="xs" variant="outline">
                          <Link to={`/dashboard/invoices/${u.invoiceId}`}>
                            مشاهده فاکتور
                          </Link>
                        </Button>
                      )
                    : (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )
                )
              : props.canWrite
                ? (
                    <>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => props.onEditUnit(u)}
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
                        isPending={props.deleteMutationIsPending}
                        onConfirm={() => props.onDeleteUnit(u.id)}
                      />
                    </>
                  )
                : (
                    <span className="text-[11px] text-muted-foreground">—</span>
                  )}
          </div>
        )
      },
    },
  ]
}

export function ProductUnitsTable({
  units,
  isLoading,
  pageCount,
  rowCount,
  pagination,
  onPaginationChange,
  onEditUnit,
  onDeleteUnit,
  deleteMutationIsPending,
  emptyMessage,
  canWrite = true,
  canViewInvoice = true,
}: ProductUnitsTableProps) {
  const columns = useMemo(
    () => getColumns({
      onEditUnit,
      onDeleteUnit,
      deleteMutationIsPending,
      canWrite,
      canViewInvoice,
    }),
    [onEditUnit, onDeleteUnit, deleteMutationIsPending, canWrite, canViewInvoice],
  )

  const table = useReactTable({
    columns,
    data: units,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount,
    rowCount,
    state: {
      pagination,
    },
    onPaginationChange,
  })

  return (
    <div className="space-y-3">
      {isLoading && (
        <p className="text-xs text-muted-foreground">در حال بارگذاری زیرمحصول‌ها...</p>
      )}
      {!isLoading && units.length === 0 && (
        <p className="text-xs text-muted-foreground">
          {emptyMessage ?? 'هنوز هیچ زیرمحصول/سریالی برای این محصول ثبت نشده است.'}
        </p>
      )}
      {!isLoading && units.length > 0 && (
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
                  className={row.original.isSold ? 'bg-muted/30 text-muted-foreground' : undefined}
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
            id="product-units-table"
            limits={[5, 10, 25, 50]}
          />
        </>
      )}
    </div>
  )
}
