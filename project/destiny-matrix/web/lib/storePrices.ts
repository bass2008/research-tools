import type { PriceTable } from "./individualPricing";

// The app's store sells an individual order as the product of its total, `individual_<roubles>`
// (api/app/pricing.py play_products): the page inside a store build shows the store's own price of that product, in
// the buyer's currency and with the tax the store adds, never a rouble price (docs/mobile-google.md «Товары»).
export interface StorePrice { price: number; currency: string; display: string }
export type StorePrices = Record<string, StorePrice>;

// page → app: which products to price; app → page: window.__arcanaStorePrices filled, then this event
export const STORE_PRICES_REQUEST = "arcana-store-prices-request";
export const STORE_PRICES_EVENT = "arcana-store-prices";

export const skuOf = (roubles: number) => `individual_${roubles}`;
// the automatic reading and the subscription, named beside the individual order on the landing
export const READING = "single";
export const SUBSCRIPTION = "month";

/** Every total the landing can show to this buyer as something to pay: each order size, with and without discounts. */
export function storeSkus(table: PriceTable, maxOrder: number): string[] {
  const amounts = new Set<number>();
  for (const row of table.rows.slice(0, maxOrder)) {
    amounts.add(row.regular);
    amounts.add(row.after_three);
    for (let k = 0; k <= row.n; k++) amounts.add(row.mine - k * table.discount.personal);
  }
  return [...amounts].filter((n) => n > 0).sort((a, b) => a - b).map(skuOf);
}

export function storeAmount(value: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value).replace(/[\s ]/g, " ");
  } catch {
    return `${value} ${currency}`;
  }
}

/** The difference of two store prices (the next reading, a discount): only in one currency, or nothing. */
export function storeStep(prices: StorePrices, more: number, less: number, locale: string): string | null {
  const a = prices[skuOf(more)], b = prices[skuOf(less)];
  if (!a || !b || a.currency !== b.currency) return null;
  return storeAmount(Math.round((a.price - b.price) * 100) / 100, a.currency, locale);
}
