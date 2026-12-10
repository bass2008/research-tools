"use client";

import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/components/account/useSession";
import { useLocale } from "@/components/ui/LocaleProvider";
import { forLocale as localizedApi } from "@/lib/api";
import { DEFAULT_PRICES, DEFAULT_TABLE, NO_OWNED, defaultYearFor, tableOf, type IndividualTerms, type Owned, type PriceTable, type Prices } from "@/lib/individualPricing";
import { browserDay } from "@/lib/today";

// `ladder` only describes the steps in texts; every price a buyer sees comes from `table` (docs/pricing.md)
export interface Terms { bought: number; ladder: Prices; defaultYear: number; payable: boolean; owned: Owned; table: PriceTable;
  /** the amounts without the New Year sale, crossed out in the form while it runs */
  saleTable?: PriceTable;
  /** paid through the app's store (Google Play, the App Store), up to `maxOrder` readings (lib/inApp.ts) */
  store?: "google_play" | "app_store"; maxOrder?: number }

// One request per language and account for every block on the page; an order changes the count.
const asked = new Map<string, Promise<IndividualTerms>>();
export function forgetIndividualTerms() { asked.clear(); }

// the ladder and the amount table the server counted for this buyer; until it answers, the generated defaults

// the server's terms for a guest: the markup prints the real price, not the generated defaults the client used to start
// from (the page said «от 1 990 ₽» during the New Year sale at 1 290 until its JS asked, and kept it if that failed)
const Seed = createContext<IndividualTerms | null>(null);
export function IndividualTermsSeed({ terms, children }: { terms: IndividualTerms | null; children: ReactNode }) {
  return createElement(Seed.Provider, { value: terms }, children);
}
const fromServer = (t: IndividualTerms): Terms => ({ bought: t.bought, ladder: t.prices, defaultYear: t.default_year,
  payable: t.payable !== false, owned: t.owned ?? NO_OWNED, table: tableOf(t), saleTable: t.sale?.table, store: t.store, maxOrder: t.max_order });

export function useIndividualTerms(): Terms {
  const L = useLocale();
  const { status, email } = useSession();
  const seed = useContext(Seed);
  const [terms, setTerms] = useState<Terms>(() => seed ? { ...fromServer(seed), defaultYear: 0 }
    : { bought: 0, ladder: DEFAULT_PRICES, defaultYear: 0, payable: true, owned: NO_OWNED, table: DEFAULT_TABLE });
  useEffect(() => {
    let live = true;
    setTerms((t) => ({ ...t, defaultYear: t.defaultYear || defaultYearFor(browserDay()) }));
    if (status === "loading") return;
    const key = `${L}|${status === "user" ? email : ""}`;
    if (!asked.has(key)) asked.set(key, localizedApi(L).api.individualTerms());
    asked.get(key)!
      .then((t) => { if (live) setTerms(fromServer(t)); })
      .catch(() => asked.delete(key));
    return () => { live = false; };
  }, [status, email, L]);
  return terms;
}

/** Any year can be chosen; the input only keeps it a plausible one. */
export function YearInput({ value, onChange, label }: { value: number; onChange: (y: number) => void; label: string }) {
  return <input className="iyear" type="number" inputMode="numeric" min={1900} max={2200} value={value || ""} aria-label={label}
    onChange={(e) => { const y = Math.trunc(Number(e.target.value)); if (y) onChange(y); }} />;
}
