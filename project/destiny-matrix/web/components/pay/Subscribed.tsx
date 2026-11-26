"use client";

import { useSession } from "@/components/account/useSession";
import Plans, { type PlanCarry } from "@/components/pay/Plans";
import IndividualCompare from "@/components/pay/IndividualCompare";
import IndividualOffer from "@/components/pay/IndividualOffer";
import { useOfferMode } from "@/components/pay/useOfferMode";
import { D, forLocale as localizedI18n } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import Link from "@/components/ui/LocalizedLink";
import type { PaymentProvider } from "@/lib/tariffs";

/** Подписка уже открывает продукт: покупать нечего, есть путь к разборам. */
export function Subscribed({ locale: L, pair = false }: { locale: Locale; pair?: boolean }) {
  const session = useSession();
  return (
    <div className="panel paybox" data-testid="pay-subscribed">
      <h3>{D.payForm.subscribedTitle[L]}</h3>
      {session.until ? (
        <p className="dim">{D.payForm.subscribedUntil[L](localizedI18n(L).dateLabel(session.until.slice(0, 10), L))}</p>
      ) : null}
      <Link className="btn wide" href={pair ? "/compatibility" : "/report"}>
        {pair ? D.payForm.openCompatibility[L] : D.payForm.openMyReading[L]}
      </Link>
      <p className="hint"><Link href="/account">{D.nav.account[L]}</Link></p>
    </div>
  );
}

// a subscriber gets /pay as it was before the release of 21.11: one line, then the gold section and the comparison;
// `?for=all` gets everyone the page of before the release: the automatic offers, the gold section, the comparison
export function PayChoice({ locale: L, carry, providers = [], everything = false, serverYear }: {
  locale: Locale; pair?: boolean; carry?: PlanCarry; providers?: PaymentProvider[]; everything?: boolean; serverYear: number;
}) {
  const session = useSession();
  if (useOfferMode() !== "subscription") {
    if (!everything) return <Plans locale={L} place="buy" carry={carry} />;
    return <div className="pay-all">
      <p className="lead">{D.individualSale.lead[L]}</p>
      <p className="isale-divider">{D.individualSale.autoDivider[L]}</p>
      <Plans locale={L} place="buy" carry={carry} />
      <IndividualOffer providers={providers} serverYear={serverYear} />
      <IndividualCompare />
    </div>;
  }
  const until = session.until ? localizedI18n(L).dateLabel(session.until.slice(0, 10), L) : "";
  return <>
    <p className="lead">{D.individualSale.leadSubscribed[L]}</p>
    <p className="panel pay-subscribed" data-testid="pay-subscribed">{D.individualSale.subscribedLine[L](until)}</p>
    <IndividualOffer providers={providers} serverYear={serverYear} />
    <IndividualCompare />
  </>;
}
