import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/server/api/client';

/** Prints the payslip on the host's thermal printer: employee copy, plus a store copy on request. */
export function PayslipPrintButton({ payslipId }: { payslipId: number }) {
  const print = useMutation(
    apiClient.printers.printPayslip.mutationOptions({
      onSuccess() {
        toast.success('فیش به چاپگر ارسال شد');
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در چاپ فیش');
      },
    }),
  );

  return (
    <div className="flex gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={print.isPending}
        onClick={() => print.mutate({ id: payslipId, copies: 1 })}
      >
        چاپ فیش
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={print.isPending}
        onClick={() => print.mutate({ id: payslipId, copies: 2 })}
      >
        چاپ دو نسخه
      </Button>
    </div>
  );
}
