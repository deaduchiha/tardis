import type { RemixiconComponentType } from '@remixicon/react';
import { InvoiceStaffCell } from '@/components/dashboard/invoices/parts/staff-cell';
import type { ApiClientOutputs } from '@/server/api/client';
import {
  RiArrowRightLine,
  RiBankLine,
  RiCalendarLine,
  RiFileTextLine,
  RiMoneyDollarCircleLine,
  RiPencilLine,
  RiPrinterLine,
  RiUser3Line,
} from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePermission } from '@/hooks/use-permission';
import { printInvoice } from '@/lib/print-invoice';
import { cn } from '@/lib/utils';
import { apiClient } from '@/server/api/client';

type InvoiceDetail = ApiClientOutputs['invoices']['getInvoice'];
type DetailItem = InvoiceDetail['items'][number];

const sectionCardClass = 'border border-border/60 shadow-none ring-0';

function formatCurrency(value: number | null | undefined) {
  if (value == null) return '—';
  return `${new Intl.NumberFormat('fa-IR').format(value)} تومان`;
}

function formatDate(d: Date | null | undefined) {
  if (!d) return '—';
  return d.toLocaleDateString('fa-IR', { dateStyle: 'medium' });
}

function invoiceTypeLabel(type: string) {
  const map: Record<string, string> = {
    sell: 'فروش',
    service: 'سرویس',
    repair: 'تعمیر',
    buy: 'خرید',
  };
  return map[type] ?? type;
}

function statusBadge(status: string) {
  const map: Record<
    string,
    { label: string; variant: 'outline' | 'default' | 'destructive' | 'secondary' }
  > = {
    draft: { label: 'پیش‌نویس', variant: 'outline' },
    paid: { label: 'تسویه شده', variant: 'default' },
    canceled: { label: 'لغو شده', variant: 'destructive' },
  };
  const m = map[status] ?? map.draft;
  return (
    <Badge variant={m.variant} className="text-[11px]">
      {m.label}
    </Badge>
  );
}

function DetailSection({
  title,
  icon: Icon,
  iconClassName = 'bg-primary/10 text-primary',
  children,
  className,
  headerExtra,
}: {
  title: string;
  icon: RemixiconComponentType;
  iconClassName?: string;
  children: React.ReactNode;
  className?: string;
  headerExtra?: React.ReactNode;
}) {
  return (
    <Card className={cn(sectionCardClass, className)}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-lg',
                iconClassName,
              )}
            >
              <Icon className="size-4" />
            </div>
            <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
          </div>
          {headerExtra}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function itemTitle(item: DetailItem): string {
  if (item.kind === 'service' || item.kind === 'repair') return item.name?.trim() || '—';
  const productName = (item as { productName?: string | null }).productName?.trim();
  if (productName) return productName;
  return item.name?.trim() || '—';
}

/** API merges unit fields on each line; tolerate missing hasSubProducts or empty serial. */
type DetailItemWithUnits = DetailItem & {
  unitId?: number | null;
  unitSerialNumber?: string | null;
  unitDescription?: string | null;
  unitPrice?: number | null;
  hasSubProducts?: boolean;
  units?: {
    id?: number;
    serialNumber?: string | null;
    description?: string | null;
    price?: number | null;
  }[];
};

function getSellSubProductDetail(item: DetailItem): null | {
  serialLabel: string;
  description: string | null;
  unitPrice: number | null;
} {
  if (item.kind !== 'sell') return null;
  const ext = item as DetailItemWithUnits;
  const units = Array.isArray(ext.units) ? ext.units : [];
  const first = units[0];
  const unitId = ext.unitId ?? first?.id ?? null;
  const serialRaw = ext.unitSerialNumber ?? first?.serialNumber ?? null;
  const serial = typeof serialRaw === 'string' ? serialRaw.trim() : '';
  const descriptionRaw = ext.unitDescription ?? first?.description ?? null;
  const description = typeof descriptionRaw === 'string' ? descriptionRaw.trim() || null : null;
  const unitPrice = ext.unitPrice ?? first?.price ?? null;

  const hasLinkedUnit = unitId != null || units.length > 0;
  const hasText = serial.length > 0 || !!description;
  const hasUnitPrice = unitPrice != null && !Number.isNaN(Number(unitPrice));

  if (!hasLinkedUnit && !hasText && !hasUnitPrice) return null;

  const serialLabel = serial.length > 0 ? serial : unitId != null ? `واحد #${unitId}` : 'زیرمحصول';

  return {
    serialLabel,
    description,
    unitPrice: hasUnitPrice ? Number(unitPrice) : null,
  };
}

export function InvoiceDetailView({ invoiceId }: { invoiceId: number }) {
  const canAddCost = usePermission('page:purchases');
  const { data, isLoading, isError, error } = useQuery(
    apiClient.invoices.getInvoice.queryOptions({
      input: { id: invoiceId },
    }),
  );

  const { data: banksData } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 100,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  );

  const banks = banksData?.data ?? [];
  const inv = data?.invoice;
  const items = data?.items ?? [];
  const repairToolItems = data?.repairToolItems ?? [];
  const bank = inv?.bankId != null ? banks.find((b) => b.id === inv.bankId) : undefined;

  const printMutation = useMutation({
    mutationFn: (id: number) => printInvoice(id),
    onSuccess() {
      toast.success('فاکتور به چاپگر سیستم میزبان ارسال شد');
    },
    onError(err: { message?: string }) {
      toast.error(err.message ?? 'خطا در چاپ فاکتور');
    },
  });

  if (isLoading) {
    return (
      <div
        className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border/60 bg-muted/20 text-sm text-muted-foreground"
        dir="rtl"
      >
        در حال بارگذاری فاکتور...
      </div>
    );
  }

  if (isError || !inv) {
    return (
      <div className="space-y-4" dir="rtl">
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/invoices" className="gap-2">
            <RiArrowRightLine className="size-4" />
            بازگشت به فاکتورها
          </Link>
        </Button>
        <Card className="border border-destructive/40 bg-destructive/5 shadow-none ring-0">
          <CardContent className="pt-6 text-sm text-destructive">
            {(error as { message?: string })?.message ?? 'فاکتور یافت نشد.'}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Purchases have their own screen (stock, cost and payments are managed there)
  if (inv.type === 'buy') return <Navigate to={`/dashboard/purchases/${inv.id}`} replace />;

  const customer = inv.customer;
  const costAmount = (inv as { costAmount?: number | null }).costAmount;

  return (
    <div className="mx-auto space-y-6 pb-10" dir="rtl">
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">فاکتور #{inv.id}</h1>
            <Badge variant="secondary" className="text-[11px]">
              {invoiceTypeLabel(inv.type)}
            </Badge>
            {statusBadge(inv.status)}
          </div>
          <p className="text-xs text-muted-foreground">
            مشاهدهٔ خلاصه، اقلام و توضیحات — بدون امکان ویرایش در این صفحه.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/20 px-3 py-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/invoices" className="gap-2">
              <RiArrowRightLine className="size-4" />
              لیست فاکتورها
            </Link>
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to={`/dashboard/customer-club?orderId=${inv.id}`}>
                وضعیت آماده دریافت و پیامک
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={printMutation.isPending}
              onClick={() => printMutation.mutate(inv.id)}
            >
              <RiPrinterLine className="size-4" />
              <span className="mr-1">{printMutation.isPending ? 'در حال چاپ…' : 'چاپ فاکتور'}</span>
            </Button>
            <Button asChild size="sm">
              <Link to={`/dashboard/invoices/${inv.id}/edit`} className="gap-2">
                <RiPencilLine className="size-4" />
                ویرایش
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {inv.repairIsConsumable && (
        <p className="rounded-lg border p-3 text-sm">
          هزینه تعمیر قدیمی — هزینه‌های جدید را از خرید تأمین‌کننده ثبت کنید.
        </p>
      )}
      {data?.jobCost && (
        <DetailSection title="هزینه و سود ناخالص کار" icon={RiMoneyDollarCircleLine}>
          {data.jobCost.costSource === 'manual' && (
            <p className="mb-3 text-xs text-muted-foreground">
              هزینه دستی (قدیمی) مبنای سود است؛ جزئیات زیر اطلاعات تکمیلی هستند. هزینه مصرف‌های قدیمی
              تخمینی است.
            </p>
          )}
          <dl className="grid gap-3 text-sm md:grid-cols-3">
            <div>
              <dt>مبلغ مشتری</dt>
              <dd>{formatCurrency(data.jobCost.customerTotal)}</dd>
            </div>
            <div>
              <dt>قطعات مصرفی</dt>
              <dd>{formatCurrency(data.jobCost.partsCost)}</dd>
            </div>
            <div>
              <dt>خدمات تأمین‌کننده</dt>
              <dd>{formatCurrency(data.jobCost.outsourcedCost)}</dd>
            </div>
            <div>
              <dt>جمع هزینه مستقیم</dt>
              <dd>{formatCurrency(data.jobCost.directCost)}</dd>
            </div>
            <div>
              <dt>هزینه مبنای سود</dt>
              <dd>{formatCurrency(data.jobCost.effectiveCost)}</dd>
            </div>
            <div>
              <dt>سود ناخالص</dt>
              <dd>{formatCurrency(data.jobCost.grossProfit)}</dd>
            </div>
          </dl>
          <ul className="my-3 space-y-1 text-xs">
            {data.jobCost.partLines.map((l) => (
              <li key={`p${l.id}`}>
                {l.name} × {l.quantity} ·{' '}
                {formatCurrency(l.unitCost == null ? null : l.quantity * l.unitCost)}
              </li>
            ))}
            {data.jobCost.supplierLines.map((l) => (
              <li key={`s${l.id}`}>
                <Link className="underline" to={`/dashboard/purchases/${l.invoiceId}`}>
                  خرید #{l.invoiceId}: {l.name}
                </Link>{' '}
                · {formatCurrency(l.amount)}
              </li>
            ))}
          </ul>
          {canAddCost && inv.status !== 'canceled' && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/dashboard/purchases/new?jobInvoiceId=${inv.id}`}>
                افزودن هزینه تأمین‌کننده
              </Link>
            </Button>
          )}
        </DetailSection>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <DetailSection title="مشتری" icon={RiUser3Line}>
          <div className="text-sm">
            {customer ? (
              <div className="space-y-1">
                <p className="font-semibold">{customer.name}</p>
                <p className="font-arad-en text-muted-foreground">{customer.phone ?? '—'}</p>
                {inv.customerId != null && (
                  <Button asChild variant="link" className="h-auto px-0 text-xs">
                    <Link to={`/dashboard/customers/${inv.customerId}`}>پروفایل مشتری</Link>
                  </Button>
                )}
              </div>
            ) : (
              <span className="text-muted-foreground">بدون مشتری</span>
            )}
          </div>
        </DetailSection>

        <DetailSection
          title="حساب بانکی"
          icon={RiBankLine}
          iconClassName="bg-sky-500/10 text-sky-600 dark:text-sky-400"
        >
          <div className="text-sm">
            {bank ? (
              <p className="font-semibold">{bank.name}</p>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </div>
        </DetailSection>

        {['sell', 'service', 'repair'].includes(inv.type) && (
          <DetailSection title="کارشناسان (پورسانت)" icon={RiUser3Line}>
            <div className="max-w-xs text-sm">
              <InvoiceStaffCell
                invoiceId={inv.id}
                type={inv.type}
                status={inv.status}
                staff={inv.staff}
              />
            </div>
          </DetailSection>
        )}

        <DetailSection
          title="تاریخ‌ها"
          icon={RiCalendarLine}
          iconClassName="bg-amber-500/10 text-amber-600 dark:text-amber-400"
        >
          <div className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">تاریخ ایجاد</span>
              <span dir="ltr" className="font-medium">
                {formatDate(inv.createdDate)}
              </span>
            </div>
            <Separator />
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">تاریخ تحویل</span>
              <span dir="ltr" className="font-medium">
                {formatDate(inv.deliveryDate)}
              </span>
            </div>
          </div>
        </DetailSection>

        <DetailSection
          title="مبالغ"
          icon={RiMoneyDollarCircleLine}
          iconClassName="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        >
          <div className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">جمع قبل از تخفیف</span>
              <span className="font-medium">
                {formatCurrency(inv.totalPrice + (inv.discount ?? 0))}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">تخفیف</span>
              <span>{formatCurrency(inv.discount)}</span>
            </div>
            <div className="flex justify-between gap-4 border-t border-border/60 pt-2">
              <span className="text-muted-foreground">مبلغ نهایی</span>
              <span className="font-semibold">{formatCurrency(inv.totalPrice)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">پرداخت‌شده</span>
              <span>{formatCurrency(inv.paidAmount)}</span>
            </div>
            {inv.type !== 'buy' && costAmount != null && (
              <>
                <Separator />
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">بهای تمام‌شده</span>
                  <span>{formatCurrency(costAmount)}</span>
                </div>
              </>
            )}
            {inv.type === 'repair' && (
              <>
                <Separator />
                <p className="text-[11px] text-muted-foreground">
                  نوع تعمیر: {inv.repairIsConsumable ? 'مصرفی / هزینه' : 'درآمد'}
                </p>
              </>
            )}
          </div>
        </DetailSection>
      </div>

      {inv.description?.trim() && (
        <DetailSection title="توضیحات فاکتور" icon={RiFileTextLine}>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{inv.description.trim()}</p>
        </DetailSection>
      )}

      <Card className={sectionCardClass}>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">اقلام فاکتور</CardTitle>
            <span className="rounded-full border border-border/60 bg-muted/30 px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {items.length} ردیف
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <Table className="border" dir="rtl">
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">شرح</TableHead>
                <TableHead className="w-20 text-center">تعداد</TableHead>
                <TableHead className="w-28 text-left">قیمت واحد</TableHead>
                <TableHead className="w-28 text-left">جمع ردیف</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const ext = item as DetailItemWithUnits;
                const sellSub = getSellSubProductDetail(item);
                const buyUnits = item.kind === 'buy' && Array.isArray(ext.units) ? ext.units : [];

                return (
                  <TableRow key={item.id}>
                    <TableCell className="align-top text-right">
                      <div className="space-y-1">
                        <p className="font-medium">{itemTitle(item)}</p>
                        {item.kind === 'repair' && item.description?.trim() && (
                          <p className="whitespace-pre-wrap text-[11px] text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                        {sellSub && (
                          <div className="rounded-md border border-dashed border-border bg-muted/30 px-2 py-1.5 text-[11px]">
                            <p className="font-arad-en font-medium">
                              سریال / زیرمحصول: {sellSub.serialLabel}
                            </p>
                            {sellSub.description && (
                              <p className="mt-0.5 text-muted-foreground">{sellSub.description}</p>
                            )}
                            {sellSub.unitPrice != null && (
                              <p className="mt-0.5 text-muted-foreground">
                                قیمت ثبت‌شده برای این واحد: {formatCurrency(sellSub.unitPrice)}
                              </p>
                            )}
                          </div>
                        )}
                        {buyUnits.length > 0 && (
                          <ul className="mt-1 space-y-1 border-r-2 border-muted pr-2 text-[11px] text-muted-foreground">
                            {buyUnits.map((u, i) => (
                              <li
                                key={
                                  (u as { id?: number }).id ??
                                  `${item.id}-u-${u.serialNumber ?? ''}-${i}`
                                }
                                className="font-arad-en"
                              >
                                {u.serialNumber ?? `#${i + 1}`}
                                {u.description?.trim() ? ` — ${u.description}` : ''}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">{item.qty ?? '—'}</TableCell>
                    <TableCell className="text-left text-xs">
                      {formatCurrency(item.price)}
                    </TableCell>
                    <TableCell className="text-left text-xs font-medium">
                      {formatCurrency(item.totalPrice ?? (item.qty ?? 0) * (item.price ?? 0))}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {inv.type === 'repair' && repairToolItems.length > 0 && (
        <Card className={sectionCardClass}>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">قطعات مصرفی</CardTitle>
              <span className="rounded-full border border-border/60 bg-muted/30 px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {repairToolItems.length} ردیف
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-0 sm:p-0">
            <Table className="border" dir="rtl">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">قطعه / سریال</TableHead>
                  <TableHead className="w-20 text-center">تعداد</TableHead>
                  <TableHead className="w-28 text-left">قیمت واحد</TableHead>
                  <TableHead className="w-28 text-left">جمع ردیف</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {repairToolItems.map((tool) => (
                  <TableRow key={`${tool.partItemId}-${tool.quantity}-${tool.unitPrice}`}>
                    <TableCell className="text-right">
                      <p className="font-medium">{tool.partLabel ?? tool.partName}</p>
                      {tool.serial && (
                        <p className="font-arad-en text-[11px] text-muted-foreground">
                          {tool.serial}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-center">{tool.quantity}</TableCell>
                    <TableCell className="text-left text-xs">
                      {formatCurrency(tool.unitPrice)}
                    </TableCell>
                    <TableCell className="text-left text-xs font-medium">
                      {formatCurrency(tool.totalPrice ?? tool.quantity * tool.unitPrice)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
