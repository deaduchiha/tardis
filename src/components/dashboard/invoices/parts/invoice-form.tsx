import type { CreateOrUpdateInvoiceInput, InvoiceDetail, InvoiceFormValues, InvoiceListItem } from './types'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FieldGroup } from '@/components/ui/field'
import { parseLocalDate, toLocalDateString } from '@/lib/utils'
import { apiClient } from '@/server/api/client'
import { InvoiceHeaderFields } from './invoice-header-fields'
import { InvoiceItemsSection } from './invoice-items-section'
import { mapDetailToValues, sanitizeNumber } from './types'

interface InvoiceFormProps {
  invoice?: InvoiceListItem
  onSuccess?: () => void
}

export function InvoiceForm({ invoice, onSuccess }: InvoiceFormProps) {
  const { data: invoiceDetail } = useQuery(
    invoice
      ? apiClient.invoices.getInvoice.queryOptions({
          input: { id: invoice.id },
        })
      : {
          queryKey: ['invoices', 'detail', 'new'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const { data: productsData } = useQuery(
    apiClient.products.getProducts.queryOptions({
      input: {
        page: 1,
        pageSize: 200,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const { data: banksData } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 100,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  )

  const products = productsData?.data ?? []
  const banksList = banksData?.data ?? []

  const form = useForm<InvoiceFormValues>({
    defaultValues: mapDetailToValues(invoice, invoiceDetail as InvoiceDetail | undefined),
  })

  const { handleSubmit, reset } = form

  useEffect(() => {
    if (!invoice && !invoiceDetail)
      return
    reset(mapDetailToValues(invoice, invoiceDetail as InvoiceDetail | undefined))
  }, [invoice, invoiceDetail, reset])

  const mutation = useMutation(
    apiClient.invoices.createOrUpdateInvoice.mutationOptions({
      onSuccess() {
        toast.success(`فاکتور با موفقیت ${invoice ? 'به‌روزرسانی' : 'ایجاد'} شد`)
        onSuccess?.()
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ثبت فاکتور')
      },
      meta: { form },
    }),
  )

  const onSubmit = handleSubmit((values) => {
    if (!values.bankId) {
      toast.error('انتخاب حساب بانکی الزامی است')
      return
    }

    const payload: CreateOrUpdateInvoiceInput = {
      id: invoice?.id,
      type: values.type,
      customerId: values.customerId ?? undefined,
      bankId: values.bankId ?? undefined,
      createdDate: (() => {
        const ymd = values.createdDate || toLocalDateString(new Date())
        const d = parseLocalDate(ymd)
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0)
      })(),
      discount: sanitizeNumber(values.discount) ?? 0,
      paidAmount: sanitizeNumber(values.paidAmount) ?? 0,
      description: values.description.trim() || undefined,
    }

    if (values.type === 'service') {
      payload.serviceItems = values.serviceItems
        .filter(i => i.name.trim())
        .map(i => ({
          name: i.name.trim(),
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }
    else if (values.type === 'repair') {
      payload.repairItems = values.repairItems
        .filter(i => i.name.trim())
        .map(i => ({
          name: i.name.trim(),
          description: i.description.trim(),
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }
    else if (values.type === 'sell') {
      payload.sellItems = values.sellItems
        .filter(i => i.productId && (i.qty ?? 0) > 0)
        .map(i => ({
          productId: i.productId!,
          qty: sanitizeNumber(i.qty) ?? 1,
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }
    else if (values.type === 'buy') {
      payload.buyItems = values.buyItems
        .filter(i => i.productId && (i.qty ?? 0) > 0)
        .map(i => ({
          productId: i.productId!,
          qty: sanitizeNumber(i.qty) ?? 1,
          price: sanitizeNumber(i.price) ?? 0,
        }))
    }

    mutation.mutate(payload)
  })

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="mt-4 flex gap-4">
        <FieldGroup className="w-full max-w-sm space-y-4">
          <InvoiceHeaderFields
            banks={banksList}
            isSubmitting={mutation.isPending}
            isEdit={!!invoice}
          />
        </FieldGroup>

        <FieldGroup className="w-full space-y-4">
          <InvoiceItemsSection products={products} />
        </FieldGroup>
      </form>
    </FormProvider>
  )
}
