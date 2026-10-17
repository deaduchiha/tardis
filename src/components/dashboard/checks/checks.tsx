import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import type { ApiClientOutputs } from '@/server/api/client';
import { RiAddLine, RiArrowDownSLine, RiPencilLine } from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { toast } from 'sonner';
import DashboardTitle from '@/components/dashboard-title';
import DeleteDialog from '@/components/delete-dialog';
import TablePagination from '@/components/table-pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { formatDateForInput, parseLocalDate, toLocalDateString } from '@/lib/utils';
import { apiClient } from '@/server/api/client';

type Row = ApiClientOutputs['checks']['list']['data'][number];
type CheckStatus = 'pending' | 'cleared' | 'bounced';

interface EditFormValues {
  checkDate: string;
  amount: number | null;
  status: CheckStatus;
  notes: string;
}

function formatCurrency(value: number | null | undefined) {
  if (value == null) return '—';
  return new Intl.NumberFormat('fa-IR').format(value);
}

function formatDate(d: Date | null | undefined) {
  if (!d) return '—';
  return d.toLocaleDateString('fa-IR', { dateStyle: 'medium' });
}

function statusBadge(status: string) {
  if (status === 'cleared') {
    return (
      <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">وصول‌شده</Badge>
    );
  }
  if (status === 'bounced') return <Badge variant="destructive">برگشتی</Badge>;
  return <Badge variant="secondary">در جریان</Badge>;
}

function EditCheckDialog({
  open,
  row,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  row: Row | null;
  onOpenChange: (_open: boolean) => void;
  onSaved: () => void;
}) {
  const form = useForm<EditFormValues>({
    values: row
      ? {
          checkDate: formatDateForInput(row.checkDate),
          amount: row.amount,
          status: (row.status as CheckStatus) || 'pending',
          notes: row.notes ?? '',
        }
      : undefined,
  });

  const mutation = useMutation(
    apiClient.checks.update.mutationOptions({
      onSuccess() {
        toast.success('چک به‌روزرسانی شد');
        onOpenChange(false);
        onSaved();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ویرایش چک');
      },
    }),
  );

  if (!row) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle>ویرایش چک #{row.id}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={form.handleSubmit((values) => {
            if (Number(values.amount) < 1 || !values.checkDate) {
              toast.error('تاریخ و مبلغ الزامی است');
              return;
            }
            mutation.mutate({
              id: row.id,
              checkDate: parseLocalDate(values.checkDate),
              amount: Number(values.amount),
              status: values.status,
              notes: values.notes.trim() || null,
            });
          })}
        >
          <Field>
            <FieldLabel>تاریخ چک</FieldLabel>
            <Controller
              name="checkDate"
              control={form.control}
              render={({ field }) => {
                const selected = field.value ? parseLocalDate(field.value) : undefined;
                return (
                  <Popover modal={false}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full justify-between font-normal"
                      >
                        {selected ? selected.toLocaleDateString('fa-IR') : 'انتخاب'}
                        <RiArrowDownSLine className="size-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-auto p-0">
                      <Calendar
                        mode="single"
                        captionLayout="dropdown"
                        selected={selected}
                        onSelect={(date) => {
                          if (date) field.onChange(toLocalDateString(date));
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                );
              }}
            />
          </Field>
          <Field>
            <FieldLabel>مبلغ</FieldLabel>
            <Controller
              name="amount"
              control={form.control}
              render={({ field }) => (
                <Input
                  type="number"
                  min={1}
                  className="text-left"
                  dir="ltr"
                  value={field.value == null ? '' : String(field.value)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    field.onChange(raw === '' ? null : Number(raw));
                  }}
                />
              )}
            />
          </Field>
          <Field>
            <FieldLabel>وضعیت</FieldLabel>
            <Controller
              name="status"
              control={form.control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">در جریان</SelectItem>
                    <SelectItem value="cleared">وصول‌شده</SelectItem>
                    <SelectItem value="bounced">برگشتی</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field>
            <FieldLabel>توضیحات</FieldLabel>
            <Textarea rows={2} className="text-right" {...form.register('notes')} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              انصراف
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              ذخیره
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function ChecksList() {
  const [statusFilter, setStatusFilter] = useState<'all' | CheckStatus>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 25,
  });
  const [editRow, setEditRow] = useState<Row | null>(null);

  const fromDateValue = fromDate ? parseLocalDate(fromDate) : undefined;
  const toDateValue = toDate
    ? (() => {
        const d = parseLocalDate(toDate);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
      })()
    : undefined;

  const {
    data: listData,
    isLoading,
    refetch,
  } = useQuery(
    apiClient.checks.list.queryOptions({
      input: {
        status: statusFilter,
        fromDate: fromDateValue,
        toDate: toDateValue,
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
      },
    }),
  );

  const deleteMutation = useMutation(
    apiClient.checks.delete.mutationOptions({
      onSuccess() {
        toast.success('چک حذف شد');
        refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در حذف چک');
      },
    }),
  );

  const statusMutation = useMutation(
    apiClient.checks.update.mutationOptions({
      onSuccess() {
        toast.success('وضعیت به‌روزرسانی شد');
        refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در تغییر وضعیت');
      },
    }),
  );

  const rows = listData?.data ?? [];
  const totalPages = listData?.pagination.totalPages ?? 1;

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: 'id',
        header: '#',
        cell: ({ row }) => <span className="text-xs">{row.original.id}</span>,
      },
      {
        accessorKey: 'checkDate',
        header: 'تاریخ چک',
        cell: ({ row }) => <span className="text-xs">{formatDate(row.original.checkDate)}</span>,
      },
      {
        accessorKey: 'amount',
        header: 'مبلغ',
        cell: ({ row }) => <span className="text-xs">{formatCurrency(row.original.amount)}</span>,
      },
      {
        accessorKey: 'notes',
        header: 'توضیحات',
        cell: ({ row }) => (
          <span className="max-w-[12rem] truncate text-xs text-muted-foreground">
            {row.original.notes || '—'}
          </span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'وضعیت',
        cell: ({ row }) => statusBadge(row.original.status),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex flex-wrap items-center justify-end gap-1">
              {r.status === 'pending' && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        id: r.id,
                        checkDate: r.checkDate,
                        amount: r.amount,
                        status: 'cleared',
                        notes: r.notes,
                      })
                    }
                  >
                    وصول
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        id: r.id,
                        checkDate: r.checkDate,
                        amount: r.amount,
                        status: 'bounced',
                        notes: r.notes,
                      })
                    }
                  >
                    برگشت
                  </Button>
                </>
              )}
              <Button size="sm" variant="outline" onClick={() => setEditRow(r)}>
                <RiPencilLine className="size-4" />
              </Button>
              <DeleteDialog
                isPending={deleteMutation.isPending}
                title="حذف چک"
                description={() => (
                  <span>
                    آیا می‌خواهید چک <strong>#{r.id}</strong> را حذف کنید؟
                  </span>
                )}
                onConfirm={() => deleteMutation.mutate({ id: r.id })}
              />
            </div>
          );
        },
      },
    ],
    [deleteMutation, statusMutation],
  );

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: totalPages,
    state: { pagination },
    onPaginationChange: setPagination,
  });

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DashboardTitle title="چک‌ها" description="ثبت چک‌ها و مدیریت وضعیت پس از ثبت" />
        <Button asChild>
          <Link to="/dashboard/checks/new" className="gap-2">
            <RiAddLine className="size-4" />
            ثبت چک
          </Link>
        </Button>
      </div>

      <Card className="border shadow-sm ring-1 ring-border/50">
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">وضعیت</span>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as typeof statusFilter);
                setPagination((p) => ({ ...p, pageIndex: 0 }));
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">همه</SelectItem>
                  <SelectItem value="pending">در جریان</SelectItem>
                  <SelectItem value="cleared">وصول‌شده</SelectItem>
                  <SelectItem value="bounced">برگشتی</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">از تاریخ</span>
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full justify-between font-normal"
                >
                  <span className="truncate">
                    {fromDate
                      ? parseLocalDate(fromDate).toLocaleDateString('fa-IR')
                      : 'انتخاب تاریخ'}
                  </span>
                  <RiArrowDownSLine className="size-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto p-0">
                <Calendar
                  mode="single"
                  captionLayout="dropdown"
                  selected={fromDate ? parseLocalDate(fromDate) : undefined}
                  onSelect={(date) => {
                    if (!date) return;
                    setFromDate(toLocalDateString(date));
                    setPagination((p) => ({ ...p, pageIndex: 0 }));
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">تا تاریخ</span>
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full justify-between font-normal"
                >
                  <span className="truncate">
                    {toDate ? parseLocalDate(toDate).toLocaleDateString('fa-IR') : 'انتخاب تاریخ'}
                  </span>
                  <RiArrowDownSLine className="size-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto p-0">
                <Calendar
                  mode="single"
                  captionLayout="dropdown"
                  selected={toDate ? parseLocalDate(toDate) : undefined}
                  onSelect={(date) => {
                    if (!date) return;
                    setToDate(toLocalDateString(date));
                    setPagination((p) => ({ ...p, pageIndex: 0 }));
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
        </CardContent>
      </Card>

      <Card className="border shadow-sm ring-1 ring-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">لیست</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table dir="rtl">
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((h) => (
                    <TableHead key={h.id} className="text-right">
                      {h.isPlaceholder
                        ? null
                        : flexRender(h.column.columnDef.header, h.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="text-center text-muted-foreground">
                    در حال بارگذاری...
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="text-center text-muted-foreground">
                    چکی یافت نشد
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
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
          <div className="border-t p-3">
            <TablePagination table={table} id="checks-table" />
          </div>
        </CardContent>
      </Card>

      <EditCheckDialog
        open={editRow != null}
        row={editRow}
        onOpenChange={(open) => {
          if (!open) setEditRow(null);
        }}
        onSaved={refetch}
      />
    </div>
  );
}
