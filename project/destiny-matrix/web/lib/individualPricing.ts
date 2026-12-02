// Prices of individual readings (docs/pricing.md). Every rule lives in api/app/pricing.py: the server
// sends the amounts (`table` in /api/individual-orders/terms, `/quote` for a filled order) and the site
// only looks them up. Before the answer it shows the generated defaults.

export interface Prices { first: number; second: number; third: number; next: number; after_three: number }
export interface PriceRow { n: number; regular: number; after_three: number; mine: number; separately: number; per_reading: number }
export interface PriceTable { after_three: boolean; rows: PriceRow[]; discount: { personal: number; pair: number } }
import { DEFAULT_TABLE } from "./pricingDefaults";
export { DEFAULT_PRICES, DEFAULT_TABLE } from "./pricingDefaults";

export type IndividualKindKey = "personal" | "pair" | "year";
/** At most this many readings of one kind in an order; the API refuses more (MAX_PER_KIND). */
export const MAX_PER_KIND = 10;
export type Cart = Record<IndividualKindKey, number>;
export const EMPTY_CART: Cart = { personal: 0, pair: 0, year: 0 };
export const CART_KINDS: IndividualKindKey[] = ["personal", "pair", "year"];

export type SetKey = "one" | "selfYear" | "couple";
export const SETS: Record<SetKey, (oneKind: "personal" | "pair") => Cart> = {
  one: (oneKind) => ({ ...EMPTY_CART, [oneKind]: 1 }),
  selfYear: () => ({ ...EMPTY_CART, personal: 1, year: 1 }),
  couple: () => ({ ...EMPTY_CART, personal: 2, pair: 1 }),
};

/** Cards on the sets: the sample's mask, main talent and trigger for a personal reading, and so on. */
export const KIND_CARDS: Record<IndividualKindKey, number[]> = { personal: [12, 8, 11], pair: [6, 19, 15], year: [7, 4, 14] };
export const SELF_YEAR_CARDS = [12, 10, 21];
export const COUPLE_CARDS = [6, 19, 17];

/** In the first half of the year — this year, from July on — the next one; any year can be chosen. */
export function defaultYearFor(today: { month: number; year: number }): number {
  return today.month <= 6 ? today.year : today.year + 1;
}

export interface Quote {
  total: number;
  /** the ladder price, crossed out for those who pay the price after three */
  regular: number;
  /** each reading at the price of one; null when not more than the total */
  separately: number | null;
  /** average per reading, when there is more than one */
  perReading: number | null;
  count: number;
}

export function quote(cart: Cart, table: PriceTable): Quote {
  const count = cart.personal + cart.pair + cart.year;
  const row = table.rows[count - 1];
  if (!row) return { total: 0, regular: 0, separately: null, perReading: null, count };
  return { total: row.mine, regular: row.regular, separately: row.separately > row.mine ? row.separately : null,
    perReading: count > 1 ? row.per_reading : null, count };
}

// automatic readings the buyer paid for, by the server's subject keys (docs/pricing.md, «Скидка»)
export interface Owned { personal: string[]; pair: string[] }
export const NO_OWNED: Owned = { personal: [], pair: [] };
export const personalKey = (birth: string, sex: "f" | "m") => `${birth}|${sex}`;
export const pairKey = (a: string, b: string) => [a, b].sort().join("|");

// the site and the app read the server's answer through these only; an older server sends no table
export const tableOf = (t: { table?: PriceTable }) => t.table ?? DEFAULT_TABLE;
export const onePrice = (table: PriceTable) => table.rows[0].mine;
/** During the New Year sale the crossed price everywhere is what the order costs without it; otherwise `fallback`. */
export const saleWas = <T extends number | null>(cart: Cart, saleTable: PriceTable | undefined, fallback: T): number | T =>
  saleTable ? quote(cart, saleTable).total : fallback;
export const oneSaleWas = (saleTable: PriceTable | undefined, fallback: number) => saleTable ? saleTable.rows[0].mine : fallback;
// crossed beside one reading: the regular price, above the paid one after a discount or after three
export const oneRegular = (table: PriceTable) => table.rows[0].regular;
export const ownedDiscount = (owned: Owned, table: PriceTable, kind: keyof Owned, key: string) =>
  owned[kind].includes(key) ? table.discount[kind] : 0;

// The order form's price at once, from the terms the page already has: the server's rule (`discount` in
// api/app/pricing.py) — each bought automatic reading takes its price off once, a date and its year share it.
// The quote from the server confirms it, and the payment is checked against the server's sum.
export function localQuote(order: { persons: { birth?: string; sex: "f" | "m" }[]; readings: { kind: IndividualKindKey; who: number[] }[] },
  owned: Owned, table: PriceTable) {
  const count = order.readings.length;
  const row = table.rows[count - 1];
  const used = new Map<string, keyof Owned>();
  for (const r of order.readings) {
    const base: keyof Owned = r.kind === "pair" ? "pair" : "personal";
    const who = r.who.map((i) => order.persons[i]);
    if (who.length !== (base === "pair" ? 2 : 1) || !who.every((w) => w?.birth)) continue;
    const key = base === "pair" ? pairKey(who[0].birth!, who[1].birth!) : personalKey(who[0].birth!, who[0].sex);
    if (owned[base].includes(key)) used.set(`${base}:${key}`, base);
  }
  const discount = [...used.values()].reduce((sum, base) => sum + table.discount[base], 0);
  const full = row?.mine ?? 0;
  return { count, full, discount, total: full - discount, separately: row?.separately ?? 0, owned_count: used.size };
}
// the sex of a date typed without one: the remembered one for that date, else the one it was bought with
export function sexOf(birth: string, owned: Owned, stored?: { birth: string; sex: "f" | "m" } | null): "f" | "m" {
  if (stored?.birth === birth) return stored.sex;
  const bought = (["f", "m"] as const).filter((s) => owned.personal.includes(personalKey(birth, s)));
  return bought.length === 1 ? bought[0] : "f";
}

/** Who a couple is to each other, in the order of the form buttons (`D.individualSale.relations`). */
export const RELATION_CODES = ["couple", "spouses", "business", "parent_child", "friends"] as const;
export type RelationCode = (typeof RELATION_CODES)[number];

/** What a page that sends to the order already knows: who the couple is, and that the first personal reading
 *  is a child's matrix — tagged so, without the visitor's own saved date. */
export interface OrderPreset { relation?: RelationCode; childFirst?: boolean }

export function cartQuery(cart: Cart, year?: number, preset: OrderPreset = {}): string {
  const parts = CART_KINDS.filter((k) => cart[k] > 0).map((k) => `${k}=${cart[k]}`);
  if (cart.year > 0 && year) parts.push(`y=${year}`);
  if (cart.pair > 0 && preset.relation) parts.push(`rel=${preset.relation}`);
  if (preset.childFirst) parts.push("for=child");
  return parts.join("&");
}

// A set in the address (`personal=2&pair=1&y=2027`): the landing opens it in the order form, /pay sends it there.
export function cartFromQuery(one: (key: string) => string): { cart: Cart | null; year?: number; preset: OrderPreset } {
  const cart: Cart = { ...EMPTY_CART };
  for (const k of CART_KINDS) cart[k] = Math.max(0, Math.min(MAX_PER_KIND, Math.trunc(Number(one(k))) || 0));
  const relation = (RELATION_CODES as readonly string[]).includes(one("rel")) ? one("rel") as RelationCode : undefined;
  return {
    cart: CART_KINDS.some((k) => cart[k]) ? cart : null,
    year: /^\d{4}$/.test(one("y")) ? Number(one("y")) : undefined,
    preset: { ...(relation ? { relation } : {}), ...(one("for") === "child" ? { childFirst: true } : {}) },
  };
}

// A cart from the address opens as the matching ready set; anything else goes to the builder.
export function setOf(cart: Cart): { set: SetKey | "custom"; kind?: IndividualKindKey } {
  const { personal, pair, year } = cart;
  if (personal + pair + year === 1) return { set: "one", kind: personal ? "personal" : pair ? "pair" : "year" };
  if (personal === 1 && year === 1 && !pair) return { set: "selfYear" };
  if (personal === 2 && pair === 1 && !year) return { set: "couple" };
  return { set: "custom" };
}

export interface IndividualTerms {
  bought: number; default_year: number; prices: Prices; typical_days: number; max_days: number; payable: boolean;
  owned?: Owned; table?: PriceTable;
  /** New Year sale: the regular ladder and amounts, present only while the sale runs */
  sale?: { last_day: string; prices: Prices; table: PriceTable };
  /** the app's Google Play build outside Russia or its App Store build: paid in the store, at most `max_order` readings */
  store?: "google_play" | "app_store"; max_order?: number;
}

export interface OrderPerson { birth: string; sex: "f" | "m" }
/** `who` — indexes in `persons`: one person, two for a couple. */
export interface OrderReading { kind: IndividualKindKey; who: number[]; year?: number; relation?: string; child?: boolean }

export interface IndividualOrder {
  email: string;
  persons: OrderPerson[];
  readings: OrderReading[];
  question: string;
  // the sum on the pay button: the server refuses to charge another one
  expected_total?: number;
}

/** ISO date `days` working days after `today`; weekends do not count. */
export function workdaysFrom(today: { day: number; month: number; year: number }, days: number): string {
  const d = new Date(Date.UTC(today.year, today.month - 1, today.day));
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) left -= 1;
  }
  return d.toISOString().slice(0, 10);
}

/** The last day an order still arrives by `date` when it takes `days` working days. */
export function lastOrderDay(date: { day: number; month: number; year: number }, days: number): { day: number; month: number; year: number } {
  const target = new Date(Date.UTC(date.year, date.month - 1, date.day)).toISOString().slice(0, 10);
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day));
  do d.setUTCDate(d.getUTCDate() - 1);
  while (workdaysFrom({ day: d.getUTCDate(), month: d.getUTCMonth() + 1, year: d.getUTCFullYear() }, days) > target);
  return { day: d.getUTCDate(), month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
}
/** Prices written out for the texts (`lib/individualMoney.ts`); `thirdStep` is what the third reading adds. */
export interface PriceWords { first: string; second: string; third: string; next: string; after: string; thirdStep: string }
