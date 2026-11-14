"use client";

import { useLocale } from "@/components/ui/LocaleProvider";
import SiteLink from "@/components/ui/SiteLink";
import { track } from "@/lib/analytics";
import { D } from "@/lib/i18n";

export default function IndividualNavLink({ plain, on = false }: { plain?: boolean; on?: boolean }) {
  const L = useLocale();
  return <SiteLink plain={plain} className={on ? "hnav-ind on" : "hnav-ind"} data-testid="nav-individual" href="/individual"
    aria-current={on ? "page" : undefined} data-tip={D.nav.individual[L]}
    onClick={() => track("individual_click", { place: "header" })}>
    <span className="star" aria-hidden="true">✦</span><span className="lbl"> {D.nav.individual[L]}</span>
  </SiteLink>;
}
