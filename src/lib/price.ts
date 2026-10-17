import type { Currency } from '@/server/db/schema';

export function parseCurrency(currency: Currency, mainCurrency: Currency, price: number) {
  return `${(currency.price * price).toLocaleString('fa-IR')} ${mainCurrency?.symbol}`;
}

export function toMainCurrency(currency: Currency, price: number) {
  return currency.price * price;
}
