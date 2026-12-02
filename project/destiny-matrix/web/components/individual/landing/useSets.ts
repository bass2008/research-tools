import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useMoney } from "@/components/pay/useMoney";
import { useLocale } from "@/components/ui/LocaleProvider";
import { D } from "@/lib/i18n";
import { priceWords } from "@/lib/individualMoney";
import { SETS, quote, type Cart } from "@/lib/individualPricing";
import type { Kind } from "./types";

/** Prices of the sets for this buyer, as the prices block and the order form both show them. */
export function useSets() {
  const L = useLocale();
  const T = D.individualSale;
  const terms = useIndividualTerms();
  const money = useMoney();
  const p = terms.ladder;
  // inside a store build every amount is the store's: a ladder step is a product's price, «next» the difference of two
  const PW = money.store ? { first: money.r(p.first), second: money.r(p.second), third: money.r(p.third),
    next: money.step(p.third + p.next, p.third), after: money.r(p.after_three), thirdStep: money.step(p.third, p.second) }
    : priceWords(p, L);
  return {
    terms, money, ladder: p, PW,
    r: money.r,
    priceOf: (c: Cart) => quote(c, terms.table).total,
    regularOf: (c: Cart) => quote(c, terms.table).regular,
    plans: { self: SETS.selfYear("personal"), couple: SETS.couple("personal") },
    kindName: { personal: T.kindPersonal[L], pair: T.kindPair[L], year: T.kindAnyYear[L], child: T.childTag[L] } as Record<Kind | "child", string>,
  };
}
