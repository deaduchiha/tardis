import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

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
}

function formatMoney(n: number) {
  return new Intl.NumberFormat('fa-IR').format(n)
}

function formatQty(n: number) {
  return new Intl.NumberFormat('fa-IR').format(n)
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
            table { border-collapse: collapse; width: 100%; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          `}
        </style>
      </head>
      <body className="bg-white m-0 p-0 flex flex-col text-[10px] leading-[1.45] text-black">
        <div className="h-0.5 bg-black shrink-0" />

        <div className="flex flex-col gap-3 px-3 py-4">
          <div className="flex justify-between items-start relative">
            <div>
              <div className="absolute top-0 right-0 w-10 h-10 border-r-2 border-t-2 border-black rounded-tr" />
              <div className="relative pr-2.5">
                <h1 className="m-0 text-lg pt-1 font-bold tracking-tight text-black leading-tight">
                  فروشگاه تاردیس
                </h1>
                <div className="inline-flex items-center mt-1 gap-1">
                  <span className="text-[8px] font-semibold py-1 px-2 bg-black text-white rounded">
                    فاکتور
                    {' '}
                    {props.typeLabel}
                  </span>
                  <span className="w-1 h-1 rounded-full border border-gray-200" />
                </div>
              </div>
            </div>
            <div className="text-left py-2 px-3 rounded-sm border border-gray-200 flex items-center gap-6">
              <div className="flex gap-1 flex-col">
                <div className="text-[8px] font-semibold text-gray-600">شماره</div>
                <div className="text-[10px] font-bold text-black" dir="ltr">
                  #
                  {props.id}
                </div>
              </div>
              <div className="flex gap-1 flex-col">
                <div className="text-[8px] font-semibold text-gray-600">تاریخ</div>
                <div className="text-[10px] font-bold text-black">
                  {props.createdDate}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 py-2 px-3 rounded-sm border border-gray-200">
            <div>
              <div className="text-[8px] font-semibold text-gray-600 mb-0.5">مشتری</div>
              <div className="text-[10px] font-semibold text-black">{props.customerName}</div>
            </div>
            <div>
              <div className="text-[8px] font-semibold text-gray-600 mb-0.5">تماس</div>
              <div className="text-[10px] font-semibold text-black" dir="ltr">
                {props.customerPhone}
              </div>
            </div>
          </div>

          {props.description
            ? (
                <div className="text-[9px] text-gray-600 px-1">
                  <span className="font-semibold text-gray-500">توضیحات: </span>
                  {props.description}
                </div>
              )
            : null}

          {props.items.length > 0
            ? (
                <div className="rounded-sm border border-gray-200">
                  <table>
                    <thead>
                      <tr>
                        <th className="w-[46%] py-1.5 px-2 text-right text-[8px] font-semibold text-white bg-black border-b border-black">
                          شرح
                        </th>
                        <th className="py-1.5 px-2 text-center text-[8px] font-semibold text-white bg-black border-b border-black">
                          تعداد
                        </th>
                        <th className="py-1.5 px-2 text-left text-[8px] font-semibold text-white bg-black border-b border-black">
                          فی
                        </th>
                        <th className="py-1.5 px-2 text-left text-[8px] font-semibold text-white bg-black border-b border-black">
                          مبلغ
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {props.items.map((item, idx) => (
                        <tr
                          key={`${item.title}-${item.description ?? ''}-${item.price}-${item.qty}-${item.total}`}
                          className={cn(
                            idx % 2 === 0 ? 'bg-white' : 'bg-gray-100',
                            idx < props.items.length - 1 && 'border-b border-gray-200',
                          )}
                        >
                          <td className="w-[46%] py-1.5 px-2 text-[10px] text-black border-none">
                            <span className="font-semibold text-black">{item.title}</span>
                            {item.description
                              ? (
                                  <div className="text-[8px] text-gray-600 mt-0.5">
                                    {item.description}
                                  </div>
                                )
                              : null}
                          </td>
                          <td className="py-1.5 px-2 text-[9px] text-center font-semibold text-black border-none">
                            {formatQty(item.qty)}
                          </td>
                          <td className="py-1.5 px-2 text-[9px] text-left font-semibold text-black border-none" dir="ltr">
                            {formatMoney(item.price)}
                          </td>
                          <td className="py-1.5 px-2 text-[9px] text-left font-semibold text-black border-none" dir="ltr">
                            {formatMoney(item.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            : null}

          <div className="py-2.5 px-3 bg-black rounded-sm border border-black">
            <div className="flex justify-between items-center pb-1.5 mb-1.5 border-b border-white/20">
              <span className="text-[9px] text-white/80 font-medium">جمع اقلام</span>
              <span className="text-[9px] font-semibold text-white" dir="ltr">
                {formatMoney(props.itemsTotal)}
                {' '}
                تومان
              </span>
            </div>
            {props.discount > 0
              ? (
                  <div className="flex justify-between items-center pb-1.5 mb-1.5 border-b border-white/20">
                    <span className="text-[9px] text-white/80 font-medium">تخفیف</span>
                    <span className="text-[9px] font-semibold text-white" dir="ltr">
                      {formatMoney(props.discount)}
                      {' '}
                      تومان
                    </span>
                  </div>
                )
              : null}
            {props.costAmount != null && props.costAmount > 0
              ? (
                  <div className="flex justify-between items-center pb-1.5 mb-1.5 border-b border-white/20">
                    <span className="text-[9px] text-white/80 font-medium">هزینه</span>
                    <span className="text-[9px] font-semibold text-white" dir="ltr">
                      {formatMoney(props.costAmount)}
                      {' '}
                      تومان
                    </span>
                  </div>
                )
              : null}
            <div className="flex justify-between items-center pb-1.5 mb-1.5 border-b border-white/20">
              <div className="flex items-center gap-1.5">
                <span className="w-0.5 h-4 rounded-sm bg-white" />
                <span className="text-[10px] font-bold text-white">مبلغ نهایی</span>
              </div>
              <span className="text-[10px] font-bold text-white" dir="ltr">
                {formatMoney(props.totalPrice)}
                {' '}
                تومان
              </span>
            </div>
            <div className="flex justify-between items-center pb-1.5 mb-1.5 border-b border-white/20">
              <span className="text-[9px] text-white/80 font-medium">پرداخت‌شده</span>
              <span className="text-[9px] font-semibold text-white" dir="ltr">
                {formatMoney(props.paidAmount)}
                {' '}
                تومان
              </span>
            </div>
            {props.remaining > 0
              ? (
                  <div className="flex justify-between items-center mt-0.5">
                    <span className="text-[9px] text-white/80 font-medium">باقیمانده</span>
                    <span className="text-[9px] font-semibold text-white" dir="ltr">
                      {formatMoney(props.remaining)}
                      {' '}
                      تومان
                    </span>
                  </div>
                )
              : null}
          </div>
        </div>
      </body>
    </html>
  )
}
