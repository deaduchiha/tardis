import { useParams } from 'react-router';
import { InvoiceDetailView } from '@/components/dashboard/invoices/invoice-detail-view';

function InvoiceDetailPage() {
  const params = useParams();
  const invoiceId = params.invoiceId ? Number(params.invoiceId) : Number.NaN;

  if (!Number.isFinite(invoiceId) || invoiceId < 1) {
    return (
      <div
        className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        dir="rtl"
      >
        شناسه فاکتور نامعتبر است.
      </div>
    );
  }

  return <InvoiceDetailView invoiceId={invoiceId} />;
}

export default InvoiceDetailPage;
