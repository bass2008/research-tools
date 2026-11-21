"use client";

import { useLocale } from "@/components/ui/LocaleProvider";
import { D } from "@/lib/i18n";
import { rub } from "@/lib/individualMoney";
import { MAX_PER_KIND as MAX, type Cart, type IndividualKindKey, type Prices } from "@/lib/individualPricing";
import "@/components/individual/landing/sets.css";

/** The builder of a set: how many readings of each kind. */
export function Steppers({ cart, setCart }: { cart: Cart; setCart: (c: Cart) => void }) {
  const L = useLocale();
  const T = D.individualSale;
  const title: Record<IndividualKindKey, string> = { personal: T.kindPersonal[L], pair: T.kindPair[L], year: T.kindAnyYear[L] };
  const change = (k: IndividualKindKey, d: number) => {
    const next = { ...cart, [k]: Math.max(0, Math.min(MAX, cart[k] + d)) };
    if (!next.personal && !next.pair && !next.year) next[k] = 1;
    setCart(next);
  };
  return <div className="iset-steppers">
    {(["personal", "pair", "year"] as const).map((k) => <div key={k} className="iset-stp">
      <span><b>{title[k]}</b><small>{D.individualLanding.stepHint[L][k]}</small></span>
      <button type="button" data-d="-1" aria-label={`${T.less[L]}: ${title[k]}`} disabled={!cart[k]} onClick={() => change(k, -1)}>−</button>
      <output data-testid={`ib-${k}`}>{cart[k]}</output>
      <button type="button" data-d="1" aria-label={`${T.more[L]}: ${title[k]}`} disabled={cart[k] === MAX} onClick={() => change(k, 1)}>+</button>
    </div>)}
  </div>;
}

/** The price ladder with the current step: one, two, three, then each next one. */
export function Ladder({ count, late, prices }: { count: number; late: boolean; prices: Prices }) {
  const L = useLocale();
  const T = D.individualSale;
  const each = D.individualLanding.each[L];
  const r = (n: number) => rub(n, L);
  const steps: [number, string, string][] = [
    [1, r(prices.first), T.stepOne[L]],
    [2, r(prices.second), `${T.stepTwo[L]} · ${each(r(Math.round(prices.second / 2)))}`],
    [3, r(prices.third), `${T.stepThree[L]} · ${each(r(Math.round(prices.third / 3)))}`],
    [4, `+${r(prices.next)}`, late ? T.stepYours[L] : T.stepNext[L]],
  ];
  const state = (k: number) => late ? (k === 4 ? "on" : "") : (k < 4 ? count === k : count >= 4) ? "on" : count > k ? "past" : "";
  return <div className="iset-ladder-box"><ol className="iset-ladder">
    {steps.map(([k, price, note]) => <li key={k} className={state(k) ? `iset-${state(k)}` : undefined}><b>{price}</b><span>{note}</span></li>)}
  </ol></div>;
}
