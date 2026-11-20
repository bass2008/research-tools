"use client";

import { useIndividualTerms } from "@/components/pay/individualTerms";
import { useLocale } from "@/components/ui/LocaleProvider";
import Link from "@/components/ui/LocalizedLink";
import { track } from "@/lib/analytics";
import { D } from "@/lib/i18n";

// One line under the automatic offers, never a section of its own: on /pay people came to buy those.
export default function IndividualStrip() {
  const L = useLocale();
  const terms = useIndividualTerms();
  if (!terms.payable) return null;
  return (
    <p className="dim pay-istrip" data-testid="pay-individual-strip">
      {D.individualSale.payStrip[L]}{" "}
      <Link href="/individual" onClick={() => track("individual_click", { place: "pay_strip" })}>✦&nbsp;{D.individualSale.payStripLink[L]}</Link>
    </p>
  );
}
