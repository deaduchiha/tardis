import type { CustomerAnalyticsRow, ProductAnalyticsRow } from './types'
import { Link } from 'react-router'
import {
  AnalyticsEmptyState,
  AnalyticsMetricPill,
  AnalyticsPanel,
  AnalyticsRankBadge,
} from './shared'
import { formatLastInvoiceDate, formatRial, getProductCategoryLabel } from './utils'

interface AnalyticsTopCustomersAndProductsProps {
  customersLoading: boolean
  partnerCustomers: CustomerAnalyticsRow[]
  regularCustomers: CustomerAnalyticsRow[]
  productsLoading: boolean
  topProducts: ProductAnalyticsRow[]
  productsTitle?: string
}

interface CustomerListRowProps {
  row: CustomerAnalyticsRow
  index: number
  rankVariant: 'primary' | 'muted'
  amountVariant: 'emerald' | 'sky'
}

function CustomerListRow({ row, index, rankVariant, amountVariant }: CustomerListRowProps) {
  return (
    <li className="flex items-center justify-between rounded-lg border bg-background/60 px-3 py-2.5 text-xs ring-1 ring-border/30">
      <div className="flex items-center gap-2.5">
        <AnalyticsRankBadge rank={index + 1} variant={rankVariant} />
        <div className="flex flex-col gap-0.5">
          <Link
            to={`/dashboard/customers/${row.id}`}
            className="font-semibold text-primary hover:underline"
          >
            {row.name}
          </Link>
          <span className="text-[10px] text-muted-foreground">
            {row.phone ?? 'شماره ثبت نشده'}
          </span>
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <AnalyticsMetricPill
          variant={amountVariant}
          label="مبلغ"
          value={`${formatRial(row.totalAmount)} تومان`}
        />
        <div className="flex gap-2 text-[10px] text-muted-foreground">
          <span>
            فاکتور:
            {' '}
            <span className="font-semibold">{row.invoiceCount}</span>
          </span>
          <span>
            آخرین:
            {' '}
            {formatLastInvoiceDate(row.lastInvoiceDate)}
          </span>
        </div>
      </div>
    </li>
  )
}

function CustomerListPanel({
  title,
  loading,
  emptyMessage,
  rows,
  rankVariant,
  amountVariant,
}: {
  title: string
  loading: boolean
  emptyMessage: string
  rows: CustomerAnalyticsRow[]
  rankVariant: 'primary' | 'muted'
  amountVariant: 'emerald' | 'sky'
}) {
  return (
    <AnalyticsPanel title={title}>
      {loading
        ? (
            <AnalyticsEmptyState message="در حال بارگذاری..." className="h-32" />
          )
        : rows.length === 0
          ? (
              <AnalyticsEmptyState message={emptyMessage} className="h-32" />
            )
          : (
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
  )
}

export function AnalyticsTopCustomersAndProducts(
  props: AnalyticsTopCustomersAndProductsProps,
) {
  const {
    customersLoading,
    partnerCustomers,
    regularCustomers,
    productsLoading,
    topProducts,
    productsTitle = 'محصولات پرفروش (۱۵ مورد)',
  } = props

  return (
    <div className="grid gap-4 lg:grid-cols-2">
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

      <AnalyticsPanel title={productsTitle} className="lg:col-span-2">
        {productsLoading
          ? (
              <AnalyticsEmptyState message="در حال بارگذاری..." className="h-40" />
            )
          : topProducts.length === 0
            ? (
                <AnalyticsEmptyState message="محصول فروشی در این بازه وجود ندارد." className="h-40" />
              )
            : (
                <ul className="space-y-2" dir="rtl">
                  {topProducts.map((row, index) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between rounded-lg border bg-background/60 px-3 py-2.5 text-xs ring-1 ring-border/30"
                    >
                      <div className="flex items-center gap-2.5">
                        <AnalyticsRankBadge rank={index + 1} variant="orange" />
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-foreground">
                            {row.name}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {getProductCategoryLabel(row.category)}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <div className="flex flex-wrap justify-end gap-1">
                          <AnalyticsMetricPill
                            variant="emerald"
                            label="فروش"
                            value={row.soldQty}
                          />
                          <AnalyticsMetricPill
                            variant="sky"
                            label="مبلغ"
                            value={`${formatRial(row.soldAmount)} تومان`}
                          />
                        </div>
                        <span className="text-[10px] text-muted-foreground">
                          موجودی فعلی:
                          {' '}
                          <span className="font-semibold">
                            {row.currentQty}
                          </span>
                          {row.currentQty != null && row.currentQty <= 3 && (
                            <AnalyticsMetricPill
                              variant="destructive"
                              value="موجودی کم"
                              className="ms-2"
                            />
                          )}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
      </AnalyticsPanel>
    </div>
  )
}
