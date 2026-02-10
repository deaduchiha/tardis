import type { ColumnDef, RowData } from '@tanstack/react-table'
import type { ApiClientOutputs } from '@/server/api/client'
import { RiAddLine, RiPencilLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import DeleteDialog from '@/components/delete-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Input } from '@/components/ui/input'
import { apiClient } from '@/server/api/client'
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'

type IBank = ApiClientOutputs['banks']['getBanks']['data'][number]

interface BankFormInput {
  id?: number
  name: string
  balance: number
}

function getColumns(): ColumnDef<IBank>[] {
  return [
    {
      accessorKey: 'name',
      header: 'نام حساب',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue('name')}
        </div>
      ),
    },
    {
      accessorKey: 'balance',
      header: 'مانده',
      cell: ({ row }) => {
        const balance = row.getValue<number>('balance')
        return (
          <div className="text-right text-xs">
            {balance != null
              ? new Intl.NumberFormat('fa-IR').format(balance)
              : '-'}
          </div>
        )
      },
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: function Cell({ row, table }) {
        const setEditBank = table.options.meta!.setEditBank!

        const { mutate, isPending } = useMutation(
          apiClient.banks.deleteBank.mutationOptions({
            onSuccess() {
              toast.success('حساب بانکی با موفقیت حذف شد')
            },
          }),
        )

        return (
          <div className="flex items-center gap-2 text-xs">
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => setEditBank(row.original)}
              >
                <RiPencilLine className="size-4" />
              </Button>
            </DialogTrigger>

            <DeleteDialog
              isPending={isPending}
              title="حذف حساب بانکی"
              description={() => (
                <span>
                  آیا می‌خواهید حساب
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

function Banks() {
  const [rowSelection, setRowSelection] = useState({})
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editBank, setEditBank] = useState<IBank | undefined>(undefined)

  const columns = useMemo(() => getColumns(), [])

  const { data: banksData, refetch } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 50,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const { mutate: saveBank, isPending } = useMutation(
    apiClient.banks.createOrUpdateBank.mutationOptions({
      onSuccess() {
        toast.success(`حساب بانکی با موفقیت ${editBank ? 'به‌روزرسانی' : 'ایجاد'} شد`)
        refetch()
        setDialogOpen(false)
        setEditBank(undefined)
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ذخیره حساب بانکی')
      },
    }),
  )

  const table = useReactTable({
    columns,
    data: banksData?.data || [],
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    onRowSelectionChange: setRowSelection,
    state: {
      rowSelection,
    },
    meta: {
      setEditBank,
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const values: BankFormInput = {
      id: editBank?.id,
      name: String(formData.get('name') ?? '').trim(),
      balance: Number(formData.get('balance') ?? 0) || 0,
    }

    if (!values.name) {
      toast.error('نام حساب الزامی است')
      return
    }

    saveBank(values)
  }

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        setDialogOpen(open)
        if (!open)
          setEditBank(undefined)
      }}
    >
      <Card className="w-full text-right">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>مدیریت حساب‌های بانکی</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              حساب‌های بانکی برای اتصال به فاکتورها و مدیریت مانده تعریف کنید.
            </p>
          </div>

          <DialogTrigger asChild>
            <Button size="sm">
              <RiAddLine className="size-4" />
              <span className="mr-2">افزودن حساب</span>
            </Button>
          </DialogTrigger>
        </CardHeader>

        <CardContent className="space-y-4">
          <DialogContent className="sm:max-w-md">
            <form onSubmit={handleSubmit} className="space-y-4">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="bank-form-name">نام حساب</FieldLabel>
                  <FieldContent>
                    <Input
                      id="bank-form-name"
                      name="name"
                      defaultValue={editBank?.name ?? ''}
                      className="text-right"
                    />
                    <FieldError />
                  </FieldContent>
                </Field>

                <Field>
                  <FieldLabel htmlFor="bank-form-balance">مانده اولیه</FieldLabel>
                  <FieldContent>
                    <Input
                      id="bank-form-balance"
                      name="balance"
                      type="number"
                      inputMode="numeric"
                      defaultValue={editBank?.balance ?? 0}
                      className="text-right"
                    />
                    <FieldError />
                  </FieldContent>
                </Field>
              </FieldGroup>

              <Field orientation="horizontal" className="justify-end gap-2">
                <Button type="submit" disabled={isPending}>
                  ثبت حساب
                </Button>
              </Field>
            </form>
          </DialogContent>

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
                        حسابی یافت نشد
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

export default Banks

declare module '@tanstack/react-table' {
  export interface TableMeta<TData extends RowData> {
    setEditBank?: (bank: TData) => void
  }
}

