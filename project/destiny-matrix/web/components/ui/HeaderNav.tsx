"use client";

import { usePathname } from "next/navigation";
import HeaderIcon from "@/components/ui/HeaderIcon";
import IndividualNavLink from "@/components/ui/IndividualNavLink";
import { useLocale } from "@/components/ui/LocaleProvider";
import SiteLink from "@/components/ui/SiteLink";
import { navItems } from "@/components/ui/navItems";
import { splitPublicPath } from "@/lib/publicRouting";

export function isOpen(path: string, section: string): boolean {
  return section === "/" ? path === "/" : path === section || path.startsWith(`${section}/`);
}

export default function HeaderNav({ plain }: { plain?: boolean }) {
  const L = useLocale();
  const path = splitPublicPath(usePathname()).path ?? "";
  const items = navItems(L);
  return (
    <nav className="hnav" suppressHydrationWarning>
      {items.map(({ href, label, icon }) => {
        const on = isOpen(path, href);
        return (
          <SiteLink key={href} plain={plain} href={href} className={on ? "on" : undefined}
            aria-current={on ? "page" : undefined} data-tip={label}>
            <HeaderIcon name={icon} /><span className="lbl">{label}</span>
          </SiteLink>
        );
      })}
      <IndividualNavLink plain={plain} on={isOpen(path, "/individual")} />
    </nav>
  );
}
