import type { HeaderIconName } from "@/components/ui/HeaderIcon";
import { D } from "@/lib/i18n";
import { DP } from "@/lib/i18n/dict/pair";
import type { Lang } from "@/lib/i18n/lang";

// The site's sections, in the header and in the phone tab bar. «Индивидуальный» follows them on its own.
export function navItems(L: Lang): Array<{ href: string; label: string; short: string; icon: HeaderIconName }> {
  return [
    { href: "/today", label: D.nav.today[L], short: D.nav.today[L], icon: "today" },
    { href: "/report", label: D.nav.myReading[L], short: D.nav.tabReading[L], icon: "matrix" },
    { href: "/compatibility", label: DP.navTitle[L], short: D.nav.tabPair[L], icon: "pair" },
    { href: "/encyclopedia", label: D.nav.encyclopedia[L], short: D.nav.tabLibrary[L], icon: "book" },
  ];
}
