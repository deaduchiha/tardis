import type { ColumnDef, PaginationState, RowData } from '@tanstack/react-table'
import type { ICustomer } from './customer-form'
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
import { formatCustomerName } from '@/lib/customer-name'
import { apiClient } from '@/server/api/client'
import CustomerForm from './customer-form'

function getColumns(): ColumnDef<ICustomer>[] {
  return [
    {
      id: 'fullName',
      header: 'نام',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          <Link
            to={`/dashboard/customers/${row.original.id}`}
            className="font-semibold text-primary hover:underline"
          >
            {formatCustomerName(row.original)}
          </Link>
        </div>
      ),
    },
    {
      accessorKey: 'gender',
      header: 'جنسیت',
      cell: ({ row }) => {
        const g = row.getValue<string | null>('gender')
        return (
          <div className="text-right text-xs">
            {g === 'male' ? 'مرد' : g === 'female' ? 'زن' : '-'}
          </div>
        )
      },
    },
    {
      accessorKey: 'phone',
      header: 'شماره تماس',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue<string | null>('phone') ?? '-'}
        </div>
      ),
    },
    {
      accessorKey: 'birthDate',
      header: 'تاریخ تولد',
      cell: ({ row }) => {
        const date = row.getValue<number | null>('birthDate')
        return (
          <div className="text-right text-xs">
            {date != null
              ? new Date(date).toLocaleDateString('fa-IR')
              : '-'}
          </div>
        )
      },
    },
    {
      accessorKey: 'address',
      header: 'آدرس',
      cell: ({ row }) => (
        <div className="max-w-32 truncate text-right text-xs">
          {row.getValue<string | null>('address') ?? '-'}
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: function Cell({ row, table }) {
        const setEditCustomer = table.options.meta!.setEditCustomer!
        const setDialogOpen = table.options.meta!.setDialogOpen!

        const { mutate, isPending } = useMutation(
          apiClient.customers.deleteCustomer.mutationOptions({
            onSuccess() {
              toast.success('مشتری با موفقیت حذف شد')
            },
          }),
        )

        return (
          <div className="flex items-center gap-2 text-xs">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => {
                setEditCustomer(row.original)
                setDialogOpen(true)
              }}
            >
              <RiPencilLine className="size-4" />
            </Button>

            <DeleteDialog
              isPending={isPending}
              title="حذف مشتری"
              description={() => (
                <span>
                  آیا می‌خواهید مشتری
                  {' '}
                  <strong>{formatCustomerName(row.original)}</strong>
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

function Customers() {
  const [rowSelection, setRowSelection] = useState({})
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editCustomer, setEditCustomer] = useState<ICustomer | undefined>(undefined)
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 50,
  })
  const [searchTerm, setSearchTerm] = useState('')
  const [partnerFilter, setPartnerFilter] = useState<'all' | 'partner'>('all')

  const columns = useMemo(() => getColumns(), [])

  const filters = useMemo(() => {
    if (partnerFilter === 'partner') {
      // Filter only partner customers (isPartner = 1)
      return {
        isPartner: { eq: 1 },
      } as const
    }
    return undefined
  }, [partnerFilter])

  const { data: customersData, refetch } = useQuery(
    apiClient.customers.getCustomers.queryOptions({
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
    data: customersData?.data ?? [],
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    onRowSelectionChange: setRowSelection,
    manualPagination: true,
    pageCount: customersData?.pagination?.totalPages ?? -1,
    rowCount: customersData?.pagination?.total ?? 0,
    state: {
      rowSelection,
      pagination,
    },
    onPaginationChange: setPagination,
    meta: { setEditCustomer, setDialogOpen },
  })

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        setDialogOpen(open)
        if (!open)
          setEditCustomer(undefined)
      }}
    >
      <Card className="w-full text-right">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>مدیریت مشتریان</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              مشتریان فروشگاه را تعریف و ویرایش کنید.
            </p>
          </div>

          <Button
            size="sm"
            onClick={() => {
              setEditCustomer(undefined)
              setDialogOpen(true)
            }}
          >
            <RiAddLine className="size-4" />
            <span className="mr-2">افزودن مشتری</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <DialogContent className="sm:max-w-md">
            <CustomerForm
              customer={editCustomer}
              onSuccess={() => {
                refetch()
                setDialogOpen(false)
                setEditCustomer(undefined)
              }}
            />
          </DialogContent>

          <div className="flex items-center gap-2">
            <Input
              type="search"
              placeholder="جستجو نام، نام خانوادگی یا شماره..."
              value={searchTerm}
              onChange={e => handleSearchChange(e.target.value)}
              className="max-w-xs text-right"
              aria-label="جستجو مشتریان"
            />
            <Select
              value={partnerFilter}
              onValueChange={(value) => {
                setPartnerFilter(value as 'all' | 'partner')
                setPagination(prev => ({ ...prev, pageIndex: 0 }))
              }}
            >
              <SelectTrigger className="w-40 text-right">
                <SelectValue placeholder="فیلتر مشتریان" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  همه مشتریان
                </SelectItem>
                <SelectItem value="partner">
                  فقط مشتریان همکار
                </SelectItem>
              </SelectContent>
            </Select>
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
                        مشتری یافت نشد
                      </TableCell>
                    </TableRow>
                  )}
            </TableBody>
          </Table>
          <TablePagination table={table} id="customers-table" />
        </CardContent>
      </Card>
    </Dialog>
  )
}

export default Customers

declare module '@tanstack/react-table' {
  export interface TableMeta<TData extends RowData> {

    setEditCustomer?: (_customer: TData) => void
    setDialogOpen?: (open: boolean) => void
  }
}
