import { describe, expect, it } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { JalaliMonthField } from '@/components/jalali-month-field';
import { InvoiceStaffCell } from '@/components/dashboard/invoices/parts/staff-cell';
import PayrollPage from '@/components/dashboard/payroll/payroll';
import { splitAmountEqually } from '@/components/dashboard/payroll/payroll-format';
import { PayslipPaymentsSection } from '@/components/dashboard/payroll/payslip-payments-section';
import StaffList from '@/components/dashboard/staff/staff';
import { StaffSharesEditor } from '@/components/dashboard/staff/staff-shares-editor';
import { PayslipReceiptBody } from '@/server/api/handlers/invoice-templates/payslip-print';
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

describe('multi-stage payroll payments UI & print', () => {
  it('splitAmountEqually distributes amounts evenly and preserves exact total', () => {
    expect(splitAmountEqually(10_000_000, 2)).toEqual([5_000_000, 5_000_000]);
    expect(splitAmountEqually(10_000_000, 3)).toEqual([3_333_333, 3_333_333, 3_333_334]);
    expect(splitAmountEqually(500_000, 1)).toEqual([500_000]);
    expect(splitAmountEqually(0, 2)).toEqual([0, 0]);
  });

  it('renders PayslipReceiptBody with multi-stage payments, notes, bonus, and remaining balance', () => {
    const html = renderToStaticMarkup(
      <PayslipReceiptBody
        formNumber={12}
        periodLabel="آبان ۱۴۰۵"
        paymentDate="۱۴۰۵/۰۸/۳۰"
        paymentMethodLabel="چندمرحله‌ای"
        employeeName="الهام رضایی"
        fatherName="محمد"
        nationalId="0011223344"
        department="فروش"
        baseSalary={15_000_000}
        commissionLines={[]}
        bonus={0}
        bonusNote=""
        deductions={0}
        deductionNote=""
        netAmount={15_000_000}
        paidSalaryTotal={10_000_000}
        paidBonusTotal={1_500_000}
        remainingAmount={5_000_000}
        payments={[
          {
            stage: 1,
            kind: 'salary',
            date: '۱۴۰۵/۰۸/۱۰',
            amount: 4_000_000,
            methodLabel: 'نقدی',
            note: 'علی‌الحساب',
            reference: '',
          },
          {
            stage: 2,
            kind: 'salary',
            date: '۱۴۰۵/۰۸/۲۰',
            amount: 6_000_000,
            methodLabel: 'واریز بانکی',
            note: 'مرحله دوم',
            reference: '9988',
          },
          {
            stage: null,
            kind: 'bonus',
            date: '۱۴۰۵/۰۸/۲۵',
            amount: 1_500_000,
            methodLabel: 'واریز بانکی',
            note: 'پاداش عملکرد',
            reference: '',
          },
        ]}
        copyLabel="نسخه کارمند"
      />,
    );
    expect(html).toContain('مراحل واریز و پرداخت');
    expect(html).toContain('مرحله ۱');
    expect(html).toContain('مرحله ۲');
    expect(html).toContain('علی‌الحساب');
    expect(html).toContain('پاداش عملکرد');
    expect(html).toContain('مانده قابل پرداخت');
  });

  it('renders PayslipPaymentsSection with chronological stages, bonus badge, and multi-stage toggle', () => {
    const html = withData(
      <PayslipPaymentsSection
        slip={{ id: 1, netAmount: 15_000_000, status: 'finalized' }}
        banks={[{ id: 1, name: 'بانک ملی', balance: 50_000_000 }]}
        payments={[
          {
            id: 10,
            amount: 5_000_000,
            kind: 'salary',
            method: 'bank_transfer',
            bankId: 1,
            bankName: 'بانک ملی',
            paidAt: new Date('2026-11-10T10:00:00Z'),
            reference: 'REF-100',
            notes: 'مرحله اول',
            status: 'active',
          },
          {
            id: 11,
            amount: 1_000_000,
            kind: 'bonus',
            method: 'cash',
            bankId: 1,
            bankName: 'بانک ملی',
            paidAt: new Date('2026-11-15T10:00:00Z'),
            reference: null,
            notes: 'پاداش تشویقی',
            status: 'active',
          },
        ]}
        onRefresh={() => {}}
        onRequestVoidPayment={() => {}}
      />,
    );
    expect(html).toContain('مراحل واریز ثبت‌شده');
    expect(html).toContain('مرحله اول');
    expect(html).toContain('پاداش تشویقی');
    expect(html).toContain('پاداش اضافه');
    expect(html).toContain('ثبت چند مرحله هم‌زمان');
    expect(html).toContain('ثبت پاداش یا واریز اضافه (اختیاری)');
  });
});
