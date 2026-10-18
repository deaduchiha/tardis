import type { AuthUser } from '@/server/utils/session';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useRouteLoaderData } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { StaffSharesEditor } from '@/components/dashboard/staff/staff-shares-editor';
import { hasPermission, isRole } from '@/constants/permissions';
import { rowsError, rowsToShares, type StaffRow } from '@/lib/invoice-staff';
import { apiClient } from '@/server/api/client';

function formatCurrency(value: number | null | undefined) {
  if (value == null) return '—';
  return `${new Intl.NumberFormat('fa-IR').format(value)} تومان`;
}

export function RepairRequestDetail({ requestId }: { requestId: number }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const loader = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined;
  const role = isRole(loader?.user?.role) ? loader.user.role : null;
  const canReview = hasPermission(role, 'api:repair-requests:review');
  const isTechnician = role === 'technician';
  const [rejectReason, setRejectReason] = useState('');
  // undefined → the reviewer has not changed anything: the technician's linked employee gets 100%
  const [staffRows, setStaffRows] = useState<StaffRow[] | undefined>(undefined);

  const { data, isLoading, isError, error } = useQuery(
    apiClient.repairRequests.get.queryOptions({ input: { id: requestId } }),
  );

  const acceptMutation = useMutation(
    apiClient.repairRequests.accept.mutationOptions({
      onSuccess(res) {
        toast.success('درخواست پذیرفته و فاکتور پیش‌نویس ایجاد شد');
        queryClient.invalidateQueries();
        navigate(`/dashboard/invoices/${res.invoice.id}`);
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در پذیرش');
      },
    }),
  );

  const rejectMutation = useMutation(
    apiClient.repairRequests.reject.mutationOptions({
      onSuccess() {
        toast.success('درخواست رد شد');
        queryClient.invalidateQueries();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در رد درخواست');
      },
    }),
  );

  if (isLoading) {
    return (
      <p className="text-sm text-muted-foreground" dir="rtl">
        در حال بارگذاری...
      </p>
    );
  }

  if (isError || !data) {
    return (
      <p className="text-sm text-destructive" dir="rtl">
        {(error as { message?: string })?.message ?? 'درخواست یافت نشد'}
      </p>
    );
  }

  const req = data.request;
  const pending = req.status === 'pending';
  const defaultStaffRows: StaffRow[] = req.linkedEmployee
    ? [{ employeeId: req.linkedEmployee.id, percent: 100 }]
    : [];
  const shownStaffRows = staffRows ?? defaultStaffRows;
  const staffError = rowsError(shownStaffRows);

  return (
    <div className="mx-auto space-y-6 pb-10" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">درخواست #{req.id}</h1>
            <Badge variant="outline">{req.type === 'service' ? 'سرویس' : 'تعمیر'}</Badge>
            <Badge variant="secondary">
              {req.status === 'pending'
                ? 'در انتظار'
                : req.status === 'accepted'
                  ? 'پذیرفته'
                  : 'رد شده'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">تکنسین: {req.createdBy.name}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/repair-requests">بازگشت</Link>
          </Button>
          {isTechnician && pending && (
            <Button asChild size="sm">
              <Link to={`/dashboard/repair-requests/${req.id}/edit`}>ویرایش</Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="border shadow-none ring-0">
          <CardHeader>
            <CardTitle className="text-base">مشتری</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {req.customer ? (
              <>
                <p className="font-semibold">{req.customer.name}</p>
                <p className="text-muted-foreground">{req.customer.phone ?? '—'}</p>
              </>
            ) : (
              '—'
            )}
          </CardContent>
        </Card>
        <Card className="border shadow-none ring-0">
          <CardHeader>
            <CardTitle className="text-base">مبالغ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">جمع</span>
              <span>{formatCurrency(req.totalPrice + (req.discount ?? 0))}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">تخفیف</span>
              <span>{formatCurrency(req.discount)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>نهایی</span>
              <span>{formatCurrency(req.totalPrice)}</span>
            </div>
            {canReview && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">هزینه‌شده</span>
                <span>{formatCurrency(req.costAmount)}</span>
              </div>
            )}
            <p className="pt-2 text-[11px] text-muted-foreground">
              {req.type === 'service'
                ? 'نوع: سرویس'
                : `نوع تعمیر: ${req.repairIsConsumable ? 'مصرفی / هزینه' : 'درآمد'}`}
            </p>
          </CardContent>
        </Card>
      </div>

      {req.description?.trim() && (
        <Card className="border shadow-none ring-0">
          <CardHeader>
            <CardTitle className="text-base">توضیحات</CardTitle>
          </CardHeader>
          <CardContent className="whitespace-pre-wrap text-sm">{req.description}</CardContent>
        </Card>
      )}

      <Card className="border shadow-none ring-0">
        <CardHeader>
          <CardTitle className="text-base">
            {req.type === 'service' ? 'آیتم‌های سرویس' : 'آیتم‌های تعمیر'}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table dir="rtl">
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">شرح</TableHead>
                {req.type !== 'service' && <TableHead className="text-right">توضیح</TableHead>}
                <TableHead className="text-left">مبلغ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.name}</TableCell>
                  {req.type !== 'service' && (
                    <TableCell className="text-xs text-muted-foreground">
                      {item.description}
                    </TableCell>
                  )}
                  <TableCell className="text-left text-xs">{formatCurrency(item.price)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {req.type === 'repair' && data.repairToolItems.length > 0 && (
        <Card className="border shadow-none ring-0">
          <CardHeader>
            <CardTitle className="text-base">قطعات مصرفی</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table dir="rtl">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">قطعه</TableHead>
                  <TableHead className="text-center">تعداد</TableHead>
                  <TableHead className="text-left">قیمت واحد</TableHead>
                  <TableHead className="text-left">جمع</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.repairToolItems.map((tool) => (
                  <TableRow key={tool.id}>
                    <TableCell>
                      <p>{tool.partLabel}</p>
                    </TableCell>
                    <TableCell className="text-center">{tool.quantity}</TableCell>
                    <TableCell className="text-left text-xs">
                      {formatCurrency(tool.unitPrice)}
                    </TableCell>
                    <TableCell className="text-left text-xs">
                      {formatCurrency(tool.totalPrice)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {canReview && req.status === 'accepted' && req.acceptedInvoiceId != null && (
        <Button asChild variant="outline">
          <Link to={`/dashboard/invoices/${req.acceptedInvoiceId}`}>
            مشاهده فاکتور #{req.acceptedInvoiceId}
          </Link>
        </Button>
      )}

      {req.status === 'rejected' && req.rejectReason && (
        <Card className="border-destructive/40 bg-destructive/5 shadow-none ring-0">
          <CardHeader>
            <CardTitle className="text-base">دلیل رد</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">{req.rejectReason}</CardContent>
        </Card>
      )}

      {canReview && pending && (
        <Card className="border shadow-sm ring-1 ring-border/50">
          <CardHeader>
            <CardTitle className="text-base">بررسی</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              placeholder="دلیل رد (اختیاری)"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={2}
              className="text-right"
            />
            <div className="space-y-1">
              <p className="text-sm font-medium">کارشناسان (پورسانت)</p>
              <StaffSharesEditor rows={shownStaffRows} onChange={setStaffRows} />
              {!req.linkedEmployee && staffRows === undefined && (
                <p className="text-xs text-destructive">
                  این تکنسین به کارمندی متصل نیست؛ برای محاسبه پورسانت کارشناس را انتخاب کنید.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() =>
                  acceptMutation.mutate({
                    id: req.id,
                    staff: staffRows ? rowsToShares(staffRows) : undefined,
                  })
                }
                disabled={
                  staffError != null || acceptMutation.isPending || rejectMutation.isPending
                }
              >
                پذیرش و ایجاد فاکتور
              </Button>
              <Button
                variant="destructive"
                onClick={() =>
                  rejectMutation.mutate({
                    id: req.id,
                    rejectReason: rejectReason.trim() || undefined,
                  })
                }
                disabled={acceptMutation.isPending || rejectMutation.isPending}
              >
                رد درخواست
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
