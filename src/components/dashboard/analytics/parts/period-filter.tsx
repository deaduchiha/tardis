import { useId, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getDatePreset, getJalaliMonth, getMonthRange } from '@/lib/analytics-periods';
import { parseLocalDate, toLocalDateString } from '@/lib/utils';

const months = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];
const presets = [
  { key: 'today', label: 'امروز' },
  { key: '7d', label: '۷ روز اخیر' },
  { key: '30d', label: '۳۰ روز اخیر' },
  { key: 'month', label: 'این ماه تا امروز' },
  { key: 'lastMonth', label: 'ماه گذشته' },
  { key: 'all', label: 'همه زمان‌ها' },
] as const;

type Range = { from: string; to: string };

const formatDate = (day: string) => parseLocalDate(day).toLocaleDateString('fa-IR');

function MonthSelection({ from, onChange }: { from: string; onChange: (range: Range) => void }) {
  const id = useId();
  const { year, month } = getJalaliMonth(from || undefined);
  const currentYear = getJalaliMonth().year;
  const years = Array.from(
    new Set([year, ...Array.from({ length: 111 }, (_, i) => currentYear + 10 - i)]),
  ).toSorted((a, b) => b - a);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-month`} className="text-xs font-medium">
          ماه شمسی
        </label>
        <Select
          value={String(month)}
          onValueChange={(value) => {
            if (value !== null) onChange(getMonthRange(year, Number(value)));
          }}
        >
          <SelectTrigger id={`${id}-month`} size="sm" className="h-8 w-32" aria-label="ماه شمسی">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start" alignItemWithTrigger={false}>
            {months.map((name, index) => (
              <SelectItem key={name} value={String(index)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-year`} className="text-xs font-medium">
          سال شمسی
        </label>
        <Select
          value={String(year)}
          onValueChange={(value) => {
            if (value !== null) onChange(getMonthRange(Number(value), month));
          }}
        >
          <SelectTrigger id={`${id}-year`} size="sm" className="h-8 w-24" aria-label="سال شمسی">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start" alignItemWithTrigger={false}>
            {years.map((value) => (
              <SelectItem key={value} value={String(value)}>
                {value.toLocaleString('fa-IR', { useGrouping: false })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8"
        onClick={() => onChange(getMonthRange(year, month))}
      >
        <CalendarDays aria-hidden="true" className="size-4" />
        ماه کامل
      </Button>
    </div>
  );
}

export function AnalyticsPeriodFilter({
  from,
  to,
  onChange,
}: Range & { onChange: (range: Range) => void }) {
  const id = useId();
  const [openDate, setOpenDate] = useState<'from' | 'to' | null>(null);
  const invalid = !!from && !!to && from > to;
  const summary =
    from && to
      ? `${formatDate(from)} تا ${formatDate(to)}`
      : from
        ? `از ${formatDate(from)}`
        : to
          ? `تا ${formatDate(to)}`
          : 'همه زمان‌ها';

  return (
    <fieldset className="min-w-0 space-y-3" aria-describedby={`${id}-help`}>
      <legend className="sr-only">بازه زمانی گزارش</legend>
      <div role="group" aria-label="بازه‌های زمانی پرکاربرد" className="flex flex-wrap gap-1">
        {presets.map(({ key, label }) => {
          const range = getDatePreset(key);
          const active = range.from === from && range.to === to;
          return (
            <Button
              key={key}
              type="button"
              variant={active ? 'secondary' : 'ghost'}
              aria-pressed={active}
              size="sm"
              className="h-7 px-2"
              onClick={() => onChange(range)}
            >
              {label}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <MonthSelection from={from} onChange={onChange} />
        <div className="flex flex-wrap items-end gap-2">
          {(['from', 'to'] as const).map((edge) => {
            const value = edge === 'from' ? from : to;
            const label = edge === 'from' ? 'از تاریخ' : 'تا تاریخ';
            return (
              <div key={edge} className="flex flex-col gap-1.5">
                <span id={`${id}-${edge}-label`} className="text-xs font-medium">
                  {label}
                </span>
                <Popover
                  open={openDate === edge}
                  onOpenChange={(open) => setOpenDate(open ? edge : null)}
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      aria-labelledby={`${id}-${edge}-label ${id}-${edge}-value`}
                      aria-invalid={invalid || undefined}
                      aria-describedby={invalid ? `${id}-error` : undefined}
                      size="sm"
                      className="h-8 w-32 justify-between font-normal"
                    >
                      <span id={`${id}-${edge}-value`}>
                        {value ? formatDate(value) : 'انتخاب تاریخ'}
                      </span>
                      <ChevronDown aria-hidden="true" className="size-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-auto max-w-[calc(100vw-2rem)] overflow-hidden p-0"
                    aria-label={label}
                  >
                    <Calendar
                      mode="single"
                      captionLayout="dropdown"
                      autoFocus
                      defaultMonth={parseLocalDate(
                        value || from || to || getDatePreset('today').from,
                      )}
                      selected={value ? parseLocalDate(value) : undefined}
                      onSelect={(date) => {
                        if (!date) return;
                        onChange({ from, to, [edge]: toLocalDateString(date) });
                        setOpenDate(null);
                      }}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            );
          })}
        </div>
      </div>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p id={`${id}-help`}>
          انتخاب ماه یا سال، گزارش ماه کامل را نمایش می‌دهد؛ تاریخ‌ها بر اساس تهران هستند.
        </p>
        <p role="status" aria-live="polite" aria-atomic="true">
          بازه انتخابی: {summary}
        </p>
        {invalid && (
          <p id={`${id}-error`} role="alert" className="text-destructive">
            تاریخ شروع باید قبل از تاریخ پایان یا برابر با آن باشد.
          </p>
        )}
      </div>
    </fieldset>
  );
}
