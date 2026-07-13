import type { ReactNode } from 'react'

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
  statusLabel: string
  createdDate: string
  deliveryDate: string
  customerName: string
  customerPhone: string
  bankName: string
  description: string
  items: InvoicePrintItem[]
  itemsTotal: number
  discount: number
  totalPrice: number
  paidAmount: number
  remaining: number
  costAmount: number | null
}

function formatMoney(n: number) {
  return `${new Intl.NumberFormat('fa-IR').format(n)} تومان`
}

export function InvoicePrint(props: InvoicePrintProps): ReactNode {
  return (
    <html dir="rtl" lang="fa">
      <head>
        <meta charSet="utf-8" />
        <title>{`فاکتور ${props.id}`}</title>
        <style>
          {`
            * { box-sizing: border-box; }
            body {
              margin: 0;
              padding: 12px;
              color: #111;
              font-family: 'AradFD', Tahoma, sans-serif;
              font-size: 11px;
              line-height: 1.5;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: right; }
            th { background: #f3f3f3; font-weight: 600; }
            .muted { color: #666; }
            .row { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
            .totals td { border: none; padding: 2px 0; }
            .totals .label { color: #555; }
            .totals .strong { font-weight: 700; font-size: 12px; }
          `}
        </style>
      </head>
      <body>
        <div className="row" style={{ alignItems: 'flex-start', marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>فروشگاه تاردیس</div>
            <div className="muted">فاکتور فروش / خدمات</div>
          </div>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontWeight: 700 }}>
              شماره:
              {' '}
              {props.id}
            </div>
            <div>
              نوع:
              {' '}
              {props.typeLabel}
            </div>
            <div>
              وضعیت:
              {' '}
              {props.statusLabel}
            </div>
          </div>
        </div>

        <div className="row">
          <div>
            <div>
              مشتری:
              {' '}
              {props.customerName}
            </div>
            <div className="muted">
              تماس:
              {' '}
              {props.customerPhone}
            </div>
          </div>
          <div style={{ textAlign: 'left' }}>
            <div>
              تاریخ ثبت:
              {' '}
              {props.createdDate}
            </div>
            <div>
              تاریخ تحویل:
              {' '}
              {props.deliveryDate}
            </div>
            <div>
              حساب بانکی:
              {' '}
              {props.bankName}
            </div>
          </div>
        </div>

        {props.description
          ? (
              <div style={{ marginBottom: 10 }}>
                توضیحات:
                {' '}
                {props.description}
              </div>
            )
          : null}

        <table>
          <thead>
            <tr>
              <th>ردیف</th>
              <th>شرح</th>
              <th>تعداد</th>
              <th>قیمت واحد</th>
              <th>جمع</th>
            </tr>
          </thead>
          <tbody>
            {props.items.map((item, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>
                  <div>{item.title}</div>
                  {item.description
                    ? <div className="muted">{item.description}</div>
                    : null}
                </td>
                <td>{new Intl.NumberFormat('fa-IR').format(item.qty)}</td>
                <td>{formatMoney(item.price)}</td>
                <td>{formatMoney(item.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="totals" style={{ marginTop: 12, width: '50%', marginRight: 'auto' }}>
          <tbody>
            <tr>
              <td className="label">جمع اقلام</td>
              <td>{formatMoney(props.itemsTotal)}</td>
            </tr>
            <tr>
              <td className="label">تخفیف</td>
              <td>{formatMoney(props.discount)}</td>
            </tr>
            {props.costAmount != null
              ? (
                  <tr>
                    <td className="label">هزینه</td>
                    <td>{formatMoney(props.costAmount)}</td>
                  </tr>
                )
              : null}
            <tr>
              <td className="strong">مبلغ نهایی</td>
              <td className="strong">{formatMoney(props.totalPrice)}</td>
            </tr>
            <tr>
              <td className="label">پرداخت‌شده</td>
              <td>{formatMoney(props.paidAmount)}</td>
            </tr>
            <tr>
              <td className="label">باقیمانده</td>
              <td>{formatMoney(props.remaining)}</td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  )
}
