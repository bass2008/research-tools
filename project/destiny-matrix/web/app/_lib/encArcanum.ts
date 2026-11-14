import { forLocale as localizedArcana } from "@/lib/arcana";
import { forLocale as localizedContent } from "@/lib/content";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { relatedPanel, type LinkPanel } from "@/lib/encyclopediaPanels";
import { D } from "@/lib/i18n";
import { DP } from "@/lib/i18n/dict/pair";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { forLocale as localizedPositionArcanum } from "@/lib/positionArcanum";
import type { PageLink } from "./encPosition";

// What an arcanum page shows after its text: the couples with the other arcana, where the arcanum stands
// (positions and karmic tails) and the related pages. The site draws them as tabs and panels; /api/content
// (the app) gives the same titles, hints and links.
export function arcanumPage(L: Locale, n: number) {
  const { ARCANA } = localizedArcana(L);
  const { KARMIC_TAIL_HUB, arcanumHref, compatibilityHref, karmicTailHref } = localizedEncyclopedia(L);
  const { arcanumContent, combinationContent, compatibilityArcanum, karmicTails } = localizedContent(L);
  const { positionArcanumHref, positionArcanumLabel, registryItems } = localizedPositionArcanum(L);
  const e = arcanumContent(n);
  if (!e) throw new Error(`нет канонического материала для аркана ${n}`);
  const crossings = registryItems().filter((item) => item.arcanum === n);
  const tails = karmicTails().filter((t) => t.arcana.includes(n));
  // the couple's caption comes from the written text of the combination: the old generator glued the gift of
  // one card to the verb of the other into the same nonsense for all 21 couples
  const combos = e.combinations.map((c) => {
    const [lo, hi] = n < c.with ? [n, c.with] : [c.with, n];
    const written = combinationContent(`${lo}-${hi}`);
    if (!written) throw new Error(`нет канонического материала сочетания ${lo}-${hi}`);
    return { with: c.with, href: c.href, name: `${e.title} ${D.encArcanum.and[L]} ${ARCANA[c.with - 1].title}`, short: written.short };
  });
  // what the article already linked in its text, the related block does not repeat
  const linked = e.article ? [...JSON.stringify(e.article.sections).matchAll(/\]\((\/[^)\s]*)\)/g)].map((m) => m[1]) : [];
  const tailHrefs = tails.map((t) => karmicTailHref(t.key));
  const pairLink: PageLink = compatibilityArcanum(n)
    ? { href: compatibilityHref(n), title: DP.inCompatibility[L](e.title) }
    : { href: "/compatibility", title: D.encArcanum.pairCalc[L] };
  return {
    e,
    pairLink,
    combos: { title: D.encArcanum.tabCombos[L], hint: D.encArcanum.combosHint[L], items: combos },
    where: {
      title: D.encArcanum.tabWhere[L],
      crossings: crossings.length ? {
        title: D.encArcanum.crossingsTitle[L], hint: D.encArcanum.crossingsHint[L](crossings.length),
        links: crossings.map((item) => ({ href: positionArcanumHref(item.position, item.arcanum), title: positionArcanumLabel(item) })),
      } as LinkPanel : null,
      tails: tails.length ? {
        title: D.encArcanum.tailsTitle[L], hint: D.encArcanum.tailsHint[L](n),
        links: [...tails.map((t) => ({ href: karmicTailHref(t.key), title: t.key })), { href: KARMIC_TAIL_HUB, title: D.encArcanum.allTails[L] }],
      } as LinkPanel : null,
    },
    // the tails block above already listed its triples; the year article is shown here, it has no tab of its own
    related: relatedPanel(L, arcanumHref(n), [], { skip: [...tailHrefs, ...linked], title: D.encArcanum.relatedTitle[L], hint: D.encArcanum.relatedHint[L] }),
  };
}
