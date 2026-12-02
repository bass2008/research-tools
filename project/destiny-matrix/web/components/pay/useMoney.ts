"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useLocale } from "@/components/ui/LocaleProvider";
import { appStoreOf } from "@/lib/inApp";
import { rub } from "@/lib/individualMoney";
import { READING, STORE_PRICES_EVENT, STORE_PRICES_REQUEST, SUBSCRIPTION, skuOf, storeSkus, storeStep, type StorePrices } from "@/lib/storePrices";

const PENDING = "…";
const still = () => () => undefined;

function known(): StorePrices {
  return (typeof window === "undefined" ? undefined : (window as { __arcanaStorePrices?: StorePrices }).__arcanaStorePrices) ?? {};
}

// The prices of the individual order as this window shows them: roubles on the site, the store's own prices inside a
// store build of the app (lib/storePrices.ts). `decor` — the rouble-only extras (crossed prices, «separately», the
// price per reading): a store window has no rouble prices to compare with, so it leaves them out.
export function useMoney() {
  const L = useLocale();
  const terms = useIndividualTerms();
  // the window's mark names the store at once: until the terms arrive it shows «…», never the site's roubles
  const marked = useSyncExternalStore(still, () => appStoreOf(navigator.userAgent), () => null);
  const store = terms.store ?? marked;
  const skus = useMemo(() => store ? [...storeSkus(terms.table, terms.maxOrder ?? 5), READING, SUBSCRIPTION] : [], [store, terms.table, terms.maxOrder]);
  const [prices, setPrices] = useState<StorePrices>(known);
  useEffect(() => {
    if (!store) return;
    const update = () => setPrices({ ...known() });
    window.addEventListener(STORE_PRICES_EVENT, update);
    update();
    const missing = skus.filter((sku) => !(sku in known()));
    const bridge = (window as { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
    if (missing.length && bridge) bridge.postMessage(JSON.stringify({ type: STORE_PRICES_REQUEST, skus: missing }));
    return () => window.removeEventListener(STORE_PRICES_EVENT, update);
  }, [store, skus]);
  return useMemo(() => {
    // the landing's copy names the site's prices of the automatic reading and the subscription, 390 ₽ and 590 ₽
    if (!store) return { store, decor: true, r: (n: number) => rub(n, L), step: (more: number, less: number) => rub(more - less, L),
      reading: () => rub(390, L), subscription: () => rub(590, L), priced: (text: string) => text };
    const reading = () => prices[READING]?.display ?? PENDING, subscription = () => prices[SUBSCRIPTION]?.display ?? PENDING;
    return { store, decor: false, r: (n: number) => prices[skuOf(n)]?.display ?? PENDING,
      step: (more: number, less: number) => storeStep(prices, more, less, L) ?? PENDING,
      reading, subscription,
      // the copy's rouble prices of the automatic reading and the subscription, in the store's own
      priced: (text: string) => text.replace(/390\s₽/g, reading()).replace(/590\s₽/g, subscription()) };
  }, [store, prices, L]);
}
