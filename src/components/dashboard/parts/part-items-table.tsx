import type { ColumnDef, OnChangeFn, PaginationState } from '@tanstack/react-table'
import type { PartItemRow } from './part-item-form'
import { Pencil } from 'lucide-react'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useMemo } from 'react'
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

interface PartItemsTableProps {
  items: PartItemRow[]
  isLoading: boolean
  pageCount: number
  rowCount: number
  pagination: PaginationState
  onPaginationChange: OnChangeFn<PaginationState>
  onEditItem: (_item: PartItemRow) => void
  onDeleteItem: (_id: number) => void
  deleteMutationIsPending: boolean
}

function getColumns(props: {
  onEditItem: (_item: PartItemRow) => void
  onDeleteItem: (_id: number) => void
  deleteMutationIsPending: boolean
}): ColumnDef<PartItemRow>[] {
  return [
    {
      accessorKey: 'serial',
      header: 'شماره سریال',
      cell: ({ row }) => (
        <div className="text-right text-xs font-arad-en">
          {row.original.serial ?? '—'}
        </div>
      ),
    },
    {
      accessorKey: 'cost',
      header: 'خرید واحد',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatRial(row.original.cost)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      accessorKey: 'sellPrice',
      header: 'فروش واحد',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatRial(row.original.sellPrice)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      accessorKey: 'quantity',
      header: 'تعداد',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.original.quantity.toLocaleString('fa-IR')}
        </div>
      ),
    },
    {
      accessorKey: 'totalPrice',
      header: 'جمع خرید',
      cell: ({ row }) => (
        <div className="text-right text-xs font-medium">
          {formatRial(row.original.totalPrice)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      accessorKey: 'sellTotalPrice',
      header: 'جمع فروش',
      cell: ({ row }) => (
        <div className="text-right text-xs font-medium">
          {formatRial(row.original.sellTotalPrice)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => props.onEditItem(row.original)}
          >
            <Pencil className="size-4" />
          </Button>
          <DeleteDialog
            isPending={props.deleteMutationIsPending}
            title="حذف زیرقطعه"
            description={() => (
              <span>
                آیا می‌خواهید این زیرقطعه
                {row.original.serial
                  ? (
                      <>
                        {' '}
                        (
                        <strong className="font-arad-en">{row.original.serial}</strong>
                        )
                      </>
                    )
                  : null}
                {' '}
                را حذف کنید؟
              </span>
            )}
            onConfirm={() => props.onDeleteItem(row.original.id)}
          />
        </div>
      ),
    },
  ]
}

export function PartItemsTable({
  items,
  isLoading,
  pageCount,
  rowCount,
  pagination,
  onPaginationChange,
  onEditItem,
  onDeleteItem,
  deleteMutationIsPending,
}: PartItemsTableProps) {
  const columns = useMemo(
    () => getColumns({ onEditItem, onDeleteItem, deleteMutationIsPending }),
    [onEditItem, onDeleteItem, deleteMutationIsPending],
  )

  const table = useReactTable({
    columns,
    data: items,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount,
    rowCount,
    state: { pagination },
    onPaginationChange,
  })

  return (
    <div className="space-y-3">
      <Table className="border" dir="rtl">
        <TableHeader>
          {table.getHeaderGroups().map(headerGroup => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map(header => (
                <TableHead key={header.id}>
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {isLoading
            ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-16 text-center text-xs text-muted-foreground">
                    در حال بارگذاری…
                  </TableCell>
                </TableRow>
              )
            : table.getRowModel().rows.length
              ? table.getRowModel().rows.map(row => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map(cell => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="h-16 text-center text-xs text-muted-foreground">
                      زیرقطعه‌ای ثبت نشده است
                    </TableCell>
                  </TableRow>
                )}
        </TableBody>
      </Table>
      <TablePagination table={table} />
    </div>
  )
}
