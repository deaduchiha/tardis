import { describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';

mock.module('@/hooks/use-permission', () => ({
  usePermission: () => true,
}));

const BanksPage = (await import('@/components/dashboard/banks/banks')).default;
const ChecksPage = (await import('@/components/dashboard/checks/checks')).default;
const CustomersPage = (await import('@/components/dashboard/customers/customers')).default;
const ProductsPage = (await import('@/components/dashboard/products/products')).default;

/**
 * Server-render smoke tests for core dashboard pages.
 * Catch crashes in the render path (bad props, undefined access, wrong data shapes).
 * Interactive flows are covered by API integration tests.
 */
function withData(node: React.ReactNode, seed?: (client: QueryClient) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed?.(client);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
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
});
