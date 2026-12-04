"use client";

import { useEffect, useState } from "react";
import IndividualSets from "@/components/individual/landing/IndividualSets";
import OrderSection from "@/components/individual/landing/OrderSection";
import type { Kind, OneKind, SetKey } from "@/components/individual/landing/types";
import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useLocale } from "@/components/ui/LocaleProvider";
import { track } from "@/lib/analytics";
import { D, forLocale as localizedI18n } from "@/lib/i18n";
import RichText from "@/components/ui/RichText";
import { forLocale as arcanaForLocale } from "@/lib/arcana";
import { EMPTY_CART, setOf, workdaysFrom, type Cart, type OrderPreset } from "@/lib/individualPricing";
import { SAMPLE_BIRTH } from "@/lib/individualSample";
import { useBirth } from "@/lib/useBirth";
import { usePair } from "@/lib/usePair";
import { yearMatrix } from "@/lib/yearMatrix";
import { moscowDay } from "@/lib/today";
import type { PaymentProvider } from "@/lib/tariffs";
import "@/app/(live)/individual/landing.css";

const PLACE = { selfYear: "self-year", couple: "couple", custom: "builder" } as const;

/** Gold section of /pay: ready sets, the builder and the perk for those who bought three (reports/individual-sales, paywall.html). */
export default function IndividualOffer({ providers, serverYear, initialCart, initialYear, preset }: {
  providers: PaymentProvider[]; serverYear: number; initialCart?: Cart | null; initialYear?: number; preset?: OrderPreset;
}) {
  const L = useLocale();
  const { dateLabel } = localizedI18n(L);
  const T = D.individualSale;
  const terms = useIndividualTerms();
  const { arcanumTitle } = arcanaForLocale(L);
  const stored = useBirth();
  const storedPair = usePair();
  const year = initialYear || terms.defaultYear || serverYear;
  const asked = initialCart ? setOf(initialCart) : null;
  // "child's matrix" is a personal reading tagged for the parent, not a kind of its own
  const [oneKind, setOneKind] = useState<OneKind>(asked?.kind === "personal" && preset?.childFirst ? "child" : asked?.kind ?? "personal");
  const [childPick, setChildPick] = useState(Boolean(preset?.childFirst));
  const [custom, setCustom] = useState<Cart>(initialCart ?? { ...EMPTY_CART, personal: 2 });
  // the order form of the landing, opened here by the chosen set (docs/individual-reading.md)
  const [open, setOpen] = useState(Boolean(asked));
  const [set, setSet] = useState<SetKey>(asked?.set ?? "one");
  const [formKind, setFormKind] = useState<Kind>(asked?.kind ?? "personal");
  const [latest, setLatest] = useState("");
  useEffect(() => { setLatest(dateLabel(workdaysFrom(moscowDay(), 3), L)); }, [L, dateLabel]);
  const choose = (s: SetKey, kind?: OneKind) => {
    track("individual_set", { place: s === "one" ? `one-${kind}` : PLACE[s] });
    setSet(s);
    setChildPick(kind === "child");
    if (kind) setFormKind(kind === "child" ? "personal" : kind);
    setOpen(true);
    requestAnimationFrame(() => document.getElementById("order")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const birth = stored?.birth ?? SAMPLE_BIRTH;
  const [by, bm, bd] = birth.split("-").map(Number);
  const y = year ? yearMatrix({ y: by, m: bm, d: bd }, year) : null;
  return (
    <section className="theme-gold isale" id="individual" aria-label={T.goldCapLeft[L]} data-testid="individual-offer">
      <p className="isale-divider">{T.goldDivider[L]}</p>
      <div className="pw-gsec">
        <div className="pw-gcap">{T.goldCapLeft[L]} <span>{T.goldCapRight[L]}</span></div>
        <div className="pw-gin">
          <p className="pw-isec-sub">{T.sub[L]}</p>
          <IndividualSets skin="pw" user={null} year={year} oneKind={oneKind} setOneKind={setOneKind} custom={custom} setCustom={setCustom}
            onChoose={choose} yearNote={y && <RichText text={T.yearFor[L](stored ? T.yourYear[L](year) : T.yearOfDate[L](year, birth.split("-").reverse().join(".")),
              `${y.centre} ${arcanumTitle(y.centre)}`, y.periods.map((n) => arcanumTitle(n)) as [string, string, string])} />} />
          <p className="pw-nosub"><RichText text={T.terms[L]} /></p>
          {!terms.payable && <p className="isale-region" data-testid="isale-region">{D.pay.regionUnavailable[L]}</p>}
        </div>
      </div>
      {open && <div className="ilp isale-order">
        <OrderSection set={set} setSet={setSet} formKind={formKind} setFormKind={setFormKind} custom={custom} setCustom={setCustom}
          year={year} providers={providers} initialBirth={stored} initialPair={storedPair} latest={latest} preset={preset} child={childPick} setChild={setChildPick} />
      </div>}
    </section>
  );
}
