import analytics from './handlers/analytics'
import banks from './handlers/banks'
import currencies from './handlers/currencies'
import customers from './handlers/customers'
import invoices from './handlers/invoices'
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
}
export type Router = typeof router
