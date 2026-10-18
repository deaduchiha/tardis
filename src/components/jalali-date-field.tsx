import { RiArrowDownSLine } from '@remixicon/react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface JalaliDateFieldProps {
  value: Date;
  onChange: (date: Date) => void;
  /** Shows the month name only, e.g. «مهر ۱۴۰۵», for month-level pickers */
  monthOnly?: boolean;
  disabled?: boolean;
  id?: string;
}

/**
 * Shamsi date picker built on the shared shadcn Calendar (Persian locale).
 * Stores a real Date, so callers never parse or type Persian dates by hand.
 */
export function JalaliDateField({
  value,
  onChange,
  monthOnly,
  disabled,
  id,
}: JalaliDateFieldProps) {
  const label = monthOnly
    ? value.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long' })
    : value.toLocaleDateString('fa-IR', { dateStyle: 'medium' });

  return (
    <Popover modal={false}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">{label}</span>
          <RiArrowDownSLine className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          selected={value}
          defaultMonth={value}
          onSelect={(date) => {
            if (date) onChange(date);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
