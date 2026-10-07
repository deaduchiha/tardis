import analytics from './handlers/analytics'
import backup from './handlers/backup'
import banks from './handlers/banks'
import checks from './handlers/checks'
import currencies from './handlers/currencies'
import customers from './handlers/customers'
import invoices from './handlers/invoices'
import parts from './handlers/parts'
import printers from './handlers/printers'
import products from './handlers/products'
import repairRequests from './handlers/repair-requests'
import technicianMonitor from './handlers/technician-monitor'
import user from './handlers/user'
import workshopUsages from './handlers/workshop-usages'

/** Business API served over LAN HTTP (host only). */
export const router = {
  user,
  customers,
  currencies,
  products,
  parts,
  banks,
  checks,
  invoices,
  repairRequests,
  workshopUsages,
  technicianMonitor,
  analytics,
  backup,
}
export type Router = typeof router

/**
 * Local Electron message-port procedures (printers / print).
 * Available on every machine; must not depend on a local operational DB.
 */
export const localRouter = {
  printers,
}
export type LocalRouter = typeof localRouter
