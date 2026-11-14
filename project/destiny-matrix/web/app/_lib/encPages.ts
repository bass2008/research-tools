import { forLocale as localizedArcana } from "@/lib/arcana";
import { forLocale as localizedContent } from "@/lib/content";
import { COMPATIBILITY_HUBS } from "@/lib/contentReader";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import type { LinkPanel } from "@/lib/encyclopediaPanels";
import { D } from "@/lib/i18n";
import { DP } from "@/lib/i18n/dict/pair";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { karmicTailNumberIndex } from "@/lib/karmicTailIndex";
import { forLocale as localizedYearExample } from "@/lib/yearExample";
import type { PageLink } from "./encPosition";

// The panels of the encyclopedia pages that are not part of their text: lists of a section, neighbours,
// «where next». The site draws them with its own markup, /api/content (the app) gives the same titles,
// hints and links. Raw content only: the article builder imports this module.

export interface ListHead { title: string; hint: string }

const arcanumLinks = (L: Locale): PageLink[] => {
  const { ARCANA } = localizedArcana(L);
  const { arcanumHref } = localizedEncyclopedia(L);
  return ARCANA.map((a) => ({ href: arcanumHref(a.n), title: `${a.n} · ${a.title}` }));
};

const byTriple = (a: string, b: string) => {
  const x = a.split("-").map(Number), y = b.split("-").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

export function hubList(L: Locale, family: "arcanum" | "chakra" | "combination"): ListHead {
  const { encyclopediaSection } = localizedEncyclopediaNavigation(L);
  const { CHAKRA_PAGES, allCombinationSlugs } = localizedEncyclopedia(L);
  if (family === "arcanum") return { title: D.enc.allArcana[L], hint: `${encyclopediaSection("arc").hint} · 22` };
  if (family === "chakra") return { title: D.enc.sevenLevels[L], hint: `${encyclopediaSection("chk").hint} · ${CHAKRA_PAGES.length}` };
  return { title: D.enc.allCombinations[L], hint: `${encyclopediaSection("cmb").hint} · ${allCombinationSlugs().length}. ${D.enc.combinationsLead[L]}` };
}

export function chakraPanels(L: Locale, key: string): { others: LinkPanel; arcana: LinkPanel } {
  const { CHAKRA_PAGES, chakraHref } = localizedEncyclopedia(L);
  return {
    others: { title: D.encChakra.otherLevels[L], hint: D.encChakra.otherLevelsHint[L],
      links: CHAKRA_PAGES.filter((o) => o.key !== key).map((o) => ({ href: chakraHref(o.key), title: `${o.index}. ${o.title}` })) },
    arcana: { title: D.encChakra.whichArcanum[L], hint: D.encChakra.whichArcanumHint[L], links: arcanumLinks(L) },
  };
}

export function combinationPage(L: Locale, a: number, b: number) {
  const { arcanum } = localizedArcana(L);
  const { arcanumHref, combinationHref } = localizedEncyclopedia(L);
  const { arcanumContent } = localizedContent(L);
  const x = arcanumContent(a), y = arcanumContent(b);
  if (!x || !y) throw new Error(`нет канонических материалов арканов ${a} и ${b}`);
  const pairName = (p: number, q: number) => D.encCombination.cardPair[L](p, arcanum(p).title, q, arcanum(q).title);
  const neighbours = [a > 1 ? [a - 1, b] : null, b < 22 ? [a, b + 1] : null, a + 1 < b ? [a + 1, b] : null, b > a + 1 ? [a, b - 1] : null]
    .filter((p): p is number[] => Boolean(p));
  return {
    title: D.encCombination.givesAndStumbles[L],
    gives: { title: D.encCombination.gives[L], hint: D.encCombination.givesHint[L], items: [...x.plus.slice(0, 3), ...y.plus.slice(0, 3)] },
    stumbles: { title: D.encCombination.stumbles[L], hint: D.encCombination.stumblesHint[L], items: [...x.minus.slice(0, 3), ...y.minus.slice(0, 3)] },
    neighbours: { title: D.encCombination.neighbours[L], hint: D.encCombination.neighboursHint[L], links: [
      ...neighbours.map(([p, q]) => ({ href: combinationHref(p, q), title: pairName(p, q) })),
      // the caption promises the list of combinations, so the link opens that tab
      { href: `${arcanumHref(a)}?tab=combos`, title: D.encCombination.allCombosOf[L](a) },
      { href: `${arcanumHref(b)}?tab=combos`, title: D.encCombination.allCombosOf[L](b) },
    ] } as LinkPanel,
  };
}

export function karmicTailHubPage(L: Locale) {
  const { arcanumTitle } = localizedArcana(L);
  const { karmicTails } = localizedContent(L);
  const { karmicTailHref } = localizedEncyclopedia(L);
  const items = karmicTails().filter((item) => item.publication.index).sort((a, b) => byTriple(a.key, b.key));
  const placeNames = { M: D.enc.tailPlaceM[L], N: D.enc.tailPlaceN[L], D: D.enc.tailPlaceD[L] };
  return {
    items,
    index: karmicTailNumberIndex(items.map((item) => item.key)).map(({ arcanum, tails }) => ({
      arcanum, title: `${arcanum} · ${arcanumTitle(arcanum)}`,
      links: tails.map(({ key, places }) => ({ href: karmicTailHref(key), title: `${key} · ${places.map((place) => placeNames[place]).join(", ")}` })),
    })),
    arcana: { title: D.enc.tailArcana[L], hint: D.enc.tailArcanaHint[L], links: arcanumLinks(L) } as LinkPanel,
  };
}

export function karmicTailPage(L: Locale, key: string) {
  const { arcanumTitle } = localizedArcana(L);
  const { karmicTail, pairTail } = localizedContent(L);
  const { KARMIC_TAIL_HUB, PAIR_TAIL_HUB, arcanumHref, pairTailHref, parseTail, positionHref, tailByFormula } = localizedEncyclopedia(L);
  const item = karmicTail(key);
  if (!item) return null;
  const formula = tailByFormula(parseTail(item.key) ?? []);
  const arcana = formula?.triple ?? parseTail(item.key) ?? item.arcana;
  const compatibility = item.sections.find((section) => section.h2 === D.encTail.inCompatibilityTitle[L]) ?? null;
  return {
    item, formula, arcana, compatibility,
    personalSections: item.sections.filter((section) => section !== compatibility),
    pairTwin: pairTail(item.key) ? { href: pairTailHref(item.key), title: DP.encPairTail.pairTwin[L](item.key) } as PageLink : null,
    compatibilityLinks: [
      { href: "/compatibility", title: D.encTail.inCompatibilityCalc[L] },
      { href: "/encyclopedia/compatibility", title: D.encTail.inCompatibilityHub[L] },
      { href: PAIR_TAIL_HUB, title: DP.encPairTail.crumb[L] },
    ] as PageLink[],
    howCounted: {
      title: D.encTail.howCounted[L], hint: D.encTail.formulaHint[L],
      text: formula ? `${D.encTail.formulaHead[L]} ${formula.triple.join("–")}${D.encTail.formulaTail[L](formula.sampleBirth.split("-").reverse().join("."))}`
        : D.encTail.notReachable[L],
    },
    relatedHint: D.encTail.relatedHint[L],
    whereNext: { title: D.encTail.whereNext[L], hint: D.encTail.whereNextHint[L], links: [
      ...[...new Set(arcana)].map((n) => ({ href: arcanumHref(n), title: `${n} · ${arcanumTitle(n)}` })),
      { href: KARMIC_TAIL_HUB, title: D.encTail.allTails[L] },
      { href: positionHref("past_lives"), title: D.encTail.howPastLivesRead[L] },
    ] } as LinkPanel,
  };
}

export function pairTailHubPage(L: Locale) {
  const { arcanumTitle } = localizedArcana(L);
  const { pairTail, pairTailKeys } = localizedContent(L);
  const { pairTailHref } = localizedEncyclopedia(L);
  const nums = (key: string) => key.split("-").map(Number);
  const items = pairTailKeys().map((key) => pairTail(key)!).filter((item) => item.publication.index)
    .sort((a, b) => { const [x, y] = [nums(a.key), nums(b.key)]; return x[2] - y[2] || x[0] - y[0] || x[1] - y[1]; });
  const groups = new Map<number, typeof items>();
  for (const item of items) groups.set(nums(item.key)[2], [...(groups.get(nums(item.key)[2]) ?? []), item]);
  return {
    items,
    names: (key: string) => nums(key).map((n) => arcanumTitle(n)).join(" · "),
    list: {
      title: DP.encPairTail.listTitle[L], hint: DP.encPairTail.listHint[L](items.length),
      groups: [...groups].map(([d, tails]) => ({ d, title: DP.encPairTail.groupTitle[L](d, arcanumTitle(d)),
        links: tails.map((t) => ({ href: pairTailHref(t.key), title: t.key })) })),
    },
  };
}

export function pairTailPage(L: Locale, key: string): LinkPanel {
  const { karmicTail, pairTailKeys } = localizedContent(L);
  const { PAIR_TAIL_HUB, karmicTailHref, pairTailHref } = localizedEncyclopedia(L);
  const sorted = (k: string) => k.split("-").map(Number).sort((x, y) => x - y).join("-");
  return { title: DP.encPairTail.whereNext[L], links: [
    ...pairTailKeys().filter((k) => k !== key && sorted(k) === sorted(key)).map((k) => ({ href: pairTailHref(k), title: DP.encPairTail.sibling[L](k) })),
    ...(karmicTail(key) ? [{ href: karmicTailHref(key), title: DP.encPairTail.personal[L](key) }] : []),
    { href: PAIR_TAIL_HUB, title: DP.encPairTail.all[L] },
  ] };
}

export function compatibilityHubPage(L: Locale) {
  const { compatibilityKeys, indexedPairTailKeys } = localizedContent(L);
  const { PAIR_TAIL_HUB } = localizedEncyclopedia(L);
  const numbers = compatibilityKeys().map(Number);
  return {
    deck: { title: DP.encCompat.listTitle[L], hint: `${DP.encCompat.deckHint[L]} · ${numbers.length}`, numbers },
    tails: indexedPairTailKeys().length ? { title: DP.encPairTail.crumb[L], text: DP.encPairTail.short[L], link: { href: PAIR_TAIL_HUB, title: DP.encPairTail.all[L] } } : null,
  };
}

export function compatibilityPage(L: Locale, n: number, related: string[]) {
  const { arcanumTitle } = localizedArcana(L);
  const { compatibilityKeys } = localizedContent(L);
  const { COMPATIBILITY_HUB, arcanumHref, compatibilityHref } = localizedEncyclopedia(L);
  const siblings = compatibilityKeys().map(Number).filter((k) => k !== n);
  return {
    inPersonal: { title: DP.encCompat.inPersonalHint[L], link: { href: arcanumHref(n), title: DP.encCompat.inPersonal[L](n, arcanumTitle(n)) } },
    relatedRefs: [...related, ...COMPATIBILITY_HUBS, "compatibility-tails"],
    others: siblings.length ? { title: DP.encCompat.others[L], links: [
      ...siblings.map((k) => ({ href: compatibilityHref(k), title: `${k} · ${arcanumTitle(k)}` })),
      { href: COMPATIBILITY_HUB, title: DP.encCompat.all[L] },
    ] } as LinkPanel : null,
  };
}

// a year page is an arcanum (1…22) or a year stamp (2026)
export function yearArcanumOf(key: string): number | null {
  if (!/^\d{1,2}$/.test(key)) return null;
  const n = Number(key);
  return n >= 1 && n <= 22 ? n : null;
}

export function yearPage(L: Locale, key: string) {
  const { arcanumShort, arcanumTitle } = localizedArcana(L);
  const { yearKeys } = localizedContent(L);
  const { YEAR_HUB, arcanumHref, yearHref } = localizedEncyclopedia(L);
  const n = yearArcanumOf(key);
  // keys are strings: sorted as such «2» came after «19»
  const siblings = yearKeys().map((k) => ({ key: k, n: yearArcanumOf(k) })).filter((x): x is { key: string; n: number } => x.n !== null && x.key !== key)
    .sort((a, b) => a.n - b.n);
  return {
    n,
    short: n ? arcanumShort(n) : null,
    same: n ? { title: D.encYear.sameArcanumInChart[L], hint: D.encYear.sameArcanumHint[L], link: { href: arcanumHref(n), title: D.encYear.inMatrix[L](n, arcanumTitle(n)) } } : null,
    others: siblings.length ? { title: D.encYear.otherYearArcana[L], hint: D.encYear.otherYearArcanaHint[L], links: [
      ...siblings.map((s) => ({ href: yearHref(s.key), title: `${s.key} · ${arcanumTitle(s.n)}` })),
      { href: YEAR_HUB, title: D.encYear.allYearArcana[L] },
    ] } as LinkPanel : null,
  };
}

export function yearHubPanels(L: Locale) {
  const { arcanumTitle } = localizedArcana(L);
  const { positionHref } = localizedEncyclopedia(L);
  const { buildYear, calendarYear, decadeExample } = localizedYearExample(L);
  // the year is taken at build time, not from the corpus date: otherwise from January 1 the hub would state last year's arcanum
  const math = calendarYear(buildYear());
  const example = decadeExample(math.arcanum);
  return {
    count: {
      title: D.encYear.howToCount[L], hint: D.encYear.howToCountHint[L],
      calendar: { label: D.encYear.calendarArcanum[L], text: D.encYear.calendarText[L](math.year, math.digits, math.sum,
        math.sum === math.arcanum ? "" : D.encYear.thatIs[L](math.arcanum), math.arcanum, arcanumTitle(math.arcanum)) },
      personal: { label: D.encYear.personalArcanum[L], text: D.encYear.personalText[L],
        example: example ? D.encYear.exampleText[L](example.birth, D.encYear.yearsCount[L](example.age), example.from, example.to, example.label) : null },
      note: D.encYear.sectorNote[L],
    },
    decade: { title: D.encYear.decadeBackground[L], hint: D.encYear.decadeBackgroundHint[L], lead: D.encYear.decadeBackgroundLead[L],
      link: { href: positionHref("years"), title: D.encYear.decadeBackgroundLink[L] }, tail: D.encYear.decadeBackgroundTail[L] },
    outside: { title: D.encYear.outsideYearFrame[L], hint: D.encYear.outsideYearFrameHint[L], links: arcanumLinks(L) } as LinkPanel,
  };
}
