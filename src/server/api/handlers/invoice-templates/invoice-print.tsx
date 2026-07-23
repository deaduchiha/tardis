import type { ReactNode } from 'react'
import type { ReceiptCopy } from '@/lib/receipt-copy'
import { DEFAULT_RECEIPT_COPY } from '@/lib/receipt-copy'

export interface InvoicePrintItem {
  title: string
  description?: string | null
  qty: number
  price: number
  total: number
}

export interface InvoicePrintProps {
  id: number
  typeLabel: string
  createdDate: string
  customerName: string
  customerPhone: string
  description: string
  items: InvoicePrintItem[]
  itemsTotal: number
  discount: number
  totalPrice: number
  paidAmount: number
  remaining: number
  costAmount: number | null
  /** Store / app display name on the receipt */
  storeName?: string
  headerSubtitle?: string
  itemsLabel?: string
  footerNote?: string
  footerThanks?: string
  showDescription?: boolean
}

function formatMoney(n: number) {
  return new Intl.NumberFormat('fa-IR').format(n)
}

function formatQty(n: number) {
  return new Intl.NumberFormat('fa-IR').format(n)
}

function Divider() {
  return <div className="border-t border-dashed border-neutral-500 my-2" />
}

function Row({ label, value, bold }: { label: string, value: string, bold?: boolean }) {
  return (
    <div
      className="grid w-full gap-2 py-0.5"
      style={{ gridTemplateColumns: '1fr auto', direction: 'rtl' }}
    >
      <span
        className={`text-right text-[23px] leading-snug text-neutral-600 ${bold ? 'font-bold text-neutral-900 text-[26px]' : ''}`}
      >
        {label}
      </span>
      <span
        className={`text-left text-[23px] text-neutral-900 leading-snug ${bold ? 'text-[26px] font-bold' : 'font-semibold'}`}
        dir="ltr"
      >
        {value}
      </span>
    </div>
  )
}

function resolveCopy(props: InvoicePrintProps): ReceiptCopy {
  const storeName = props.storeName?.trim() || 'فروشگاه تاردیس'
  return {
    storeName,
    headerSubtitle: props.headerSubtitle?.trim() || DEFAULT_RECEIPT_COPY.headerSubtitle,
    itemsLabel: props.itemsLabel?.trim() || DEFAULT_RECEIPT_COPY.itemsLabel,
    footerNote: props.footerNote?.trim() || DEFAULT_RECEIPT_COPY.footerNote,
    footerThanks: props.footerThanks?.trim() || DEFAULT_RECEIPT_COPY.footerThanks,
    showDescription: props.showDescription ?? DEFAULT_RECEIPT_COPY.showDescription,
  }
}

/** Receipt body shared by thermal print document and live UI preview. */
export function InvoiceReceiptBody(props: InvoicePrintProps): ReactNode {
  const copy = resolveCopy(props)
  const description = props.description?.trim() || ''

  return (
    <div data-receipt className="flex flex-col gap-3 text-neutral-900 text-[24px] leading-snug">
      <div className="text-center border-b-2 border-neutral-900 pb-2">
        <h1 className="m-0 text-[34px] font-bold leading-tight text-neutral-900">
          {copy.storeName}
        </h1>
        {copy.headerSubtitle
          ? (
              <p className="m-0 mt-1 text-[21px] text-neutral-500">
                {copy.headerSubtitle}
              </p>
            )
          : null}
      </div>

      <div className="space-y-0.5">
        <Row label="شماره فاکتور" value={`#${props.id}`} bold />
        <Row label="تاریخ صدور" value={props.createdDate} />
      </div>

      <Divider />

      <div className="space-y-0.5">
        <Row label="مشتری" value={props.customerName} />
        <Row label="تماس" value={props.customerPhone} />
      </div>

      {copy.showDescription && description
        ? (
            <>
              <Divider />
              <div className="text-right">
                <div className="text-[21px] font-bold text-neutral-500 mb-1">توضیحات</div>
                <p className="m-0 text-[21px] text-neutral-700 leading-snug whitespace-pre-wrap">
                  {description}
                </p>
              </div>
            </>
          )
        : null}

      {props.items.length > 0
        ? (
            <>
              <Divider />
              <div className="text-right text-[21px] font-bold text-neutral-500 mb-1">
                {copy.itemsLabel}
              </div>
              <div className="flex flex-col gap-1.5">
                {props.items.map((item, idx) => (
                  <div
                    key={`${item.title}-${item.description ?? ''}-${item.price}-${item.qty}-${item.total}`}
                    className="border-b border-dashed border-neutral-300 pb-1.5 last:border-b-0 last:pb-0"
                  >
                    <div
                      className="grid items-start gap-1.5"
                      style={{ gridTemplateColumns: '1fr auto', direction: 'rtl' }}
                    >
                      <div className="min-w-0 text-right">
                        <div className="text-[24px] font-bold text-neutral-900 leading-snug break-words">
                          <span className="text-[20px] text-neutral-400 font-semibold">
                            {formatQty(idx + 1)}
                            .
                            {' '}
                          </span>
                          {item.title}
                        </div>
                        {item.description
                          ? (
                              <div className="mt-0.5 text-[21px] text-neutral-500 leading-snug break-words">
                                {item.description}
                              </div>
                            )
                          : null}
                      </div>
                      <span className="text-left text-[24px] font-bold text-neutral-900 shrink-0" dir="ltr">
                        {formatMoney(item.total)}
                      </span>
                    </div>
                    <div className="text-right text-[21px] text-neutral-500 mt-0.5" dir="ltr">
                      {formatQty(item.qty)}
                      {' '}
                      ×
                      {' '}
                      {formatMoney(item.price)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )
        : null}

      <Divider />

      <div className="border-2 border-neutral-500 rounded px-2.5 py-2">
        <Row label="جمع اقلام" value={`${formatMoney(props.itemsTotal)} ت`} />
        {props.discount > 0 && (
          <Row label="تخفیف" value={`${formatMoney(props.discount)} ت`} />
        )}
        <div className="border-t border-neutral-400 my-1.5" />
        <Row label="مبلغ قابل پرداخت" value={`${formatMoney(props.totalPrice)} ت`} bold />
      </div>

      <div className="text-center pt-1 pb-4">
        {copy.footerNote
          ? (
              <p className="m-0 text-[19px] text-neutral-500 leading-snug">
                {copy.footerNote}
              </p>
            )
          : null}
        {copy.footerThanks
          ? (
              <p className="m-0 mt-2 text-[19px] text-neutral-400">
                {copy.storeName}
                {' '}
                —
                {' '}
                {copy.footerThanks}
              </p>
            )
          : null}
      </div>
      <div aria-hidden="true" className="h-12 shrink-0" />
    </div>
  )
}

/** Full HTML document used by the thermal raster print pipeline. */
export function InvoicePrint(props: InvoicePrintProps): ReactNode {
  return (
    <html dir="rtl" lang="fa">
      <head>
        <meta charSet="utf-8" />
        <title>{`فاکتور ${props.id}`}</title>
        <style>
          {`
            * { box-sizing: border-box; }
            html, body {
              width: 576px;
              max-width: 576px;
              margin: 0;
              padding: 0;
              direction: rtl;
              unicode-bidi: isolate;
              font-family: Arad, Tahoma, sans-serif;
              -webkit-font-smoothing: antialiased;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            [data-receipt] {
              width: 576px;
              max-width: 576px;
              margin: 0;
              padding: 16px 16px 72px;
            }
          `}
        </style>
      </head>
      <body className="bg-white m-0 p-0">
        <InvoiceReceiptBody {...props} />
      </body>
    </html>
  )
}
