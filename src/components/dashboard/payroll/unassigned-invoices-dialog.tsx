import { useQuery } from '@tanstack/react-query';
import { InvoiceStaffCell } from '@/components/dashboard/invoices/parts/staff-cell';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiClient } from '@/server/api/client';

const TYPE_LABELS: Record<string, string> = {
  sell: 'فروش',
  service: 'سرویس / نصب',
  repair: 'تعمیر',
};

/** Paid jobs of the month nobody is responsible for. Assigning here makes them count in payroll. */
export function UnassignedInvoicesDialog({
  day,
  open,
  onOpenChange,
}: {
  day: Date;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data, isLoading } = useQuery({
    ...apiClient.payroll.unassignedInvoices.queryOptions({ input: { day } }),
    enabled: open,
  });
  const rows = data?.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" dir="rtl">
        <DialogHeader>
          <DialogTitle>فاکتورهای بدون کارشناس این ماه</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          این فاکتورها پرداخت‌شده‌اند اما کارشناسی ندارند، پس در پورسانت هیچ‌کس حساب نمی‌شوند. کارشناس
          را انتخاب کنید؛ پس از آن فیش ماه را دوباره بسازید.
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>فاکتور</TableHead>
              <TableHead>نوع</TableHead>
              <TableHead>مشتری</TableHead>
              <TableHead>مبلغ</TableHead>
              <TableHead className="w-56">کارشناس</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  در حال بارگذاری…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  همه فاکتورهای این ماه کارشناس دارند
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>#{row.id}</TableCell>
                <TableCell>{TYPE_LABELS[row.type] ?? row.type}</TableCell>
                <TableCell>{row.customerName ?? '—'}</TableCell>
                <TableCell>{new Intl.NumberFormat('fa-IR').format(row.totalPrice)}</TableCell>
                <TableCell>
                  <InvoiceStaffCell
                    invoiceId={row.id}
                    type={row.type}
                    status={row.status}
                    staffId={null}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DialogContent>
    </Dialog>
  );
}
