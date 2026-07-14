import { RiPrinterLine, RiRefreshLine } from '@remixicon/react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { usePrinters } from '@/hooks/use-printers'
import {
  getDefaultPrinterName,
  setDefaultPrinterName,
} from '@/lib/printer-settings'

const SYSTEM_DEFAULT_VALUE = '__system__'

function PrinterSettings() {
  const { printers, isLoading, isError, refetch } = usePrinters()
  const [selected, setSelected] = useState<string>(
    () => getDefaultPrinterName() ?? SYSTEM_DEFAULT_VALUE,
  )

  const handleSave = () => {
    const name = selected === SYSTEM_DEFAULT_VALUE ? null : selected
    setDefaultPrinterName(name)
    toast.success(
      name
        ? `چاپگر پیش‌فرض روی «${name}» تنظیم شد`
        : 'چاپگر پیش‌فرض به حالت سیستم بازگردانده شد',
    )
  }

  return (
    <Card className="w-full text-right mt-6">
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

          <div className="flex gap-2 justify-end">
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
            <Button type="button" size="sm" onClick={handleSave}>
              <RiPrinterLine className="size-4" />
              <span className="mr-1">ذخیره</span>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default PrinterSettings
