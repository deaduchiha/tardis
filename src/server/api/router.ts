import currencies from './handlers/currencies'
import customers from './handlers/customers'
import user from './handlers/user'
import products from './handlers/products'
import banks from './handlers/banks'
import invoices from './handlers/invoices'

export const router = {
  user,
  customers,
  currencies,
  products,
  banks,
  invoices,
}
export type Router = typeof router
