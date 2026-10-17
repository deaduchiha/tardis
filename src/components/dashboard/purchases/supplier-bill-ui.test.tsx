import type { ApiClientOutputs } from '@/server/api/client';
import { expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { renderToString } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { apiClient } from '@/server/api/client';
import { InvoiceHeaderFields } from '../invoices/parts/invoice-header-fields';
import { mapDetailToValues } from '../invoices/parts/types';
import { PurchaseDetail } from './purchase-detail';

function renderPage(page: React.ReactNode, client = new QueryClient()) {
  const router = createMemoryRouter(
    [{ id: 'dashboard', path: '/', element: page, loader: () => ({ user: { role: 'admin' } }) }],
    {
      hydrationData: { loaderData: { dashboard: { user: { role: 'admin' } } } },
    },
  );
  const html = renderToString(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  router.dispose();
  client.clear();
  return html;
}

it('renders part and service bill lines with the correct inventory and job links', () => {
  const client = new QueryClient();
  const product = {
    type: 'product',
    id: 1,
    productId: 4,
    productName: 'Console',
    qty: 1,
    unitCost: 100,
    total: 100,
    units: [],
  };
  const p = {
    id: 5,
    revision: 0,
    status: 'posted',
    paymentStatus: 'unpaid',
    createdDate: new Date(),
    postedAt: new Date(),
    discount: 0,
    totalPrice: 300,
    paidAmount: 0,
    remaining: 300,
    bank: null,
    supplier: null,
    description: null,
    payments: [],
    lines: [
      product,
      { ...product, type: 'part', id: 2, productId: null, partId: 9, productName: 'Battery' },
      {
        ...product,
        type: 'service',
        id: 3,
        productId: null,
        productName: 'Outsourced work',
        jobInvoiceId: 8,
      },
    ],
  } as unknown as ApiClientOutputs['purchases']['get'];
  client.setQueryData(apiClient.purchases.get.queryOptions({ input: { id: 5 } }).queryKey, p);
  const html = renderPage(<PurchaseDetail id={5} />, client);
  expect(html).toContain('/dashboard/products/4');
  expect(html).toContain('/dashboard/parts/9');
  expect(html).toContain('/dashboard/invoices/8');
  expect(html).not.toContain('/dashboard/products/null');
  expect(html).toContain('تاریخچه پرداخت و استرداد');
});

function DerivedJobForm() {
  const values = {
    ...mapDetailToValues(undefined, undefined),
    type: 'repair' as const,
    costSource: 'derived' as const,
  };
  const form = useForm({ defaultValues: values });
  return (
    <FormProvider {...form}>
      <InvoiceHeaderFields banks={[]} isEdit={false} isSubmitting={false} />
    </FormProvider>
  );
}
it('shows derived job cost guidance and hides manual cost and consumable expense inputs on new jobs', () => {
  const html = renderPage(<DerivedJobForm />);
  expect(html).toContain('هزینه قطعات و خدمات تأمین‌کننده');
  expect(html).not.toContain('مبلغ هزینه‌شده (اختیاری)');
  expect(html).not.toContain('invoice-repair-consumable');
});
