import { describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { JalaliDateField } from '@/components/jalali-date-field';
import { PurchaseForm } from './purchase-form';

function renderWithProviders(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('JalaliDateField component', () => {
  it('renders a formatted Persian date string', () => {
    // 2026-10-19 is around 1405-07-28
    const testDate = new Date('2026-10-19T12:00:00Z');
    const html = renderToStaticMarkup(
      <JalaliDateField value={testDate} onChange={() => {}} id="test-date" />,
    );
    expect(html).toContain('id="test-date"');
    // Check Persian year digits ۱۴۰۵
    expect(html).toContain('۱۴۰۵');
  });

  it('renders placeholder when value is null or undefined', () => {
    const html = renderToStaticMarkup(
      <JalaliDateField
        value={null}
        onChange={() => {}}
        placeholder="انتخاب تاریخ فاکتور"
      />,
    );
    expect(html).toContain('انتخاب تاریخ فاکتور');
    expect(html).toContain('text-muted-foreground');
  });

  it('renders with aria-invalid when invalid is set', () => {
    const html = renderToStaticMarkup(
      <JalaliDateField
        value={new Date()}
        onChange={() => {}}
        aria-invalid={true}
      />,
    );
    expect(html).toContain('aria-invalid="true"');
  });
});

describe('PurchaseForm UI render smoke tests', () => {
  it('renders empty purchase creation form with Jalali date pickers and controls', () => {
    const html = renderWithProviders(<PurchaseForm onSaved={() => {}} />);

    // Header & Section titles
    expect(html).toContain('اطلاعات خرید');
    expect(html).toContain('اقلام خرید');

    // Persian date fields
    expect(html).toContain('تاریخ خرید');
    expect(html).toContain('تاریخ پرداخت اولیه');

    // Bank and line controls
    expect(html).toContain('پرداخت از حساب');
    expect(html).toContain('افزودن ردیف کالا');
    expect(html).toContain('ثبت خرید');
  });

  it('renders edit mode purchase form with prefilled values', () => {
    const mockPurchase = {
      id: 42,
      revision: 1,
      status: 'draft' as const,
      paymentStatus: 'unpaid' as const,
      createdDate: new Date('2026-03-01'),
      postedAt: null,
      discount: 10_000,
      totalPrice: 200_000,
      paidAmount: 0,
      remaining: 200_000,
      bank: null,
      supplier: { id: 7, name: 'تأمین‌کننده تست', phone: '09121234567' },
      description: 'یادداشت خرید تست',
      payments: [],
      lines: [
        {
          id: 101,
          type: 'product' as const,
          productId: 5,
          productName: 'کالای تست',
          qty: 2,
          unitCost: 105_000,
          total: 210_000,
          newSellPrice: 150_000,
          currentSellPrice: 140_000,
          hasSubProducts: false,
          units: [],
          serials: [],
        },
      ],
    };

    const html = renderWithProviders(
      <PurchaseForm purchase={mockPurchase as any} onSaved={() => {}} />,
    );

    expect(html).toContain('اطلاعات خرید');
    expect(html).toContain('ذخیره تغییرات');
    expect(html).toContain('تأمین‌کننده تست');
  });
});
