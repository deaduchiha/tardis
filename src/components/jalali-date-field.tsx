import { RiArrowDownSLine } from '@remixicon/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface JalaliDateFieldProps {
  value?: Date | null;
  onChange: (date: Date) => void;
  /** Shows the month name only, e.g. «مهر ۱۴۰۵», for month-level pickers */
  monthOnly?: boolean;
  disabled?: boolean;
  id?: string;
  placeholder?: string;
  className?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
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
  placeholder,
  className,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: JalaliDateFieldProps) {
  const [open, setOpen] = useState(false);

  const fallbackText = placeholder ?? (monthOnly ? 'انتخاب ماه' : 'انتخاب تاریخ');
  const label = value
    ? monthOnly
      ? value.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long' })
      : value.toLocaleDateString('fa-IR', { dateStyle: 'medium' })
    : fallbackText;

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          className={cn(
            'w-full justify-between font-normal text-right',
            !value && 'text-muted-foreground',
            className,
          )}
        >
          <span className="truncate">{label}</span>
          <RiArrowDownSLine className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          selected={value ?? undefined}
          defaultMonth={value ?? new Date()}
          onSelect={(date) => {
            if (date) {
              onChange(date);
              setOpen(false);
            }
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
