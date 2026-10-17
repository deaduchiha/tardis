import type { Path } from 'react-hook-form';
import type { PartItemPickerRow } from '@/components/dashboard/invoices/parts/part-item-picker';
import type { FieldArrayTableColumn } from '@/components/field-array-table';
import type { ApiClientOutputs } from '@/server/api/client';
import { RiArrowDownSLine } from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  Controller,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useWatch,
} from 'react-hook-form';
import { toast } from 'sonner';
import { PartItemPicker } from '@/components/dashboard/invoices/parts/part-item-picker';
import { FieldArrayTable } from '@/components/field-array-table';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { apiClient } from '@/server/api/client';

type Product = ApiClientOutputs['products']['getProducts']['data'][number];

export interface WorkshopUsageFormValues {
  productId: number | null;
  notes: string;
  items: {
    partItemId: number | null;
    quantity: number | null;
    partLabel?: string;
    availableQty?: number;
  }[];
}

function emptyValues(): WorkshopUsageFormValues {
  return {
    productId: null,
    notes: '',
    items: [{ partItemId: null, quantity: 1 }],
  };
}

function OptionalProductPicker() {
  const { control } = useFormContext<WorkshopUsageFormValues>();
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const value = useWatch({ control, name: 'productId' });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const { data: selectedProductData } = useQuery({
    ...apiClient.products.getProduct.queryOptions({ input: { id: value! } }),
    enabled: value != null && value > 0,
  });

  const { data: searchData, isFetching: searchLoading } = useQuery({
    ...apiClient.products.getProducts.queryOptions({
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
  const product = selectedProductData?.product;
  const triggerLabel =
    value == null ? 'بدون محصول (اختیاری)' : product ? product.name : 'در حال بارگذاری...';

  return (
    <Controller
      name="productId"
      control={control}
      render={({ field }) => (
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
              className="w-full justify-between text-right font-normal"
            >
              <span className="truncate">{triggerLabel}</span>
              <RiArrowDownSLine className="size-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="p-0" align="start">
            <div className="border-b p-2">
              <Input
                ref={searchInputRef}
                type="search"
                placeholder="جستجو نام محصول..."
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
                  field.onChange(null);
                  setOpen(false);
                }}
              >
                بدون محصول
              </button>
              {searchLoading && searchResults.length === 0 && (
                <p className="py-2 text-center text-[11px] text-muted-foreground">
                  در حال بارگذاری...
                </p>
              )}
              {searchResults.map((p: Product) => (
                <button
                  key={p.id}
                  type="button"
                  className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                  onClick={() => {
                    field.onChange(p.id);
                    setOpen(false);
                  }}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      )}
    />
  );
}

function WorkshopItemsSection() {
  const { control, setValue, getValues } = useFormContext<WorkshopUsageFormValues>();
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'items',
  });
  const items = useWatch({ control, name: 'items' }) ?? [];
  const includePartItemIds = items
    .map((t) => t?.partItemId)
    .filter((id): id is number => id != null && id > 0);

  const columns: FieldArrayTableColumn[] = [
    {
      header: 'زیرقطعه',
      render: ({ index, namePrefix }) => (
        <PartItemPicker<WorkshopUsageFormValues>
          name={`${namePrefix}.${index}.partItemId` as Path<WorkshopUsageFormValues>}
          errorId={`${namePrefix}-${index}-partItemId-error`}
          includePartItemIds={includePartItemIds}
          onPartItemSelect={(item: PartItemPickerRow) => {
            setValue(`items.${index}.partLabel`, item.partLabel, { shouldDirty: true });
            setValue(`items.${index}.availableQty`, item.availableQty, { shouldDirty: true });
            const qty = getValues(`items.${index}.quantity`);
            if (!qty) setValue(`items.${index}.quantity`, 1, { shouldDirty: true });
          }}
        />
      ),
    },
    {
      header: 'تعداد',
      render: ({ index, namePrefix }) => (
        <Controller
          name={`${namePrefix}.${index}.quantity` as Path<WorkshopUsageFormValues>}
          control={control}
          rules={{
            validate: (v) => {
              const n = Number(v);
              if (!Number.isFinite(n) || n < 1) return 'تعداد حداقل ۱ باشد';
              return true;
            },
          }}
          render={({ field, fieldState }) => (
            <Input
              type="number"
              min={1}
              className="text-left"
              dir="ltr"
              aria-invalid={fieldState.invalid}
              value={field.value == null ? '' : String(field.value)}
              onChange={(e) => {
                const raw = e.target.value;
                field.onChange(raw === '' ? null : Number(raw));
              }}
              onBlur={field.onBlur}
            />
          )}
        />
      ),
    },
  ];

  return (
    <FieldArrayTable
      title="قطعات مصرفی"
      description="موجودی زیرقطعه بلافاصله کم می‌شود"
      namePrefix="items"
      columns={columns}
      fields={fields}
      onAppend={() => append({ partItemId: null, quantity: 1 })}
      onRemove={remove}
      emptyMessage="زیرقطعه‌ای اضافه نشده"
      addRowLabel="افزودن قطعه"
    />
  );
}

export function WorkshopUsageForm({ onSuccess }: { onSuccess: () => void }) {
  const form = useForm<WorkshopUsageFormValues>({
    defaultValues: emptyValues(),
  });

  const mutation = useMutation(
    apiClient.workshopUsages.create.mutationOptions({
      onSuccess() {
        toast.success('مصرف ثبت شد و موجودی کم شد');
        onSuccess();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت مصرف');
      },
    }),
  );

  return (
    <FormProvider {...form}>
      <form
        className="space-y-4"
        onSubmit={form.handleSubmit((values) => {
          const items = values.items
            .filter((i) => i.partItemId != null && Number(i.quantity) >= 1)
            .map((i) => ({
              partItemId: i.partItemId!,
              quantity: Number(i.quantity),
            }));
          if (items.length === 0) {
            toast.error('حداقل یک زیرقطعه انتخاب کنید');
            return;
          }
          mutation.mutate({
            items,
            notes: values.notes.trim() || null,
            productId: values.productId,
          });
        })}
      >
        <Field>
          <FieldLabel>محصول تعمیرشده (اختیاری)</FieldLabel>
          <OptionalProductPicker />
          <p className="text-[11px] text-muted-foreground">
            فقط برای ثبت زمینه است؛ موجودی محصول کم نمی‌شود.
          </p>
        </Field>

        <WorkshopItemsSection />

        <Field>
          <FieldLabel>توضیحات</FieldLabel>
          <Textarea rows={3} className="text-right" {...form.register('notes')} />
        </Field>

        <div className="flex justify-end">
          <Button type="submit" disabled={mutation.isPending}>
            ثبت مصرف
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}
