import { forLocale as localizedContent } from "./content";
import { COMPATIBILITY_HUBS } from "./contentReader";
import { forLocale as localizedEncyclopedia, YEAR_HUB } from "./encyclopedia";
import { D } from "./i18n";
import { DP } from "./i18n/dict/pair";
import type { Lang as Locale } from "./i18n/lang";
import { forLocale as localizedRelated, type RelatedLink } from "./related";

// A titled list of links an encyclopedia page shows after its text. One model for both readers: the site draws
// it as a panel, the app's /api/content turns it into a heading, a hint and the links.
export interface LinkPanel {
  title: string;
  hint?: string;
  links: RelatedLink[];
}

export function relatedPanel(L: Locale, path: string, refs: string[], o: { skip?: string[]; title?: string; hint?: string } = {}): LinkPanel | null {
  const links = localizedRelated(L).relatedBoth(path, refs).filter((l) => !(o.skip ?? []).includes(l.href));
  return links.length ? { title: o.title ?? D.octagram.relatedTitle[L], hint: o.hint ?? D.octagram.relatedHint[L], links } : null;
}

// «Куда дальше» of a concept hub: the encyclopedia, the tail, the year and the other hubs
export function hubWhereNext(L: Locale, key: string): LinkPanel {
  const { hubHref } = localizedEncyclopedia(L);
  const { hub, hubKeys } = localizedContent(L);
  const pair = COMPATIBILITY_HUBS.includes(key);
  return {
    title: D.octagram.hubWhereNext[L],
    hint: D.octagram.hubWhereNextHint[L],
    links: [
      ...(pair ? [{ href: "/compatibility", title: DP.encCompat.calcLink[L] }, { href: "/encyclopedia/compatibility", title: DP.encCompat.all[L] }] : []),
      { href: "/encyclopedia", title: D.octagram.encTitle[L] },
      { href: "/encyclopedia/karmic-tail", title: D.octagram.karmicTail[L] },
      { href: YEAR_HUB, title: D.octagram.matrixForYear[L] },
      ...hubKeys().filter((k) => k !== key).map((k) => ({ href: hubHref(k), title: hub(k)!.title })),
    ],
  };
}
