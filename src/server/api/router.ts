import customerClub from './handlers/customer-club';
import analytics from './handlers/analytics';
import backup from './handlers/backup';
import banks from './handlers/banks';
import checks from './handlers/checks';
import currencies from './handlers/currencies';
import customers from './handlers/customers';
import employees from './handlers/employees';
import invoices from './handlers/invoices';
import parts from './handlers/parts';
import payroll from './handlers/payroll';
import printers from './handlers/printers';
import products from './handlers/products';
import purchases from './handlers/purchases';
import repairRequests from './handlers/repair-requests';
import shopSync from './handlers/shop-sync';
import technicianMonitor from './handlers/technician-monitor';
import user from './handlers/user';
import workshopUsages from './handlers/workshop-usages';

/** Business API served over LAN HTTP (host only). */
export const router = {
  customerClub,
  user,
  customers,
  currencies,
  products,
  parts,
  banks,
  checks,
  employees,
  payroll,
  invoices,
  purchases,
  repairRequests,
  workshopUsages,
  technicianMonitor,
  analytics,
  backup,
  /** Host printers — every PC prints through the host */
  printers,
  /** Link to the online dashboard (tardis-games) */
  shopSync,
};
export type Router = typeof router;
