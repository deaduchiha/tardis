import type { CustomerAnalyticsRow, ProductAnalyticsRow } from './types';
import { Link } from 'react-router';
import {
  AnalyticsEmptyState,
  AnalyticsMetricPill,
  AnalyticsPanel,
  AnalyticsRankBadge,
} from './shared';
import { formatLastInvoiceDate, formatRial, getProductCategoryLabel } from './utils';

interface AnalyticsTopCustomersAndProductsProps {
  customersLoading: boolean;
  partnerCustomers: CustomerAnalyticsRow[];
  regularCustomers: CustomerAnalyticsRow[];
  productsLoading: boolean;
  topProducts: ProductAnalyticsRow[];
  productsTitle?: string;
}

interface CustomerListRowProps {
  row: CustomerAnalyticsRow;
  index: number;
  rankVariant: 'primary' | 'muted';
  amountVariant: 'emerald' | 'sky';
}

function CustomerListRow({ row, index, rankVariant, amountVariant }: CustomerListRowProps) {
  return (
    <li className="flex items-center justify-between rounded-lg border bg-background/60 px-3 py-2.5 text-xs ring-1 ring-border/30">
      <div className="flex min-w-0 items-center gap-2.5">
        <AnalyticsRankBadge rank={index + 1} variant={rankVariant} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            to={`/dashboard/customers/${row.id}`}
            title={row.name}
            className="truncate font-semibold text-primary hover:underline"
          >
            {row.name}
          </Link>
          <span className="text-[10px] text-muted-foreground">{row.phone ?? 'شماره ثبت نشده'}</span>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <AnalyticsMetricPill
          variant={amountVariant}
          label="مبلغ"
          value={`${formatRial(row.totalAmount)} تومان`}
        />
        <div className="flex gap-2 text-[10px] text-muted-foreground">
          <span>
            فاکتور: <span className="font-semibold">{row.invoiceCount}</span>
          </span>
          <span>آخرین: {formatLastInvoiceDate(row.lastInvoiceDate)}</span>
        </div>
      </div>
    </li>
  );
}

function CustomerListPanel({
  title,
  loading,
  emptyMessage,
  rows,
  rankVariant,
  amountVariant,
}: {
  title: string;
  loading: boolean;
  emptyMessage: string;
  rows: CustomerAnalyticsRow[];
  rankVariant: 'primary' | 'muted';
  amountVariant: 'emerald' | 'sky';
}) {
  return (
    <AnalyticsPanel title={title} description="رتبه‌بندی بر اساس مبلغ فاکتورهای بازه انتخابی">
      {loading ? (
        <AnalyticsEmptyState message="در حال بارگذاری..." className="h-32" />
      ) : rows.length === 0 ? (
        <AnalyticsEmptyState message={emptyMessage} className="h-32" />
      ) : (
        <ul className="space-y-2">
          {rows.map((row, index) => (
            <CustomerListRow
              key={row.id}
              row={row}
              index={index}
              rankVariant={rankVariant}
              amountVariant={amountVariant}
            />
          ))}
        </ul>
      )}
    </AnalyticsPanel>
  );
}

export function AnalyticsTopCustomersAndProducts(props: AnalyticsTopCustomersAndProductsProps) {
  const {
    customersLoading,
    partnerCustomers,
    regularCustomers,
    productsLoading,
    topProducts,
    productsTitle = 'محصولات پرفروش (۱۵ مورد)',
  } = props;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <AnalyticsPanel
        title={productsTitle}
        description="مرتب‌شده بر اساس مبلغ ردیف‌های فروش، قبل از تخفیف فاکتور؛ موجودی فعلی مستقل از بازه است."
        className="lg:col-span-2"
      >
        {productsLoading ? (
          <AnalyticsEmptyState message="در حال بارگذاری..." className="h-40" />
        ) : topProducts.length === 0 ? (
          <AnalyticsEmptyState message="محصول فروشی در این بازه وجود ندارد." className="h-40" />
        ) : (
          <div className="max-h-[480px] overflow-auto rounded-lg border">
            <table className="w-full text-right text-sm">
              <caption className="sr-only">
                محصولات برتر بر اساس مبلغ ردیف‌های فروش قبل از تخفیف فاکتور
              </caption>
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <th className="p-3" scope="col">
                    رتبه
                  </th>
                  <th className="p-3" scope="col">
                    محصول
                  </th>
                  <th className="p-3" scope="col">
                    دسته
                  </th>
                  <th className="p-3" scope="col">
                    تعداد فروش
                  </th>
                  <th className="p-3" scope="col">
                    مبلغ فروش (تومان)
                  </th>
                  <th className="p-3" scope="col">
                    میانگین قیمت فروش (تومان)
                  </th>
                  <th className="p-3" scope="col">
                    موجودی فعلی
                  </th>
                </tr>
              </thead>
              <tbody>
                {topProducts.map((row, index) => (
                  <tr key={row.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="p-3  ">{formatRial(index + 1)}</td>
                    <td className="min-w-40 p-3">
                      <Link
                        to={row.id > 0 ? `/dashboard/products/${row.id}` : '/dashboard/invoices'}
                        className="font-medium text-primary hover:underline"
                      >
                        {row.name}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap p-3 text-muted-foreground">
                      {getProductCategoryLabel(row.category)}
                    </td>
                    <td className="p-3  ">{formatRial(row.soldQty)}</td>
                    <td className="whitespace-nowrap p-3  ">{formatRial(row.soldAmount)}</td>
                    <td className="whitespace-nowrap p-3  ">
                      {row.soldQty > 0 ? formatRial(Math.round(row.soldAmount / row.soldQty)) : '—'}
                    </td>
                    <td className="whitespace-nowrap p-3  ">
                      {row.id < 0 ? (
                        'تعریف نشده'
                      ) : (
                        <>
                          <span>{formatRial(row.currentQty)}</span>
                          {row.currentQty <= 3 && (
                            <AnalyticsMetricPill
                              variant="destructive"
                              value={row.currentQty <= 0 ? 'ناموجود' : 'موجودی کم'}
                              className="ms-2"
                            />
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AnalyticsPanel>
      <CustomerListPanel
        title="مشتریان همکار برتر (۵ نفر)"
        loading={customersLoading}
        emptyMessage="مشتری همکار در این بازه وجود ندارد."
        rows={partnerCustomers}
        rankVariant="primary"
        amountVariant="emerald"
      />

      <CustomerListPanel
        title="مشتریان عادی برتر (۵ نفر)"
        loading={customersLoading}
        emptyMessage="مشتری عادی در این بازه وجود ندارد."
        rows={regularCustomers}
        rankVariant="muted"
        amountVariant="sky"
      />
    </div>
  );
}
