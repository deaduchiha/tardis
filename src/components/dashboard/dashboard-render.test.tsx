import type { AuthUser } from '@/server/utils/session';
import { describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { apiClient } from '@/server/api/client';

mock.module('@/hooks/use-permission', () => ({
  usePermission: () => true,
}));

const BanksPage = (await import('@/components/dashboard/banks/banks')).default;
const ChecksPage = (await import('@/components/dashboard/checks/checks')).default;
const CustomersPage = (await import('@/components/dashboard/customers/customers')).default;
const ProductsPage = (await import('@/components/dashboard/products/products')).default;
const AnalyticsPage = (await import('@/components/dashboard/analytics/analytics')).default;
const InvoicesPage = (await import('@/components/dashboard/invoices/invoices')).default;
const { DashboardHomeView } = await import('@/components/dashboard/home/dashboard-home');

/**
 * Server-render smoke tests for core dashboard pages.
 * Catch crashes in the render path (bad props, undefined access, wrong data shapes).
 * Interactive flows are covered by API integration tests.
 */
function withData(node: React.ReactNode, seed?: (client: QueryClient) => void, route = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed?.(client);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockUser(role: AuthUser['role'], name: string): AuthUser {
  return {
    id: 1,
    name,
    role,
    username: role,
    phoneNumber: '09000000000',
  } as AuthUser;
}

describe('dashboard page render smoke tests', () => {
  it('banks page renders title and empty/loading state without crashing', () => {
    const html = withData(<BanksPage />);
    expect(html).toContain('مدیریت حساب‌های بانکی');
    expect(html).toContain('نام حساب');
  });

  it('checks page renders title and list chrome without crashing', () => {
    const html = withData(<ChecksPage />);
    expect(html).toContain('چک');
    expect(html).toContain('ثبت چک');
  });

  it('customers page renders directory chrome without crashing', () => {
    const html = withData(<CustomersPage />);
    expect(html).toContain('مدیریت مشتریان');
    expect(html).toContain('افزودن مشتری');
    expect(html).toContain('جستجو مشتریان');
  });

  it('products page renders catalog chrome without crashing', () => {
    const html = withData(<ProductsPage />);
    expect(html).toMatch(/محصولات/);
    expect(html).toContain('جستجو محصولات');
  });

  it('analytics page renders clarity sections and receivables tab without crashing', () => {
    const html = withData(<AnalyticsPage />);
    expect(html).toContain('تحلیل عملکرد فروشگاه');
    expect(html).toContain('طلب و بدهی');
    expect(html).toContain('فروش و خدمات بازه');
    expect(html).toContain('کل طلب از مشتریان');
    expect(html).toContain('فاکتورها بر اساس «تاریخ ایجاد» در بازه قرار می‌گیرند.');
  });

  it('restores invoice creation-date filters from the URL and includes them in the query', () => {
    let client: QueryClient | undefined;
    const html = withData(
      <InvoicesPage />,
      (queryClient) => {
        client = queryClient;
      },
      '/dashboard/invoices?from=2026-10-22&to=2026-10-22',
    );
    expect(html).toContain('بازهٔ تاریخ ایجاد فاکتور');
    expect(html).toContain('پاک کردن بازه');
    const query = apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 50,
        sort: { field: 'id', direction: 'desc' },
        excludeTypes: ['buy'],
        filters: {
          createdDate: { from: '2026-10-21T20:30:00.000Z', to: '2026-10-22T20:29:59.000Z' },
        },
      },
    });
    expect(client?.getQueryState(query.queryKey)).toBeDefined();
  });
});

describe('dashboard home executive cockpit', () => {
  it('admin cockpit shows invoice KPIs, primary actions, and shortcuts', () => {
    const html = withData(<DashboardHomeView user={mockUser('admin', 'علی ادمین')} />);
    expect(html).toContain('علی ادمین');
    expect(html).toContain('فاکتور جدید');
    expect(html).toContain('خرید جدید');
    expect(html).toContain('فاکتورهای امروز');
    expect(html).toContain('روند ۷ روز اخیر');
    expect(html).toContain('میانبرها');
    expect(html).toContain('وضعیت فروشگاه');
    expect(html).toContain('فعالیت اخیر');
  });

  it('accountant cockpit shows sales KPIs without technician actions', () => {
    const html = withData(<DashboardHomeView user={mockUser('accountant', 'سارا حسابدار')} />);
    expect(html).toContain('سارا حسابدار');
    expect(html).toContain('فاکتور جدید');
    expect(html).toContain('فروش و درآمد امروز');
    expect(html).not.toContain('درخواست تعمیر جدید');
    expect(html).toContain('حسابدار');
  });

  it('technician cockpit shows repair KPIs and workshop actions', () => {
    const html = withData(<DashboardHomeView user={mockUser('technician', 'رضا تکنسین')} />);
    expect(html).toContain('رضا تکنسین');
    expect(html).toContain('درخواست تعمیر جدید');
    expect(html).toContain('ثبت مصرف کارگاه');
    expect(html).toContain('در انتظار بررسی');
    expect(html).toContain('پذیرفته‌شده');
    expect(html).not.toContain('فاکتور جدید');
  });
});
