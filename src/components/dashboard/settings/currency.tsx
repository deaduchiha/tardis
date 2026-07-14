import type { ColumnDef, RowData } from '@tanstack/react-table'
import type { ICurrency } from './currency-form'
import { RiAddLine, RiMoneyDollarCircleLine, RiPencilLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import DeleteDialog from '@/components/delete-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { apiClient } from '@/server/api/client'
import CurrencyForm from './currency-form'

function getColumns(): ColumnDef<ICurrency>[] {
  return [
    {
      accessorKey: 'name',
      header: 'نام ارز',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue('name')}
        </div>
      ),
    },
    {
      accessorKey: 'symbol',
      header: 'نماد',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue('symbol')}
        </div>
      ),
    },
    {
      accessorKey: 'price',
      header: 'قیمت',
      cell: ({ row }) => {
        const price = row.getValue<number | null>('price')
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
      id: 'actions',
      header: 'عملیات',
      cell: function Cell({ row, table }) {
        const editCurrency = table.options.meta!.setEditCurrency!
        const setDialogOpen = table.options.meta!.setDialogOpen!

        const { mutate, isPending } = useMutation(

          apiClient.currencies.deleteCurrency.mutationOptions({
            onSuccess() {
              toast.success('ارز با موفقیت حذف شد')
            },
          }),
        )

        return (
          <div className="flex items-center gap-2 text-xs">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => {
                editCurrency(row.original)
                setDialogOpen(true)
              }}
            >
              <RiPencilLine className="size-4" />
            </Button>

            <DeleteDialog
              isPending={isPending}
              title="حذف ارز"
              description={() => (
                <span>
                  آیا می‌خواهید ارز
                  {' '}
                  <strong>{row.original.name}</strong>
                  {' '}
                  را حذف کنید؟
                </span>
              )}
              onConfirm={() => {
                mutate({
                  id: row.original.id,
                })
              }}
            />
          </div>
        )
      },
    },
  ]
}

function Currency() {
  const [rowSelection, setRowSelection] = useState({})
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editCurrency, setEditCurrency] = useState<ICurrency | undefined>(undefined)

  const columns = useMemo(() => getColumns(), [])

  const { data: currencies, refetch } = useQuery(
    apiClient.currencies.getCurrencies.queryOptions({
      input: {
        page: 1,
        pageSize: 10,
        sort: {
          field: 'id',
          direction: 'desc',
        },
        filters: {
          isMainCurrency: {
            eq: 0,
          },
        },
      },
    }),
  )

  const { mutate: updateCurrencies, isPending: isUpdatingCurrencies } = useMutation(
    apiClient.currencies.updateCurrenciesFromTGJU.mutationOptions({
      onSuccess() {
        toast.success('قیمت ارزها با موفقیت به‌روزرسانی شد')
        refetch()
      },
      onError() {
        toast.error('خطا در به‌روزرسانی قیمت ارزها')
      },
    }),
  )

  const table = useReactTable({
    columns,
    data: currencies?.data || [],
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    onRowSelectionChange: setRowSelection,
    globalFilterFn: (row, _columnId, filterValue: string) => {
      const search = filterValue.toLowerCase()
      const currency = row.original

      return (
        currency.name.toLowerCase().includes(search)
        || currency.symbol.toLowerCase().includes(search)
      )
    },
    manualPagination: true,
    state: {
      rowSelection,
    },
    meta: {
      setEditCurrency,
      setDialogOpen,
    },
  })

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        setDialogOpen(open)
        if (!open)
          setEditCurrency(undefined)
      }}
    >
      <Card className="w-full text-right">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>مدیریت ارزها</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              ارزهای مورد استفاده در سیستم را تعریف و ارز اصلی را مشخص کنید.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setEditCurrency(undefined)
                setDialogOpen(true)
              }}
            >
              <RiAddLine className="size-4" />
              <span className="mr-2">افزودن ارز</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => updateCurrencies({})}
              disabled={isUpdatingCurrencies}
            >
              <RiMoneyDollarCircleLine size={10} />
              <span className="mr-1">
                {isUpdatingCurrencies ? 'در حال به‌روزرسانی...' : 'به‌روزرسانی قیمت ارز'}
              </span>
            </Button>

          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <DialogContent className="sm:max-w-md">
            <CurrencyForm
              currency={editCurrency}
              onSuccess={() => {
                refetch()
                setDialogOpen(false)
                setEditCurrency(undefined)
              }}
            />
          </DialogContent>

          <Table className="border" dir="rtl">
            <TableHeader>
              {table.getHeaderGroups().map(headerGroup => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    return (
                      <TableHead key={header.id}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                      </TableHead>
                    )
                  })}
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
                        ارزی یافت نشد
                      </TableCell>
                    </TableRow>
                  )}
            </TableBody>
          </Table>

        </CardContent>
      </Card>
    </Dialog>
  )
}

export default Currency

declare module '@tanstack/react-table' {
  export interface TableMeta<TData extends RowData> {
    setEditCurrency?: (_currency: TData) => void
    setDialogOpen?: (_open: boolean) => void
  }
}
