import { RiPencilLine } from '@remixicon/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { StaffSharesEditor } from '@/components/dashboard/staff/staff-shares-editor';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  rowsError,
  rowsToShares,
  sharesToRows,
  type StaffRow,
  type StaffShare,
} from '@/lib/invoice-staff';
import { apiClient } from '@/server/api/client';

const COMMISSION_TYPES = new Set(['sell', 'service', 'repair']);

export interface InvoiceStaffEntry extends StaffShare {
  name: string;
}

const formatPercent = (shareBp: number) =>
  `${new Intl.NumberFormat('fa-IR').format(shareBp / 100)}٪`;

/**
 * Who worked on an existing invoice, with a dialog to change it. Only the assignment is saved,
 * so it is safe on paid invoices and open to admin and accountant alike. Several technicians
 * can share one job.
 */
export function InvoiceStaffCell({
  invoiceId,
  type,
  status,
  staff,
}: {
  invoiceId: number;
  type: string;
  status: string;
  staff: InvoiceStaffEntry[];
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<StaffRow[]>([]);

  const assign = useMutation(
    apiClient.invoices.assignStaff.mutationOptions({
      onSuccess() {
        toast.success('کارشناسان فاکتور ثبت شد');
        setOpen(false);
        queryClient.invalidateQueries();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت کارشناس');
      },
    }),
  );

  if (!COMMISSION_TYPES.has(type)) return <span className="text-xs">-</span>;

  const error = rowsError(rows);

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5 text-xs">
          {staff.length === 0 ? (
            <span className="text-muted-foreground">بدون کارشناس</span>
          ) : (
            staff.map((person) => (
              <p key={person.employeeId} className="truncate">
                {person.name}
                {staff.length > 1 && (
                  <span className="text-muted-foreground"> · {formatPercent(person.shareBp)}</span>
                )}
              </p>
            ))
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          disabled={status === 'canceled'}
          aria-label="ویرایش کارشناسان"
          onClick={() => {
            setRows(sharesToRows(staff));
            setOpen(true);
          }}
        >
          <RiPencilLine className="size-4" />
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle>کارشناسان فاکتور #{invoiceId}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            اگر چند نفر روی این کار بوده‌اند، سود آن بین‌شان تقسیم می‌شود و هر کس پورسانت را فقط روی
            سهم خودش می‌گیرد.
          </p>
          <StaffSharesEditor rows={rows} onChange={setRows} disabled={assign.isPending} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              انصراف
            </Button>
            <Button
              type="button"
              disabled={assign.isPending || error != null}
              onClick={() => assign.mutate({ invoiceIds: [invoiceId], staff: rowsToShares(rows) })}
            >
              ذخیره
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
