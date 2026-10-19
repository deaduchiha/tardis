import { RiArrowLeftSLine, RiArrowRightSLine, RiArrowDownSLine } from '@remixicon/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  JALALI_MONTH_NAMES,
  jalaliMonthLabel,
  jalaliYearMonth,
  setJalaliYearMonth,
  startOfJalaliMonth,
} from '@/lib/purchases/jalali-months';
import { cn } from 'cn';

interface JalaliMonthFieldProps {
  /** Any date inside the chosen Shamsi month */
  value: Date;
  /** Receives the first day of the picked month */
  onChange: (monthStart: Date) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
}

const formatYear = (year: number) => year.toLocaleString('fa-IR', { useGrouping: false });

/**
 * Month-only Shamsi picker: a year stepper and a 12-month grid.
 * Use this instead of a day calendar whenever only the month matters (payroll, plans).
 */
export function JalaliMonthField({
  value,
  onChange,
  disabled,
  id,
  className,
}: JalaliMonthFieldProps) {
  const [open, setOpen] = useState(false);
  const selected = jalaliYearMonth(value);
  const [viewYear, setViewYear] = useState(selected.year);
  // Captured once so the "current month" marker is stable across renders
  const [today] = useState(() => new Date());
  const current = jalaliYearMonth(today);

  const pick = (year: number, month: number) => {
    onChange(setJalaliYearMonth(value, year, month));
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Re-centre the year on the selected month each time the picker opens
        if (next) setViewYear(selected.year);
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn('w-full justify-between font-normal', className)}
        >
          <span className="truncate">{jalaliMonthLabel(value)}</span>
          <RiArrowDownSLine className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3" dir="rtl">
        <div className="mb-3 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="سال قبل"
            onClick={() => setViewYear((y) => y - 1)}
          >
            <RiArrowRightSLine className="size-4" />
          </Button>
          <span className="text-sm font-semibold tabular-nums">{formatYear(viewYear)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="سال بعد"
            onClick={() => setViewYear((y) => y + 1)}
          >
            <RiArrowLeftSLine className="size-4" />
          </Button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {JALALI_MONTH_NAMES.map((name, index) => {
            const month = index + 1;
            const isSelected = viewYear === selected.year && month === selected.month;
            const isCurrent = viewYear === current.year && month === current.month;
            return (
              <Button
                key={name}
                type="button"
                size="sm"
                variant={isSelected ? 'default' : 'ghost'}
                className={cn('h-9', isCurrent && !isSelected && 'ring-1 ring-primary/40')}
                aria-pressed={isSelected}
                onClick={() => pick(viewYear, month)}
              >
                {name}
              </Button>
            );
          })}
        </div>

        <div className="mt-3 flex justify-between border-t pt-2">
          <Button
            type="button"
            variant="link"
            size="sm"
            onClick={() => {
              onChange(startOfJalaliMonth(today));
              setOpen(false);
            }}
          >
            ماه جاری
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            بستن
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
