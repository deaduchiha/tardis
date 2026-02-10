import type { InvoiceFormValues } from './types'
import type { ApiClientOutputs } from '@/server/api/client'
import { useFieldArray, useFormContext } from 'react-hook-form'
import { FieldArrayTable } from '@/components/field-array-table'
import { FieldError } from '@/components/ui/field'
import {
  useBuyColumns,
  useRepairColumns,
  useSellColumns,
  useServiceColumns,
} from './item-columns'

interface InvoiceItemsSectionProps {
  products: ApiClientOutputs['products']['getProducts']['data']
}

export function InvoiceItemsSection({ products }: InvoiceItemsSectionProps) {
  const { control, watch, formState: { errors } } = useFormContext<InvoiceFormValues>()
  const type = watch('type')

  const serviceArray = useFieldArray({ control, name: 'serviceItems' })
  const repairArray = useFieldArray({ control, name: 'repairItems' })
  const sellArray = useFieldArray({ control, name: 'sellItems' })
  const buyArray = useFieldArray({ control, name: 'buyItems' })

  const serviceColumns = useServiceColumns()
  const repairColumns = useRepairColumns()
  const sellColumns = useSellColumns(products)
  const buyColumns = useBuyColumns(products)

  return (
    <div className="w-full space-y-4 border p-3">
      {type === 'service' && (
        <FieldArrayTable
          title="آیتم‌های سرویس"
          description="برای هر سرویس نام و مبلغ آن را وارد کنید."
          namePrefix="serviceItems"
          columns={serviceColumns}
          fields={serviceArray.fields}
          onAppend={() => serviceArray.append({ name: '', price: null })}
          onRemoveLast={() => serviceArray.remove(serviceArray.fields.length - 1)}
          getRowInvalid={i => !!errors.serviceItems?.[i] && Object.keys(errors.serviceItems[i]).length > 0}
        />
      )}

      {type === 'repair' && (
        <FieldArrayTable
          title="آیتم‌های تعمیر"
          description="نوع تعمیر، توضیح کوتاه و مبلغ را مشخص کنید."
          namePrefix="repairItems"
          columns={repairColumns}
          fields={repairArray.fields}
          onAppend={() => repairArray.append({ name: '', description: '', price: null })}
          onRemoveLast={() => repairArray.remove(repairArray.fields.length - 1)}
          getRowInvalid={i => !!errors.repairItems?.[i] && Object.keys(errors.repairItems[i]).length > 0}
        />
      )}

      {type === 'sell' && (
        <FieldArrayTable
          title="آیتم‌های فروش"
          description="محصول را انتخاب کنید، تعداد و قیمت واحد را وارد کنید. تعداد نباید بیشتر از موجودی باشد."
          namePrefix="sellItems"
          columns={sellColumns}
          fields={sellArray.fields}
          onAppend={() => sellArray.append({ productId: null, qty: 1, price: null })}
          onRemoveLast={() => sellArray.remove(sellArray.fields.length - 1)}
          getRowInvalid={i => !!errors.sellItems?.[i] && Object.keys(errors.sellItems[i]).length > 0}
        />
      )}

      {type === 'buy' && (
        <FieldArrayTable
          title="آیتم‌های خرید"
          description="محصول خریداری‌شده، تعداد و قیمت واحد را وارد کنید تا موجودی افزایش یابد."
          namePrefix="buyItems"
          columns={buyColumns}
          fields={buyArray.fields}
          onAppend={() => buyArray.append({ productId: null, qty: 1, price: null })}
          onRemoveLast={() => buyArray.remove(buyArray.fields.length - 1)}
          getRowInvalid={i => !!errors.buyItems?.[i] && Object.keys(errors.buyItems[i]).length > 0}
        />
      )}

      <FieldError />
    </div>
  )
}
