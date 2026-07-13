import analytics from './handlers/analytics'
import backup from './handlers/backup'
import banks from './handlers/banks'
import currencies from './handlers/currencies'
import customers from './handlers/customers'
import invoices from './handlers/invoices'
import printers from './handlers/printers'
import products from './handlers/products'
import user from './handlers/user'

export const router = {
  user,
  customers,
  currencies,
  products,
  banks,
  invoices,
  analytics,
  backup,
  printers,
}
export type Router = typeof router
