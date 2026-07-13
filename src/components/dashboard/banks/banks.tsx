import type { ColumnDef, RowData } from '@tanstack/react-table'
import type { ApiClientOutputs } from '@/server/api/client'
import { RiAddLine, RiPencilLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import DeleteDialog from '@/components/delete-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { apiClient } from '@/server/api/client'

type IBank = ApiClientOutputs['banks']['getBanks']['data'][number]

interface BankFormInput {
  id?: number
  name: string
  cardNumber: string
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
      accessorKey: 'cardNumber',
      header: 'شماره کارت',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue('cardNumber') ?? '-'}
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
            {' '}
            <span className="text-xs text-muted-foreground">تومان</span>
          </div>
        )
      },
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: function Cell({ row, table }) {
        const setEditBank = table.options.meta!.setEditBank!
        const setDialogOpen = table.options.meta!.setDialogOpen!

        const { mutate, isPending } = useMutation(
          apiClient.banks.deleteBank.mutationOptions({
            onSuccess() {
              toast.success('حساب بانکی با موفقیت حذف شد')
            },
          }),
        )

        return (
          <div className="flex items-center gap-2 text-xs">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => {
                setEditBank(row.original)
                setDialogOpen(true)
              }}
            >
              <RiPencilLine className="size-4" />
            </Button>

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

  const form = useForm<BankFormInput>({
    defaultValues: {
      id: undefined,
      name: '',
      cardNumber: '',
      balance: 0,
    },
  })

  useEffect(() => {
    if (dialogOpen) {
      form.reset({
        id: editBank?.id,
        name: editBank?.name ?? '',
        cardNumber: editBank?.cardNumber ?? '',
        balance: editBank?.balance ?? 0,
      })
    }
  }, [dialogOpen, editBank, form])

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
      setDialogOpen,
    },
  })

  const onSubmit = form.handleSubmit((values) => {
    if (!values.name.trim()) {
      form.setError('name', { message: 'نام حساب الزامی است' })
      return
    }
    saveBank({
      id: values.id,
      name: values.name.trim(),
      cardNumber: values.cardNumber.trim(),
      balance: Number(values.balance) || 0,
    })
  })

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

          <Button
            size="sm"
            onClick={() => {
              setEditBank(undefined)
              setDialogOpen(true)
            }}
          >
            <RiAddLine className="size-4" />
            <span className="mr-2">افزودن حساب</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <DialogContent className="sm:max-w-md">
            <form onSubmit={onSubmit} className="space-y-4">
              <FieldGroup>
                <Controller
                  name="name"
                  control={form.control}
                  rules={{ required: 'نام حساب الزامی است' }}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="bank-form-name">نام حساب</FieldLabel>
                      <FieldContent>
                        <Input
                          id="bank-form-name"
                          {...field}
                          className="text-right"
                          aria-invalid={fieldState.invalid}
                        />
                        <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                      </FieldContent>
                    </Field>
                  )}
                />

                <Controller
                  name="cardNumber"
                  control={form.control}
                  rules={{ required: 'شماره کارت الزامی است' }}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="bank-form-cardNumber">شماره کارت</FieldLabel>
                      <FieldContent>
                        <Input
                          id="bank-form-cardNumber"
                          {...field}
                          className="text-right"
                          aria-invalid={fieldState.invalid}
                        />
                        <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                      </FieldContent>
                    </Field>
                  )}
                />

                <Controller
                  name="balance"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="bank-form-balance">مانده اولیه</FieldLabel>
                      <FieldContent>
                        <Input
                          id="bank-form-balance"
                          type="number"
                          inputMode="numeric"
                          value={field.value}
                          onChange={e => field.onChange(e.target.value === '' ? 0 : Number(e.target.value))}
                          className="text-right"
                          aria-invalid={fieldState.invalid}
                        />
                        {!!field.value && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {field.value.toLocaleString('fa')}
                            {' '}
                            تومان
                          </p>
                        )}
                        <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                      </FieldContent>
                    </Field>
                  )}
                />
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
    // eslint-disable-next-line unused-imports/no-unused-vars
    setEditBank?: (bank: TData) => void
    setDialogOpen?: (open: boolean) => void
  }
}
