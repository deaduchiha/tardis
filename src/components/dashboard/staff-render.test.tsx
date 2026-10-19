import { describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { JalaliMonthField } from '@/components/jalali-month-field';
import { InvoiceStaffCell } from '@/components/dashboard/invoices/parts/staff-cell';
import PayrollPage from '@/components/dashboard/payroll/payroll';
import StaffList from '@/components/dashboard/staff/staff';
import { StaffSharesEditor } from '@/components/dashboard/staff/staff-shares-editor';
import { apiClient } from '@/server/api/client';

/**
 * Server-render smoke tests: they catch crashes in the render path (bad props, undefined access,
 * wrong data shapes). They cannot click; interactive behaviour is covered by the API tests.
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

const seedStaff = (client: QueryClient) =>
  client.setQueryData(apiClient.employees.options.queryOptions({ input: undefined }).queryKey, {
    success: true,
    data: [
      { id: 1, firstName: 'امیر', lastName: 'احمدی' },
      { id: 2, firstName: 'مهر', lastName: 'رضایی' },
    ],
  });

describe('technician shares editor', () => {
  it('shows each person, their percent, and a valid total', () => {
    const html = withData(
      <StaffSharesEditor
        rows={[
          { employeeId: 1, percent: 50 },
          { employeeId: 2, percent: 50 },
        ]}
        onChange={() => {}}
      />,
      seedStaff,
    );
    expect(html).toContain('امیر');
    expect(html).toContain('مهر');
    expect(html).toContain('مجموع سهم‌ها: ۱۰۰٪');
    expect(html).toContain('تقسیم مساوی'); // two or more people
    expect(html).not.toContain('text-destructive');
  });

  it('flags a split that is not 100% and an empty job', () => {
    const wrong = withData(
      <StaffSharesEditor rows={[{ employeeId: 1, percent: 60 }]} onChange={() => {}} />,
      seedStaff,
    );
    expect(wrong).toContain('مجموع سهم‌ها باید ۱۰۰٪ باشد');
    const empty = withData(<StaffSharesEditor rows={[]} onChange={() => {}} />, seedStaff);
    expect(empty).toContain('بدون کارشناس');
    expect(empty).toContain('افزودن کارشناس');
  });
});

describe('invoice staff cell', () => {
  it('lists technicians with shares only when the job is shared', () => {
    const shared = withData(
      <InvoiceStaffCell
        invoiceId={5}
        type="service"
        status="paid"
        staff={[
          { employeeId: 1, name: 'امیر احمدی', shareBp: 6000 },
          { employeeId: 2, name: 'مهر رضایی', shareBp: 4000 },
        ]}
      />,
    );
    expect(shared).toContain('امیر احمدی');
    expect(shared).toContain('۶۰٪');
    expect(shared).toContain('۴۰٪');

    const solo = withData(
      <InvoiceStaffCell
        invoiceId={6}
        type="sell"
        status="draft"
        staff={[{ employeeId: 1, name: 'امیر احمدی', shareBp: 10000 }]}
      />,
    );
    expect(solo).toContain('امیر احمدی');
    expect(solo).not.toContain('۱۰۰٪');
  });

  it('shows "no staff" for unassigned jobs and a dash for purchases; canceled is not editable', () => {
    expect(
      withData(<InvoiceStaffCell invoiceId={7} type="repair" status="draft" staff={[]} />),
    ).toContain('بدون کارشناس');
    expect(
      withData(<InvoiceStaffCell invoiceId={8} type="buy" status="posted" staff={[]} />),
    ).not.toContain('بدون کارشناس');
    expect(
      withData(<InvoiceStaffCell invoiceId={9} type="service" status="canceled" staff={[]} />),
    ).toContain('disabled');
  });
});

describe('month picker and pages', () => {
  it('month field shows the Shamsi month name', () => {
    const html = withData(<JalaliMonthField value={new Date(2026, 9, 18)} onChange={() => {}} />);
    // 18 Oct 2026 is in Mehr 1405 (the string is year-first and reads month-first right-to-left)
    expect(html).toMatch(/۱۴۰۵ مهر|مهر ۱۴۰۵/);
  });

  it('staff and payroll pages render their loading state without crashing', () => {
    expect(withData(<StaffList />)).toContain('کارمندان');
    expect(withData(<StaffList />)).toContain('تاریخچه‌ای از طرح');
    const payroll = withData(<PayrollPage />);
    expect(payroll).toContain('فیش حقوق');
    expect(payroll).toContain('ساخت پیش‌نویس');
  });
});
