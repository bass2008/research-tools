"use client";

import { usePathname } from "next/navigation";
import HeaderIcon from "@/components/ui/HeaderIcon";
import { isOpen } from "@/components/ui/HeaderNav";
import { useLocale } from "@/components/ui/LocaleProvider";
import SiteLink from "@/components/ui/SiteLink";
import { navItems } from "@/components/ui/navItems";
import { track } from "@/lib/analytics";
import { D } from "@/lib/i18n";
import { splitPublicPath } from "@/lib/publicRouting";

// Phones: the header's sections move to a tab bar at the bottom, as in the app.
export default function BottomNav({ plain }: { plain?: boolean }) {
  const L = useLocale();
  const path = splitPublicPath(usePathname()).path ?? "";
  const items = navItems(L);
  const ind = isOpen(path, "/individual");
  return (
    <nav className="bottomnav" aria-label={D.nav.sections[L]} data-testid="bottom-nav" suppressHydrationWarning>
      {items.map(({ href, short, icon }) => {
        const on = isOpen(path, href);
        return (
          <SiteLink key={href} plain={plain} href={href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
            <HeaderIcon name={icon} /><span>{short}</span>
          </SiteLink>
        );
      })}
      <SiteLink plain={plain} href="/individual" className={ind ? "bn-ind on" : "bn-ind"} aria-current={ind ? "page" : undefined}
        aria-label={D.nav.individual[L]} onClick={() => track("individual_click", { place: "bottomnav" })}>
        <span className="star" aria-hidden="true">✦</span><span>{D.nav.tabIndividual[L]}</span>
      </SiteLink>
    </nav>
  );
}
