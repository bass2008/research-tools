"use client";

import Strike from "@/components/ui/Strike";
import { useMemo } from "react";
import LinksMap from "@/components/individual/landing/LinksMap";
import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useLocale } from "@/components/ui/LocaleProvider";
import Link from "@/components/ui/LocalizedLink";
import { track } from "@/lib/analytics";
import { D } from "@/lib/i18n";
import { LIGHT_COLORS } from "@/lib/individualLinks";
import { rub } from "@/lib/individualMoney";
import { onePrice, oneRegular, oneSaleWas, ownedDiscount, pairKey, personalKey } from "@/lib/individualPricing";
import type { Matrix } from "@/lib/matrix";
import { alignBirth, savePair } from "@/lib/storage";
import "@/app/(live)/individual/landing.css";

type Couple = { a: string; b: string; names: { a: string; b: string } };

// The links block of the landing under a reading: the person's chart under the report, the couple's under the pair.
export default function IndividualLinksOffer(props: { matrix: Matrix } | { pair: Couple }) {
  const L = useLocale();
  const T = D.individualSale;
  const terms = useIndividualTerms();
  const matrix = "matrix" in props ? props.matrix : null, pair = "pair" in props ? props.pair : null;
  const place = matrix ? "report" : "pair";
  const birth = matrix?.birth, pa = pair?.a, pb = pair?.b, na = pair?.names.a, nb = pair?.names.b;
  const date = useMemo(() => { if (!birth) return undefined; const [y, m, d] = birth.split("-").map(Number); return { y, m, d }; }, [birth]);
  const couple = useMemo(() => pa && pb ? { a: pa, b: pb, names: { a: na ?? "", b: nb ?? "" } } : undefined, [pa, pb, na, nb]);
  if (!terms.payable) return null;
  const order = () => {
    track("individual_report_order", { place });
    if (matrix) alignBirth({ birth: matrix.birth, sex: matrix.sex });
    if (pair) savePair({ a: { birth: pair.a }, b: { birth: pair.b } });
  };
  const off = matrix ? ownedDiscount(terms.owned, terms.table, "personal", personalKey(matrix.birth, matrix.sex)) : ownedDiscount(terms.owned, terms.table, "pair", pairKey(pair!.a, pair!.b));
  const orderButton = <Link className="lm-btn lm-btn-gold" href={matrix ? "/individual?personal=1#order" : "/individual?pair=1#order"} onClick={order}
    data-testid={`${place}-offer-order`}><span className="btn-price">{T.reportOfferOrder[L](rub(onePrice(terms.table) - off, L))}<Strike now={onePrice(terms.table) - off} was={oneSaleWas(terms.saleTable, oneRegular(terms.table))} /></span></Link>;
  const moreButton = <Link className="lm-btn lm-btn-ghost lm-landing" href="/individual" data-testid={`${place}-offer-more`}>{T.reportOfferMore[L]}</Link>;
  return (
    <div className="ro-links" data-testid={`${place}-individual-offer`}>
      <LinksMap key={birth ?? `${pa}+${pb}`} id={`${place}-links`} date={date} pair={couple} palette={LIGHT_COLORS} place={place}
        cta={<>{orderButton}{moreButton}</>} endCta={<>{orderButton}{moreButton}</>} />
    </div>
  );
}
