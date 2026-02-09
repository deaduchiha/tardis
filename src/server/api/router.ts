import currencies from './handlers/currencies'
import customers from './handlers/customers'
import user from './handlers/user'

export const router = {
  user,
  customers,
  currencies,
}
export type Router = typeof router
