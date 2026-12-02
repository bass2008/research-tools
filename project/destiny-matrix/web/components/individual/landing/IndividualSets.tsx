"use client";

import type { ReactNode } from "react";
import { arcanumImage } from "@/components/matrix/ArcanumCard";
import { Ladder, Steppers } from "@/components/pay/IndividualBuilder";
import { useLocale } from "@/components/ui/LocaleProvider";
import Link from "@/components/ui/LocalizedLink";
import Strike from "@/components/ui/Strike";
import { D } from "@/lib/i18n";
import { COUPLE_CARDS, EMPTY_CART, KIND_CARDS, SELF_YEAR_CARDS, quote, saleWas, type Cart } from "@/lib/individualPricing";
import KindSwitch from "./KindSwitch";
import { showDate, type Kind, type OneKind, type SetKey, type UserInfo } from "./types";
import { useSets } from "./useSets";
import "./sets.css";

// the perk note follows the page around the block; the rest of the look lives in ./sets.css
const PERK = { lp: "lp-nosub", pw: "pw-perk" };

/** Ready sets and the builder; "Choose" hands the set to the order form. */
export default function IndividualSets({ skin, user, year, yearNote, oneKind, setOneKind, custom, setCustom, onChoose }: {
  skin: keyof typeof PERK; user: UserInfo | null; year: number; yearNote: ReactNode;
  oneKind: OneKind; setOneKind: (k: OneKind) => void; custom: Cart; setCustom: (c: Cart) => void;
  onChoose: (set: SetKey, kind?: OneKind) => void;
}) {
  const L = useLocale();
  const T = D.individualSale;
  const TL = D.individualLanding;
  const { terms, money, PW, r, priceOf, regularOf, plans } = useSets();
  // «separately» and the price per reading are rouble comparisons: a store window shows only what it sells
  const apart = (n: number) => money.decor ? T.separately[L](r(terms.table.rows[n].separately)) : "";
  const after = terms.table.after_three;
  const was = (c: Cart) => <Strike now={priceOf(c)} was={saleWas(c, terms.saleTable, after ? regularOf(c) : 0)} />;
  const oneBase: Kind = oneKind === "child" ? "personal" : oneKind;
  const oneCart = { ...EMPTY_CART, [oneBase]: 1 };
  const q = quote(custom, terms.table);
  const cards = (ns: number[]) => <div className="iset-cards">{ns.map((n) => <img key={n} src={arcanumImage(n, true)} alt="" />)}</div>;
  const choose = (s: SetKey, kind?: OneKind) => (e: React.MouseEvent) => { e.preventDefault(); onChoose(s, kind); };
  return <div className="iset">
    {after && <p className={PERK[skin]} data-testid="isale-perk"><b>{T.perkThreeStrong[L](terms.bought)}</b> {T.perkThree[L](PW)}</p>}
    <div className="iset-plans">
      <article className="iset-plan" data-testid="iset-one">
        <div className="iset-ph"><div><h3>{T.setOne[L]}</h3><p className="iset-tagline">{TL.oneTagline[L]}</p></div>{cards(KIND_CARDS[oneBase])}</div>
        <KindSwitch value={oneKind} onChange={setOneKind} testid="iset-one" />
        <p className="iset-desc">{TL.kindDesc[L][oneKind](oneKind === "personal" ? (user ? TL.theDate[L](showDate(user.date)) : TL.yourDate[L]) : String(year))}</p>
        <p className="iset-price">{r(priceOf(oneCart))}{was(oneCart)}</p>
        <p className="iset-price-sub">{after ? T.afterThreeSub[L](PW) : T.setOneSub[L]}</p>
        <a className="iset-btn" href="#order" onClick={choose("one", oneKind)}>{T.choose[L]}</a>
        <Link className="iset-ex" href={`/matrix/individual-example/${oneKind}`}>{TL.exLabel[L][oneKind]}</Link>
      </article>
      <article className="iset-plan iset-rec" data-testid="iset-selfYear">
        <span className="iset-ribbon">{TL.ribbon[L]}</span>
        <div className="iset-ph"><div><h3>{T.setSelfYear[L](year)}</h3><p className="iset-tagline">{TL.selfYearTagline[L](year)}</p></div>{cards(SELF_YEAR_CARDS)}</div>
        <p className="iset-desc">{TL.selfYearDesc[L](year)}</p>
        {yearNote && <p className="iset-year">{yearNote}</p>}
        <p className="iset-price">{r(priceOf(plans.self))}{was(plans.self)}</p>
        <p className="iset-price-sub">{after ? T.afterThreeSub[L](PW) : apart(1)}</p>
        <a className="iset-btn iset-gold" href="#order" onClick={choose("selfYear")}>{T.choose[L]}</a>
        <Link className="iset-ex" href="/matrix/individual-example/year">{TL.exLabel[L].year}</Link>
      </article>
      <article className="iset-plan" data-testid="iset-couple">
        <div className="iset-ph"><div><h3>{T.setCouple[L]}</h3><p className="iset-tagline">{TL.coupleTagline[L]}</p></div>{cards(COUPLE_CARDS)}</div>
        <p className="iset-desc">{TL.coupleDesc[L]}</p>
        <p className="iset-price">{r(priceOf(plans.couple))}{was(plans.couple)}</p>
        <p className="iset-price-sub">{after ? T.afterThreeSub[L](PW) : [apart(2), T.coupleExtra[L](PW)].filter(Boolean).join(" · ")}</p>
        <a className="iset-btn" href="#order" onClick={choose("couple")}>{T.choose[L]}</a>
        <Link className="iset-ex" href="/matrix/individual-example/pair">{TL.exLabel[L].pair}</Link>
      </article>
    </div>
    <div className="iset-builder" data-testid="ibuilder">
      <div className="iset-copy">
        <p className="iset-kicker">{TL.builderKicker[L]}</p>
        <h3>{TL.builderTitle[L]}</h3>
        <p>{T.builderText[L](PW)}</p>
      </div>
      <div className="iset-box">
        <Steppers cart={custom} setCart={setCustom} maxTotal={terms.maxOrder} />
        <Ladder count={q.count} late={after} prices={terms.ladder} />
        <div className="iset-total">
          <p data-testid="ib-total"><b>{r(q.total)}</b> · {T.readings[L](q.count)}{q.perReading && money.decor ? <> · {TL.each[L](r(q.perReading))}</> : null}<Strike now={q.total} was={saleWas(custom, terms.saleTable, after ? q.regular : q.separately)} /></p>
          <a className="iset-btn iset-gold" href="#order" onClick={choose("custom")}>{T.checkout[L]}</a>
        </div>
      </div>
    </div>
  </div>;
}
