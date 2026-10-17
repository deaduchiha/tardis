import type { ReactNode } from 'react';
import { RiArrowDownSLine, RiRefreshLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatCustomerName } from '@/lib/customer-name';
import { cn, parseLocalDate, toLocalDateString } from '@/lib/utils';
import { apiClient } from '@/server/api/client';

type InvoiceTypeFilter = 'all' | 'sell' | 'service' | 'repair' | 'buy';
type ProductCategoryFilter = 'all' | 'secondHand' | 'new' | 'accessory' | 'other';

interface AnalyticsFiltersProps {
  toolbar?: ReactNode;
  statusFilter: 'all' | 'draft' | 'paid';
  onStatusFilterChange: (_value: 'all' | 'draft' | 'paid') => void;
  fromDate: string;
  toDate: string;
  typeFilter: InvoiceTypeFilter;
  customerFilter: number | 'all';
  bankFilter: number | 'all';
  productCategoryFilter: ProductCategoryFilter;
  onFromDateChange: (_value: string) => void;
  onToDateChange: (_value: string) => void;
  onTypeFilterChange: (_value: InvoiceTypeFilter) => void;
  onCustomerFilterChange: (_value: number | 'all') => void;
  onBankFilterChange: (_value: number | 'all') => void;
  onProductCategoryFilterChange: (_value: ProductCategoryFilter) => void;
  onResetFilters: () => void;
  customersOptions: {
    id: number;
    firstName: string;
    lastName: string;
    phone?: string | null;
  }[];
  banksOptions: { id: number; name: string }[];
}

export function AnalyticsFilters(props: AnalyticsFiltersProps) {
  const {
    toolbar,
    statusFilter,
    onStatusFilterChange,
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
  } = props;
  const activeCount = [
    typeFilter,
    customerFilter,
    bankFilter,
    productCategoryFilter,
    statusFilter,
  ].filter((value) => value !== 'all').length;
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customerPopoverOpen, setCustomerPopoverOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [debouncedCustomerSearch, setDebouncedCustomerSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedCustomerSearch(customerSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [customerSearch]);

  const { data: customerSearchData, isFetching: customerSearchLoading } = useQuery({
    ...apiClient.customers.getCustomers.queryOptions({
      input: {
        page: 1,
        pageSize: 20,
        sort: { field: 'id', direction: 'desc' },
        ...(debouncedCustomerSearch ? { search: debouncedCustomerSearch } : {}),
      },
    }),
    enabled: customerPopoverOpen,
  });

  const searchResults = customerSearchData?.data ?? customersOptions;

  const currentCustomerFromOptions = [...searchResults, ...customersOptions].find(
    (c) => customerFilter !== 'all' && c.id === customerFilter,
  );
  const selectedCustomer = useQuery({
    ...apiClient.customers.getCustomer.queryOptions({
      input: { id: customerFilter === 'all' ? 1 : customerFilter },
    }),
    enabled: customerFilter !== 'all' && !currentCustomerFromOptions,
  });
  const currentCustomer = currentCustomerFromOptions ?? selectedCustomer.data?.customer;
  const customerLabel =
    customerFilter === 'all'
      ? 'همه مشتریان'
      : currentCustomer
        ? `${formatCustomerName(currentCustomer)}${currentCustomer.phone ? ` - ${currentCustomer.phone}` : ''}`
        : `مشتری ${customerFilter}`;

  const formatFilterDate = (date: string) =>
    date ? parseLocalDate(date).toLocaleDateString('fa-IR') : null;

  const dateRangeLabel = (() => {
    const from = formatFilterDate(fromDate);
    const to = formatFilterDate(toDate);
    if (from && to) return `${from} — ${to}`;
    if (from) return `از ${from}`;
    if (to) return `تا ${to}`;
    return 'همه بازه‌ها';
  })();

  return (
    <Card size="sm" className={cn('bg-card py-4')}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>بازه گزارش</CardTitle>
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            {dateRangeLabel}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={advancedOpen || activeCount ? 'secondary' : 'ghost'}
            aria-expanded={advancedOpen}
            aria-controls="analytics-advanced-filters"
            onClick={() => setAdvancedOpen((value) => !value)}
          >
            <SlidersHorizontal className="size-3.5" />
            فیلترهای بیشتر
            {activeCount > 0 && (
              <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-primary">
                {activeCount.toLocaleString('fa-IR')}
              </span>
            )}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onResetFilters}>
            <RiRefreshLine className="size-3.5" />
            بازنشانی
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 text-xs">
            <span>از تاریخ</span>
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 w-36 justify-between text-right font-normal"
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
                    if (!date) return;
                    onFromDateChange(toLocalDateString(date));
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
                  className="h-8 w-36 justify-between text-right font-normal"
                >
                  <span className="truncate">
                    {toDate ? parseLocalDate(toDate).toLocaleDateString('fa-IR') : 'انتخاب تاریخ'}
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
                    if (!date) return;
                    onToDateChange(toLocalDateString(date));
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>
          {toolbar && (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{toolbar}</div>
          )}
        </div>
        {!advancedOpen && activeCount > 0 && (
          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
            {typeFilter !== 'all' && (
              <span className="rounded-md bg-muted px-2 py-1">
                نوع:
                {typeFilter === 'sell'
                  ? 'فروش'
                  : typeFilter === 'buy'
                    ? 'خرید'
                    : typeFilter === 'service'
                      ? 'خدمات'
                      : 'تعمیر'}
              </span>
            )}
            {customerFilter !== 'all' && (
              <span className="rounded-md bg-muted px-2 py-1">{customerLabel}</span>
            )}
            {bankFilter !== 'all' && (
              <span className="rounded-md bg-muted px-2 py-1">
                بانک:
                {banksOptions.find((bank) => bank.id === bankFilter)?.name ?? bankFilter}
              </span>
            )}
            {statusFilter !== 'all' && (
              <span className="rounded-md bg-muted px-2 py-1">
                {statusFilter === 'paid' ? 'پرداخت‌شده' : 'پیش‌نویس'}
              </span>
            )}
            {productCategoryFilter !== 'all' && (
              <span className="rounded-md bg-muted px-2 py-1">
                دسته محصولات و موجودی:
                {productCategoryFilter === 'new'
                  ? 'نو'
                  : productCategoryFilter === 'secondHand'
                    ? 'دست دوم'
                    : productCategoryFilter === 'accessory'
                      ? 'لوازم جانبی'
                      : 'متفرقه'}
              </span>
            )}
          </div>
        )}
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleContent id="analytics-advanced-filters" className="border-t pt-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1 text-xs">
                <span>نوع فاکتور</span>
                <Select
                  value={typeFilter}
                  onValueChange={(v) => onTypeFilterChange(v as InvoiceTypeFilter)}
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
                <Popover
                  open={customerPopoverOpen}
                  onOpenChange={(open) => {
                    setCustomerPopoverOpen(open);
                    if (open) setCustomerSearch('');
                  }}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 w-52 justify-between text-right font-normal"
                    >
                      <span className="truncate">{customerLabel}</span>
                      <RiArrowDownSLine className="size-4 text-muted-foreground" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="p-0" align="start">
                    <div className="border-b p-2">
                      <Input
                        type="search"
                        placeholder="جستجو با نام یا تلفن..."
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        className="h-8 text-right"
                        autoComplete="off"
                      />
                    </div>
                    <div className="max-h-64 overflow-auto p-1 text-xs">
                      <button
                        type="button"
                        className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right hover:bg-muted"
                        onClick={() => {
                          onCustomerFilterChange('all');
                          setCustomerPopoverOpen(false);
                        }}
                      >
                        همه مشتریان
                      </button>
                      {customerSearchLoading && searchResults.length === 0 && (
                        <p className="py-2 text-center text-[11px] text-muted-foreground">
                          در حال بارگذاری...
                        </p>
                      )}
                      {!customerSearchLoading &&
                        searchResults.length === 0 &&
                        debouncedCustomerSearch && (
                          <p className="py-2 text-center text-[11px] text-muted-foreground">
                            نتیجه‌ای یافت نشد
                          </p>
                        )}
                      {searchResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right hover:bg-muted"
                          onClick={() => {
                            onCustomerFilterChange(c.id);
                            setCustomerPopoverOpen(false);
                          }}
                        >
                          <span className="truncate">
                            {formatCustomerName(c)}
                            {c.phone ? ` - ${c.phone}` : ''}
                          </span>
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
              <div className="flex flex-col gap-1 text-xs">
                <span>بانک</span>
                <Select
                  value={bankFilter === 'all' ? 'all' : String(bankFilter)}
                  onValueChange={(v) => {
                    if (v === 'all') onBankFilterChange('all');
                    else onBankFilterChange(Number(v));
                  }}
                >
                  <SelectTrigger className="w-40 text-right h-8">
                    <SelectValue placeholder="همه بانک‌ها" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">همه</SelectItem>
                    {banksOptions.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1 text-xs">
                <span>دسته محصول (فقط محصولات و موجودی)</span>
                <Select
                  value={productCategoryFilter}
                  onValueChange={(v) => onProductCategoryFilterChange(v as ProductCategoryFilter)}
                >
                  <SelectTrigger className="w-40 text-right h-8">
                    <SelectValue placeholder="همه دسته‌ها" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">همه</SelectItem>
                    <SelectItem value="secondHand">دست دوم</SelectItem>
                    <SelectItem value="new">نو</SelectItem>
                    <SelectItem value="accessory">لوازم جانبی</SelectItem>
                    <SelectItem value="other">متفرقه</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1 text-xs">
                <span>وضعیت فاکتور</span>
                <Select
                  value={statusFilter}
                  onValueChange={(value) => onStatusFilterChange(value as 'all' | 'draft' | 'paid')}
                >
                  <SelectTrigger className="h-8 w-44" aria-label="وضعیت فاکتور">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">همه به‌جز لغوشده</SelectItem>
                    <SelectItem value="paid">پرداخت‌شده</SelectItem>
                    <SelectItem value="draft">پیش‌نویس</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}
