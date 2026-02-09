import type { FC } from 'react'
import { cn } from '@/lib/utils'

export interface SunnyItem {
  brandName: string
  modelCode: string
  colorCode: string
  price: number
  count: number
}

interface SunnyTemplateProps {
  title: string
  factorNumber: string
  companyName: string
  companyAddress: string
  companyPhone: string
  date: string
  customerName: string
  items: SunnyItem[]
  orderDate: string
  deliveryDate: string
  totalCost: number
  depositCost: number
  phoneNumber: string
}

const formatNumber = (n: number) => n.toLocaleString('en-US')
const formatDisplay = (s: string) => s

export const SunnyTemplate: FC<SunnyTemplateProps> = (props) => {
  const remaining = Math.max(0, props.totalCost - props.depositCost)

  return (
    <html dir="ltr">
      <head>
        <title>{props.title}</title>
        <meta charSet="utf-8" />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
          rel="stylesheet"
        />
        <style>
          {`
            * { box-sizing: border-box; }
            table { border-collapse: collapse; width: 100%; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          `}
        </style>
      </head>
      <body className="bg-white m-0 p-0 h-screen overflow-hidden flex flex-col text-xs leading-[1.55] text-black" style={{ fontFamily: '\'DM Sans\', \'Inter\', system-ui, sans-serif' }}>
        {/* Decorative top band */}
        <div className="h-0.5 bg-black shrink-0" />

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-6 px-8 py-6">
          {/* Header with decorative element */}
          <div className="flex justify-between items-start relative">
            <div>
              {/* Decorative corner accent */}
              <div className="absolute -top-1.5 -left-1.5 w-10 h-10 border-l-2 border-t-2 border-black rounded-tl" />
              <div className="relative pl-1.5">
                <h1 className="m-0 text-2xl font-bold tracking-tight text-black leading-tight">
                  {props.companyName}
                </h1>
                <div className="inline-flex items-center mt-2 gap-1">
                  <span className="text-[9px] font-semibold tracking-[0.12em] uppercase py-1 px-3 bg-black text-white rounded shadow-sm">
                    Sunglasses Invoice
                  </span>
                  <span className="w-1 h-1 rounded-full border border-gray-200" />
                </div>
              </div>
            </div>
            <div className="text-left py-2.5 px-4 rounded-lg border border-gray-200">
              <div className="text-[9px] font-semibold text-gray-600 mb-1 tracking-[0.06em] uppercase">
                # Order
              </div>
              <div className="text-base font-bold text-black mb-2" dir="ltr">
                {formatDisplay(props.factorNumber)}
              </div>
              <div className="text-[9px] font-semibold text-gray-600 mb-0.5 tracking-[0.06em] uppercase">
                Date
              </div>
              <div className="text-xs font-medium text-black" dir="ltr">
                {formatDisplay(props.date)}
              </div>
            </div>
          </div>

          {/* Info Grid - Card style */}
          <div className="grid grid-cols-3 gap-4 p-5 rounded-lg border border-gray-200 shadow-sm">
            {[
              { label: 'Customer', value: props.customerName, emphasis: true },
              { label: 'Phone', value: props.phoneNumber, dir: 'ltr' },
              { label: 'Delivery Date', value: props.deliveryDate, dir: 'ltr' },
            ].map(({ label, value, emphasis, dir }) => (
              <div key={label}>
                <div className="text-[9px] font-semibold tracking-[0.08em] text-gray-600 mb-1 uppercase">
                  {label}
                </div>
                <div
                  className={emphasis ? 'text-sm font-bold text-black' : 'text-xs font-semibold text-black'}
                  dir={dir}
                >
                  {formatDisplay(value)}
                </div>
              </div>
            ))}
          </div>

          {/* Items Table - flex-1 ensures single-page fit; spacer when empty */}
          {props.items.length > 0
            ? (
                <div className="flex-1 min-h-0 overflow-hidden rounded-lg border border-gray-200">
                  <table>
                    <thead>
                      <tr>
                        <th className="py-2.5 px-4 text-left text-[9px] font-semibold tracking-[0.08em] uppercase text-white bg-black border-b border-black">
                          Item
                        </th>
                        <th className="py-2.5 px-4 text-left text-[9px] font-semibold tracking-[0.08em] uppercase text-white bg-black border-b border-black">
                          Qty
                        </th>
                        <th className="py-2.5 px-4 text-left text-[9px] font-semibold tracking-[0.08em] uppercase text-white bg-black border-b border-black">
                          Amount (Toman)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {props.items.map((item, idx) => {
                        const subtotal = item.price * item.count
                        return (
                          <tr
                            key={`${item.brandName}-${item.modelCode}-${item.colorCode}-${item.price}-${item.count}`}
                            className={cn(
                              idx % 2 === 0 ? 'bg-white' : 'bg-gray-100',
                              idx < props.items.length - 1 && 'border-b border-gray-200',
                            )}
                          >
                            <td className="py-2.5 px-4 text-xs text-black border-none">
                              <span className="font-semibold text-black">{item.brandName}</span>
                            </td>
                            <td className="py-2.5 px-4 text-xs text-left font-semibold text-black border-none">
                              {item.count}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-left font-semibold text-black border-none" dir="ltr">
                              {formatNumber(subtotal)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )
            : (
                <div className="flex-1 min-h-0" />
              )}

          {/* Totals - Highlighted card */}
          <div className="mt-auto p-5 bg-black rounded-lg border border-black">
            <div className="flex justify-between items-center pb-2.5 mb-2.5 border-b border-white/20">
              <span className="text-xs text-white/80 font-medium">Subtotal</span>
              <span className="text-xs font-semibold text-white" dir="ltr">
                {formatNumber(props.totalCost)}
                {' '}
                Toman
              </span>
            </div>
            <div className="flex justify-between items-center pb-2.5 mb-2.5 border-b border-white/20">
              <span className="text-xs text-white/80 font-medium">Deposit Paid</span>
              <span className="text-xs font-semibold text-white" dir="ltr">
                {formatNumber(props.depositCost)}
                {' '}
                Toman
              </span>
            </div>
            <div className="flex justify-between items-center pt-3 mt-0.5">
              <div className="flex items-center gap-1.5">
                <span className="w-0.5 h-5 rounded-sm bg-white" />
                <span className="text-sm font-bold text-white">Balance Due</span>
              </div>
              <span className="text-lg font-bold text-white" dir="ltr">
                {formatNumber(remaining)}
                {' '}
                Toman
              </span>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-gray-200 text-center text-[10px] text-gray-600">
            <div className="font-semibold text-gray-500 mb-0.5 tracking-wide">
              {props.companyAddress}
            </div>
            <div className="tracking-wider">
              Tel:
              {' '}
              {props.companyPhone}
            </div>
          </div>
        </div>
      </body>
    </html>
  )
}
