import { RiArrowDownSLine } from '@remixicon/react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { parseLocalDate, toLocalDateString } from '@/lib/utils'

type InvoiceTypeFilter = 'all' | 'sell' | 'service' | 'repair' | 'buy'
type ProductCategoryFilter = 'all' | 'secondHand' | 'new' | 'accessory'

interface AnalyticsFiltersProps {
  fromDate: string
  toDate: string
  typeFilter: InvoiceTypeFilter
  customerFilter: number | 'all'
  bankFilter: number | 'all'
  productCategoryFilter: ProductCategoryFilter
  onFromDateChange: (value: string) => void
  onToDateChange: (value: string) => void
  onTypeFilterChange: (value: InvoiceTypeFilter) => void
  onCustomerFilterChange: (value: number | 'all') => void
  onBankFilterChange: (value: number | 'all') => void
  onProductCategoryFilterChange: (value: ProductCategoryFilter) => void
  onResetFilters: () => void
  customersOptions: { id: number, name: string, phone?: string | null }[]
  banksOptions: { id: number, name: string }[]
}

export function AnalyticsFilters(props: AnalyticsFiltersProps) {
  const {
    fromDate,
    toDate,
    typeFilter,
    customerFilter,
    bankFilter,
    productCategoryFilter,
    onFromDateChange,
    onToDateChange,
    onTypeFilterChange,
    onCustomerFilterChange,
    onBankFilterChange,
    onProductCategoryFilterChange,
    onResetFilters,
    customersOptions,
    banksOptions,
  } = props

  return (
    <Card
      size="sm"
      className="shadow-sm bg-linear-to-b from-background to-muted/40"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>فیلترها</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1 text-xs">
          <span>از تاریخ</span>
          <Popover modal={false}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-8 w-40 justify-between text-right font-normal"
              >
                <span className="truncate">
                  {fromDate
                    ? parseLocalDate(fromDate).toLocaleDateString('fa-IR')
                    : 'انتخاب تاریخ'}
                </span>
                <RiArrowDownSLine className="size-4 text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto overflow-hidden p-0">
              <Calendar
                mode="single"
                captionLayout="dropdown"
                selected={fromDate ? parseLocalDate(fromDate) : undefined}
                onSelect={(date) => {
                  if (!date)
                    return
                  onFromDateChange(toLocalDateString(date))
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span>تا تاریخ</span>
          <Popover modal={false}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-8 w-40 justify-between text-right font-normal"
              >
                <span className="truncate">
                  {toDate
                    ? parseLocalDate(toDate).toLocaleDateString('fa-IR')
                    : 'انتخاب تاریخ'}
                </span>
                <RiArrowDownSLine className="size-4 text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto overflow-hidden p-0">
              <Calendar
                mode="single"
                captionLayout="dropdown"
                selected={toDate ? parseLocalDate(toDate) : undefined}
                onSelect={(date) => {
                  if (!date)
                    return
                  onToDateChange(toLocalDateString(date))
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span>نوع فاکتور</span>
          <Select
            value={typeFilter}
            onValueChange={v => onTypeFilterChange(v as InvoiceTypeFilter)}
          >
            <SelectTrigger className="w-40 text-right h-8">
              <SelectValue placeholder="همه انواع" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              <SelectItem value="sell">فروش</SelectItem>
              <SelectItem value="service">سرویس</SelectItem>
              <SelectItem value="repair">تعمیر</SelectItem>
              <SelectItem value="buy">خرید</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span>مشتری</span>
          <Select
            value={customerFilter === 'all' ? 'all' : String(customerFilter)}
            onValueChange={(v) => {
              if (v === 'all')
                onCustomerFilterChange('all')
              else
                onCustomerFilterChange(Number(v))
            }}
          >
            <SelectTrigger className="w-48 text-right h-8">
              <SelectValue placeholder="همه مشتریان" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              {customersOptions.map(c => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name}
                  {c.phone ? ` - ${c.phone}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span>بانک</span>
          <Select
            value={bankFilter === 'all' ? 'all' : String(bankFilter)}
            onValueChange={(v) => {
              if (v === 'all')
                onBankFilterChange('all')
              else
                onBankFilterChange(Number(v))
            }}
          >
            <SelectTrigger className="w-40 text-right h-8">
              <SelectValue placeholder="همه بانک‌ها" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              {banksOptions.map(b => (
                <SelectItem key={b.id} value={String(b.id)}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1 text-xs">
          <span>دسته‌بندی محصول</span>
          <Select
            value={productCategoryFilter}
            onValueChange={v => onProductCategoryFilterChange(v as ProductCategoryFilter)}
          >
            <SelectTrigger className="w-40 text-right h-8">
              <SelectValue placeholder="همه دسته‌ها" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              <SelectItem value="secondHand">دست دوم</SelectItem>
              <SelectItem value="new">نو</SelectItem>
              <SelectItem value="accessory">لوازم جانبی</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="ms-auto flex items-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onResetFilters}
          >
            ریست فیلترها
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

