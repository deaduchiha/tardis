import type { ChartConfig } from '@/components/ui/chart';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { groupByJalaliMonth } from '@/lib/purchases/jalali-months';
import { formatMoney } from '@/lib/purchases/money';
import { apiClient } from '@/server/api/client';

type Range = '30d' | '90d' | '365d' | 'all';
const RANGES: { value: Range; label: string; days?: number }[] = [
  { value: '30d', label: '۳۰ روز اخیر', days: 30 },
  { value: '90d', label: '۳ ماه اخیر', days: 90 },
  { value: '365d', label: 'یک سال اخیر', days: 365 },
  { value: 'all', label: 'همه' },
];

const chartConfig = {
  amount: { label: 'مبلغ خرید', color: 'var(--chart-1)' },
} satisfies ChartConfig;
const compact = new Intl.NumberFormat('fa-IR', { notation: 'compact', maximumFractionDigits: 1 });

export function PurchasesReport() {
  const [range, setRange] = useState<Range>('90d');
  const [reportNow] = useState(() => new Date());
  const from = useMemo(() => {
    const days = RANGES.find((r) => r.value === range)?.days;
    if (!days) return undefined;
    const d = new Date(reportNow);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days + 1);
    return d;
  }, [range, reportNow]);

  const { data, isLoading } = useQuery(
    apiClient.purchases.summary.queryOptions({ input: from ? { from } : {} }),
  );
  const months = useMemo(() => groupByJalaliMonth(data?.byDay ?? []), [data?.byDay]);

  return (
    <div className="space-y-4">
      <div role="group" aria-label="بازه گزارش" className="flex flex-wrap gap-1.5">
        {RANGES.map((r) => (
          <Button
            key={r.value}
            size="sm"
            variant={range === r.value ? 'default' : 'outline'}
            aria-pressed={range === r.value}
            onClick={() => setRange(r.value)}
          >
            {r.label}
          </Button>
        ))}
      </div>

      <section aria-label="خلاصه بازه" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="جمع خرید"
          value={data?.amount}
          sub={data ? `${data.count.toLocaleString('fa-IR')} فاکتور` : undefined}
        />
        <Stat
          label="خروج خالص وجه در بازه"
          value={data?.cashPaid}
          sub="بر اساس تاریخ پرداخت / استرداد"
        />
        <Stat label="مانده بدهی" value={data?.payable} />
        <Stat
          label="سود بالقوه موجودی"
          value={data ? data.stockValue.atSell - data.stockValue.atCost : undefined}
          sub="ارزش فروش منهای بهای خرید موجودی فعلی"
        />
      </section>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="خرید بر اساس نوع">
        <Stat label="خرید کالا" value={data?.byKind.find((r) => r.kind === 'buy')?.amount ?? 0} />
        <Stat
          label="خرید قطعه"
          value={data?.byKind.find((r) => r.kind === 'buy_part')?.amount ?? 0}
        />
        <Stat
          label="خدمات خریداری‌شده"
          value={data?.byKind.find((r) => r.kind === 'buy_service')?.amount ?? 0}
        />
      </section>
      <p className="text-xs text-muted-foreground">
        مبالغ نوع اقلام پیش از تخفیف کلی است. هزینه واحد و هزینه کار بر اساس مبلغ ردیف محاسبه می‌شود.
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">روند خرید ماهانه</CardTitle>
          <CardDescription>بر اساس ماه‌های شمسی</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-56 w-full" />
          ) : months.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              در این بازه خریدی ثبت نشده است.
            </p>
          ) : (
            <>
              <ChartContainer
                config={chartConfig}
                className="h-60 w-full"
                dir="ltr"
                aria-hidden="true"
              >
                <BarChart accessibilityLayer data={months} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis
                    tickFormatter={(v) => compact.format(v)}
                    tickLine={false}
                    axisLine={false}
                    width={48}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent formatter={(v) => `${formatMoney(Number(v))} تومان`} />
                    }
                  />
                  <Bar dataKey="amount" fill="var(--color-amount)" radius={4} />
                </BarChart>
              </ChartContainer>
              {/* Same data as a table for screen readers */}
              <table className="sr-only">
                <caption>خرید ماهانه</caption>
                <thead>
                  <tr>
                    <th>ماه</th>
                    <th>مبلغ (تومان)</th>
                    <th>تعداد فاکتور</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.key}>
                      <td>{m.label}</td>
                      <td>{formatMoney(m.amount)}</td>
                      <td>{m.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">بیشترین خرید کالا</CardTitle>
            <CardDescription>میانگین قیمت خرید در این بازه</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>کالا</TableHead>
                  <TableHead>تعداد</TableHead>
                  <TableHead>میانگین قیمت</TableHead>
                  <TableHead>جمع</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.topProducts ?? []).map((p) => (
                  <TableRow key={p.productId ?? p.name}>
                    <TableCell>{p.name}</TableCell>
                    <TableCell className=" s">{p.qty.toLocaleString('fa-IR')}</TableCell>
                    <TableCell className=" s">{formatMoney(p.avgUnitCost)}</TableCell>
                    <TableCell className=" s">{formatMoney(p.amount)}</TableCell>
                  </TableRow>
                ))}
                {data && data.topProducts.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="h-16 text-center text-muted-foreground">
                      داده‌ای نیست
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">تأمین‌کننده‌ها</CardTitle>
            <CardDescription>مبلغ خرید و بدهی باقی‌مانده</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>تأمین‌کننده</TableHead>
                  <TableHead>فاکتور</TableHead>
                  <TableHead>جمع خرید</TableHead>
                  <TableHead>بدهی</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.bySupplier ?? []).map((s) => (
                  <TableRow key={s.supplierId ?? 'none'}>
                    <TableCell>{s.name}</TableCell>
                    <TableCell className=" s">{s.count.toLocaleString('fa-IR')}</TableCell>
                    <TableCell className=" s">{formatMoney(s.amount)}</TableCell>
                    <TableCell
                      className={
                        s.remaining > 0 ? ' s font-medium text-rose-700 dark:text-rose-400' : ' s'
                      }
                    >
                      {formatMoney(s.remaining)}
                    </TableCell>
                  </TableRow>
                ))}
                {data && data.bySupplier.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="h-16 text-center text-muted-foreground">
                      داده‌ای نیست
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: number | undefined; sub?: string }) {
  return (
    <Card className="py-4">
      <CardContent className="space-y-1 px-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="text-lg font-semibold  s">
          {value == null ? <Skeleton className="h-6 w-24" /> : formatMoney(value)}
          {value != null && (
            <span className="ms-1 text-xs font-normal text-muted-foreground">تومان</span>
          )}
        </div>
        {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}
