import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { AsyncCombobox, useDebounced } from '@/components/async-combobox';
import { MoneyInput } from '@/components/money-input';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatCustomerName, splitFullName } from '@/lib/customer-name';
import { formatMoney } from '@/lib/purchases/money';
import { queryClient } from '@/query-client';
import { api, apiClient } from '@/server/api/client';

export interface SupplierOption {
  id: number;
  name: string;
  phone?: string | null;
}

export interface ProductOption {
  id: number;
  name: string;
  hasSubProducts: boolean;
  onHand: number;
  avgCost: number;
  lastBoughtPrice: number | null;
  sellPrice: number;
}

// ---------------------------------------------------------------------------
// Supplier
// ---------------------------------------------------------------------------

export function SupplierPicker({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  onClosed,
}: {
  id?: string;
  value: SupplierOption | null;
  onChange: (supplier: SupplierOption | null) => void;
  invalid?: boolean;
  describedBy?: string;
  /** Move focus onward after a choice (also after creating a new supplier) */
  onClosed?: () => void;
}) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim());
  const [createName, setCreateName] = useState<string | null>(null);

  const { data, isFetching } = useQuery({
    ...apiClient.customers.getCustomers.queryOptions({
      input: {
        page: 1,
        pageSize: 20,
        sort: { field: 'id', direction: 'desc' },
        ...(debounced ? { search: debounced } : { filters: { isSupplier: { eq: true } } }),
      },
    }),
    staleTime: 10_000,
  });

  // With a search term show every contact (suppliers first), otherwise only suppliers
  const items: SupplierOption[] = [...(data?.data ?? [])]
    .sort((a, b) => Number(b.isSupplier) - Number(a.isSupplier))
    .map((c) => ({
      id: c.id,
      name: formatCustomerName(c) || '—',
      phone: c.phone,
      isSupplier: c.isSupplier,
    }));

  return (
    <>
      <AsyncCombobox<SupplierOption & { isSupplier?: boolean }>
        id={id}
        selectedLabel={value?.name ?? null}
        placeholder="انتخاب تأمین‌کننده"
        search={search}
        onSearchChange={setSearch}
        items={items}
        loading={isFetching}
        getKey={(s) => s.id}
        renderItem={(s) => (
          <span className="flex items-center justify-between gap-2">
            <span>{s.name}</span>
            <span className="text-[10px] text-muted-foreground" dir="ltr">
              {s.phone ?? ''}
              {!s.isSupplier && <span className="ms-1">(مشتری)</span>}
            </span>
          </span>
        )}
        onSelect={(s) => onChange({ id: s.id, name: s.name, phone: s.phone })}
        onCreate={(name) => setCreateName(name)}
        createLabel={(name) => `تأمین‌کننده جدید «${name}»`}
        emptyText="هنوز تأمین‌کننده‌ای ثبت نشده — نام را بنویسید تا اضافه شود"
        invalid={invalid}
        describedBy={describedBy}
        onClosed={onClosed}
      />
      <CreateSupplierDialog
        name={createName}
        onAfterClose={onClosed}
        onClose={() => setCreateName(null)}
        onCreated={(s) => {
          onChange(s);
          setCreateName(null);
        }}
      />
    </>
  );
}

function CreateSupplierDialog({
  name,
  onClose,
  onCreated,
  onAfterClose,
}: {
  name: string | null;
  onClose: () => void;
  onAfterClose?: () => void;
  onCreated: (supplier: SupplierOption) => void;
}) {
  const formId = useId();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    if (name != null) {
      setFullName(name);
      setPhone('');
    }
  }, [name]);

  const create = useMutation({
    mutationFn: async () => {
      const { firstName, lastName } = splitFullName(fullName);
      return api.customers.createOrUpdateCustomer({
        firstName,
        lastName,
        phone: phone.trim() || null,
        isSupplier: true,
      });
    },
    onSuccess: ({ customer }) => {
      void queryClient.invalidateQueries({ queryKey: apiClient.customers.key() });
      toast.success('تأمین‌کننده اضافه شد');
      onCreated({ id: customer.id, name: formatCustomerName(customer), phone: customer.phone });
    },
    onError: (err: Error) => toast.error(err.message || 'ثبت تأمین‌کننده ناموفق بود'),
  });

  return (
    <Dialog open={name != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-sm"
        dir="rtl"
        // Don't hand focus back to the (closed) picker — an Enter keypress would reopen it
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onAfterClose?.();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (fullName.trim()) create.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>تأمین‌کننده جدید</DialogTitle>
            <DialogDescription>
              فقط نام کافی است؛ بقیه را بعداً از بخش مشتریان کامل کنید.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="my-4">
            <Field>
              <FieldLabel htmlFor={`${formId}-name`}>نام تأمین‌کننده / شرکت</FieldLabel>
              <Input
                id={`${formId}-name`}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoFocus
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-phone`}>شماره تماس (اختیاری)</FieldLabel>
              <Input
                id={`${formId}-phone`}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                dir="ltr"
                inputMode="tel"
                className="text-left"
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" disabled={!fullName.trim() || create.isPending}>
              {create.isPending ? 'در حال ثبت…' : 'افزودن'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Product
// ---------------------------------------------------------------------------

interface ProductRow {
  id: number;
  name: string;
  hasSubProducts: boolean;
  qty: number;
  boughtPrice: number;
  price: number;
  lastBoughtPrice?: number | null;
  unitCount?: number;
}

export function toProductOption(p: ProductRow): ProductOption {
  return {
    id: p.id,
    name: p.name,
    hasSubProducts: !!p.hasSubProducts,
    onHand: p.hasSubProducts ? (p.unitCount ?? p.qty) : p.qty,
    avgCost: p.boughtPrice ?? 0,
    lastBoughtPrice: p.lastBoughtPrice ?? null,
    sellPrice: p.price ?? 0,
  };
}

export function ProductPicker({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  onClosed,
}: {
  id?: string;
  value: ProductOption | null;
  onChange: (product: ProductOption) => void;
  invalid?: boolean;
  describedBy?: string;
  onClosed?: () => void;
}) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim());
  const [createName, setCreateName] = useState<string | null>(null);

  const { data, isFetching } = useQuery({
    ...apiClient.products.getProducts.queryOptions({
      input: {
        page: 1,
        pageSize: 20,
        sort: { field: 'updatedAt', direction: 'desc' },
        ...(debounced ? { search: debounced } : {}),
      },
    }),
    staleTime: 10_000,
  });
  const items = (data?.data ?? []).map((p) => toProductOption(p as ProductRow));

  return (
    <>
      <AsyncCombobox<ProductOption>
        id={id}
        selectedLabel={value?.name ?? null}
        placeholder="انتخاب کالا"
        search={search}
        onSearchChange={setSearch}
        items={items}
        loading={isFetching}
        getKey={(p) => p.id}
        renderItem={(p) => (
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">
              {p.name}
              {p.hasSubProducts && (
                <span className="ms-1 text-[10px] text-muted-foreground">(سریالی)</span>
              )}
            </span>
            <span className="text-[10px] text-muted-foreground">
              موجودی {formatMoney(p.onHand)}
              {' · '}
              آخرین خرید {p.lastBoughtPrice != null ? formatMoney(p.lastBoughtPrice) : '—'}
              {' · '}
              فروش {formatMoney(p.sellPrice)}
            </span>
          </span>
        )}
        onSelect={onChange}
        onCreate={(name) => setCreateName(name)}
        createLabel={(name) => `کالای جدید «${name}»`}
        invalid={invalid}
        describedBy={describedBy}
        onClosed={onClosed}
      />
      <CreateProductDialog
        name={createName}
        onAfterClose={onClosed}
        onClose={() => setCreateName(null)}
        onCreated={(p) => {
          onChange(p);
          setCreateName(null);
        }}
      />
    </>
  );
}

const CATEGORY_OPTIONS = [
  { value: 'new', label: 'نو' },
  { value: 'secondHand', label: 'دسته دوم' },
  { value: 'accessory', label: 'لوازم جانبی' },
] as const;

function CreateProductDialog({
  name,
  onClose,
  onCreated,
  onAfterClose,
}: {
  name: string | null;
  onClose: () => void;
  onAfterClose?: () => void;
  onCreated: (product: ProductOption) => void;
}) {
  const formId = useId();
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState<'new' | 'secondHand' | 'accessory'>('new');
  const [serial, setSerial] = useState(false);
  const [price, setPrice] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (name != null) {
      setProductName(name);
      setPrice(null);
      setSerial(false);
      setError(null);
    }
  }, [name]);

  const create = useMutation({
    mutationFn: () =>
      api.products.createOrUpdateProduct({
        name: productName.trim(),
        category,
        hasSubProducts: serial,
        qty: 0,
        boughtPrice: 0,
        price: price ?? 0,
      }),
    onSuccess: ({ product }) => {
      void queryClient.invalidateQueries({ queryKey: apiClient.products.key() });
      toast.success('کالا اضافه شد');
      onCreated(toProductOption({ ...product, lastBoughtPrice: null }));
    },
    onError: (err: Error) => setError(err.message || 'ثبت کالا ناموفق بود'),
  });

  return (
    <Dialog open={name != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-sm"
        dir="rtl"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onAfterClose?.();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (productName.trim()) create.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>کالای جدید</DialogTitle>
            <DialogDescription>موجودی و قیمت خرید از همین فاکتور خرید ثبت می‌شود.</DialogDescription>
          </DialogHeader>
          <FieldGroup className="my-4">
            <Field>
              <FieldLabel htmlFor={`${formId}-name`}>نام کالا</FieldLabel>
              <Input
                id={`${formId}-name`}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                required
                autoFocus
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-cat`}>دسته</FieldLabel>
              <Select value={category} onValueChange={(v) => setCategory(v as typeof category)}>
                <SelectTrigger id={`${formId}-cat`} className="w-full text-right">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-price`}>قیمت فروش (تومان)</FieldLabel>
              <MoneyInput id={`${formId}-price`} value={price} onChange={setPrice} />
            </Field>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-xs">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={serial}
                onChange={(e) => setSerial(e.target.checked)}
              />
              <span>
                <span className="font-medium">کالای سریالی</span>
                <span className="block text-muted-foreground">
                  هر عدد شماره سریال جدا دارد (مثل گوشی و لپ‌تاپ)
                </span>
              </span>
            </label>
            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" disabled={!productName.trim() || create.isPending}>
              {create.isPending ? 'در حال ثبت…' : 'افزودن کالا'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
