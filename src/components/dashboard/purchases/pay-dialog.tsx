import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { JalaliDateField } from '@/components/jalali-date-field';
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
import { formatDateForInput, parseLocalDate, toLocalDateString } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatMoney } from '@/lib/purchases/money';
import { queryClient } from '@/query-client';
import { api, apiClient } from '@/server/api/client';

export interface PayTarget {
  id: number;
  remaining: number;
  paidAmount: number;
  bankId: number | null;
  mode?: 'payment' | 'refund';
  supplierName?: string | null;
}

/** Pay all or part of what is owed on a purchase. */
function PaymentForm({ target, onClose }: { target: PayTarget | null; onClose: () => void }) {
  const formId = useId();
  const [amount, setAmount] = useState<number | null>(() =>
    target?.mode === 'refund' ? target.paidAmount : (target?.remaining ?? null),
  );
  const [bankId, setBankId] = useState<number | null>(() => target?.bankId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [paidAt, setPaidAt] = useState(() => formatDateForInput(new Date()));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  const refund = target?.mode === 'refund';

  const { data: banksData } = useQuery({
    ...apiClient.banks.getBanks.queryOptions({
      input: { page: 1, pageSize: 100, sort: { field: 'id', direction: 'desc' } },
    }),
    enabled: target != null,
  });

  const pay = useMutation({
    mutationFn: () =>
      api.purchases.payments.record({
        id: target!.id,
        kind: refund ? 'refund' : 'payment',
        amount: amount!,
        bankId: bankId!,
        paidAt: parseLocalDate(paidAt),
        reference: reference || undefined,
        notes: notes || undefined,
        clientRequestId: requestId,
      }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: apiClient.purchases.key() });
      void queryClient.invalidateQueries({ queryKey: apiClient.banks.key() });
      void queryClient.invalidateQueries({ queryKey: apiClient.invoices.key() });
      toast.success(
        refund
          ? 'استرداد ثبت شد'
          : r.remaining > 0
            ? `پرداخت ثبت شد؛ مانده ${formatMoney(r.remaining)} تومان`
            : 'خرید کامل تسویه شد',
      );
      onClose();
    },
    onError: (err: Error) => setError(err.message || 'ثبت پرداخت ناموفق بود'),
  });

  const invalid =
    amount == null ||
    amount <= 0 ||
    !bankId ||
    !paidAt ||
    (target != null && amount > (refund ? target.paidAmount : target.remaining));

  return (
    <Dialog open={target != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm" dir="rtl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalid) pay.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {refund ? 'استرداد خرید #' : 'پرداخت خرید #'}
              {target?.id.toLocaleString('fa-IR')}
            </DialogTitle>
            <DialogDescription>
              {target?.supplierName ? `به ${target.supplierName} · ` : ''}
              مانده: <strong className=" s">{formatMoney(target?.remaining)}</strong> تومان
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="my-4">
            <Field data-invalid={invalid}>
              <FieldLabel htmlFor={`${formId}-amount`}>مبلغ پرداخت (تومان)</FieldLabel>
              <MoneyInput
                id={`${formId}-amount`}
                value={amount}
                onChange={setAmount}
                autoFocus
                aria-invalid={invalid || undefined}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setAmount(target?.remaining ?? null)}
                >
                  کل مانده
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setAmount(Math.round((target?.remaining ?? 0) / 2))}
                >
                  نصف
                </Button>
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-bank`}>از حساب</FieldLabel>
              <Select
                value={bankId ? String(bankId) : ''}
                onValueChange={(v) => setBankId(Number(v))}
              >
                <SelectTrigger id={`${formId}-bank`} className="w-full text-right">
                  <SelectValue placeholder="انتخاب حساب" />
                </SelectTrigger>
                <SelectContent>
                  {(banksData?.data ?? []).map((b) => (
                    <SelectItem key={b.id} value={String(b.id)}>
                      {b.name} ({formatMoney(b.balance)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-date`}>تاریخ</FieldLabel>
              <JalaliDateField
                id={`${formId}-date`}
                value={paidAt ? parseLocalDate(paidAt) : new Date()}
                onChange={(d) => setPaidAt(toLocalDateString(d))}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-ref`}>شماره پیگیری</FieldLabel>
              <Input
                id={`${formId}-ref`}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${formId}-notes`}>یادداشت</FieldLabel>
              <Input
                id={`${formId}-notes`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" disabled={invalid || pay.isPending}>
              {pay.isPending ? 'در حال ثبت…' : 'ثبت پرداخت'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PayPurchaseDialog(props: { target: PayTarget | null; onClose: () => void }) {
  return (
    <PaymentForm
      key={props.target ? `${props.target.id}-${props.target.mode ?? 'payment'}` : 'closed'}
      {...props}
    />
  );
}
