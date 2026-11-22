import CustomerClubPage from './routes/dashboard/customer-club/route';
import { createHashRouter } from 'react-router';
import { authMiddleware } from './middlewares/auth-middleware';
import AnalyticsPage from './routes/dashboard/analytics/route';
import BanksPage from './routes/dashboard/banks/route';
import ChecksFormPage from './routes/dashboard/checks/form-route';
import ChecksPage from './routes/dashboard/checks/route';
import PayrollRoutePage from './routes/dashboard/payroll/route';
import StaffPage from './routes/dashboard/staff/route';
import CustomerDetailPage from './routes/dashboard/customers/detail-route';
import CustomersPage from './routes/dashboard/customers/route';
import InvoiceDetailPage from './routes/dashboard/invoices/detail-route';
import InvoiceFormPage from './routes/dashboard/invoices/form-route';
import InvoicesPage from './routes/dashboard/invoices/route';
import DashboardLayout from './routes/dashboard/layout';
import PartsAnalyticsPage from './routes/dashboard/parts/analytics-route';
import PartDetailPage from './routes/dashboard/parts/detail-route';
import PartsPage from './routes/dashboard/parts/route';
import ProductDetailPage from './routes/dashboard/products/detail-route';
import ProductsPage from './routes/dashboard/products/route';
import PurchaseDetailPage from './routes/dashboard/purchases/detail-route';
import PurchaseFormPage from './routes/dashboard/purchases/form-route';
import PurchasesPage from './routes/dashboard/purchases/route';
import RepairRequestDetailPage from './routes/dashboard/repair-requests/detail-route';
import RepairRequestFormPage from './routes/dashboard/repair-requests/form-route';
import RepairRequestsPage from './routes/dashboard/repair-requests/route';
import DashboardPage from './routes/dashboard/route';
import Settings from './routes/dashboard/settings/route';
import TechnicianMonitorPage from './routes/dashboard/technicians/monitor-route';
import WorkshopUsageFormPage from './routes/dashboard/workshop-usages/form-route';
import WorkshopUsagesPage from './routes/dashboard/workshop-usages/route';
import LoginPage from './routes/route';
import SetupPage from './routes/setup/route';
import { ErrorPage } from '@/components/error-page';

// Root boundary: errors thrown by a route's own middleware (e.g. host unreachable) bubble past it
export const router = createHashRouter([
  {
    errorElement: <ErrorPage />,
    children: [
      {
        path: '/setup',
        Component: SetupPage,
        loader: SetupPage.loader,
      },
      {
        path: '/login',
        Component: LoginPage,
        loader: LoginPage.loader,
      },
      {
        id: 'dashboard',
        path: '/dashboard',
        errorElement: <ErrorPage />,
        Component: DashboardLayout,
        middleware: [authMiddleware],
        loader: DashboardLayout.loader,
        children: [
          { path: '/dashboard/customer-club', Component: CustomerClubPage },
          {
            index: true,
            Component: DashboardPage,
          },
          {
            path: '/dashboard/customers',
            Component: CustomersPage,
          },
          {
            path: '/dashboard/customers/:customerId',
            Component: CustomerDetailPage,
          },
          {
            path: '/dashboard/analytics',
            Component: AnalyticsPage,
          },
          {
            path: '/dashboard/invoices',
            Component: InvoicesPage,
          },
          {
            path: '/dashboard/invoices/new',
            Component: InvoiceFormPage,
          },
          {
            path: '/dashboard/invoices/:invoiceId/edit',
            Component: InvoiceFormPage,
          },
          {
            path: '/dashboard/invoices/:invoiceId',
            Component: InvoiceDetailPage,
          },
          {
            path: '/dashboard/purchases',
            Component: PurchasesPage,
          },
          {
            path: '/dashboard/purchases/new',
            Component: PurchaseFormPage,
          },
          {
            path: '/dashboard/purchases/:purchaseId/edit',
            Component: PurchaseFormPage,
          },
          {
            path: '/dashboard/purchases/:purchaseId',
            Component: PurchaseDetailPage,
          },
          {
            path: '/dashboard/products',
            Component: ProductsPage,
          },
          {
            path: '/dashboard/products/:productId',
            Component: ProductDetailPage,
          },
          {
            path: '/dashboard/parts',
            Component: PartsPage,
          },
          {
            path: '/dashboard/parts/analytics',
            Component: PartsAnalyticsPage,
          },
          {
            path: '/dashboard/parts/:partId',
            Component: PartDetailPage,
          },
          {
            path: '/dashboard/repair-requests',
            Component: RepairRequestsPage,
          },
          {
            path: '/dashboard/repair-requests/new',
            Component: RepairRequestFormPage,
          },
          {
            path: '/dashboard/repair-requests/:requestId/edit',
            Component: RepairRequestFormPage,
          },
          {
            path: '/dashboard/repair-requests/:requestId',
            Component: RepairRequestDetailPage,
          },
          {
            path: '/dashboard/technicians/monitor',
            Component: TechnicianMonitorPage,
          },
          {
            path: '/dashboard/workshop-usages',
            Component: WorkshopUsagesPage,
          },
          {
            path: '/dashboard/workshop-usages/new',
            Component: WorkshopUsageFormPage,
          },
          {
            path: '/dashboard/banks',
            Component: BanksPage,
          },
          {
            path: '/dashboard/checks',
            Component: ChecksPage,
          },
          {
            path: '/dashboard/checks/new',
            Component: ChecksFormPage,
          },
          {
            path: '/dashboard/staff',
            Component: StaffPage,
          },
          {
            path: '/dashboard/payroll',
            Component: PayrollRoutePage,
          },
          {
            path: '/dashboard/settings',
            Component: Settings,
          },
        ],
      },
    ],
  },
]);
