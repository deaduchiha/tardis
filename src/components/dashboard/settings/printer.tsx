import { RiPrinterLine, RiRefreshLine } from '@remixicon/react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useBranding } from '@/hooks/use-branding'
import { usePrinters } from '@/hooks/use-printers'
import {
  clearReceiptCopyDefaults,
  getReceiptCopyDefaults,
  saveReceiptCopyDefaults,
  type ReceiptCopy,
} from '@/lib/receipt-copy'
import {
  getDefaultPrinterName,
  setDefaultPrinterName,
} from '@/lib/printer-settings'
import { buildSampleReceiptProps } from '@/lib/sample-receipt'
import { InvoiceReceiptBody } from '@/server/api/handlers/invoice-templates/invoice-print'

const SYSTEM_DEFAULT_VALUE = '__system__'
const RECEIPT_WIDTH_PX = 576
const PREVIEW_SCALE = 0.48

function PrinterSettings() {
  const { displayName } = useBranding()
  const { printers, isLoading, isError, refetch } = usePrinters()
  const [selected, setSelected] = useState<string>(
    () => getDefaultPrinterName() ?? SYSTEM_DEFAULT_VALUE,
  )
  const [copy, setCopy] = useState<ReceiptCopy>(() => getReceiptCopyDefaults(displayName))

  useEffect(() => {
    setCopy(getReceiptCopyDefaults(displayName))
  }, [displayName])

  const previewProps = useMemo(() => buildSampleReceiptProps(copy), [copy])

  const handleSavePrinter = () => {
    const name = selected === SYSTEM_DEFAULT_VALUE ? null : selected
    setDefaultPrinterName(name)
    toast.success(
      name
        ? `چاپگر پیش‌فرض روی «${name}» تنظیم شد`
        : 'چاپگر پیش‌فرض به حالت سیستم بازگردانده شد',
    )
  }

  const handleSaveCopy = () => {
    saveReceiptCopyDefaults(copy, { persistStoreName: true })
    toast.success('متن رسید ذخیره شد')
  }

  const handleResetCopy = () => {
    clearReceiptCopyDefaults()
    setCopy(getReceiptCopyDefaults(displayName))
    toast.success('متن رسید به پیش‌فرض برگشت')
  }

  const patch = <K extends keyof ReceiptCopy>(key: K, value: ReceiptCopy[K]) => {
    setCopy(prev => ({ ...prev, [key]: value }))
  }

  return (
    <>
      <Card className="mt-6 w-full text-right">
        <CardHeader>
          <CardTitle>چاپگر پیش‌فرض</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            چاپگر GAINSCHA (80mm) را انتخاب کنید. نام سیستمی چاپگر ذخیره می‌شود — پس از انتخاب حتماً «ذخیره» را بزنید.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-3">
            <div className="flex-1 space-y-1.5">
              <label className="text-xs font-medium" htmlFor="default-printer">
                چاپگر
              </label>
              <Select
                value={selected}
                onValueChange={setSelected}
                disabled={isLoading}
              >
                <SelectTrigger id="default-printer" className="w-full text-right">
                  <SelectValue
                    placeholder={isLoading ? 'در حال بارگذاری…' : 'انتخاب چاپگر'}
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={SYSTEM_DEFAULT_VALUE}>
                      پیش‌فرض سیستم
                    </SelectItem>
                    {selected !== SYSTEM_DEFAULT_VALUE
                      && !printers.some(p => p.name === selected) && (
                        <SelectItem value={selected}>
                          {selected}
                          {' '}
                          (ذخیره‌شده)
                        </SelectItem>
                      )}
                    {printers.map(printer => (
                      <SelectItem key={printer.name} value={printer.name}>
                        {printer.displayName || printer.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {isError && (
                <p className="text-[11px] text-destructive">
                  دریافت لیست چاپگرها ناموفق بود. دوباره تلاش کنید.
                </p>
              )}
              {!isLoading && !isError && printers.length === 0 && (
                <p className="text-[11px] text-muted-foreground">
                  چاپگری یافت نشد. اتصال چاپگر را بررسی کنید.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isLoading}
              >
                <RiRefreshLine className="size-4" />
                <span className="mr-1">بروزرسانی</span>
              </Button>
              <Button type="button" size="sm" onClick={handleSavePrinter}>
                <RiPrinterLine className="size-4" />
                <span className="mr-1">ذخیره</span>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6 w-full overflow-hidden text-right">
        <CardHeader>
          <CardTitle>متن و پیش‌نمایش رسید</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            عنوان‌ها و توضیحات را ویرایش کنید؛ پیش‌نمایش با فونت آراد و دادهٔ نمونه بلافاصله به‌روز می‌شود. این متن‌ها هنگام چاپ فاکتور واقعی استفاده می‌شوند.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(280px,360px)_1fr]">
            <div className="space-y-3 border-b p-4 text-xs lg:border-b-0 lg:border-e">
              <div className="space-y-1.5">
                <label className="font-medium" htmlFor="default-store-name">نام فروشگاه روی رسید</label>
                <Input
                  id="default-store-name"
                  className="text-right"
                  value={copy.storeName}
                  onChange={e => patch('storeName', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-medium" htmlFor="default-subtitle">زیرعنوان هدر</label>
                <Input
                  id="default-subtitle"
                  className="text-right"
                  value={copy.headerSubtitle}
                  onChange={e => patch('headerSubtitle', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-medium" htmlFor="default-items-label">عنوان بخش اقلام</label>
                <Input
                  id="default-items-label"
                  className="text-right"
                  value={copy.itemsLabel}
                  onChange={e => patch('itemsLabel', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-medium" htmlFor="default-footer-note">متن پایین رسید</label>
                <Textarea
                  id="default-footer-note"
                  className="min-h-16 text-right"
                  value={copy.footerNote}
                  onChange={e => patch('footerNote', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-medium" htmlFor="default-footer-thanks">جمله تشکر</label>
                <Input
                  id="default-footer-thanks"
                  className="text-right"
                  value={copy.footerThanks}
                  onChange={e => patch('footerThanks', e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  نمایش:
                  {' '}
                  «
                  {copy.storeName || '…'}
                  {' '}
                  —
                  {' '}
                  {copy.footerThanks || '…'}
                  »
                </p>
              </div>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/60 px-3 py-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-3.5 accent-primary"
                  checked={copy.showDescription}
                  onChange={e => patch('showDescription', e.target.checked)}
                />
                <span>نمایش توضیحات فاکتور روی رسید</span>
              </label>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" size="sm" onClick={handleResetCopy}>
                  بازگردانی پیش‌فرض
                </Button>
                <Button type="button" size="sm" onClick={handleSaveCopy}>
                  ذخیره متن رسید
                </Button>
              </div>
            </div>

            <div className="min-h-[420px] overflow-auto bg-neutral-200/80 p-4 dark:bg-neutral-900/50">
              <p className="mb-3 text-center text-[11px] text-muted-foreground">
                پیش‌نمایش زنده · فونت آراد · دادهٔ نمونه
              </p>
              <div className="mx-auto flex justify-center pb-4">
                <div
                  className="rounded-sm bg-white text-neutral-900 shadow-lg ring-1 ring-black/10"
                  dir="rtl"
                  lang="fa"
                  style={{
                    width: RECEIPT_WIDTH_PX,
                    zoom: PREVIEW_SCALE,
                    padding: '16px 16px 24px',
                    fontFamily: 'Arad, Tahoma, sans-serif',
                  }}
                >
                  <InvoiceReceiptBody {...previewProps} />
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </>
  )
}

export default PrinterSettings
