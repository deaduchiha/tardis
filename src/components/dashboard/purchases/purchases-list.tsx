import type { ColumnDef, PaginationState, SortingState } from '@tanstack/react-table';
import type { PayTarget } from './pay-dialog';
import type { ApiClientOutputs } from '@/server/api/client';
import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowUpDownLine,
  RiArrowUpLine,
  RiCloseCircleLine,
  RiEyeLine,
  RiFileCopyLine,
  RiPencilLine,
  RiSearchLine,
  RiWallet3Line,
} from '@remixicon/react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useDebounced } from '@/components/async-combobox';
import TablePagination from '@/components/table-pagination';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { startOfJalaliMonth } from '@/lib/purchases/jalali-months';
import { formatMoney } from '@/lib/purchases/money';
import { cn } from '@/lib/utils';
import { queryClient } from '@/query-client';
import { api, apiClient } from '@/server/api/client';
import { PayPurchaseDialog } from './pay-dialog';

export type PurchaseRow = ApiClientOutputs['purchases']['list']['items'][number];
type StatusFilter = 'all' | 'unpaid' | 'partial' | 'paid' | 'canceled' | 'draft' | 'posted';
type SortField = 'createdDate' | 'totalPrice' | 'remaining' | 'id';

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'همه' },
  { value: 'draft', label: 'پیش‌نویس' },
  { value: 'posted', label: 'ثبت نهایی' },
  { value: 'partial', label: 'پرداخت ناقص' },
  { value: 'unpaid', label: 'بدهکار' },
  { value: 'paid', label: 'تسویه‌شده' },
  { value: 'canceled', label: 'لغوشده' },
];

export function PurchaseStatusBadge({
  row,
}: {
  row: Pick<PurchaseRow, 'status' | 'remaining' | 'paidAmount'>;
}) {
  if (row.status === 'canceled')
    return (
      <Badge variant="outline" className="text-muted-foreground">
        لغوشده
      </Badge>
    );
  if (row.status === 'draft') return <Badge variant="outline">پیش‌نویس</Badge>;
  if (row.remaining <= 0)
    return (
      <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">تسویه</Badge>
    );
  if (row.paidAmount > 0)
    return (
      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400">پرداخت ناقص</Badge>
    );
  return <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400">پرداخت نشده</Badge>;
}

const formatDate = (d: Date | string) =>
  new Date(d).toLocaleDateString('fa-IR', { dateStyle: 'medium' });

function SortHeader({
  label,
  field,
  sorting,
  onSort,
}: {
  label: string;
  field: SortField;
  sorting: SortingState;
  onSort: (field: SortField) => void;
}) {
  const current =
    sorting[0]?.id === field ? (sorting[0].desc ? 'descending' : 'ascending') : 'none';
  const Icon =
    current === 'none'
      ? RiArrowUpDownLine
      : current === 'descending'
        ? RiArrowDownLine
        : RiArrowUpLine;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 hover:text-foreground"
      onClick={() => onSort(field)}
    >
      {label}
      <Icon className="size-3.5 opacity-60" aria-hidden="true" />
      <span className="sr-only">
        {current === 'none' ? '(مرتب‌سازی)' : current === 'descending' ? '(نزولی)' : '(صعودی)'}
      </span>
    </button>
  );
}

export function PurchasesList() {
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [lineType, setLineType] = useState<'all' | 'product' | 'part' | 'service'>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search.trim(), 300);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 25 });
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdDate', desc: true }]);
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PurchaseRow | null>(null);

  // "/" focuses search, Alt+N opens a new purchase
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing =
        tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable;
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.altKey && (e.key === 'n' || e.key === 'N' || e.code === 'KeyN')) {
        e.preventDefault();
        navigate('/dashboard/purchases/new');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  useEffect(() => {
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }, [status, debouncedSearch, lineType]);

  const sort = sorting[0];
  const { data, isLoading, isFetching, isError } = useQuery({
    ...apiClient.purchases.list.queryOptions({
      input: {
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
        status,
        lineType: lineType === 'all' ? undefined : lineType,
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        sort: {
          field: (sort?.id as SortField) ?? 'createdDate',
          direction: sort?.desc === false ? 'asc' : 'desc',
        },
      },
    }),
    placeholderData: keepPreviousData,
  });

  // Start of the current Jalali month (computed once per mount)
  const [monthStart] = useState(() => startOfJalaliMonth(new Date()));
  const { data: month } = useQuery(
    apiClient.purchases.summary.queryOptions({ input: { from: monthStart } }),
  );
  const { data: all } = useQuery(apiClient.purchases.summary.queryOptions({ input: {} }));

  const cancel = useMutation({
    mutationFn: (id: number) => api.purchases.cancel({ id }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: apiClient.purchases.key() });
      void queryClient.invalidateQueries({ queryKey: apiClient.products.key() });
      void queryClient.invalidateQueries({ queryKey: apiClient.banks.key() });
      void queryClient.invalidateQueries({ queryKey: apiClient.invoices.key() });
      void queryClient.invalidateQueries({ queryKey: apiClient.parts.key() });
      void queryClient.invalidateQueries({ queryKey: apiClient.analytics.key() });
      toast.success('خرید لغو شد؛ موجودی و حساب برگشت داده شد');
      setCancelTarget(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'لغو خرید ناموفق بود');
      setCancelTarget(null);
    },
  });

  const onSort = (field: SortField) => {
    setSorting((prev) => [{ id: field, desc: prev[0]?.id === field ? !prev[0].desc : true }]);
  };

  const columns = useMemo<ColumnDef<PurchaseRow>[]>(
    () => [
      {
        id: 'createdDate',
        header: () => (
          <SortHeader label="تاریخ" field="createdDate" sorting={sorting} onSort={onSort} />
        ),
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <div>{formatDate(row.original.createdDate)}</div>
            <div className="text-[11px] text-muted-foreground">
              #{row.original.id.toLocaleString('fa-IR')}
            </div>
          </div>
        ),
      },
      {
        id: 'supplier',
        header: 'تأمین‌کننده',
        cell: ({ row }) =>
          row.original.supplier?.name ?? <span className="text-muted-foreground">—</span>,
      },
      {
        id: 'items',
        header: 'اقلام',
        cell: ({ row }) => (
          <div className="max-w-64">
            <div className="truncate" title={row.original.itemsSummary}>
              {row.original.itemsSummary || '—'}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {row.original.totalQty.toLocaleString('fa-IR')} عدد
            </div>
          </div>
        ),
      },
      {
        id: 'totalPrice',
        header: () => (
          <SortHeader label="مبلغ" field="totalPrice" sorting={sorting} onSort={onSort} />
        ),
        cell: ({ row }) => <span className=" s">{formatMoney(row.original.totalPrice)}</span>,
      },
      {
        id: 'remaining',
        header: () => (
          <SortHeader label="مانده" field="remaining" sorting={sorting} onSort={onSort} />
        ),
        cell: ({ row }) => (
          <div className="space-y-1">
            <span
              className={cn(
                ' s',
                row.original.remaining > 0 && 'font-medium text-rose-700 dark:text-rose-400',
              )}
            >
              {formatMoney(row.original.remaining)}
            </span>
            <div>
              {row.original.status === 'posted' && <Badge variant="outline">ثبت نهایی</Badge>}
              <PurchaseStatusBadge row={row.original} />
            </div>
          </div>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">عملیات</span>,
        cell: ({ row }) => {
          const p = row.original;
          const n = p.id.toLocaleString('fa-IR');
          const active = p.status !== 'canceled';
          return (
            <div className="flex items-center gap-1">
              {p.status === 'posted' && p.remaining > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2"
                  onClick={() =>
                    setPayTarget({
                      id: p.id,
                      remaining: p.remaining,
                      paidAmount: p.paidAmount,
                      bankId: p.bankId,
                      supplierName: p.supplier?.name,
                    })
                  }
                >
                  <RiWallet3Line className="size-3.5" aria-hidden="true" />
                  پرداخت
                  <span className="sr-only">{` خرید ${n}`}</span>
                </Button>
              )}
              <Button asChild size="icon-sm" variant="ghost" title="مشاهده">
                <Link to={`/dashboard/purchases/${p.id}`} aria-label={`مشاهده خرید ${n}`}>
                  <RiEyeLine className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              {active && (
                <Button asChild size="icon-sm" variant="ghost" title="ویرایش">
                  <Link to={`/dashboard/purchases/${p.id}/edit`} aria-label={`ویرایش خرید ${n}`}>
                    <RiPencilLine className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              )}
              <Button asChild size="icon-sm" variant="ghost" title="تکرار این خرید">
                <Link to={`/dashboard/purchases/new?from=${p.id}`} aria-label={`تکرار خرید ${n}`}>
                  <RiFileCopyLine className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              {active && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  title="لغو"
                  aria-label={`لغو خرید ${n}`}
                  onClick={() => setCancelTarget(p)}
                >
                  <RiCloseCircleLine className="size-4 text-destructive" aria-hidden="true" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [sorting],
  );

  const rows = data?.items ?? [];
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    pageCount: data?.pagination.totalPages ?? 1,
    rowCount: data?.pagination.total ?? 0,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
  });

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <section aria-label="خلاصه خرید" className="grid gap-3 sm:grid-cols-3">
        <Kpi
          label="خرید ماه جاری"
          value={month?.amount}
          hint={month ? `${month.count.toLocaleString('fa-IR')} فاکتور` : undefined}
        />
        <Kpi
          label="بدهی به تأمین‌کننده‌ها"
          value={all?.payable}
          tone={all && all.payable > 0 ? 'warn' : undefined}
          hint="مانده پرداخت‌نشده همه خریدها"
        />
        <Kpi
          label="ارزش موجودی به قیمت خرید"
          value={all?.stockValue.atCost}
          hint={all ? `به قیمت فروش: ${formatMoney(all.stockValue.atSell)}` : undefined}
        />
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="فیلتر وضعیت" className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <Button
              key={f.value}
              type="button"
              size="sm"
              variant={status === f.value ? 'default' : 'outline'}
              aria-pressed={status === f.value}
              onClick={() => setStatus(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-1 items-center justify-end gap-2">
          <Select value={lineType} onValueChange={(v) => setLineType(v as typeof lineType)}>
            <SelectTrigger className="w-40" aria-label="نوع اقلام">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه اقلام</SelectItem>
              <SelectItem value="product">کالا</SelectItem>
              <SelectItem value="part">قطعه</SelectItem>
              <SelectItem value="service">خدمت</SelectItem>
            </SelectContent>
          </Select>
          <div className="relative w-full max-w-xs">
            <RiSearchLine
              className="pointer-events-none absolute inset-y-0 start-2.5 my-auto size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              type="search"
              aria-label="جستجو در خریدها (کلید /)"
              placeholder="جستجو: کالا، تأمین‌کننده، یادداشت یا #شماره"
              className="ps-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button asChild>
            <Link to="/dashboard/purchases/new" aria-keyshortcuts="Alt+N">
              <RiAddLine className="size-4" aria-hidden="true" />
              خرید جدید
            </Link>
          </Button>
        </div>
      </div>

      {/* Table */}
      <Card className="py-0">
        <CardContent className="p-0">
          <Table aria-busy={isFetching} aria-describedby="purchases-table-summary">
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((h) => (
                    <TableHead
                      key={h.id}
                      aria-sort={
                        ['createdDate', 'totalPrice', 'remaining'].includes(h.column.id)
                          ? sorting[0]?.id === h.column.id
                            ? sorting[0].desc
                              ? 'descending'
                              : 'ascending'
                            : 'none'
                          : undefined
                      }
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i}>
                    {columns.map((_c, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-24 text-center text-destructive">
                    دریافت خریدها ناموفق بود.
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-40 text-center">
                    <div
                      className="flex flex-col items-center gap-2 text-muted-foreground"
                      role="status"
                    >
                      <p>
                        {debouncedSearch || status !== 'all'
                          ? 'خریدی با این فیلترها پیدا نشد.'
                          : 'هنوز خریدی ثبت نشده است.'}
                      </p>
                      <Button asChild size="sm">
                        <Link to="/dashboard/purchases/new">ثبت اولین خرید</Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(row.original.status === 'canceled' && 'opacity-60')}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          id="purchases-table-summary"
          className="text-xs text-muted-foreground"
          aria-live="polite"
        >
          {data
            ? `جمع این فهرست: ${formatMoney(data.totals.amount)} تومان · مانده: ${formatMoney(data.totals.remaining)} تومان`
            : ''}
        </p>
        <TablePagination table={table} id="purchases-page-size" limits={[10, 25, 50, 100]} />
      </div>

      <PayPurchaseDialog target={payTarget} onClose={() => setPayTarget(null)} />

      <AlertDialog
        open={cancelTarget != null}
        onOpenChange={(open) => !open && setCancelTarget(null)}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              لغو خرید #{cancelTarget?.id.toLocaleString('fa-IR')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              موجودی کالاها کم می‌شود، واحدهای سریالی این خرید حذف می‌شوند و مبلغ پرداخت‌شده به حساب
              برمی‌گردد. اگر بخشی از کالاها فروخته شده باشد، لغو امکان‌پذیر نیست.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={cancel.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (cancelTarget) cancel.mutate(cancelTarget.id);
              }}
            >
              {cancel.isPending ? 'در حال لغو…' : 'لغو خرید'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | undefined;
  hint?: string;
  tone?: 'warn';
}) {
  return (
    <Card className="py-4">
      <CardContent className="space-y-1 px-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div
          className={cn(
            'text-xl font-semibold  s',
            tone === 'warn' && 'text-amber-700 dark:text-amber-400',
          )}
        >
          {value == null ? <Skeleton className="h-6 w-24" /> : `${formatMoney(value)}`}
          {value != null && (
            <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
          )}
        </div>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
