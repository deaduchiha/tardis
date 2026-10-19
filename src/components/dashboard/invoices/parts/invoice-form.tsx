import type {
  CreateOrUpdateInvoiceInput,
  InvoiceDetail,
  InvoiceDetailInvoice,
  InvoiceFormValues,
  InvoiceListItem,
} from './types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { FieldGroup } from '@/components/ui/field';
import { rowsError, rowsToShares } from '@/lib/invoice-staff';
import { printInvoice } from '@/lib/print-invoice';
import { parseLocalDate, toLocalDateString } from '@/lib/utils';
import { apiClient } from '@/server/api/client';
import { InvoiceHeaderFields } from './invoice-header-fields';
import { InvoiceItemsSection } from './invoice-items-section';
import { mapDetailToValues, sanitizeNumber } from './types';

interface InvoiceFormProps {
  /** From getInvoices list (has customer) or getInvoice response (has customer when loaded). */
  invoice?: InvoiceListItem | InvoiceDetailInvoice;
  onSuccess?: (invoiceId: number) => void;
}

export function InvoiceForm({ invoice, onSuccess }: InvoiceFormProps) {
  const [submitIntent, setSubmitIntent] = useState<'save' | 'saveAndPrint'>('save');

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
  );

  const { data: banksData } = useQuery(
    apiClient.banks.getBanks.queryOptions({
      input: {
        page: 1,
        pageSize: 100,
        sort: { field: 'id', direction: 'desc' },
      },
    }),
  );

  const banksList = banksData?.data ?? [];

  const form = useForm<InvoiceFormValues>({
    defaultValues: mapDetailToValues(invoice, invoiceDetail as InvoiceDetail | undefined),
  });

  const { handleSubmit, reset } = form;

  useEffect(() => {
    if (!invoice && !invoiceDetail) return;
    reset(mapDetailToValues(invoice, invoiceDetail as InvoiceDetail | undefined));
  }, [invoice, invoiceDetail, reset]);

  const mutation = useMutation(
    apiClient.invoices.createOrUpdateInvoice.mutationOptions({
      async onSuccess(data) {
        toast.success(`فاکتور با موفقیت ${invoice ? 'به‌روزرسانی' : 'ایجاد'} شد`);
        const invoiceId = data.invoice.id;

        if (submitIntent === 'saveAndPrint') {
          try {
            await printInvoice(invoiceId);
            toast.success('فاکتور به چاپگر سیستم میزبان ارسال شد');
          } catch (error: any) {
            toast.error(error?.message ?? 'ثبت شد ولی چاپ ناموفق بود');
          }
        }

        onSuccess?.(invoiceId);
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ثبت فاکتور');
      },
      meta: { form },
    }),
  );

  const onSubmit = handleSubmit((values) => {
    if (!values.bankId) {
      toast.error('انتخاب حساب بانکی الزامی است');
      return;
    }

    const staffError = ['sell', 'service', 'repair'].includes(values.type)
      ? rowsError(values.staff)
      : null;
    if (staffError) {
      toast.error(staffError);
      return;
    }

    const payload: CreateOrUpdateInvoiceInput = {
      id: invoice?.id,
      type: values.type,
      repairIsConsumable:
        values.type === 'repair' ? (values.repairIsConsumable ?? false) : undefined,
      customerId: values.customerId ?? undefined,
      staff: ['sell', 'service', 'repair'].includes(values.type) ? rowsToShares(values.staff) : [],
      bankId: values.bankId ?? undefined,
      createdDate: (() => {
        const ymd = values.createdDate || toLocalDateString(new Date());
        const d = parseLocalDate(ymd);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
      })(),
      discount: sanitizeNumber(values.discount) ?? 0,
      paidAmount: sanitizeNumber(values.paidAmount) ?? 0,
      description: values.description.trim() || undefined,
    };

    if (values.type === 'sell' || values.type === 'service' || values.type === 'repair') {
      const cost = sanitizeNumber(values.costAmount);
      if (cost != null && cost >= 0) payload.costAmount = cost;
    }

    if (values.type === 'service' || values.type === 'repair') {
      // Existing invoices send null when the cost is empty so a previously saved cost is removed
      const internalAmount = sanitizeNumber(values.internalCostAmount) ?? 0;
      if (internalAmount > 0) {
        payload.internalCost = {
          supplierId: values.internalCostSupplier?.id ?? null,
          amount: internalAmount,
          description: values.internalCostDescription.trim() || undefined,
        };
      } else if (invoice?.id) {
        payload.internalCost = null;
      }
    }

    if (values.type === 'service') {
      payload.serviceItems = values.serviceItems
        .filter((i) => i.name.trim())
        .map((i) => ({
          name: i.name.trim(),
          price: sanitizeNumber(i.price) ?? 0,
        }));
    } else if (values.type === 'repair') {
      payload.repairItems = values.repairItems
        .filter((i) => i.name.trim())
        .map((i) => ({
          name: i.name.trim(),
          description: i.description.trim(),
          price: sanitizeNumber(i.price) ?? 0,
        }));
      payload.repairToolItems = values.repairToolItems
        .filter((i) => i.partItemId != null && (i.quantity ?? 0) > 0)
        .map((i) => ({
          partItemId: i.partItemId!,
          quantity: sanitizeNumber(i.quantity) ?? 1,
          unitPrice: sanitizeNumber(i.unitPrice) ?? 0,
        }));
    } else if (values.type === 'sell') {
      payload.sellItems = values.sellItems
        .filter((i) => {
          const hasCustom = Boolean(i.isCustom || (!i.productId && i.customName?.trim()));
          const hasProduct = Boolean(i.productId && i.productId > 0);
          return (hasCustom || hasProduct) && (i.qty ?? 0) > 0;
        })
        .map((i) => {
          const qty = sanitizeNumber(i.qty) ?? 1;
          const price = sanitizeNumber(i.price) ?? 0;
          if (i.isCustom || !i.productId) {
            return {
              customName: (i.customName ?? '').trim(),
              qty,
              price,
            };
          }
          return {
            productId: i.productId,
            qty,
            price,
            ...(i.hasSubProducts ? { unitId: i.unitId ?? undefined } : {}),
          };
        });
    } else if (values.type === 'buy') {
      type BuyItemInput = NonNullable<CreateOrUpdateInvoiceInput['buyItems']>[number];

      payload.buyItems = values.buyItems
        .filter((i) => i.productId && (i.qty ?? 0) > 0)
        .map((i) => {
          const qty = sanitizeNumber(i.qty) ?? 1;
          const price = sanitizeNumber(i.price) ?? 0;

          let units: BuyItemInput['units'] | undefined;

          const hasUnitsMeta = Array.isArray(i.unitsMeta) && i.unitsMeta.length > 0;

          if ((i.hasSubProducts || hasUnitsMeta) && qty > 0) {
            const rawUnits = i.unitsMeta ?? [];
            const normalized: NonNullable<BuyItemInput['units']> = [];

            for (let idx = 0; idx < qty; idx++) {
              const meta = rawUnits[idx];

              if (!meta) {
                normalized.push({});
                continue;
              }

              const serial = meta.serialNumber?.trim();
              const desc = meta.description?.trim();

              if (serial || desc) {
                normalized.push({
                  serialNumber: serial ?? null,
                  description: desc ?? null,
                } as any);
              } else {
                normalized.push({} as any);
              }
            }

            if (
              normalized.some(
                (u) => u.serialNumber != null || u.price != null || u.description != null,
              )
            ) {
              units = normalized;
            }
          }

          return {
            productId: i.productId!,
            qty,
            price,
            ...(units ? { units } : {}),
          };
        });
    }

    mutation.mutate(payload);
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="mt-4 flex gap-4">
        <FieldGroup className="w-full max-w-sm space-y-4">
          <InvoiceHeaderFields
            banks={banksList}
            isSubmitting={mutation.isPending}
            isEdit={!!invoice}
            onSubmitIntent={(intent) => {
              setSubmitIntent(intent);
            }}
          />
        </FieldGroup>

        <FieldGroup className="w-full space-y-4">
          <InvoiceItemsSection />
        </FieldGroup>
      </form>
    </FormProvider>
  );
}
