import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import type { ApiClientOutputs } from '@/server/api/client';
import type { AuthUser } from '@/server/utils/session';
import { RiAddLine, RiEyeLine, RiPencilLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Link, useRouteLoaderData } from 'react-router';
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

type Row = ApiClientOutputs['repairRequests']['list']['data'][number];

function formatCurrency(value: number | null | undefined) {
  if (value == null) return '—';
  return new Intl.NumberFormat('fa-IR').format(value);
}

function statusBadge(status: string) {
  if (status === 'pending') return <Badge variant="secondary">در انتظار</Badge>;
  if (status === 'accepted')
    return (
      <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">پذیرفته</Badge>
    );
  if (status === 'rejected') return <Badge variant="destructive">رد شده</Badge>;
  return <Badge variant="outline">{status}</Badge>;
}

export default function RepairRequestsList() {
  const data = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined;
  const user = data?.user ?? null;
  const role = isRole(user?.role) ? user.role : null;
  const isTechnician = role === 'technician';
  const canReview = hasPermission(role, 'api:repair-requests:review');

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'accepted' | 'rejected'>(
    canReview ? 'pending' : 'all',
  );
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  });

  const { data: listData, isLoading } = useQuery(
    apiClient.repairRequests.list.queryOptions({
      input: {
        status: statusFilter,
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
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
        accessorKey: 'type',
        header: 'نوع',
        cell: ({ row }) => (
          <span className="text-xs">{row.original.type === 'service' ? 'سرویس' : 'تعمیر'}</span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'وضعیت',
        cell: ({ row }) => statusBadge(row.original.status),
      },
      {
        id: 'technician',
        header: 'تکنسین',
        cell: ({ row }) => <span className="text-xs">{row.original.createdBy?.name ?? '—'}</span>,
      },
      {
        id: 'customer',
        header: 'مشتری',
        cell: ({ row }) => (
          <div className="text-xs">
            <p className="font-medium">{row.original.customer?.name ?? '—'}</p>
            <p className="text-muted-foreground">{row.original.customer?.phone ?? ''}</p>
          </div>
        ),
      },
      {
        accessorKey: 'totalPrice',
        header: 'مبلغ',
        cell: ({ row }) => (
          <span className="text-xs">{formatCurrency(row.original.totalPrice)}</span>
        ),
      },
      {
        accessorKey: 'createdDate',
        header: 'تاریخ',
        cell: ({ row }) => (
          <span className="text-xs" dir="ltr">
            {row.original.createdDate?.toLocaleDateString('fa-IR') ?? '—'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => {
          const r = row.original;
          const canEdit = isTechnician && r.status === 'pending';
          return (
            <div className="flex justify-end gap-1">
              <Button asChild size="sm" variant="outline">
                <Link to={`/dashboard/repair-requests/${r.id}`}>
                  <RiEyeLine className="size-4" />
                </Link>
              </Button>
              {canEdit && (
                <Button asChild size="sm" variant="outline">
                  <Link to={`/dashboard/repair-requests/${r.id}/edit`}>
                    <RiPencilLine className="size-4" />
                  </Link>
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [isTechnician],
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
          title="درخواست‌های تکنسین"
          description={
            isTechnician
              ? 'درخواست‌های تعمیر و سرویس شما برای تأیید حسابدار / مدیر'
              : 'بررسی و پذیرش درخواست‌های تعمیر و سرویس تکنسین‌ها'
          }
        />
        {isTechnician && (
          <Button asChild>
            <Link to="/dashboard/repair-requests/new" className="gap-2">
              <RiAddLine className="size-4" />
              ثبت درخواست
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
              <SelectItem value="pending">در انتظار</SelectItem>
              <SelectItem value="accepted">پذیرفته</SelectItem>
              <SelectItem value="rejected">رد شده</SelectItem>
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
                    درخواستی یافت نشد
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
            <TablePagination table={table} id="repair-requests-table" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
