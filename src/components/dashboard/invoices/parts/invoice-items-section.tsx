import type { InvoiceFormValues } from './types';
import { useFieldArray, useFormContext } from 'react-hook-form';
import { FieldError } from '@/components/ui/field';
import { InvoiceItemsList } from './invoice-items-list';
import { getBuyColumns, getSellColumns, useRepairColumns, useServiceColumns } from './item-columns';
import { useRepairToolColumns } from './repair-tool-columns';

export function InvoiceItemsSection() {
  const {
    control,
    watch,
    formState: { errors },
  } = useFormContext<InvoiceFormValues>();
  const type = watch('type');

  const serviceArray = useFieldArray({ control, name: 'serviceItems' });
  const repairArray = useFieldArray({ control, name: 'repairItems' });
  const repairToolArray = useFieldArray({ control, name: 'repairToolItems' });
  const sellArray = useFieldArray({ control, name: 'sellItems' });
  const buyArray = useFieldArray({ control, name: 'buyItems' });

  const serviceColumns = useServiceColumns();
  const repairColumns = useRepairColumns();
  const repairToolColumns = useRepairToolColumns();
  const sellColumns = getSellColumns();
  const buyColumns = getBuyColumns();

  return (
    <div className="w-full space-y-4">
      {type === 'service' && (
        <InvoiceItemsList
          title="آیتم‌های سرویس"
          description="برای هر سرویس نام و مبلغ آن را وارد کنید."
          namePrefix="serviceItems"
          columns={serviceColumns}
          fields={serviceArray.fields}
          onAppend={() => serviceArray.append({ name: '', price: null })}
          onRemove={(i) => serviceArray.remove(i)}
          getRowInvalid={(i) =>
            !!errors.serviceItems?.[i] && Object.keys(errors.serviceItems[i]).length > 0
          }
        />
      )}

      {type === 'repair' && (
        <>
          <InvoiceItemsList
            title="آیتم‌های تعمیر"
            description="نوع تعمیر، توضیح کوتاه و مبلغ را مشخص کنید."
            namePrefix="repairItems"
            columns={repairColumns}
            fields={repairArray.fields}
            onAppend={() => repairArray.append({ name: '', description: '', price: null })}
            onRemove={(i) => repairArray.remove(i)}
            getRowInvalid={(i) =>
              !!errors.repairItems?.[i] && Object.keys(errors.repairItems[i]).length > 0
            }
          />
          <InvoiceItemsList
            title="قطعات مصرفی"
            description="زیرقطعه‌های مصرف‌شده را انتخاب کنید؛ مبلغ هزینه‌شده از قیمت خرید قطعات پر می‌شود."
            namePrefix="repairToolItems"
            columns={repairToolColumns}
            fields={repairToolArray.fields}
            onAppend={() =>
              repairToolArray.append({
                partItemId: null,
                quantity: 1,
                unitPrice: null,
                unitCost: null,
                partLabel: null,
                serial: null,
              })
            }
            onRemove={(i) => repairToolArray.remove(i)}
            getRowInvalid={(i) =>
              !!errors.repairToolItems?.[i] && Object.keys(errors.repairToolItems[i]).length > 0
            }
            emptyMessage="قطعه مصرفی اضافه نشده"
            addRowLabel="افزودن قطعه"
          />
        </>
      )}

      {type === 'sell' && (
        <InvoiceItemsList
          title="آیتم‌های فروش"
          description="محصول را انتخاب کنید، تعداد و قیمت واحد را وارد کنید. تعداد نباید بیشتر از موجودی باشد."
          namePrefix="sellItems"
          columns={sellColumns}
          fields={sellArray.fields}
          onAppend={() =>
            sellArray.append({
              productId: null,
              isCustom: false,
              customName: null,
              qty: 1,
              price: null,
            })
          }
          onRemove={(i) => sellArray.remove(i)}
          getRowInvalid={(i) =>
            !!errors.sellItems?.[i] && Object.keys(errors.sellItems[i]).length > 0
          }
        />
      )}

      {type === 'buy' && (
        <InvoiceItemsList
          title="آیتم‌های خرید"
          description="محصول خریداری‌شده، تعداد و قیمت واحد را وارد کنید تا موجودی افزایش یابد."
          namePrefix="buyItems"
          columns={buyColumns}
          fields={buyArray.fields}
          onAppend={() => buyArray.append({ productId: null, qty: 1, price: null })}
          onRemove={(i) => buyArray.remove(i)}
          getRowInvalid={(i) =>
            !!errors.buyItems?.[i] && Object.keys(errors.buyItems[i]).length > 0
          }
        />
      )}

      <FieldError />
    </div>
  );
}
