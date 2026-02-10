import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import InvoiceForm from '@/components/dashboard/invoices/invoice-form'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { apiClient } from '@/server/api/client'

function InvoiceFormPage() {
  const navigate = useNavigate()
  const params = useParams()
  const invoiceId = params.invoiceId ? Number(params.invoiceId) : undefined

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
  )

  const invoice = data?.invoice

  return (
    <Card className="w-full text-right">
      <CardHeader>
        <CardTitle>
          {invoice ? `ویرایش فاکتور #${invoice.id}` : 'افزودن فاکتور جدید'}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <InvoiceForm
          invoice={invoice}
          onSuccess={() => {
            navigate('/dashboard/invoices')
          }}
        />
      </CardContent>
    </Card>
  )
}

export default InvoiceFormPage
