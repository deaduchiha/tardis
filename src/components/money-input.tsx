import { forwardRef, useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { formatMoneyInput, parseMoney } from '@/lib/purchases/money';
import { cn } from '@/lib/utils';

interface MoneyInputProps extends Omit<
  React.ComponentProps<'input'>,
  'value' | 'onChange' | 'type'
> {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  /** Suffix shown inside the field (default: تومان) */
  unit?: string | null;
}

/**
 * Amount field with live thousands separators. Accepts Persian/Arabic digits
 * and pasted values like «۱٬۲۵۰٬۰۰۰». The unit suffix is decorative (put it in the label).
 */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ value, onChange, unit = 'تومان', className, onBlur, ...props }, ref) => {
    const [text, setText] = useState(() => formatMoneyInput(value));

    // Keep display in sync when the value changes from outside (reset, prefill)
    useEffect(() => {
      if (parseMoney(text) !== (value ?? null)) setText(formatMoneyInput(value));
      // eslint-disable-next-line react/exhaustive-deps
    }, [value]);

    return (
      <div className="relative">
        <Input
          ref={ref}
          {...props}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          className={cn('text-left  s', unit && 'pr-14', className)}
          value={text}
          onChange={(e) => {
            const parsed = parseMoney(e.target.value);
            setText(parsed == null ? '' : formatMoneyInput(parsed));
            onChange(parsed);
          }}
          onFocus={(e) => {
            e.currentTarget.select();
            props.onFocus?.(e);
          }}
          onBlur={onBlur}
        />
        {unit && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11px] text-muted-foreground"
          >
            {unit}
          </span>
        )}
      </div>
    );
  },
);
