import type { ReceiptCopy } from '@/lib/receipt-copy'
import { RiFileCopyLine, RiPrinterLine, RiRefreshLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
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
import { usePermission } from '@/hooks/use-permission'
import { usePrinters } from '@/hooks/use-printers'
import {
  getDefaultPrinterName,
  setDefaultPrinterName,
} from '@/lib/printer-settings'
import {
  clearReceiptCopyDefaults,
  getReceiptCopyDefaults,
  saveReceiptCopyDefaults,
} from '@/lib/receipt-copy'
import { buildSampleReceiptProps } from '@/lib/sample-receipt'
import { localApi, localApiClient } from '@/server/api/client'
import { InvoiceReceiptBody } from '@/server/api/handlers/invoice-templates/invoice-print'

const SYSTEM_DEFAULT_VALUE = '__system__'
const RECEIPT_WIDTH_PX = 576
const PREVIEW_SCALE = 0.48

function PrintDiagnosticsPanel({
  selectedPrinter,
  storeName,
}: {
  selectedPrinter: string
  storeName: string
}) {
  const savedName = selectedPrinter === SYSTEM_DEFAULT_VALUE ? null : selectedPrinter

  const diagnosticsQuery = useQuery({
    ...localApiClient.printers.getDiagnostics.queryOptions({
      input: { savedPrinterName: savedName },
    }),
    staleTime: 15_000,
  })

  const logsQuery = useQuery({
    ...localApiClient.printers.getLocalLogs.queryOptions({
      input: { maxLines: 200 },
    }),
    staleTime: 5_000,
  })

  const testPrintMutation = useMutation({
    mutationFn: async () => {
      const printerName = savedName
        ?? diagnosticsQuery.data?.resolvedPrinterName
        ?? diagnosticsQuery.data?.printers[0]?.name
      if (!printerName) {
        throw new Error('چاپگری برای تست انتخاب نشده است. ابتدا چاپگر را انتخاب و ذخیره کنید.')
      }
      return localApi.printers.testPrint({
        printerName,
        storeName,
      })
    },
    onSuccess: () => {
      toast.success('چاپ آزمایشی ارسال شد')
      void logsQuery.refetch()
    },
    onError: (err: Error) => {
      toast.error(err.message || 'چاپ آزمایشی ناموفق بود')
      void logsQuery.refetch()
    },
  })

  const diag = diagnosticsQuery.data
  const logs = logsQuery.data

  const copyLogPath = async () => {
    if (!logs?.path)
      return
    try {
      await navigator.clipboard.writeText(logs.path)
      toast.success('مسیر لاگ کپی شد')
    }
    catch {
      toast.error('کپی مسیر ناموفق بود')
    }
  }

  const refreshAll = () => {
    void diagnosticsQuery.refetch()
    void logsQuery.refetch()
  }

  return (
    <div className="space-y-4 border-t border-border/60 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">عیب‌یابی چاپ (sudo)</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            وضعیت چاپگر محلی، بک‌اند حرارتی و آخرین خطوط
            {' '}
            <span className="font-mono text-[10px]">app.log</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refreshAll}
            disabled={diagnosticsQuery.isFetching || logsQuery.isFetching}
          >
            <RiRefreshLine className="size-4" />
            <span className="mr-1">بروزرسانی</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => testPrintMutation.mutate()}
            disabled={testPrintMutation.isPending}
          >
            <RiPrinterLine className="size-4" />
            <span className="mr-1">
              {testPrintMutation.isPending ? 'در حال چاپ…' : 'چاپ آزمایشی'}
            </span>
          </Button>
        </div>
      </div>

      {diagnosticsQuery.isLoading
        ? <p className="text-xs text-muted-foreground">در حال بارگذاری وضعیت…</p>
        : diagnosticsQuery.isError
          ? (
              <p className="text-xs text-destructive">
                دریافت وضعیت ناموفق بود.
              </p>
            )
          : diag
            ? (
                <div className="grid gap-2 rounded-lg border border-border/60 bg-muted/20 p-3 text-xs sm:grid-cols-2">
                  <p>
                    <span className="text-muted-foreground">سیستم‌عامل: </span>
                    <span className="font-mono tabular-nums">{diag.platform}</span>
                    {' '}
                    (
                    {diag.arch}
                    )
                  </p>
                  <p>
                    <span className="text-muted-foreground">بک‌اند چاپ: </span>
                    <span className="font-mono">{diag.thermalBackend}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Electron: </span>
                    <span className="font-mono">{diag.electronVersion ?? '—'}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">نسخه اپ: </span>
                    <span className="font-mono">{diag.appVersion}</span>
                  </p>
                  <p className="sm:col-span-2">
                    <span className="text-muted-foreground">چاپگر ذخیره‌شده: </span>
                    {diag.savedPrinterName ?? '— (پیش‌فرض سیستم)'}
                  </p>
                  <p className="sm:col-span-2">
                    <span className="text-muted-foreground">تطبیق نام: </span>
                    {diag.savedPrinterName
                      ? diag.printerResolved
                        ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              یافت شد →
                              {' '}
                              {diag.resolvedPrinterName}
                            </span>
                          )
                        : (
                            <span className="text-destructive">
                              در لیست چاپگرهای سیستم پیدا نشد
                            </span>
                          )
                      : (
                          <span className="text-amber-700 dark:text-amber-400">
                            برای چاپ حرارتی یک چاپگر با نام انتخاب کنید
                          </span>
                        )}
                  </p>
                  <p className="sm:col-span-2">
                    <span className="text-muted-foreground">چاپگرهای سیستم: </span>
                    {diag.printers.length === 0
                      ? 'هیچ'
                      : diag.printers.map(p => p.displayName || p.name).join(' · ')}
                  </p>
                </div>
              )
            : null}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium">آخرین لاگ‌ها</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            onClick={copyLogPath}
            disabled={!logs?.path}
          >
            <RiFileCopyLine className="size-3.5" />
            <span className="mr-1">کپی مسیر فایل</span>
          </Button>
        </div>
        {logs?.path && (
          <p className="break-all font-mono text-[10px] text-muted-foreground" dir="ltr">
            {logs.path}
          </p>
        )}
        <pre
          className="max-h-56 overflow-auto rounded-lg border border-border/60 bg-neutral-950 p-3 text-left font-mono text-[10px] leading-relaxed text-neutral-100"
          dir="ltr"
        >
          {logsQuery.isLoading
            ? 'Loading…'
            : logs?.content?.trim()
              ? logs.content
              : '(log file empty or missing)'}
        </pre>
      </div>
    </div>
  )
}

function PrinterSettings() {
  const canDiagnostics = usePermission('page:diagnostics')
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
    <Card className="w-full overflow-hidden text-right">
      <CardHeader>
        <CardTitle>چاپگر و رسید</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">
          چاپگر پیش‌فرض و متن رسید را تنظیم کنید. برای چاپ حرارتی، چاپگر را با نام انتخاب کنید
          (نه «پیش‌فرض سیستم»). پیش‌نمایش با فونت آراد و دادهٔ نمونه به‌روز می‌شود.
        </p>
      </CardHeader>
      <CardContent className="space-y-6 p-0 pb-0">
        <div className="space-y-3 px-4 sm:px-6">
          <p className="text-sm font-medium">چاپگر پیش‌فرض</p>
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
        </div>

        <div className="border-t border-border/60">
          <div className="px-4 pt-4 sm:px-6">
            <p className="text-sm font-medium">متن رسید</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              این متن‌ها هنگام چاپ فاکتور واقعی استفاده می‌شوند.
            </p>
          </div>
          <div className="mt-3 grid grid-cols-1 lg:grid-cols-[minmax(260px,340px)_1fr]">
            <div className="space-y-3 border-b p-4 text-xs sm:px-6 lg:border-b-0 lg:border-e">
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

            <div className="max-h-[min(560px,70vh)] overflow-auto bg-neutral-200/80 p-4 dark:bg-neutral-900/50">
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
        </div>

        {canDiagnostics && (
          <PrintDiagnosticsPanel
            selectedPrinter={selected}
            storeName={copy.storeName}
          />
        )}
      </CardContent>
    </Card>
  )
}

export default PrinterSettings
