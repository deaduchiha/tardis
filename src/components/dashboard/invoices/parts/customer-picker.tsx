import type { InvoiceFormValues } from './types';
import type { ApiClientOutputs } from '@/server/api/client';
import { RiArrowDownSLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FieldContent, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatCustomerName } from '@/lib/customer-name';
import { apiClient } from '@/server/api/client';

type Customer = ApiClientOutputs['customers']['getCustomers']['data'][number];

export function CustomerPicker() {
  const { control } = useFormContext<InvoiceFormValues>();
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  return (
    <Controller
      name="customerId"
      control={control}
      rules={{ required: 'انتخاب مشتری الزامی است' }}
      render={({ field, fieldState }) => (
        <CustomerPickerUI
          value={field.value}
          onChange={field.onChange}
          invalid={fieldState.invalid}
          errorId={fieldState.error ? 'customerId-error' : undefined}
          error={fieldState.error}
          open={open}
          setOpen={setOpen}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          debouncedSearch={debouncedSearch}
          searchInputRef={searchInputRef}
        />
      )}
    />
  );
}

interface CustomerPickerUIProps {
  value: number | null;
  onChange: (_customerId: number | null) => void;
  invalid: boolean;
  errorId: string | undefined;
  error: { message?: string } | undefined;
  open: boolean;
  setOpen: (_open: boolean) => void;
  searchTerm: string;
  setSearchTerm: (_v: string) => void;
  debouncedSearch: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

function CustomerPickerUI({
  value,
  onChange,
  invalid,
  errorId,
  error,
  open,
  setOpen,
  searchTerm,
  setSearchTerm,
  debouncedSearch,
  searchInputRef,
}: CustomerPickerUIProps) {
  const { data: selectedCustomerData } = useQuery({
    ...apiClient.customers.getCustomer.queryOptions({ input: { id: value! } }),
    enabled: value != null && value > 0,
  });

  const { data: searchData, isFetching: searchLoading } = useQuery({
    ...apiClient.customers.getCustomers.queryOptions({
      input: {
        page: 1,
        pageSize: 20,
        sort: { field: 'id', direction: 'desc' },
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      },
    }),
    enabled: open,
  });

  const searchResults = searchData?.data ?? [];
  const displayName = selectedCustomerData?.customer
    ? `${formatCustomerName(selectedCustomerData.customer)}${selectedCustomerData.customer.phone ? ` - ${selectedCustomerData.customer.phone}` : ''}`
    : null;
  const triggerLabel = value == null ? 'انتخاب مشتری' : (displayName ?? 'در حال بارگذاری...');

  return (
    <Field className="col-span-2" data-invalid={invalid}>
      <FieldLabel>مشتری</FieldLabel>
      <FieldContent>
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setSearchTerm('');
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              aria-invalid={invalid}
              aria-describedby={errorId}
              className="w-full justify-between text-right font-normal"
            >
              <span className="truncate">{triggerLabel}</span>
              <RiArrowDownSLine className="size-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className=" p-0" align="start">
            <div className="border-b p-2">
              <Input
                ref={searchInputRef as React.RefObject<HTMLInputElement>}
                type="search"
                placeholder="جستجو با نام یا تلفن..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-8 text-right"
                autoComplete="off"
              />
            </div>
            <div className="max-h-64 overflow-auto p-1">
              <button
                type="button"
                className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                بدون مشتری
              </button>
              {searchLoading && searchResults.length === 0 && (
                <p className="py-2 text-center text-muted-foreground text-[11px]">
                  در حال بارگذاری...
                </p>
              )}
              {!searchLoading && searchResults.length === 0 && debouncedSearch && (
                <p className="py-2 text-center text-muted-foreground text-[11px]">
                  نتیجه‌ای یافت نشد
                </p>
              )}
              {searchResults.map((c: Customer) => (
                <button
                  key={c.id}
                  type="button"
                  className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                  onClick={() => {
                    onChange(c.id);
                    setOpen(false);
                  }}
                >
                  {formatCustomerName(c)}
                  {c.phone ? ` - ${c.phone}` : ''}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <FieldError errors={error ? [error] : undefined} id={errorId} />
      </FieldContent>
    </Field>
  );
}
