import type { ReceiptCopy } from '@/lib/receipt-copy'
import type { InvoicePrintProps } from '@/server/api/handlers/invoice-templates/invoice-print'

/** Fixed sample invoice used only for receipt layout preview in settings. */
export const SAMPLE_RECEIPT_INVOICE: Omit<
  InvoicePrintProps,
  | 'storeName'
  | 'headerSubtitle'
  | 'itemsLabel'
  | 'footerNote'
  | 'footerThanks'
  | 'showDescription'
> = {
  id: 1402,
  typeLabel: 'فروش',
  createdDate: '۱۴۰۴/۰۴/۱۵',
  customerName: 'علیرضا نیکزاد',
  customerPhone: '۰۹۹۰۴۱۰۰۴۱۶',
  description: 'این یک توضیح نمونه است تا پیش‌نمایش رسید با دادهٔ آزمایشی نمایش داده شود.',
  items: [
    {
      title: 'محصول نمونه A',
      description: 'سریال sn-1001',
      qty: 1,
      price: 2_500_000,
      total: 2_500_000,
    },
    {
      title: 'خدمات نصب',
      description: null,
      qty: 2,
      price: 350_000,
      total: 700_000,
    },
    {
      title: 'گارانتی تمدید',
      description: '۱۲ ماه',
      qty: 1,
      price: 450_000,
      total: 450_000,
    },
  ],
  itemsTotal: 3_650_000,
  discount: 150_000,
  totalPrice: 3_500_000,
  paidAmount: 2_000_000,
  remaining: 1_500_000,
  costAmount: null,
}

export function buildSampleReceiptProps(copy: ReceiptCopy): InvoicePrintProps {
  return {
    ...SAMPLE_RECEIPT_INVOICE,
    storeName: copy.storeName,
    headerSubtitle: copy.headerSubtitle,
    itemsLabel: copy.itemsLabel,
    footerNote: copy.footerNote,
    footerThanks: copy.footerThanks,
    showDescription: copy.showDescription,
  }
}
