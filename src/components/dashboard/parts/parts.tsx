import type { ColumnDef, PaginationState, RowData } from '@tanstack/react-table'
import type { IPart } from './part-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { Pencil, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { formatRial } from '@/components/dashboard/analytics/parts/utils'
import DeleteDialog from '@/components/delete-dialog'
import TablePagination from '@/components/table-pagination'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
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
import PartForm from './part-form'

function getColumns(refetch: () => void, canWrite: boolean): ColumnDef<IPart>[] {
  return [
    {
      accessorKey: 'name',
      header: 'نام قطعه',
      cell: ({ row }) => (
        <div className="text-right text-xs font-medium">
          <Link
            to={`/dashboard/parts/${row.original.id}`}
            className="hover:underline"
          >
            {row.getValue('name')}
          </Link>
        </div>
      ),
    },
    {
      accessorKey: 'itemCount',
      header: 'تعداد زیرقطعه',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {(row.original.itemCount ?? 0).toLocaleString('fa-IR')}
        </div>
      ),
    },
    {
      accessorKey: 'totalQuantity',
      header: 'جمع تعداد',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {(row.original.totalQuantity ?? 0).toLocaleString('fa-IR')}
        </div>
      ),
    },
    {
      accessorKey: 'sumPrice',
      header: 'جمع خرید',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatRial(row.original.sumPrice ?? 0)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      accessorKey: 'sumSellPrice',
      header: 'جمع فروش',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatRial(row.original.sumSellPrice ?? 0)}
          {' '}
          <span className="text-[11px] text-muted-foreground">تومان</span>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: function Cell({ row, table }) {
        const setEditPart = table.options.meta!.setEditPart!
        const setDialogOpen = table.options.meta!.setDialogOpen!

        const { mutate, isPending } = useMutation(
          apiClient.parts.deletePart.mutationOptions({
            onSuccess() {
              toast.success('قطعه با موفقیت حذف شد')
              refetch()
            },
            onError(err: { message?: string }) {
              toast.error(err.message ?? 'خطا در حذف قطعه')
            },
          }),
        )

        return (
          <div className="flex items-center gap-2 text-xs">
            <Button asChild variant="outline" size="xs">
              <Link to={`/dashboard/parts/${row.original.id}`}>
                مشاهده
              </Link>
            </Button>

            {canWrite && (
              <>
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={() => {
                    setEditPart(row.original)
                    setDialogOpen(true)
                  }}
                >
                  <Pencil className="size-4" />
                </Button>

                <DeleteDialog
                  isPending={isPending}
                  title="حذف قطعه"
                  description={() => (
                    <span>
                      آیا می‌خواهید قطعه
                      {' '}
                      <strong>{row.original.name}</strong>
                      {' '}
                      و تمام زیرقطعه‌های آن را حذف کنید؟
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

export default function Parts() {
  const canWrite = usePermission('page:parts:write')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editPart, setEditPart] = useState<IPart | undefined>(undefined)
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 50,
  })
  const [searchTerm, setSearchTerm] = useState('')

  const { data: partsData, refetch, isLoading } = useQuery(
    apiClient.parts.getParts.queryOptions({
      input: {
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
        sort: { field: 'id', direction: 'desc' },
        search: searchTerm.trim() || undefined,
      },
    }),
  )

  const columns = useMemo(() => getColumns(refetch, canWrite), [refetch, canWrite])

  const table = useReactTable({
    columns,
    data: partsData?.data ?? [],
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: partsData?.pagination?.totalPages ?? -1,
    rowCount: partsData?.pagination?.total ?? 0,
    state: { pagination },
    onPaginationChange: setPagination,
    meta: { setEditPart, setDialogOpen },
  })

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        setDialogOpen(open)
        if (!open)
          setEditPart(undefined)
      }}
    >
      <Card className="w-full text-right border border-border/60 shadow-none ring-0">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>مدیریت قطعات</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              قطعات و زیرقطعه‌ها را تعریف کنید. جمع مبلغ از مجموع قیمت زیرقطعه‌ها محاسبه می‌شود.
            </p>
          </div>

          {canWrite && (
            <Button
              size="sm"
              onClick={() => {
                setEditPart(undefined)
                setDialogOpen(true)
              }}
            >
              <Plus className="size-4" />
              <span className="mr-1">افزودن قطعه</span>
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          <DialogContent className="sm:max-w-md">
            <PartForm
              key={editPart?.id ?? 'new'}
              part={editPart}
              onSuccess={() => {
                refetch()
                setDialogOpen(false)
                setEditPart(undefined)
              }}
            />
          </DialogContent>

          <Input
            type="search"
            placeholder="جستجو نام قطعه..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPagination(prev => ({ ...prev, pageIndex: 0 }))
            }}
            className="max-w-xs text-right"
            aria-label="جستجو قطعات"
          />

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
                          قطعه‌ای یافت نشد
                        </TableCell>
                      </TableRow>
                    )}
            </TableBody>
          </Table>

          <TablePagination table={table} />
        </CardContent>
      </Card>
    </Dialog>
  )
}

declare module '@tanstack/react-table' {
  export interface TableMeta<_TData extends RowData> {
    setEditPart?: (_part: IPart | undefined) => void
    setDialogOpen?: (_open: boolean) => void
  }
}
