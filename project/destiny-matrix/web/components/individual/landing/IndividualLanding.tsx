"use client";

import { track } from "@/lib/analytics";
import Strike from "@/components/ui/Strike";
import { useCallback, useEffect, useMemo, useState } from "react";
import { arcanumImage } from "@/components/matrix/ArcanumCard";
import { useMoney } from "@/components/pay/useMoney";
import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useLocale } from "@/components/ui/LocaleProvider";
import Link from "@/components/ui/LocalizedLink";
import RichText from "@/components/ui/RichText";
import { D, forLocale as localizedI18n } from "@/lib/i18n";
import type { LandingData } from "@/lib/individualLanding";
import { lettersOf, linksOf } from "@/lib/individualLinks";
import { EMPTY_CART, KIND_CARDS, onePrice, oneRegular, oneSaleWas, ownedDiscount, personalKey, setOf, sexOf, workdaysFrom, type Cart, type OrderPreset } from "@/lib/individualPricing";
import { calculate } from "@/lib/matrix";
import type { PaymentProvider } from "@/lib/tariffs";
import { moscowDay } from "@/lib/today";
import { useBirth } from "@/lib/useBirth";
import { usePair } from "@/lib/usePair";
import { FindingSheet, SummarySheet, TocSheet, ToggleSheet, useMobile } from "./ExampleSheets";
import LinksMap from "./LinksMap";
import OrderSection from "./OrderSection";
import PricesSection from "./PricesSection";
import { pad, showDate, type Kind, type OneKind, type SetKey, type UserDate, type UserInfo } from "./types";

export interface IndividualLandingProps {
  data: LandingData; providers: PaymentProvider[]; country?: string | null; serverYear: number; initialCart?: Cart | null; initialYear?: number; preset?: OrderPreset;
}

export default function IndividualLanding({ data, providers, country = null, serverYear, initialCart, initialYear, preset }: IndividualLandingProps) {
  const L = useLocale();
  const T = D.individualSale;
  const TL = D.individualLanding;
  const { dateLabel } = localizedI18n(L);
  const money = useMoney(), r = money.r;
  const terms = useIndividualTerms();
  const one = onePrice(terms.table);
  const year = initialYear || terms.defaultYear || serverYear;
  const mobile = useMobile();
  const stored = useBirth();
  const storedPair = usePair();

  const [user, setUser] = useState<UserInfo | null>(null);
  const asked = initialCart ? setOf(initialCart) : null;
  const [oneKind, setOneKind] = useState<OneKind>(asked?.kind === "personal" && preset?.childFirst ? "child" : asked?.kind ?? "personal");
  const [child, setChild] = useState(Boolean(preset?.childFirst));
  const [set, setSet] = useState<SetKey>(asked?.set ?? "one");
  const [formKind, setFormKind] = useState<Kind>(asked?.kind ?? "personal");
  const [custom, setCustom] = useState<Cart>(initialCart ?? { ...EMPTY_CART, personal: 2 });
  const [dates, setDates] = useState<[string, string]>(["", ""]);
  useEffect(() => {
    const t = moscowDay();
    setDates([dateLabel(workdaysFrom(t, 1), L), dateLabel(workdaysFrom(t, 3), L)]);
  }, [L, dateLabel]);
  const latest = dates[1];

  const onDate = useCallback((d: UserDate, links: number) => {
    const m = calculate(`${d.y}-${pad(d.m)}-${pad(d.d)}`);
    setUser({ date: d, v: lettersOf(m), totals: [m.chakra_totals.physics, m.chakra_totals.energy, m.chakra_totals.emotions], links });
  }, []);
  const typed = user ? `${user.date.y}-${pad(user.date.m)}-${pad(user.date.d)}` : "";
  const userBirth = user ? { birth: typed, sex: sexOf(typed, terms.owned, stored) } : stored;
  const mine = userBirth ? ownedDiscount(terms.owned, terms.table, "personal", personalKey(userBirth.birth, userBirth.sex)) : 0;

  // an address with #order (the app hands its order over this way) is scrolled to by the browser before the
  // phone layout of the sample sheets above shortens the page, so the form ends up under the header
  useEffect(() => {
    if (location.hash !== "#order") return;
    requestAnimationFrame(() => document.getElementById("order")?.scrollIntoView({ block: "start", behavior: "instant" }));
  }, [mobile]);

  const goOrder = (s: SetKey, kind?: OneKind) => {
    setSet(s);
    setChild(kind === "child");
    if (kind) { setFormKind(kind === "child" ? "personal" : kind); setOneKind(kind); }
    document.getElementById("order")?.scrollIntoView();
  };

  const [barOn, setBarOn] = useState(false);
  useEffect(() => {
    const vis = new Map<string, boolean>();
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => vis.set(e.target.id, e.isIntersecting));
      setBarOn(!["hero", "map", "prices", "order"].some((k) => vis.get(k)));
    }, { threshold: 0 });
    ["hero", "map", "prices", "order"].forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  const linksTotal = useMemo(() => user?.links ?? linksOf(L, data.values).length, [user, L, data.values]);
  const strengthCap = (data.findings[data.strength]?.formula?.caption ?? "").match(/\*\*(.+?)\.?\*\*/)?.[1]?.replace(/\.$/, "") ?? "";

  return (
    <div>
      <section className="lp-hero" id="hero">
        <div className="lp-wrap">
          <div>
            <h1><span className="lp-kicker">{TL.kicker[L]}</span>{" "}{TL.h1[L]}</h1>
            <p className="lp-sub">{TL.sub[L](data.sample)}</p>
            <div className="lp-btns">
              <a className="lp-btn lp-gold" href="#prices" data-testid="ihero-order"
                onClick={() => track("individual_set", { place: "landing-hero" })}>
                {TL.heroOrder[L](r(one - mine))}<Strike now={one - mine} was={oneSaleWas(terms.saleTable, oneRegular(terms.table))} testid="ihero-was" />
              </a>
              <span className="lp-btns-more">
                <Link className="lp-btn lp-ghost" href="/matrix/individual-example/personal">{TL.readExample[L]}</Link>
                <a className="lp-btn lp-ghost" href="#map">{TL.enterDate[L]}</a>
              </span>
            </div>
            <p className="lp-ai-line"><span>{TL.aiLine[L]} <a href="#who">{TL.howLink[L]}</a></span></p>
            <p className="lp-meta"><RichText text={TL.meta[L]} /></p>
          </div>
          <div className="lp-fan" aria-hidden="true">
            {KIND_CARDS.personal.map((n) => <img key={n} src={arcanumImage(n)} alt="" />)}
            <span>{TL.fanCaption[L]}</span>
          </div>
        </div>
      </section>

      <SummarySheet data={data} mobile={mobile} />

      <LinksMap sample={data.sample} sampleFinding={data.findings[2]?.title ?? ""} onDate={onDate} />

      <section className="lp-doc" aria-label={TL.fragments[L]}>
        <div className="lp-wrap">
          <p className="lp-skip">{TL.skipKey[L](data.chapters[1]?.page ?? 2, data.chapters[0]?.h2 ?? "")}</p>
          <FindingSheet data={data} />
          <p className="lp-skip">{TL.skipToggle[L]}</p>
          <ToggleSheet data={data} />
        </div>
      </section>

      <section className="lp-sec" id="who">
        <div className="lp-wrap">
          <h2 className="lp-sec-h">{TL.whoTitle[L]}</h2>
          <div className="lp-who-box">
            <p>{TL.whoLead[L]}</p>
            <ol className="lp-proc">{TL.proc[L].map(([h, t]) => <li key={h}><b>{h}</b>{t}</li>)}</ol>
            <p className="lp-notgpt"><RichText text={TL.notGpt[L](strengthCap)} /></p>
          </div>
          <div className="lp-cmp" role="table" aria-label={TL.cmpLabel[L]}>
            {TL.cmpHead[L].map(([h, p], i) => <div key={h} className={`lp-hd${i === 1 ? " lp-mid" : ""}`}>{h}<span>{i === 1 ? r(one) : !money.store ? p : i === 0 ? money.reading() : ""}</span></div>)}
            {TL.cmpRows[L].flatMap(([label, a, b, c]) => [
              <div key={`${label}-l`} className="lp-rl">{label}</div>, <div key={`${label}-a`}>{a}</div>,
              <div key={`${label}-b`} className="lp-mid">{b}</div>, <div key={`${label}-c`}>{c}</div>,
            ])}
          </div>
        </div>
      </section>

      <TocSheet data={data} user={user ? { ...user, links: linksTotal } : null} mobile={mobile} />

      <section className="lp-sec" id="how">
        <div className="lp-wrap">
          <h2 className="lp-sec-h">{TL.howTitle[L]}</h2>
          <div className="lp-two">
            <ol className="lp-steps">{TL.howSteps[L](latest).map(([h, t]) => <li key={h}><b>{h}</b><p>{t}</p></li>)}</ol>
            <div className="lp-box"><h3>{TL.guarTitle[L]}</h3><ul className="lp-guar">{TL.guar[L](latest).map((g) => <li key={g}><span>{g}</span></li>)}</ul></div>
          </div>
        </div>
      </section>

      <PricesSection user={user} sampleBirth={data.birth} year={year} oneKind={oneKind} setOneKind={setOneKind}
        custom={custom} setCustom={setCustom} goOrder={goOrder} />

      <OrderSection set={set} setSet={setSet} formKind={formKind} setFormKind={setFormKind} custom={custom} setCustom={setCustom}
        year={year} providers={providers} country={country} initialBirth={userBirth} initialPair={storedPair} latest={latest} preset={preset} child={child} setChild={setChild} />

      <section className="lp-sec lp-faq" id="faq">
        <div className="lp-wrap" style={{ maxWidth: 820 }}>
          <h2 className="lp-sec-h">{TL.faqTitle[L]}</h2>
          <div>{T.faq[L].map(([q, a]) => <details key={q}><summary>{money.priced(q)}</summary><div className="lp-a"><p>{money.priced(a)}</p></div></details>)}</div>
        </div>
      </section>

      <div className={`lp-bar${barOn ? " lp-on" : ""}`}>
        <div className="lp-in">
          <div className="lp-t"><b>{user ? TL.barDate[L](showDate(user.date)) : TL.barSample[L]}</b>
            {r(one - mine)}<Strike now={one - mine} was={oneSaleWas(terms.saleTable, oneRegular(terms.table))} testid="ibar-was" /> · {TL.barUsually[L]}</div>
          <a className="lp-btn lp-gold" href="#prices">{TL.order[L]}</a>
        </div>
      </div>
    </div>
  );
}
