import type { PayTarget } from './pay-dialog';
import { RiFileCopyLine, RiPencilLine, RiWallet3Line } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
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
import { apiClient } from '@/server/api/client';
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
              <PurchaseStatusBadge row={p} />
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {new Date(p.createdDate).toLocaleDateString('fa-IR', { dateStyle: 'full' })}
              {p.bank && ` · حساب ${p.bank.name}`}
              {p.supplier?.phone && <span dir="ltr">{` · ${p.supplier.phone}`}</span>}
            </p>
            {p.description && <p className="text-sm">{p.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {active && p.remaining > 0 && (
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
                    <Link
                      to={`/dashboard/products/${line.productId}`}
                      className="font-medium hover:underline"
                    >
                      {line.productName}
                    </Link>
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
