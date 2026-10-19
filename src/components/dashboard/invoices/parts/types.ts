import type { SupplierOption } from '@/components/dashboard/purchases/pickers';
import type { ApiClientInputs, ApiClientOutputs } from '@/server/api/client';
import { sharesToRows, type StaffRow, type StaffShare } from '@/lib/invoice-staff';
import { formatDateForInput } from '@/lib/utils';

export type InvoiceListItem = ApiClientOutputs['invoices']['getInvoices']['data'][number];
export type InvoiceDetail = ApiClientOutputs['invoices']['getInvoice'];
/** Invoice as returned by getInvoice (same shape as list item when API includes customer). */
export type InvoiceDetailInvoice = InvoiceDetail['invoice'];
export type CreateOrUpdateInvoiceInput = ApiClientInputs['invoices']['createOrUpdateInvoice'];

export type InvoiceType = CreateOrUpdateInvoiceInput['type'];

export interface ServiceItemValue {
  name: string;
  price: number | null;
}

export interface RepairItemValue {
  name: string;
  description: string;
  price: number | null;
}

export interface RepairToolItemValue {
  partItemId: number | null;
  partLabel?: string | null;
  serial?: string | null;
  quantity: number | null;
  /** Sell price on the part line (قیمت واحد). */
  unitPrice: number | null;
  /**
   * Buy / cost price of the selected part.
   * Used to fill invoice costAmount (هزینه‌شده). Not sent to the API.
   */
  unitCost?: number | null;
}

export interface TradeItemValue {
  productId: number | null;
  qty: number | null;
  price: number | null;
  /**
   * Free-text متفرقه sell line (no catalog product / no stock).
   * When true, `customName` is sent instead of `productId`.
   */
  isCustom?: boolean;
  /** Typed product name for متفرقه lines. */
  customName?: string | null;
  /**
   * Original quantity from the saved invoice (edit mode).
   * Used on the frontend to show the correct available stock:
   * effectiveAvailable = currentProduct.qty + initialQty.
   * This field is never sent to the API.
   */
  initialQty?: number | null;
  /**
   * Optional physical unit (sub-product / serial) selected for this row.
   * Used only for sell invoices with products that have sub-products.
   * This field is mapped to unitId in the API input when present.
   */
  unitId?: number | null;
  /**
   * Whether this row's product is managed via sub-products (serials).
   * Set on product select from the products list (synchronous),
   * so validation does not depend on async product fetches.
   */
  hasSubProducts?: boolean | null;
  /** From getInvoice when editing; shown until getProductUnits resolves. */
  unitSerialNumber?: string | null;
  unitDescription?: string | null;
  /**
   * Bought / cost price of the selected sub-product unit.
   * Used to fill invoice costAmount (قیمت هزینه‌شده). Not sent to the API.
   */
  unitBoughtPrice?: number | null;
  /** Product-level acquisition cost for an ordinary catalog product. */
  productBoughtPrice?: number | null;
  /**
   * For buy invoices with products that have sub-products:
   * optional array of per-unit metadata (serial, description) to create
   * physical units with richer details.
   */
  unitsMeta?: {
    serialNumber: string | null;
    description: string | null;
  }[];
}

export interface InvoiceFormValues {
  costSource?: 'manual' | 'derived';
  type: InvoiceType;
  repairIsConsumable: boolean;
  customerId: number | null;
  /** Technicians who worked on it and their shares (commission basis) */
  staff: StaffRow[];
  bankId: number | null;
  createdDate: string;
  discount: number | null;
  paidAmount: number | null;
  /** Optional cost amount; only for sell, service, repair. */
  costAmount: number | null;
  /** Internal supplier cost (service, repair). Saved as a linked supplier bill; never shown to the customer. */
  internalCostAmount: number | null;
  internalCostSupplier: SupplierOption | null;
  internalCostDescription: string;
  description: string;
  serviceItems: ServiceItemValue[];
  repairItems: RepairItemValue[];
  repairToolItems: RepairToolItemValue[];
  sellItems: TradeItemValue[];
  buyItems: TradeItemValue[];
}

export function mapDetailToValues(
  invoice: InvoiceListItem | undefined,
  detail: InvoiceDetail | undefined,
): InvoiceFormValues {
  const baseType = (invoice?.type as InvoiceType) ?? 'sell';

  const base: InvoiceFormValues = {
    type: baseType,
    costSource: invoice?.costSource ?? 'derived',
    repairIsConsumable: !!invoice?.repairIsConsumable,
    customerId: invoice?.customerId ?? null,
    staff: sharesToRows((invoice as { staff?: StaffShare[] } | undefined)?.staff ?? []),
    bankId: invoice?.bankId ?? null,
    createdDate: formatDateForInput(invoice?.createdDate ?? new Date()),
    discount: invoice?.discount ?? 0,
    paidAmount: invoice?.paidAmount ?? 0,
    costAmount: (invoice as { costAmount?: number | null })?.costAmount ?? null,
    internalCostAmount: null,
    internalCostSupplier: null,
    internalCostDescription: '',
    description: invoice?.description ?? '',
    serviceItems: [],
    repairItems: [],
    repairToolItems: [],
    sellItems:
      baseType === 'sell'
        ? [
            {
              productId: null,
              isCustom: false,
              customName: null,
              qty: 1,
              price: null,
              initialQty: null,
            },
          ]
        : [],
    buyItems: [],
  };

  if (!detail) return base;

  const serviceItems: ServiceItemValue[] = [];
  const repairItems: RepairItemValue[] = [];
  const sellItems: TradeItemValue[] = [];
  const buyItems: TradeItemValue[] = [];

  const repairToolItems: RepairToolItemValue[] = (
    (
      detail as {
        repairToolItems?: {
          partItemId: number;
          quantity: number;
          unitPrice: number;
          cost?: number | null;
          serial?: string | null;
          partName?: string;
          partLabel?: string;
        }[];
      }
    ).repairToolItems ?? []
  ).map((t) => ({
    partItemId: t.partItemId,
    quantity: t.quantity,
    unitPrice: t.unitPrice,
    unitCost: t.cost ?? null,
    serial: t.serial ?? null,
    partLabel: t.partLabel ?? (t.serial ? `${t.partName} — ${t.serial}` : t.partName) ?? null,
  }));

  for (const item of detail.items) {
    if (item.kind === 'service') {
      serviceItems.push({
        name: item.name ?? '',
        price: item.price ?? 0,
      });
    } else if (item.kind === 'repair') {
      repairItems.push({
        name: item.name ?? '',
        description: item.description ?? '',
        price: item.price ?? 0,
      });
    } else if (item.kind === 'sell') {
      const hasProduct = item.productId != null && item.productId > 0;
      if (!hasProduct) {
        sellItems.push({
          productId: null,
          isCustom: true,
          customName: item.productName?.trim() || item.name?.trim() || '',
          qty: item.qty ?? 1,
          price: item.price ?? 0,
          initialQty: item.qty ?? 1,
        });
      } else {
        const hasSubFlag = (item as any).hasSubProducts;
        sellItems.push({
          productId: item.productId ?? null,
          isCustom: false,
          customName: null,
          qty: item.qty ?? 1,
          price: item.price ?? 0,
          initialQty: item.qty ?? 1,
          unitId: (item as any).unitId ?? null,
          hasSubProducts:
            hasSubFlag != null ? Boolean(hasSubFlag) : ((item as any).unitId ?? null) != null,
          unitSerialNumber: (item as any).unitSerialNumber ?? null,
          unitDescription: (item as any).unitDescription ?? null,
          unitBoughtPrice: (item as any).unitBoughtPrice ?? null,
          productBoughtPrice: (item as any).productBoughtPrice ?? null,
        });
      }
    } else if (item.kind === 'buy') {
      const units = (item as any).units as
        | {
            serialNumber: string | null;
            description: string | null;
          }[]
        | undefined;

      const hasUnits = Array.isArray(units) && units.length > 0;
      const hasSubFlag = (item as any).hasSubProducts;

      buyItems.push({
        productId: item.productId ?? null,
        qty: item.qty ?? 1,
        price: item.price ?? 0,
        initialQty: item.qty ?? 1,
        // If we have any attached units and product is marked as serial-based,
        // treat this row as sub-product based.
        hasSubProducts: hasSubFlag != null ? Boolean(hasSubFlag) : hasUnits,
        unitsMeta: hasUnits
          ? units.map((u) => ({
              serialNumber: u.serialNumber ?? null,
              description: u.description ?? null,
            }))
          : undefined,
      });
    }
  }

  return {
    ...base,
    costSource: detail.invoice.costSource,
    repairIsConsumable:
      detail.invoice != null ? !!detail.invoice.repairIsConsumable : base.repairIsConsumable,
    costAmount:
      detail.invoice != null
        ? ((detail.invoice as { costAmount?: number | null }).costAmount ?? null)
        : base.costAmount,
    internalCostAmount: detail.jobCost?.internalCost?.amount ?? null,
    internalCostSupplier: detail.jobCost?.internalCost?.supplierId
      ? {
          id: detail.jobCost.internalCost.supplierId,
          name: detail.jobCost.internalCost.supplierName ?? '',
        }
      : null,
    internalCostDescription: detail.jobCost?.internalCost?.description ?? '',
    serviceItems,
    repairItems,
    repairToolItems,
    sellItems: sellItems.length ? sellItems : base.sellItems,
    buyItems,
  };
}

export function sanitizeNumber(value: number | null | undefined): number | undefined {
  if (value == null) return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
}
