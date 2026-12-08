import { ALL_FREE } from "@/lib/access";
import method from "@/lib/__fixtures__/method.json";
import { forLocale as localizedArcana } from "@/lib/arcana";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { relatedPanel, type LinkPanel } from "@/lib/encyclopediaPanels";
import { D } from "@/lib/i18n";
import type { Lang as Locale } from "@/lib/i18n/lang";
import { forLocale as localizedMatrix } from "@/lib/matrix";
import { forLocale as localizedMatrixMap } from "@/lib/matrixMap";
import { individualCardLinks } from "@/lib/individualCardLinks";
import { pointHref } from "@/lib/pointLinks";
import { forLocale as localizedPositionArcanum, PURPOSE_POINTS } from "@/lib/positionArcanum";
import { forLocale as localizedPublicSpec } from "@/lib/publicSpec";
import { forLocale as localizedSectionReadings } from "@/lib/sectionReadings";
import { forLocale as localizedSectionReadingShared, type PersonalSectionKey } from "@/lib/sectionReadingShared";
import { forLocale as localizedSections } from "@/lib/sections";
import { forLocale as localizedContent } from "@/lib/content";

export interface PageLink { href: string; title: string }

// The parts of a position page in the order the page shows them. The site draws each part with its own
// markup; /api/content (the app) turns the shared ones into blocks and skips the site's own: the chart,
// the offers and the calculator promo.
export type PositionPart =
  | { slot: "map" }
  | { slot: "formula"; title: string; hint: string; text: string; inReport: { free: boolean } | null }
  | { slot: "meaning"; paragraphs: string[] }
  | { slot: "sections" }
  | { slot: "familyOffer" }
  | { slot: "moreAboutCharacter"; link: PageLink }
  | { slot: "example"; title: string; hint: string; text: string; link: PageLink }
  | { slot: "reading"; title: string; hint: string; text: string }
  | { slot: "promo"; lead: string }
  | { slot: "crossings"; panel: LinkPanel }
  | { slot: "faq" }
  | { slot: "lines"; panel: LinkPanel }
  | { slot: "sectionPositions"; panel: LinkPanel }
  | { slot: "allArcana"; title: string; hint: string; cards: Array<{ n: number; num: string; title: string; text: string; href: string }> }
  | { slot: "related"; panel: LinkPanel | null }
  | { slot: "nearby"; panel: LinkPanel }
  | { slot: "seeInChart" };

export function positionPage(L: Locale, key: string) {
  const { ARCANA } = localizedArcana(L);
  const { POSITIONS, positionByKey, positionHref } = localizedEncyclopedia(L);
  const { arcanumInPosition, positionArcanumRows, positionContent } = localizedContent(L);
  const { positionArcanumHref, positionArcanumLabel } = localizedPositionArcanum(L);
  const { calculate } = localizedMatrix(L);
  const { mapPointsFor, mapPointsForSection, sectionLineKeys } = localizedMatrixMap(L);
  const { sectionByKey } = localizedSections(L);
  const { FREE_POSITION_KEYS } = localizedPublicSpec(L);
  const { encyclopediaSectionHref } = localizedEncyclopediaNavigation(L);
  const { PERSONAL_SECTION_KEYS } = localizedSectionReadingShared(L);
  const { sectionExampleNote, sectionReadingHref, sectionReadingSlug } = localizedSectionReadings(L);

  const p = positionByKey(key);
  if (!p) return null;
  const extra = positionContent(p.key);
  if (!extra) throw new Error(`нет канонического материала позиции ${p.key}`);
  const section = p.kind === "section" ? sectionByKey(p.key) : undefined;
  // a point marks itself, a section all its points: «линия любви в матрице где» asks for the whole line
  // a purpose has no circle of its own: the chart marks the points it is added up from
  const sources = PURPOSE_POINTS[p.key];
  const spots = sources ? mapPointsFor(sources) : p.kind === "section" ? mapPointsForSection(p.key, extra.points.map((x) => x.key)) : mapPointsFor([p.key]);
  const highlight = sources ?? (p.kind === "section" ? sectionLineKeys(p.key, extra.points.map((x) => x.key)) : [p.key]);
  const crossings = positionArcanumRows().filter((item) => item.position === p.key).sort((a, b) => a.arcanum - b.arcanum);
  const siblings = nearbyPositions(POSITIONS, p);
  // the free chapters' points are shown by the free calculation: six pages used to ask money for them
  const isFree = section?.access === "free" || FREE_POSITION_KEYS.includes(p.key);
  const exampleMatrix = calculate("1993-03-31", "f");
  // the chakra guide carries the chart widget and the only date form inside its text (slot «calc»)
  const guide = p.key === "chakras";
  const personalKey = (PERSONAL_SECTION_KEYS as readonly string[]).includes(p.key) ? p.key as PersonalSectionKey : null;
  const exampleHref = p.key === "past_lives" ? `/encyclopedia/karmic-tail/${exampleMatrix.karmic_tail.join("-")}`
    : personalKey && !guide ? sectionReadingHref(personalKey, exampleMatrix) : null;
  const exampleCode = personalKey ? sectionReadingSlug(personalKey, exampleMatrix) : p.key === "past_lives" ? exampleMatrix.karmic_tail.join("-") : null;
  // the same paragraph stood on 17 pages; the roles and arcana of the example differ, so the note is built from them
  const exampleText = personalKey ? sectionExampleNote(personalKey, exampleMatrix) : D.encPosition.personalExampleLead[L](exampleCode ?? "");
  const curated: Record<string, { hint: string; text: string; link: PageLink }> = {
    character: { hint: D.encPosition.characterExampleHint[L], text: D.encPosition.characterExampleText[L], link: { href: "/encyclopedia/character/4-3-22", title: D.encPosition.characterExampleLink[L] } },
    comfort: { hint: D.encPosition.comfortExampleHint[L], text: D.encPosition.comfortExampleText[L], link: { href: "/encyclopedia/comfort/4-15-7", title: D.encPosition.comfortExampleLink[L] } },
    profession: { hint: D.encPosition.professionExampleHint[L], text: D.encPosition.professionExampleText[L], link: { href: "/encyclopedia/profession/3-10-7", title: D.encPosition.professionExampleLink[L] } },
  };

  const parts: PositionPart[] = [{ slot: "map" }];
  if (!guide) parts.push({ slot: "formula", title: D.encPosition.howCounted[L], hint: D.encPosition.howCountedHint[L], text: extra.formula, inReport: section ? { free: isFree } : null });
  parts.push({ slot: "meaning", paragraphs: extra.meaning }, { slot: "sections" });
  if (p.key === "parent_child_line") parts.push({ slot: "familyOffer" });
  if (p.key === "day") parts.push({ slot: "moreAboutCharacter", link: { href: positionHref("character"), title: D.encPosition.moreAboutCharacter[L] } });
  if (curated[p.key]) parts.push({ slot: "example", title: D.encPosition.personalExampleTitle[L], ...curated[p.key] });
  else if (exampleHref && exampleCode) parts.push({
    slot: "example", title: D.encPosition.personalExampleTitle[L], text: exampleText, link: { href: exampleHref, title: D.encPosition.personalExampleLink[L] },
    hint: p.key === "chakras" ? D.encPosition.chakraExampleHint[L] : p.key === "years" ? D.encPosition.yearsExampleHint[L] : D.encPosition.calculatedResult[L](exampleCode),
  });
  if (extra.reading) parts.push({ slot: "reading", title: D.encPosition.howToRead[L], hint: D.encPosition.howToReadHint[L], text: extra.reading });
  // only two chapters of the reading are free: a free result cannot be promised on the other eighteen
  if (!guide) parts.push({ slot: "promo", lead: isFree || ALL_FREE ? D.encPosition.promoFreeLead[L](p.title) : D.encPosition.promoPaidLead[L](p.title) });
  // the crossings are what people ask for («8 аркан профессии»); without these links 80 registry pages had no way in
  if (crossings.length) parts.push({ slot: "crossings", panel: { title: D.encPosition.crossingsTitle[L], hint: D.encPosition.crossingsHint[L](crossings.length),
    links: crossings.map((item) => ({ href: positionArcanumHref(item.position, item.arcanum), title: positionArcanumLabel(item) })) } });
  parts.push({ slot: "faq" });
  // «Карта энергий» links seven level articles, not points of the chart
  if (extra.links?.length) parts.push({ slot: "lines", panel: {
    title: p.kind === "section" ? D.encPosition.levelsTitle[L] : D.encPosition.pointLineTitle[L],
    hint: p.kind === "section" ? D.encPosition.levelsHint[L] : D.encPosition.pointLineHint[L],
    links: extra.links.map((l) => ({ href: l.href, title: l.label })) } });
  if (p.kind === "section") {
    if (extra.points.length) parts.push({ slot: "sectionPositions", panel: { title: D.encPosition.sectionPositions[L], hint: D.encPosition.sectionPositionsHint[L],
      links: extra.points.map((point) => ({ href: positionHref(point.key), title: point.title })) } });
  } else {
    // Decision 46: an arcanum of this point leads to its «N аркан в позиции» article when there is one
    const links = individualCardLinks(L);
    // only the numbers the method can put here: a card for an arcanum that never lands on the point is a reading of nothing
    const reachable = (method.reachable_arcana as Record<string, number[]>)[p.key];
    const never = reachable ? ARCANA.filter((a) => !reachable.includes(a.n)).map((a) => a.n) : [];
    parts.push({ slot: "allArcana", title: never.length ? D.encPosition.allArcanaReachable[L] : D.encPosition.allArcanaHere[L],
      hint: never.length ? `${D.encPosition.allArcanaHereHint[L]}. ${D.encPosition.allArcanaNever[L](never.join(", "))}` : D.encPosition.allArcanaHereHint[L],
      cards: ARCANA.filter((a) => !never.includes(a.n)).map((a) => ({ n: a.n, num: D.encPosition.arcanumNumber[L](a.n), title: a.title, text: arcanumInPosition(a.n, p.key), href: pointHref(links, p.key, a.n) })) });
  }
  parts.push({ slot: "related", panel: relatedPanel(L, positionHref(p.key), [], { title: D.encPosition.relatedTitle[L], hint: D.encPosition.relatedHint[L] }) });
  parts.push({ slot: "nearby", panel: { title: D.encPosition.nearby[L], hint: p.kind === "section" ? D.encPosition.nearSections[L] : D.encPosition.nearPoints[L],
    links: [...siblings.map((s) => ({ href: positionHref(s.key), title: s.title })),
      { href: encyclopediaSectionHref(p.kind === "section" ? "sec" : "pts"), title: p.kind === "section" ? D.encPosition.allSections[L] : D.encPosition.allPositions[L] }] } });
  parts.push({ slot: "seeInChart" });
  return { p, extra, spots, highlight, guide, parts };
}

// how each point is added up (lib/matrix.ts): a point's neighbours are the points it is made of and the points made of it
const MADE_OF: Record<string, string[]> = {
  mission: ["day", "month", "year"], center: ["day", "month", "year", "mission"],
  father_line: ["day", "month"], mother_line: ["month", "year"], descendants: ["year", "mission"], inheritance: ["mission", "day"],
  comfort_west: ["day", "center"], comfort_north: ["month", "center"], comfort_east: ["year", "center"], comfort_south: ["mission", "center"],
  love_middle: ["comfort_south", "comfort_east"], purpose_personal: ["day", "month", "year", "mission"],
  purpose_social: ["father_line", "mother_line", "descendants", "inheritance"], harmony: ["purpose_personal", "purpose_social"],
  planetary: ["purpose_social", "harmony"],
};

export function nearbyPositions<T extends { key: string; kind: string }>(all: T[], p: { key: string; kind: string }): T[] {
  const same = all.filter((x) => x.kind === p.kind);
  if (p.kind === "section") {
    const i = same.findIndex((x) => x.key === p.key);
    return same.slice(Math.max(0, i - 4), i + 5).filter((x) => x.key !== p.key);
  }
  const near = new Set([...(MADE_OF[p.key] ?? []), ...Object.keys(MADE_OF).filter((k) => MADE_OF[k].includes(p.key))]);
  return same.filter((x) => near.has(x.key));
}
