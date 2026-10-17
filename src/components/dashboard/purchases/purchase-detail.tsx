import type { PayTarget } from './pay-dialog';
import { RiFileCopyLine, RiPencilLine, RiWallet3Line } from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatMoney } from '@/lib/purchases/money';
import { usePermission } from '@/hooks/use-permission';
import { queryClient } from '@/query-client';
import { toast } from 'sonner';
import { api, apiClient } from '@/server/api/client';
import { PayPurchaseDialog } from './pay-dialog';
import { PurchaseStatusBadge } from './purchases-list';

const UNIT_STATUS: Record<string, string> = {
  in_stock: 'در انبار',
  reserved: 'رزرو',
  sold: 'فروخته',
};

export function PurchaseDetail({ id }: { id: number }) {
  const {
    data: p,
    isLoading,
    isError,
    error,
  } = useQuery(apiClient.purchases.get.queryOptions({ input: { id } }));
  const canVoid = usePermission('api:purchases:void-payment');
  const [voidId, setVoidId] = useState<number | null>(null);
  const refresh = () => {
    for (const key of [
      apiClient.purchases.key(),
      apiClient.parts.key(),
      apiClient.products.key(),
      apiClient.banks.key(),
      apiClient.invoices.key(),
      apiClient.analytics.key(),
    ])
      void queryClient.invalidateQueries({ queryKey: key });
  };
  const post = useMutation({
    mutationFn: () => api.purchases.post({ id, expectedRevision: p!.revision }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const voidMutation = useMutation({
    mutationFn: (paymentId: number) => api.purchases.payments.void({ id: paymentId }),
    onSuccess: () => {
      setVoidId(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError || !p) {
    return (
      <Card className="border-destructive/40 bg-destructive/5">
        <CardContent className="pt-6 text-sm text-destructive">
          {(error as Error | null)?.message ?? 'خرید پیدا نشد.'}
        </CardContent>
      </Card>
    );
  }

  const active = p.status !== 'canceled';
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              {p.supplier?.name ?? 'بدون تأمین‌کننده'}
              <Badge variant="outline">
                {p.status === 'posted' ? 'ثبت نهایی' : p.status === 'draft' ? 'پیش‌نویس' : 'لغوشده'}
              </Badge>
              {p.status === 'posted' && <PurchaseStatusBadge row={p} />}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {new Date(p.createdDate).toLocaleDateString('fa-IR', { dateStyle: 'full' })}
              {p.bank && ` · حساب ${p.bank.name}`}
              {p.supplier?.phone && <span dir="ltr">{` · ${p.supplier.phone}`}</span>}
            </p>
            {p.description && <p className="text-sm">{p.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {p.status === 'draft' && (
              <Button size="sm" disabled={post.isPending} onClick={() => post.mutate()}>
                ثبت نهایی و دریافت موجودی
              </Button>
            )}
            {p.status === 'posted' && p.paidAmount > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setPayTarget({
                    id: p.id,
                    remaining: p.remaining,
                    paidAmount: p.paidAmount,
                    bankId: p.bank?.id ?? null,
                    mode: 'refund',
                  })
                }
              >
                ثبت استرداد وجه
              </Button>
            )}
            {p.status === 'posted' && p.remaining > 0 && (
              <Button
                size="sm"
                onClick={() =>
                  setPayTarget({
                    id: p.id,
                    remaining: p.remaining,
                    paidAmount: p.paidAmount,
                    bankId: p.bank?.id ?? null,
                    supplierName: p.supplier?.name,
                  })
                }
              >
                <RiWallet3Line className="size-4" aria-hidden="true" />
                <span className="ms-1">پرداخت مانده</span>
              </Button>
            )}
            {active && (
              <Button asChild size="sm" variant="outline">
                <Link to={`/dashboard/purchases/${p.id}/edit`}>
                  <RiPencilLine className="size-4" aria-hidden="true" />
                  <span className="ms-1">ویرایش</span>
                </Link>
              </Button>
            )}
            <Button asChild size="sm" variant="outline">
              <Link to={`/dashboard/purchases/new?from=${p.id}`}>
                <RiFileCopyLine className="size-4" aria-hidden="true" />
                <span className="ms-1">تکرار خرید</span>
              </Link>
            </Button>
          </div>
        </CardHeader>
      </Card>

      <Card className="py-0">
        <CardContent className="p-0">
          <Table>
            <caption className="sr-only">اقلام خرید</caption>
            <TableHeader>
              <TableRow>
                <TableHead>کالا</TableHead>
                <TableHead>تعداد</TableHead>
                <TableHead>قیمت خرید واحد</TableHead>
                <TableHead>جمع</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.lines.map((line) => (
                <TableRow key={line.id} className="align-top">
                  <TableCell>
                    <Badge variant="outline" className="me-2">
                      {line.type === 'part' ? 'قطعه' : line.type === 'service' ? 'خدمت' : 'کالا'}
                    </Badge>
                    {line.type === 'service' ? (
                      <span className="font-medium">{line.productName}</span>
                    ) : (
                      <Link
                        to={
                          line.type === 'part'
                            ? `/dashboard/parts/${line.partId}`
                            : `/dashboard/products/${line.productId}`
                        }
                        className="font-medium hover:underline"
                      >
                        {line.productName}
                      </Link>
                    )}
                    {line.jobInvoiceId && (
                      <Link
                        className="ms-2 text-xs underline"
                        to={`/dashboard/invoices/${line.jobInvoiceId}`}
                      >
                        فاکتور #{line.jobInvoiceId}
                      </Link>
                    )}
                    {line.description && (
                      <p className="text-xs text-muted-foreground">{line.description}</p>
                    )}
                    {line.units.length > 0 && (
                      <ul
                        className="mt-1.5 flex flex-wrap gap-1"
                        aria-label={`سریال‌های ${line.productName}`}
                      >
                        {line.units.map((u) => (
                          <li key={u.id}>
                            <Badge variant="outline" className="font-mono text-[10px]" dir="ltr">
                              {u.serialNumber ?? 'بدون سریال'}
                              <span className="ms-1 font-sans text-muted-foreground">
                                {UNIT_STATUS[u.status] ?? u.status}
                              </span>
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                  <TableCell className=" s">{line.qty.toLocaleString('fa-IR')}</TableCell>
                  <TableCell className=" s">{formatMoney(line.unitCost)}</TableCell>
                  <TableCell className=" s">{formatMoney(line.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <dl className="ms-auto max-w-sm space-y-1.5 text-sm">
            <Row label="جمع اقلام" value={p.totalPrice + p.discount} />
            <Row label="تخفیف" value={p.discount} />
            <Row label="مبلغ نهایی" value={p.totalPrice} strong />
            <Row label="پرداخت‌شده" value={p.paidAmount} />
            <Row label="مانده" value={p.remaining} tone={p.remaining > 0 ? 'warn' : 'ok'} />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>تاریخچه پرداخت و استرداد</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>تاریخ</TableHead>
                <TableHead>نوع / وضعیت</TableHead>
                <TableHead>حساب / پیگیری</TableHead>
                <TableHead>مبلغ (تومان)</TableHead>
                <TableHead>عملیات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.payments.map(({ payment: r, bankName }) => (
                <TableRow key={r.id} className={r.status === 'voided' ? 'opacity-50' : ''}>
                  <TableCell>{new Date(r.paidAt).toLocaleDateString('fa-IR')}</TableCell>
                  <TableCell>
                    {r.kind === 'refund' ? 'استرداد' : 'پرداخت'}{' '}
                    {r.status === 'voided' && '· باطل‌شده'}{' '}
                    {r.isLegacy && <Badge variant="outline">قدیمی / تخمینی</Badge>}
                  </TableCell>
                  <TableCell>
                    {bankName ?? 'خارج از سیستم'}
                    <p className="text-xs">{r.reference}</p>
                    <p className="text-xs text-muted-foreground">{r.notes}</p>
                  </TableCell>
                  <TableCell>{formatMoney(r.amount)}</TableCell>
                  <TableCell>
                    {canVoid && r.status === 'active' && p.status === 'posted' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={voidMutation.isPending}
                        onClick={() => setVoidId(r.id)}
                      >
                        ابطال
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {!p.payments.length && (
                <TableRow>
                  <TableCell colSpan={5}>پرداختی ثبت نشده است.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <AlertDialog open={voidId != null} onOpenChange={(open) => !open && setVoidId(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>ابطال پرداخت</AlertDialogTitle>
            <AlertDialogDescription>
              اثر این پرداخت از حساب بانکی برگردانده می‌شود. برای پول برگشتی واقعی از ثبت استرداد
              استفاده کنید.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction onClick={() => voidId && voidMutation.mutate(voidId)}>
              ابطال پرداخت
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <PayPurchaseDialog target={payTarget} onClose={() => setPayTarget(null)} />
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: number;
  strong?: boolean;
  tone?: 'warn' | 'ok';
}) {
  return (
    <div
      className={[
        'flex justify-between',
        strong ? 'border-t pt-1.5 font-semibold' : '',
        tone === 'warn'
          ? 'text-rose-700 dark:text-rose-400'
          : tone === 'ok'
            ? 'text-emerald-700 dark:text-emerald-400'
            : '',
      ].join(' ')}
    >
      <dt className={strong || tone ? '' : 'text-muted-foreground'}>{label}</dt>
      <dd className=" s">{formatMoney(value)} تومان</dd>
    </div>
  );
}
