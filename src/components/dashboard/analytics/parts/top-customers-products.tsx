import type { CustomerAnalyticsRow, ProductAnalyticsRow } from './types'
import { Link } from 'react-router'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatLastInvoiceDate, formatRial, getProductCategoryLabel } from './utils'

interface AnalyticsTopCustomersAndProductsProps {
  customersLoading: boolean
  partnerCustomers: CustomerAnalyticsRow[]
  regularCustomers: CustomerAnalyticsRow[]
  productsLoading: boolean
  topProducts: ProductAnalyticsRow[]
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
  } = props

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>مشتریان همکار برتر (۱۵ نفر)</CardTitle>
        </CardHeader>
        <CardContent>
          {customersLoading
            ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
              )
            : partnerCustomers.length === 0
              ? (
                  <p className="text-xs text-muted-foreground">مشتری همکار در این بازه وجود ندارد.</p>
                )
              : (
                  <ul className="space-y-2">
                    {partnerCustomers.map((row, index) => (
                      <li
                        key={row.id}
                        className="flex items-center justify-between rounded-md border bg-background/60 px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-semibold">
                            {index + 1}
                          </span>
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
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">
                            <span>مبلغ</span>
                            <span className="font-semibold">
                              {formatRial(row.totalAmount)}
                              {' '}
                              تومان
                            </span>
                          </span>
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
                    ))}
                  </ul>
                )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>مشتریان عادی برتر (۱۵ نفر)</CardTitle>
        </CardHeader>
        <CardContent>
          {customersLoading
            ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
              )
            : regularCustomers.length === 0
              ? (
                  <p className="text-xs text-muted-foreground">مشتری عادی در این بازه وجود ندارد.</p>
                )
              : (
                  <ul className="space-y-2">
                    {regularCustomers.map((row, index) => (
                      <li
                        key={row.id}
                        className="flex items-center justify-between rounded-md border bg-background/60 px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-muted text-muted-foreground text-[10px] font-semibold">
                            {index + 1}
                          </span>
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
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700">
                            <span>مبلغ</span>
                            <span className="font-semibold">
                              {formatRial(row.totalAmount)}
                              {' '}
                              تومان
                            </span>
                          </span>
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
                    ))}
                  </ul>
                )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>محصولات پرفروش (۱۵ مورد)</CardTitle>
        </CardHeader>
        <CardContent>
          {productsLoading
            ? (
                <p className="text-xs text-muted-foreground">در حال بارگذاری...</p>
              )
            : topProducts.length === 0
              ? (
                  <p className="text-xs text-muted-foreground">محصول فروشی در این بازه وجود ندارد.</p>
                )
              : (
                  <ul className="space-y-2" dir="rtl">
                    {topProducts.map((row, index) => (
                      <li
                        key={row.id}
                        className="flex items-center justify-between rounded-md border bg-background/60 px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-50 text-orange-700 text-[10px] font-semibold">
                            {index + 1}
                          </span>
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
                          <div className="flex gap-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700">
                              <span>فروش</span>
                              <span className="font-semibold">
                                {row.soldQty}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700">
                              <span>مبلغ</span>
                              <span className="font-semibold">
                                {formatRial(row.soldAmount)}
                                {' '}
                                تومان
                              </span>
                            </span>
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            موجودی فعلی:
                            {' '}
                            <span className="font-semibold">
                              {row.currentQty}
                            </span>
                            {row.currentQty != null && row.currentQty <= 3 && (
                              <span className="ms-2 inline-flex items-center rounded-full bg-red-50 px-1.5 py-0.5 text-[9px] text-red-600">
                                موجودی کم
                              </span>
                            )}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
        </CardContent>
      </Card>
    </div>
  )
}
