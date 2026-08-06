import type { ColumnDef, PaginationState, RowData } from '@tanstack/react-table'
import type { ApiClientOutputs } from '@/server/api/client'
import { RiAddLine, RiCheckLine, RiEyeLine, RiEyeOffLine, RiPencilLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import DeleteDialog from '@/components/delete-dialog'
import TablePagination from '@/components/table-pagination'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { api, apiClient } from '@/server/api/client'

type IInvoice = ApiClientOutputs['invoices']['getInvoices']['data'][number]
type IBank = ApiClientOutputs['banks']['getBanks']['data'][number]

type InvoiceTypeFilter = 'all' | 'sell' | 'service' | 'repair' | 'buy'
type InvoiceStatusFilter = 'all' | 'draft' | 'paid' | 'canceled'

interface InvoicesListQuery {
  q: string
  type: InvoiceTypeFilter
  status: InvoiceStatusFilter
  bankId: number | 'all'
  page: number
  pageSize: number
}

const INVOICES_LIST_SESSION_KEY = 'tardis.invoices.listQuery'
const DEFAULT_PAGE_SIZE = 50
const LIST_PARAM_KEYS = ['q', 'type', 'status', 'bankId', 'page', 'pageSize'] as const

const TYPE_VALUES = new Set<InvoiceTypeFilter>(['all', 'sell', 'service', 'repair', 'buy'])
const STATUS_VALUES = new Set<InvoiceStatusFilter>(['all', 'draft', 'paid', 'canceled'])

function parsePositiveInt(raw: string | null, fallback: number) {
  if (!raw)
    return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 1)
    return fallback
  return Math.floor(n)
}

function parseListQuery(params: URLSearchParams): InvoicesListQuery {
  const typeRaw = params.get('type') as InvoiceTypeFilter | null
  const statusRaw = params.get('status') as InvoiceStatusFilter | null
  const bankRaw = params.get('bankId')

  let bankId: number | 'all' = 'all'
  if (bankRaw && bankRaw !== 'all') {
    const n = Number(bankRaw)
    if (Number.isFinite(n) && n > 0)
      bankId = Math.floor(n)
  }

  return {
    q: params.get('q') ?? '',
    type: typeRaw && TYPE_VALUES.has(typeRaw) ? typeRaw : 'all',
    status: statusRaw && STATUS_VALUES.has(statusRaw) ? statusRaw : 'all',
    bankId,
    page: parsePositiveInt(params.get('page'), 1),
    pageSize: parsePositiveInt(params.get('pageSize'), DEFAULT_PAGE_SIZE),
  }
}

function listQueryToSearchParams(query: InvoicesListQuery): URLSearchParams {
  const next = new URLSearchParams()
  if (query.q)
    next.set('q', query.q)
  if (query.type !== 'all')
    next.set('type', query.type)
  if (query.status !== 'all')
    next.set('status', query.status)
  if (query.bankId !== 'all')
    next.set('bankId', String(query.bankId))
  if (query.page !== 1)
    next.set('page', String(query.page))
  if (query.pageSize !== DEFAULT_PAGE_SIZE)
    next.set('pageSize', String(query.pageSize))
  return next
}

function hasAnyListParam(params: URLSearchParams) {
  return LIST_PARAM_KEYS.some(key => params.has(key))
}

function readStoredListParams(): URLSearchParams | null {
  try {
    const raw = sessionStorage.getItem(INVOICES_LIST_SESSION_KEY)
    if (!raw)
      return null
    const parsed = new URLSearchParams(raw)
    return hasAnyListParam(parsed) ? parsed : null
  }
  catch {
    return null
  }
}

function persistListParams(params: URLSearchParams) {
  try {
    if (hasAnyListParam(params))
      sessionStorage.setItem(INVOICES_LIST_SESSION_KEY, params.toString())
    else
      sessionStorage.removeItem(INVOICES_LIST_SESSION_KEY)
  }
  catch {
    // ignore quota / private mode
  }
}

function formatCurrency(value: number | null | undefined) {
  if (value == null)
    return '-'
  return new Intl.NumberFormat('fa-IR').format(value)
}

function getColumns(
  banks: IBank[],
  showCostAmount: boolean,
  onToggleShowCostAmount: () => void,
): ColumnDef<IInvoice>[] {
  return [
    {
      accessorKey: 'id',
      header: '#',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {row.getValue('id')}
        </div>
      ),
    },
    {
      accessorKey: 'type',
      header: 'نوع',
      cell: ({ row }) => {
        const t = row.getValue<'sell' | 'service' | 'repair' | 'buy'>('type')
        const label = t === 'sell'
          ? 'فروش'
          : t === 'service'
            ? 'سرویس'
            : t === 'repair'
              ? 'تعمیر'
              : 'خرید'

        return (
          <div className="text-right text-xs">
            {label}
          </div>
        )
      },
    },
    {
      accessorKey: 'customer',
      header: 'مشتری',
      cell: ({ row }) => {
        const customer = row.original.customer
        return (
          <div className="text-right text-xs">
            {customer
              ? (
                  <div>
                    <p className="font-bold">{customer.name}</p>
                    <p className="text-muted-foreground">{customer.phone ?? '-'}</p>
                  </div>
                )
              : '-'}
          </div>
        )
      },
    },
    {
      accessorKey: 'bankId',
      header: 'حساب بانکی',
      cell: ({ row }) => {
        const bankId = row.getValue<number | null>('bankId')
        const bank = banks.find(b => b.id === bankId)
        return (
          <div className="text-right text-xs">
            {bank ? bank.name : '-'}
          </div>
        )
      },
    },
    {
      accessorKey: 'createdDate',
      header: 'تاریخ ایجاد',
      cell: ({ row }) => (
        <div dir="ltr" className="text-right text-xs">
          {row.original.createdDate.toLocaleDateString('fa-IR')}
        </div>
      ),
    },
    {
      accessorKey: 'deliveryDate',
      header: 'تاریخ تحویل',
      cell: ({ row }) => (
        <div dir="ltr" className="text-right text-xs">
          {row.original.createdDate.toLocaleDateString('fa-IR')}

        </div>
      ),
    },
    {
      accessorKey: 'totalPrice',
      header: 'مبلغ کل',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatCurrency(row.getValue<number | null>('totalPrice'))}
        </div>
      ),
    },
    {
      accessorKey: 'paidAmount',
      header: 'پرداخت شده',
      cell: ({ row }) => (
        <div className="text-right text-xs">
          {formatCurrency(row.getValue<number | null>('paidAmount'))}
        </div>
      ),
    },
    {
      accessorKey: 'costAmount',
      header: () => (
        <div className="flex items-center gap-1.5">
          <span>مبلغ هزینه‌شده</span>
          <Button
            type="button"
            variant="destructive"
            size="icon-sm"
            className="size-7"
            onClick={onToggleShowCostAmount}
            title={showCostAmount ? 'مخفی کردن مبلغ' : 'نمایش مبلغ'}
            aria-label={showCostAmount ? 'مخفی کردن مبلغ هزینه‌شده' : 'نمایش مبلغ هزینه‌شده'}
          >
            {showCostAmount
              ? <RiEyeOffLine className="size-4" />
              : <RiEyeLine className="size-4" />}
          </Button>
        </div>
      ),
      cell: ({ row }) => {
        const type = row.original.type
        const showType = type === 'sell' || type === 'service' || type === 'repair'
        const value = row.getValue<number | null>('costAmount')
        if (!showType)
          return <div className="text-right text-xs">—</div>
        return (
          <div className="text-right text-xs">
            {showCostAmount ? formatCurrency(value) : '******'}
          </div>
        )
      },
    },
    {
      accessorKey: 'status',
      header: 'وضعیت',
      cell: ({ row }) => {
        const status = row.getValue<string>('status')
        const map: Record<string, { label: string, variant: 'outline' | 'default' | 'destructive' | 'secondary' }> = {
          draft: { label: 'پیش‌نویس', variant: 'outline' },
          paid: { label: 'تسویه شده', variant: 'default' },
          canceled: { label: 'لغو شده', variant: 'destructive' },
        }
        const meta = map[status] ?? map.draft

        return (
          <Badge variant={meta.variant} className="text-[11px]">
            {meta.label}
          </Badge>
        )
      },
    },
    {
      id: 'actions',
      header: 'عملیات',
      cell: () => null, // filled in table meta actions
    },
  ]
}

function Invoices() {
  const [searchParams, setSearchParams] = useSearchParams()
  const didRestoreRef = useRef(false)
  const [rowSelection, setRowSelection] = useState({})
  const [showCostAmount, setShowCostAmount] = useState(true)
  const [isMarking, setIsMarking] = useState(false)

  // Restore last list query when landing on bare /dashboard/invoices (e.g. sidebar).
  useEffect(() => {
    if (didRestoreRef.current)
      return
    didRestoreRef.current = true

    if (hasAnyListParam(searchParams)) {
      persistListParams(searchParams)
      return
    }

    const stored = readStoredListParams()
    if (stored)
      setSearchParams(stored, { replace: true })
  }, [searchParams, setSearchParams])

  const listQuery = useMemo(() => parseListQuery(searchParams), [searchParams])

  const updateListQuery = (
    patch: Partial<InvoicesListQuery>,
    options?: { resetPage?: boolean },
  ) => {
    const next: InvoicesListQuery = {
      ...listQuery,
      ...patch,
      ...(options?.resetPage ? { page: 1 } : {}),
    }
    const params = listQueryToSearchParams(next)
    persistListParams(params)
    setSearchParams(params, { replace: true })
  }

  const pagination = useMemo<PaginationState>(() => ({
    pageIndex: Math.max(0, listQuery.page - 1),
    pageSize: listQuery.pageSize,
  }), [listQuery.page, listQuery.pageSize])

  const { data: banksData } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 100,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const banks = useMemo(
    () => banksData?.data ?? [],
    [banksData],
  )

  const filters = useMemo(() => {
    const f: Record<string, unknown> = {}
    if (listQuery.type !== 'all')
      f.type = { eq: listQuery.type }
    if (listQuery.status !== 'all')
      f.status = { eq: listQuery.status }
    if (listQuery.bankId !== 'all')
      f.bankId = { eq: listQuery.bankId }
    return Object.keys(f).length ? f : undefined
  }, [listQuery.type, listQuery.status, listQuery.bankId])

  const { data: invoicesData, refetch } = useQuery(
    apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: listQuery.page,
        pageSize: listQuery.pageSize,
        sort: { field: 'id', direction: 'desc' },
        search: listQuery.q.trim() || undefined,
        filters,
      },
    }),
  )

  const { mutate: cancelInvoice, isPending: isCanceling } = useMutation(
    apiClient.invoices.cancelInvoice.mutationOptions({
      onSuccess() {
        toast.success('فاکتور با موفقیت لغو شد')
        refetch()
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در لغو فاکتور')
      },
    }),
  )

  const handleMarkPaidAndDelivered = async (_invoice: IInvoice) => {
    try {
      setIsMarking(true)
      const detail = await api.invoices.getInvoice({ id: _invoice.id })

      const serviceItems: { name: string, price: number }[] = []
      const repairItems: { name: string, description: string, price: number }[] = []
      const sellItems: ({
        productId: number
        qty: number
        price: number
        unitId?: number
      } | {
        customName: string
        qty: number
        price: number
      })[] = []
      const buyItems: { productId: number, qty: number, price: number }[] = []

      for (const item of detail.items) {
        if (item.kind === 'service') {
          serviceItems.push({
            name: item.name ?? '',
            price: item.price ?? 0,
          })
        }
        else if (item.kind === 'repair') {
          repairItems.push({
            name: item.name ?? '',
            description: item.description ?? '',
            price: item.price ?? 0,
          })
        }
        else if (item.kind === 'sell') {
          if (item.productId) {
            sellItems.push({
              productId: item.productId,
              qty: item.qty ?? 1,
              price: item.price ?? 0,
              unitId: (item as any).unitId ?? undefined,
            })
          }
          else {
            const customName = item.productName?.trim() || item.name?.trim() || ''
            if (customName) {
              sellItems.push({
                customName,
                qty: item.qty ?? 1,
                price: item.price ?? 0,
              })
            }
          }
        }
        else if (item.kind === 'buy' && item.productId) {
          buyItems.push({
            productId: item.productId,
            qty: item.qty ?? 1,
            price: item.price ?? 0,
          })
        }
      }

      const now = new Date()

      const invoice = detail.invoice as { costAmount?: number | null }
      const repairToolItems = (detail.repairToolItems ?? []).map(t => ({
        partItemId: t.partItemId,
        quantity: t.quantity,
        unitPrice: t.unitPrice,
      }))
      await api.invoices.createOrUpdateInvoice({
        id: detail.invoice.id,
        type: detail.invoice.type as any,
        repairIsConsumable: detail.invoice.type === 'repair' ? !!detail.invoice.repairIsConsumable : undefined,
        customerId: detail.invoice.customerId ?? undefined,
        bankId: detail.invoice.bankId ?? undefined,
        discount: detail.invoice.discount ?? 0,
        paidAmount: detail.invoice.totalPrice ?? 0,
        description: detail.invoice.description ?? undefined,
        status: 'paid',
        deliveryDate: now,
        costAmount: (detail.invoice.type === 'sell' || detail.invoice.type === 'service' || detail.invoice.type === 'repair') ? (invoice.costAmount ?? undefined) : undefined,
        serviceItems: serviceItems.length ? serviceItems : undefined,
        repairItems: repairItems.length ? repairItems : undefined,
        repairToolItems: repairToolItems.length ? repairToolItems : undefined,
        sellItems: sellItems.length ? sellItems : undefined,
        buyItems: buyItems.length ? buyItems : undefined,
      })

      toast.success('فاکتور به‌عنوان تسویه شده و تحویل‌شده ثبت شد')
      refetch()
    }
    catch (error: any) {
      toast.error(error?.message ?? 'خطا در ثبت تسویه و تحویل فاکتور')
    }
    finally {
      setIsMarking(false)
    }
  }

  const columns = useMemo(
    () => getColumns(banks, showCostAmount, () => setShowCostAmount(prev => !prev)),
    [banks, showCostAmount],
  )

  const table = useReactTable({
    columns,
    data: invoicesData?.data ?? [],
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    onRowSelectionChange: setRowSelection,
    manualPagination: true,
    pageCount: invoicesData?.pagination?.totalPages ?? -1,
    rowCount: invoicesData?.pagination?.total ?? 0,
    state: {
      rowSelection,
      pagination,
    },
    onPaginationChange: (updater) => {
      const next = typeof updater === 'function' ? updater(pagination) : updater
      updateListQuery({
        page: next.pageIndex + 1,
        pageSize: next.pageSize,
      })
    },
  })

  const isBusy = isCanceling || isMarking

  return (
    <Card className="w-full text-right">
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle>مدیریت فاکتورها</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            فاکتورهای فروش، خرید، سرویس و تعمیر را ثبت و مدیریت کنید.
          </p>
        </div>

        <Button asChild size="sm">
          <Link to="/dashboard/invoices/new">
            <RiAddLine className="size-4" />
            <span className="mr-2">افزودن فاکتور</span>
          </Link>
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            placeholder="جستجو توضیحات یا نام/شماره مشتری..."
            value={listQuery.q}
            onChange={e => updateListQuery({ q: e.target.value }, { resetPage: true })}
            className="max-w-xs text-right"
            aria-label="جستجو فاکتورها"
          />

          <Select
            value={listQuery.type}
            onValueChange={(value) => {
              updateListQuery(
                { type: value as InvoiceTypeFilter },
                { resetPage: true },
              )
            }}
          >
            <SelectTrigger className="w-36 text-right">
              <SelectValue placeholder="نوع فاکتور" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه انواع</SelectItem>
              <SelectItem value="sell">فروش</SelectItem>
              <SelectItem value="service">سرویس</SelectItem>
              <SelectItem value="repair">تعمیر</SelectItem>
              <SelectItem value="buy">خرید</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={listQuery.status}
            onValueChange={(value) => {
              updateListQuery(
                { status: value as InvoiceStatusFilter },
                { resetPage: true },
              )
            }}
          >
            <SelectTrigger className="w-32 text-right">
              <SelectValue placeholder="وضعیت" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="draft">پیش‌نویس</SelectItem>
              <SelectItem value="paid">تسویه شده</SelectItem>
              <SelectItem value="canceled">لغو شده</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={listQuery.bankId === 'all' ? 'all' : String(listQuery.bankId)}
            onValueChange={(value) => {
              updateListQuery(
                { bankId: value === 'all' ? 'all' : Number(value) },
                { resetPage: true },
              )
            }}
          >
            <SelectTrigger className="w-40 text-right">
              <SelectValue placeholder="حساب بانکی" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه حساب‌ها</SelectItem>
              {banks.map(b => (
                <SelectItem key={b.id} value={String(b.id)}>
                  {b.name}
                </SelectItem>
              ))}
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
                      {row.getVisibleCells().map((cell) => {
                        if (cell.column.id === 'actions') {
                          const inv = row.original
                          const isCanceled = inv.status === 'canceled'
                          const isPaid = inv.status === 'paid'
                          return (
                            <TableCell key={cell.id}>
                              <div className="flex items-center gap-2 text-xs">
                                <Button
                                  asChild
                                  variant="outline"
                                  size="icon-sm"
                                  title="مشاهده"
                                >
                                  <Link to={`/dashboard/invoices/${inv.id}`}>
                                    <RiEyeLine className="size-4" />
                                  </Link>
                                </Button>
                                <Button
                                  asChild
                                  variant="outline"
                                  size="icon-sm"
                                  title="ویرایش"
                                >
                                  <Link to={`/dashboard/invoices/${inv.id}/edit`}>
                                    <RiPencilLine className="size-4" />
                                  </Link>
                                </Button>

                                {!isCanceled && (
                                  <DeleteDialog
                                    isPending={isCanceling}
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
                                    onConfirm={() => {
                                      cancelInvoice({ id: inv.id })
                                    }}
                                  />
                                )}

                                {!isPaid && !isCanceled && (
                                  <Button
                                    variant="outline"
                                    size="icon-sm"
                                    disabled={isBusy}
                                    onClick={() => {
                                      void handleMarkPaidAndDelivered(inv)
                                    }}
                                  >
                                    <RiCheckLine className="size-4" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          )
                        }

                        return (
                          <TableCell key={cell.id}>
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  ))
                )
              : (
                  <TableRow>
                    <TableCell
                      className="h-24 text-center text-xs text-muted-foreground"
                      colSpan={columns.length}
                    >
                      فاکتوری یافت نشد
                    </TableCell>
                  </TableRow>
                )}
          </TableBody>
        </Table>
        <TablePagination table={table} id="invoices-table" />
      </CardContent>
    </Card>
  )
}

export default Invoices

declare module '@tanstack/react-table' {
  export interface TableMeta<TData extends RowData> {
    setEditInvoice?: (_invoice: TData) => void
  }
}
