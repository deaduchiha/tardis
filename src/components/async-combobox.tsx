import { RiAddLine, RiArrowDownSLine, RiLoader4Line } from '@remixicon/react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface AsyncComboboxProps<T> {
  /** id of the trigger button (connect a <label htmlFor>) */
  id?: string;
  /** Text shown on the trigger when something is selected */
  selectedLabel: string | null;
  placeholder: string;
  /** Current search text is owned by the parent so it can debounce + query */
  search: string;
  onSearchChange: (value: string) => void;
  items: T[];
  loading?: boolean;
  getKey: (item: T) => string | number;
  renderItem: (item: T) => React.ReactNode;
  onSelect: (item: T) => void;
  /** When set, an «ایجاد …» option is offered for the typed text */
  onCreate?: (text: string) => void;
  createLabel?: (text: string) => string;
  emptyText?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  className?: string;
  /** Called when the popover closes (e.g. move focus to the next field) */
  onClosed?: () => void;
}

/**
 * Accessible searchable picker (WAI-ARIA combobox + listbox):
 * ↑/↓ move, Home/End jump, Enter selects, Esc closes, typing filters.
 */
export function AsyncCombobox<T>({
  id,
  selectedLabel,
  placeholder,
  search,
  onSearchChange,
  items,
  loading,
  getKey,
  renderItem,
  onSelect,
  onCreate,
  createLabel = (text) => `ایجاد «${text}»`,
  emptyText = 'نتیجه‌ای یافت نشد',
  invalid,
  describedBy,
  disabled,
  className,
  onClosed,
}: AsyncComboboxProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (i: number) => `${baseId}-opt-${i}`;

  const trimmed = search.trim();
  const canCreate = !!onCreate && trimmed.length > 0;
  const optionCount = items.length + (canCreate ? 1 : 0);
  const createIndex = canCreate ? items.length : -1;

  useEffect(() => {
    setActive(0);
  }, [items, trimmed]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`#${CSS.escape(optionId(active))}`)
      ?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react/exhaustive-deps
  }, [active]);

  const close = () => {
    setOpen(false);
    onClosed?.();
  };

  const choose = (index: number) => {
    if (index === createIndex) {
      onCreate?.(trimmed);
      setOpen(false);
      return;
    }
    const item = items[index];
    if (!item) return;
    onSelect(item);
    close();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (optionCount ? (i + 1) % optionCount : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (optionCount ? (i - 1 + optionCount) % optionCount : 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(Math.max(0, optionCount - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (optionCount) choose(active);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onSearchChange('');
        else onClosed?.();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(
            'w-full justify-between text-right font-normal',
            !selectedLabel && 'text-muted-foreground',
            className,
          )}
        >
          <span className="truncate">{selectedLabel ?? placeholder}</span>
          <RiArrowDownSLine className="size-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <div className="relative border-b p-2">
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={optionCount ? optionId(active) : undefined}
            aria-label={placeholder}
            placeholder="جستجو…"
            autoComplete="off"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={onKeyDown}
            className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-right text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
          {loading && (
            <RiLoader4Line
              className="absolute inset-y-0 left-4 my-auto size-4 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </div>
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={placeholder}
          className="max-h-72 overflow-auto p-1"
        >
          {items.map((item, i) => (
            <li
              key={getKey(item)}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              className={cn(
                'cursor-pointer rounded-sm px-2 py-1.5 text-right text-xs',
                i === active && 'bg-accent text-accent-foreground',
              )}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              {renderItem(item)}
            </li>
          ))}
          {canCreate && (
            <li
              id={optionId(createIndex)}
              role="option"
              aria-selected={active === createIndex}
              className={cn(
                'flex cursor-pointer items-center gap-1.5 rounded-sm px-2 py-1.5 text-right text-xs font-medium text-primary',
                active === createIndex && 'bg-accent',
              )}
              onMouseEnter={() => setActive(createIndex)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(createIndex)}
            >
              <RiAddLine className="size-3.5" aria-hidden="true" />
              {createLabel(trimmed)}
            </li>
          )}
          {!loading && items.length === 0 && !canCreate && (
            <li
              role="presentation"
              className="px-2 py-3 text-center text-[11px] text-muted-foreground"
            >
              {emptyText}
            </li>
          )}
        </ul>
        <p className="sr-only" aria-live="polite">
          {loading ? 'در حال جستجو' : `${items.length} نتیجه`}
        </p>
      </PopoverContent>
    </Popover>
  );
}

/** Debounced copy of a value (for search-as-you-type queries). */
export function useDebounced<T>(value: T, ms = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(setDebounced, ms, value);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}
