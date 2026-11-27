"use client";

import Strike from "@/components/ui/Strike";
import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useLocale } from "@/components/ui/LocaleProvider";
import Link from "@/components/ui/LocalizedLink";
import { track } from "@/lib/analytics";
import { D } from "@/lib/i18n";
import { rub } from "@/lib/individualMoney";
import { onePrice, oneRegular, oneSaleWas, ownedDiscount, pairKey, personalKey } from "@/lib/individualPricing";
import type { Sex } from "@/lib/matrix";
import { alignBirth, savePair } from "@/lib/storage";

// The end of a bought automatic reading (reports/individual-sales/strategy.md, «Откуда приходят»): the person has
// read the sections one by one; the individual reading puts them together, with a discount for the bought one.
export default function OwnedReadingOffer(props: { matrix: { birth: string; sex: Sex } } | { pair: { a: string; b: string } }) {
  const L = useLocale();
  const T = D.individualSale;
  const terms = useIndividualTerms();
  const matrix = "matrix" in props ? props.matrix : null, pair = "pair" in props ? props.pair : null;
  const kind = matrix ? "personal" : "pair";
  const key = matrix ? personalKey(matrix.birth, matrix.sex) : pairKey(pair!.a, pair!.b);
  if (!terms.payable || !terms.owned[kind].includes(key)) return null;
  const full = onePrice(terms.table), off = ownedDiscount(terms.owned, terms.table, kind, key);
  const order = () => {
    track("individual_click", { place: "report_end" });
    if (matrix) alignBirth({ birth: matrix.birth, sex: matrix.sex });
    if (pair) savePair({ a: { birth: pair.a }, b: { birth: pair.b } });
  };
  return (
    <section className="allbox section-gap owned-offer" data-testid={`owned-offer-${kind}`}>
      <p className="owned-offer-kicker">✦ {T.ownedKicker[L]}</p>
      <h2>{T.ownedTitle[kind][L]}</h2>
      <p>{T.ownedText[kind][L]}</p>
      {off > 0 && <p className="owned-offer-discount" data-testid="owned-offer-discount">{T.ownedDiscount[L](rub(off, L))}</p>}
      <div className="owned-offer-btns">
        <Link className="btn gold" href={matrix ? "/individual?personal=1#order" : "/individual?pair=1#order"} onClick={order}
          data-testid="owned-offer-order">
          <span className="btn-price">{T.reportOfferOrder[L](rub(full - off, L))}<Strike now={full - off} was={oneSaleWas(terms.saleTable, oneRegular(terms.table))} /></span>
        </Link>
        <Link className="btn ghost" href="/individual" data-testid="owned-offer-more"
          onClick={() => track("individual_click", { place: "report_end_more" })}>{T.reportOfferMore[L]}</Link>
      </div>
    </section>
  );
}
