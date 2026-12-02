"use client";

import { useMemo } from "react";
import { useLocale } from "@/components/ui/LocaleProvider";
import RichText from "@/components/ui/RichText";
import { forLocale as arcanaForLocale } from "@/lib/arcana";
import { D } from "@/lib/i18n";
import { type Cart } from "@/lib/individualPricing";
import { yearMatrix } from "@/lib/yearMatrix";
import IndividualSets from "./IndividualSets";
import { showDate, type OneKind, type SetKey, type UserInfo } from "./types";
import { useSets } from "./useSets";

/** Ready sets and the builder; "Choose" puts the set into the order form below. */
export default function PricesSection({ user, sampleBirth, year, oneKind, setOneKind, custom, setCustom, goOrder }: {
  user: UserInfo | null; sampleBirth: string; year: number; oneKind: OneKind; setOneKind: (k: OneKind) => void;
  custom: Cart; setCustom: (c: Cart) => void; goOrder: (s: SetKey, kind?: OneKind) => void;
}) {
  const L = useLocale();
  const T = D.individualSale;
  const TL = D.individualLanding;
  const { arcanumTitle } = arcanaForLocale(L);
  const { terms, money } = useSets();
  const sampleYear = useMemo(() => {
    const [y, m, d] = sampleBirth.split("-").map(Number);
    return yearMatrix(user?.date ?? { y, m, d }, year);
  }, [user, sampleBirth, year]);
  return (
  <section className="lp-sec" id="prices">
    <div className="lp-wrap">
      <h2 className="lp-sec-h">{T.heading[L]}</h2>
      <p className="lp-sec-sub">{user ? TL.pricesSubDate[L](showDate(user.date)) : T.sub[L]}</p>
      <IndividualSets skin="lp" user={user} year={year} oneKind={oneKind} setOneKind={setOneKind} custom={custom} setCustom={setCustom}
        onChoose={goOrder} yearNote={<RichText text={TL.yearNote[L](Boolean(user), year, `${sampleYear.centre} ${arcanumTitle(sampleYear.centre)}`,
          sampleYear.periods.map((n) => arcanumTitle(n)) as [string, string, string])} />} />
      <div className="lp-plan-foot">
        <p className="lp-nosub"><RichText text={TL.noSub[L](money.subscription())} /></p>
      </div>
      {!terms.payable && <p className="lp-nosub" data-testid="isale-region">{D.pay.regionUnavailable[L]}</p>}
    </div>
  </section>
  );
}
