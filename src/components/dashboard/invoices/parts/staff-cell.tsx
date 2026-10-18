import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { StaffSelect } from '@/components/dashboard/staff/staff-select';
import { apiClient } from '@/server/api/client';

const COMMISSION_TYPES = ['sell', 'service', 'repair'];

/**
 * Inline «کارشناس مسئول» editor for an existing invoice. Only the assignment changes,
 * so it is safe on paid invoices and open to admin and accountant alike.
 */
export function InvoiceStaffCell({
  invoiceId,
  type,
  status,
  staffId,
  className,
}: {
  invoiceId: number;
  type: string;
  status: string;
  staffId: number | null;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const assign = useMutation(
    apiClient.invoices.assignStaff.mutationOptions({
      onSuccess() {
        toast.success('کارشناس فاکتور ثبت شد');
        queryClient.invalidateQueries();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت کارشناس');
      },
    }),
  );

  if (!COMMISSION_TYPES.includes(type)) return <span className="text-xs">-</span>;

  return (
    <StaffSelect
      className={className}
      value={staffId}
      disabled={assign.isPending || status === 'canceled'}
      onChange={(next) => assign.mutate({ invoiceIds: [invoiceId], staffId: next })}
    />
  );
}
