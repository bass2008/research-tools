"use client";

import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useOfferMode } from "@/components/pay/useOfferMode";
import { useLocale } from "@/components/ui/LocaleProvider";
import Link from "@/components/ui/LocalizedLink";
import { track } from "@/lib/analytics";
import { D } from "@/lib/i18n";
import { rub } from "@/lib/individualMoney";

// One line under the automatic offers, never a section of its own: on /pay people came to buy those.
// It opens the gold section under the same offers (`?for=all`), the one a subscriber sees.
export default function IndividualStrip() {
  const L = useLocale();
  const terms = useIndividualTerms();
  const mode = useOfferMode();
  // a subscriber sees the individual offer itself above
  if (!terms.payable || mode === "subscription") return null;
  const off = terms.table.discount.personal;
  return (
    <p className="dim pay-istrip" data-testid="pay-individual-strip">
      {D.individualSale.payStrip[L]}{" "}
      <Link href="/pay?for=all#individual" onClick={() => track("individual_click", { place: "pay_strip" })}>✦&nbsp;{D.individualSale.payStripLink[L]}</Link>
      {mode === "sell" && off > 0 && (
        <span className="pay-istrip-note" data-testid="pay-individual-discount">{D.individualSale.payStripDiscount[L](rub(off, L))}</span>
      )}
    </p>
  );
}
