import type { Path } from 'react-hook-form';
import type { InvoiceFormValues } from './types';
import type { FieldArrayTableColumn } from '@/components/field-array-table';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { deriveRepairToolCost } from '@/lib/invoice-cost';
import { PartItemPicker } from './part-item-picker';

/** Sum repair tool line totals into invoice costAmount (مبلغ هزینه‌شده). */
function syncRepairCostAmountFromTools(
  getValues: () => InvoiceFormValues,
  setValue: ReturnType<typeof useFormContext<InvoiceFormValues>>['setValue'],
) {
  const values = getValues();
  if (values.type !== 'repair' || values.costSource !== 'manual') return;

  const total = deriveRepairToolCost(values.repairToolItems ?? []);
  if (total != null) setValue('costAmount', total, { shouldDirty: true });
}

function RepairToolLineTotal({ index }: { index: number }) {
  const qty = useWatch({ name: `repairToolItems.${index}.quantity` as Path<InvoiceFormValues> });
  const unitPrice = useWatch({
    name: `repairToolItems.${index}.unitPrice` as Path<InvoiceFormValues>,
  });
  const total = (Number(qty) || 0) * (Number(unitPrice) || 0);
  return <span className="text-sm">{total.toLocaleString('fa-IR')}</span>;
}

export function useRepairToolColumns(): FieldArrayTableColumn[] {
  const { control, getValues, setValue } = useFormContext<InvoiceFormValues>();
  const toolItems = useWatch({ control, name: 'repairToolItems' }) ?? [];

  const includePartItemIds = toolItems
    .map((t) => t?.partItemId)
    .filter((id): id is number => id != null && id > 0);

  return [
    {
      header: 'زیرقطعه',
      render: ({ index, namePrefix }) => (
        <PartItemPicker
          name={`${namePrefix}.${index}.partItemId` as Path<InvoiceFormValues>}
          errorId={`${namePrefix}-${index}-partItemId-error`}
          includePartItemIds={includePartItemIds}
          onPartItemSelect={(item) => {
            setValue(
              `repairToolItems.${index}.partLabel` as Path<InvoiceFormValues>,
              item.partLabel,
              { shouldDirty: true },
            );
            setValue(`repairToolItems.${index}.serial` as Path<InvoiceFormValues>, item.serial, {
              shouldDirty: true,
            });
            setValue(
              `repairToolItems.${index}.unitPrice` as Path<InvoiceFormValues>,
              item.sellPrice,
              { shouldDirty: true },
            );
            setValue(`repairToolItems.${index}.unitCost` as Path<InvoiceFormValues>, item.cost, {
              shouldDirty: true,
            });
            const qty = getValues(`repairToolItems.${index}.quantity` as Path<InvoiceFormValues>);
            if (!qty) {
              setValue(`repairToolItems.${index}.quantity` as Path<InvoiceFormValues>, 1, {
                shouldDirty: true,
              });
            }
            syncRepairCostAmountFromTools(getValues, setValue);
          }}
        />
      ),
    },
    {
      header: 'تعداد',
      render: ({ index, namePrefix }) => (
        <Controller
          name={`${namePrefix}.${index}.quantity` as Path<InvoiceFormValues>}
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
                queueMicrotask(() => syncRepairCostAmountFromTools(getValues, setValue));
              }}
              onBlur={field.onBlur}
            />
          )}
        />
      ),
    },
    {
      header: 'قیمت واحد',
      render: ({ index, namePrefix }) => (
        <Controller
          name={`${namePrefix}.${index}.unitPrice` as Path<InvoiceFormValues>}
          control={control}
          rules={{
            validate: (v) => {
              const n = Number(v);
              if (!Number.isFinite(n) || n < 0) return 'قیمت نامعتبر است';
              return true;
            },
          }}
          render={({ field, fieldState }) => (
            <Input
              type="number"
              min={0}
              className="text-left"
              dir="ltr"
              aria-invalid={fieldState.invalid}
              value={field.value == null ? '' : String(field.value)}
              onChange={(e) => {
                const raw = e.target.value;
                field.onChange(raw === '' ? null : Number(raw));
                queueMicrotask(() => syncRepairCostAmountFromTools(getValues, setValue));
              }}
              onBlur={field.onBlur}
            />
          )}
        />
      ),
    },
    {
      header: 'جمع',
      render: ({ index }) => <RepairToolLineTotal index={index} />,
    },
  ];
}
