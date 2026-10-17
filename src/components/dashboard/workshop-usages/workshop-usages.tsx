import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import type { ApiClientOutputs } from '@/server/api/client';
import type { AuthUser } from '@/server/utils/session';
import { RiAddLine } from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Link, useRouteLoaderData } from 'react-router';
import { toast } from 'sonner';
import DashboardTitle from '@/components/dashboard-title';
import TablePagination from '@/components/table-pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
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
import { hasPermission, isRole } from '@/constants/permissions';
import { apiClient } from '@/server/api/client';

type Row = ApiClientOutputs['workshopUsages']['list']['data'][number];

function formatCurrency(value: number | null | undefined) {
  if (value == null) return '—';
  return new Intl.NumberFormat('fa-IR').format(value);
}

function statusBadge(status: string) {
  if (status === 'voided') return <Badge variant="outline">باطل‌شده</Badge>;
  return <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">فعال</Badge>;
}

export default function WorkshopUsagesList() {
  const data = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined;
  const user = data?.user ?? null;
  const role = isRole(user?.role) ? user.role : null;
  const canCreate = hasPermission(role, 'page:workshop-usages:create');
  const canVoid = hasPermission(role, 'api:workshop-usages:void');

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'voided'>('active');
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  });

  const {
    data: listData,
    isLoading,
    refetch,
  } = useQuery(
    apiClient.workshopUsages.list.queryOptions({
      input: {
        status: statusFilter,
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
      },
    }),
  );

  const voidMutation = useMutation(
    apiClient.workshopUsages.void.mutationOptions({
      onSuccess() {
        toast.success('مصرف باطل شد و موجودی بازگردانده شد');
        refetch();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ابطال مصرف');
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
        accessorKey: 'status',
        header: 'وضعیت',
        cell: ({ row }) => statusBadge(row.original.status),
      },
      {
        id: 'user',
        header: 'تکنسین',
        cell: ({ row }) => <span className="text-xs">{row.original.userName ?? '—'}</span>,
      },
      {
        id: 'part',
        header: 'قطعه',
        cell: ({ row }) => (
          <div className="text-xs">
            <p className="font-medium">{row.original.partName}</p>
            {row.original.serial && (
              <p className="font-arad-en text-[11px] text-muted-foreground">
                {row.original.serial}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'quantity',
        header: 'تعداد',
        cell: ({ row }) => (
          <span className="text-xs">{row.original.quantity.toLocaleString('fa-IR')}</span>
        ),
      },
      {
        id: 'product',
        header: 'محصول',
        cell: ({ row }) => <span className="text-xs">{row.original.productName ?? '—'}</span>,
      },
      {
        accessorKey: 'totalPrice',
        header: 'مبلغ',
        cell: ({ row }) => (
          <span className="text-xs">{formatCurrency(row.original.totalPrice)}</span>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: 'تاریخ',
        cell: ({ row }) => (
          <span className="text-xs" dir="ltr">
            {row.original.createdAt?.toLocaleDateString('fa-IR') ?? '—'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => {
          const r = row.original;
          if (!canVoid || r.status !== 'active') return null;
          return (
            <Button
              size="sm"
              variant="outline"
              disabled={voidMutation.isPending}
              onClick={() => voidMutation.mutate({ id: r.id })}
            >
              ابطال
            </Button>
          );
        },
      },
    ],
    [canVoid, voidMutation],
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
        <DashboardTitle
          title="مصرف کارگاه"
          description="کاهش موجودی قطعات هنگام تعمیر داخلی — بدون فاکتور فروش"
        />
        {canCreate && (
          <Button asChild>
            <Link to="/dashboard/workshop-usages/new" className="gap-2">
              <RiAddLine className="size-4" />
              ثبت مصرف
            </Link>
          </Button>
        )}
      </div>

      <Card className="shadow-sm border ring-1 ring-border/50">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <CardTitle className="text-base">لیست</CardTitle>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v as typeof statusFilter);
              setPagination((p) => ({ ...p, pageIndex: 0 }));
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              <SelectItem value="active">فعال</SelectItem>
              <SelectItem value="voided">باطل‌شده</SelectItem>
            </SelectContent>
          </Select>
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
                    مصرفی یافت نشد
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
            <TablePagination table={table} id="workshop-usages-table" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
