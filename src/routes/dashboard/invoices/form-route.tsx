import { RiArrowRightLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import InvoiceForm from '@/components/dashboard/invoices/invoice-form';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/server/api/client';

function InvoiceFormPage() {
  const navigate = useNavigate();
  const params = useParams();
  const invoiceId = params.invoiceId ? Number(params.invoiceId) : undefined;

  const { data } = useQuery(
    invoiceId
      ? apiClient.invoices.getInvoice.queryOptions({
          input: { id: invoiceId },
        })
      : {
          queryKey: ['invoices', 'detail', 'new-page'],
          queryFn: async () => undefined,
          enabled: false,
        },
  );

  const invoice = data?.invoice;

  // Purchases are edited in their own form
  if (invoice?.type === 'buy')
    return <Navigate to={`/dashboard/purchases/${invoice.id}/edit`} replace />;

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="-ms-2 h-8 px-2 text-muted-foreground">
          <Link to="/dashboard/invoices" className="gap-1.5">
            <RiArrowRightLine className="size-4" />
            لیست فاکتورها
          </Link>
        </Button>
        <h1 className="text-lg font-semibold tracking-tight">
          {invoice ? `ویرایش فاکتور #${invoice.id}` : 'افزودن فاکتور جدید'}
        </h1>
      </div>

      <InvoiceForm
        invoice={invoice}
        onSuccess={(id) => {
          navigate(`/dashboard/invoices/${id}`);
        }}
      />
    </div>
  );
}

export default InvoiceFormPage;
