import type { forLocale as contentForLocale } from "@/lib/content";
import type { ArticleContent } from "@/lib/contentReader";
import type { forLocale as encyclopediaForLocale } from "@/lib/encyclopedia";
import { forLocale as navigationForLocale } from "@/lib/encyclopediaNavigation";
import { forLocale as indexForLocale } from "@/lib/encyclopediaIndex";
import { forLocale as characterForLocale } from "@/lib/character";
import { forLocale as combinationForLocale } from "@/lib/combinationReading";
import { forLocale as readingsForLocale } from "@/lib/sectionReadings";
import { forLocale as positionsForLocale } from "@/lib/positionArcanum";
import { forLocale as mapForLocale } from "@/lib/matrixMap";
import { forLocale as textForLocale } from "@/lib/text";
import { PERSONAL_SECTION_KEYS, type PersonalSectionKey } from "@/lib/sectionReadingShared";
import type { Lang } from "@/lib/i18n/hosts";
import { D } from "@/lib/i18n";
import { chakraAtlas } from "@/lib/i18n/dict/chakraAtlas";
import { DP } from "@/lib/i18n/dict/pair";
import type { ContentBlock } from "@/lib/mobileContentContract";
import { hubWhereNext, relatedPanel } from "@/lib/encyclopediaPanels";
import { faq, heading, link, listBlocks, listHead, panel, paragraph, paragraphs, readingBlocks, sections, type ListGroup } from "./articleBlocks";
import { positionPage } from "./encPosition";
import { arcanumPage } from "./encArcanum";
import { chakraPanels, combinationPage, compatibilityHubPage, compatibilityPage, hubList, karmicTailHubPage, karmicTailPage, pairTailHubPage, pairTailPage, yearHubPanels, yearPage } from "./encPages";
import type { ArticleSource } from "./article";

export interface Page { source: ArticleSource; title: string; lead: string; blocks: ContentBlock[] }
export interface Ctx {
  locale: Lang; path: string; url: URL; family?: string; key?: string; child?: string;
  c: ReturnType<typeof contentForLocale>; e: ReturnType<typeof encyclopediaForLocale>;
  arcanumTitle: (n: number) => string;
  cards: (numbers: number[]) => ContentBlock;
}
interface Family { when: (x: Ctx) => boolean; build: (x: Ctx) => Page | null }

const textPage = (entry: ArticleContent, blocks: ContentBlock[]): Page => ({ source: { kind: "text", data: entry }, title: entry.title, lead: entry.short, blocks });
// a plain text article: its introduction, sections, questions and related links
const textBlocks = (x: Ctx, entry: ArticleContent): ContentBlock[] => [...paragraphs(entry.intro, x.locale), ...sections(entry.sections, x.locale),
  ...faq(entry.faq, x.locale), ...panel(relatedPanel(x.locale, x.path, entry.related))];
const textArticle = (x: Ctx, entry: ArticleContent | null, more: (blocks: ContentBlock[]) => ContentBlock[] = (b) => b): Page | null =>
  entry ? textPage(entry, more(textBlocks(x, entry))) : null;

function arcanum(x: Ctx): Page | null {
  const { locale, c, e, arcanumTitle } = x;
  const entry = c.arcanumContent(Number(x.key));
  if (!entry) return null;
  const page = arcanumPage(locale, entry.n);
  const blocks: ContentBlock[] = [x.cards([entry.n])];
  if (entry.article) blocks.push(...paragraphs(entry.article.intro, locale), ...sections(entry.article.sections, locale,
    { label: page.pairLink.title, href: page.pairLink.href }), ...faq(entry.article.faq, locale));
  else blocks.push(...entry.meaning.flatMap(paragraph), ...sections(entry.sections, locale),
    ...heading(D.encCombination.gives[locale]), { type: "list", ordered: false, items: entry.plus },
    ...heading(D.encCombination.stumbles[locale]), { type: "list", ordered: false, items: entry.minus }, ...faq(entry.faq, locale));
  if (!entry.article) for (const [position, text] of Object.entries(entry.inPositions)) blocks.push(link(e.positionByKey(position)?.title ?? position, e.positionHref(position)), ...paragraph(text));
  blocks.push(...heading(page.combos.title), ...paragraph(page.combos.hint), ...page.combos.items.map((item) => link(item.name, item.href, item.short)),
    ...heading(page.where.title), ...panel(page.where.crossings), ...panel(page.where.tails), ...panel(page.related));
  const prev = entry.n === 1 ? 22 : entry.n - 1, next = entry.n === 22 ? 1 : entry.n + 1;
  blocks.push(link(`${prev} · ${arcanumTitle(prev)}`, e.arcanumHref(prev)), link(`${next} · ${arcanumTitle(next)}`, e.arcanumHref(next)));
  return { source: { kind: "arcanum", data: entry }, title: entry.article?.title ?? entry.seo.title, lead: entry.article?.short ?? entry.short, blocks };
}

function intersection(x: Ctx): Page | null {
  const registry = positionsForLocale(x.locale);
  if (!/^\d{1,2}$/.test(x.child!) || !registry.registryItem(x.key!, Number(x.child))) return null;
  const entry = registry.buildPositionArcanum(x.key!, Number(x.child));
  return { source: { kind: "intersection", data: entry }, title: entry.title, lead: entry.short, blocks: [
    { type: "matrix", points: {}, highlight: entry.mapKeys }, x.cards([entry.arcanum]),
    ...sections(entry.sections, x.locale), ...faq(entry.faq, x.locale), link(entry.positionTitle, entry.positionHref)] };
}

function position(x: Ctx): Page | null {
  const { locale } = x;
  const page = positionPage(locale, x.key!);
  if (!page) return null;
  const entry = page.extra;
  const blocks = page.parts.flatMap((part): ContentBlock[] => {
    switch (part.slot) {
      case "map": return [{ type: "matrix", points: {}, highlight: page.highlight }];
      // a free chapter says so and leads to the reading; the price of a paid one is the site's offer
      case "formula": return [...heading(part.title), ...paragraph(part.hint), ...paragraph(part.text),
        ...(part.inReport?.free ? [...paragraph(`**${D.encPosition.sectionInReport[locale]}** ${D.encPosition.openFree[locale]}`), link(D.encPosition.seeYourReport[locale], "/report")] : [])];
      case "meaning": return part.paragraphs.flatMap(paragraph);
      case "sections": return sections(entry.sections, locale);
      case "moreAboutCharacter": return [link(part.link.title, part.link.href)];
      case "example": return [...heading(part.title), ...paragraph(part.hint), ...paragraph(part.text), link(part.link.title, part.link.href)];
      case "reading": return [...heading(part.title, 3), ...paragraph(part.hint), ...paragraph(part.text)];
      case "crossings": case "lines": case "sectionPositions": case "nearby": return panel(part.panel, 2);
      case "related": return panel(part.panel);
      case "faq": return faq(entry.faq, locale);
      case "allArcana": return [...heading(part.title), ...paragraph(part.hint), ...part.cards.flatMap((card) => [link(`${card.n} · ${card.title}`, card.href), ...paragraph(card.text)])];
      // the site's own: the family offer, the calculator promo and the call to see it in one's chart
      default: return [];
    }
  });
  return { source: { kind: "position", data: entry }, title: entry.h1 ?? entry.title, lead: entry.lead, blocks };
}

function chakra(x: Ctx): Page | null {
  const { locale, c, e } = x;
  const entry = c.chakraContent(x.key!); const definition = e.chakraByKey(x.key!);
  if (!entry || !definition) return null;
  const blocks: ContentBlock[] = [{ type: "matrix", points: {}, highlight: mapForLocale(locale).mapPointsBySymbol([definition.physics, definition.energy]).map((p) => p.key) }];
  if (entry.article) blocks.push(...paragraphs(entry.article.intro, locale), ...sections(entry.article.sections, locale), ...faq(entry.article.faq, locale));
  else {
    blocks.push(...entry.level.flatMap(paragraph), ...paragraph(D.encChakra.howCountedText[locale](entry.title, definition.physics, definition.energy)),
      ...entry.columns.flatMap((col) => [...heading(col.title, 3), ...paragraph(col.text)]), ...sections(entry.sections, locale));
    for (const example of entry.examples) blocks.push(...heading(example.numbers.join(" / "), 3), ...paragraph(D.encChakra.exampleDate[locale](example.birth.split("-").reverse().join("."))), ...example.paragraphs.flatMap(paragraph));
    for (const row of entry.readings) blocks.push(x.cards([row.n]), ...[row.physics, row.energy, row.emotions].flatMap((value) => paragraph(value ?? "")));
    blocks.push(...faq(entry.faq, locale));
  }
  const others = chakraPanels(locale, x.key!);
  blocks.push(link(D.encChakra.sectionChakras[locale], "/encyclopedia/position/chakras"), ...panel(others.others), ...panel(others.arcana));
  return { source: { kind: "chakra", data: entry }, blocks, lead: entry.article?.short ?? entry.hint,
    title: entry.article?.title ?? (entry.readings.length ? D.encChakra.readingTitle[locale](entry.title) : D.encChakra.h1[locale](entry.title, definition.index)) };
}

function combination(x: Ctx): Page | null {
  const { locale, c, e } = x;
  const pair = e.parseCombinationSlug(x.key!); const entry = pair ? c.combinationContent(x.key!) : null;
  if (!entry || !pair) return null;
  const reading = combinationForLocale(locale).buildCombinationArticle(entry.a, entry.b);
  const page = combinationPage(locale, entry.a, entry.b);
  const blocks: ContentBlock[] = [x.cards(pair), ...entry.meaning.flatMap(paragraph), ...heading(page.title),
    ...[page.gives, page.stumbles].flatMap((list): ContentBlock[] => [...heading(list.title, 3), ...paragraph(list.hint), { type: "list", ordered: false, items: list.items }])];
  for (const group of reading.groups) {
    blocks.push(...heading(D.encCombination.groupTitle[locale](group.title, entry.a, entry.b)), ...paragraph(group.lead));
    for (const context of group.contexts) {
      blocks.push(...heading(context.title, 3), ...paragraph(`${context.question}.`));
      for (const variant of context.variants) blocks.push(...heading(variant.heading, 3), ...paragraph(D.encCombination.variantOrder[locale](variant.order)), ...variant.paragraphs.flatMap(paragraph));
    }
    blocks.push(link(group.linkLabel, group.href));
  }
  blocks.push(...heading(D.encCombination.howToCheck[locale]), ...paragraph(D.encCombination.howToCheckHint[locale]), ...reading.practice.flatMap(paragraph), ...panel(page.neighbours, 2));
  return { source: { kind: "combination", data: { entry, reading } }, title: D.encCombination.h1[locale](entry.a, entry.b, entry.title),
    lead: textForLocale(locale).sentence(entry.short), blocks };
}

function character(x: Ctx): Page | null {
  const item = x.c.matrixItem(x.key!); if (!item) return null;
  const reading = characterForLocale(x.locale).buildCharacterReading(item.matrix);
  return { source: { kind: "reading", data: reading }, title: reading.title, lead: reading.lead,
    blocks: [...readingBlocks(reading, x.locale), link(D.sheet.openSectionArticle[x.locale], "/encyclopedia/position/character")] };
}

function personalSection(x: Ctx): Page | null {
  const personal = x.family as PersonalSectionKey;
  const readings = readingsForLocale(x.locale);
  const matrix = readings.sectionReadingMatrix(personal, x.key!, { birth: x.url.searchParams.get("birth") ?? undefined });
  if (!matrix) return null;
  const reading = readings.buildSectionReading(personal, matrix);
  return { source: { kind: "reading", data: reading }, title: reading.title, lead: reading.lead,
    blocks: [...readingBlocks(reading, x.locale), link(D.sheet.openSectionArticle[x.locale], x.e.positionHref(personal))] };
}

function karmicTail(x: Ctx): Page | null {
  const { locale } = x;
  const page = karmicTailPage(locale, x.key!);
  if (!page) return null;
  const { item } = page;
  const blocks: ContentBlock[] = [x.cards(page.arcana), ...paragraphs(item.intro, locale), ...sections(page.personalSections, locale)];
  if (page.compatibility) blocks.push(...sections([page.compatibility], locale), ...(page.pairTwin ? [link(page.pairTwin.title, page.pairTwin.href)] : []),
    ...page.compatibilityLinks.map((l) => link(l.title, l.href)));
  blocks.push(...heading(page.howCounted.title), ...paragraph(page.howCounted.hint), ...paragraph(page.howCounted.text), ...faq(item.faq, locale),
    ...panel(relatedPanel(locale, x.path, item.related, { hint: page.relatedHint })), ...panel(page.whereNext));
  return textPage(item, blocks);
}

function pairTail(x: Ctx): Page | null {
  return textArticle(x, x.c.pairTail(x.child!), (b) => [x.cards(x.child!.split("-").map(Number)), ...b, ...panel(pairTailPage(x.locale, x.child!))]);
}

function compatibility(x: Ctx): Page | null {
  const { locale } = x;
  const item = x.c.compatibilityArcanum(x.key!);
  if (!item) return null;
  const n = Number(x.key), page = compatibilityPage(locale, n, item.related);
  return textPage(item, [...(/^\d+$/.test(x.key!) ? [x.cards([n])] : []), ...paragraphs(item.intro, locale), ...sections(item.sections, locale), ...faq(item.faq, locale),
    ...heading(page.inPersonal.title, 3), link(page.inPersonal.link.title, page.inPersonal.link.href),
    ...panel(relatedPanel(locale, x.path, page.relatedRefs)), ...panel(page.others)]);
}

function year(x: Ctx): Page | null {
  const { locale } = x;
  const item = x.c.yearArcanum(x.key!);
  if (!item) return null;
  const page = yearPage(locale, x.key!);
  return textPage(item, [...(page.n ? [x.cards([page.n])] : []), ...paragraph(page.short ?? ""), ...paragraphs(item.intro, locale), ...sections(item.sections, locale), ...faq(item.faq, locale),
    ...(page.same ? [...heading(page.same.title, 3), ...paragraph(page.same.hint), link(page.same.link.title, page.same.link.href)] : []),
    ...panel(relatedPanel(locale, x.path, item.related)), ...panel(page.others)]);
}

function yearHub(x: Ctx): Page | null {
  const { locale, c, e, arcanumTitle } = x;
  const hub = c.categoryHub("year");
  if (!hub) return null;
  const panels = yearHubPanels(locale), count = panels.count, decade = panels.decade;
  // as on the site: the arcana of the year in their order 1–22, then the forecasts of whole years
  const keys = c.yearKeys();
  const arcana = keys.filter((k) => /^\d{1,2}$/.test(k)).map(Number).filter((n) => n >= 1 && n <= 22).sort((a, b) => a - b);
  const stamps = keys.filter((k) => /^\d{4}$/.test(k));
  return textPage(hub, [...paragraphs(hub.intro, locale), ...sections(hub.sections, locale),
    ...heading(count.title), ...paragraph(count.hint), ...paragraph(`**${count.calendar.label}**${count.calendar.text}`),
    ...paragraph(`**${count.personal.label}**${count.personal.text}${count.personal.example ?? ""}`), ...paragraph(count.note),
    ...(arcana.length ? [...heading(D.encYear.allArcanaInYear[locale]), ...paragraph(D.encYear.allArcanaInYearHint[locale]),
      { type: "cards", cards: arcana.map((n) => ({ arcanum: n, label: `${D.encYear.yearOf[locale](String(n))} · ${arcanumTitle(n)}`, href: e.yearHref(String(n)),
        caption: textForLocale(locale).clip(c.yearArcanum(String(n))?.short ?? "", 120) })) } as ContentBlock] : []),
    ...(stamps.length ? [...heading(D.encYear.yearForecast[locale], 3), ...paragraph(D.encYear.yearForecastHint[locale]), ...stamps.map((k) => link(D.encYear.matrixForKey[locale](k), e.yearHref(k)))] : []),
    ...faq(hub.faq, locale), ...panel(relatedPanel(locale, x.path, hub.related)),
    ...heading(decade.title, 3), ...paragraph(decade.hint), ...paragraph(`${decade.lead} [${decade.link.title}](${decade.link.href}) ${decade.tail}`),
    ...panel(panels.outside)]);
}

// The library and the lists of the sections: the site's list with its title and hint, its groups and the panels after it
function sectionList(x: Ctx): Page | null {
  const { locale, c, e, arcanumTitle, family } = x;
  const nav = navigationForLocale(locale);
  const links: Array<{ label: string; href: string; caption?: string }> = [];
  // the line under an item is the site's hint under the same item
  const add = (label: string, href: string, caption?: string) => links.push({ label, href, ...(caption ? { caption } : {}) });
  let page: Page | null = null, title = "", lead = "";
  let head: ContentBlock[] = [], groups: ListGroup[] | null = null, after: ContentBlock[] = [];
  let articles: Array<{ title: string; href: string }> = [];
  const text = (entry: ArticleContent | null) => { page = textArticle(x, entry); if (entry) { title = entry.title; lead = entry.short; } };
  if (x.path === "/encyclopedia") {
    title = D.nav.encyclopedia[locale]; lead = D.enc.description[locale];
    const index = indexForLocale(locale);
    // the site's two position groups are anchors of one page; the app asks for each group by itself
    for (const item of index.encSections()) if ("hub" in item) add(item.title, "anchor" in item && item.anchor ? `${item.hub}?group=${item.anchor}` : item.hub);
    articles = index.articleList();
  } else if (family === "arcanum") {
    text(c.categoryHub("arcanum"));
    title ||= nav.encyclopediaSection("arc").title;
    head = listHead(hubList(locale, "arcanum"));
    for (let n = 1; n <= 22; n++) add(`${n} · ${arcanumTitle(n)}`, e.arcanumHref(n));
  } else if (family === "position") {
    const group = x.url.searchParams.get("group");
    const rows = e.POSITIONS.filter((r) => !group || (group === "razdely") === (r.kind === "section"));
    // a group is a panel of the site page: the page's intro and article come with it, as on the site
    text(c.categoryHub("position"));
    const section = nav.encyclopediaSection(group === "razdely" ? "sec" : "pts");
    if (group) { title = section.title; head = listHead({ title: section.title, hint: `${section.hint} · ${rows.length}` }); }
    else title ||= section.title;
    for (const row of rows) add(row.title, e.positionHref(row.key), c.positionContent(row.key)?.lead);
  } else if (family === "chakra") {
    text(c.categoryHub("chakra")); title ||= nav.encyclopediaSection("chk").title;
    head = listHead(hubList(locale, "chakra"));
    for (const row of e.CHAKRA_PAGES) add(row.title, e.chakraHref(row.key), row.hint);
    if (c.categoryHub("energy-field")) add(chakraAtlas.energyField[locale], "/encyclopedia/chakra/energy-field", chakraAtlas.energyFieldTopic[locale]);
  } else if (family === "karmic-tail") {
    const hub = c.categoryHub("karmic-tail");
    if (!hub) return null;
    title = hub.title || nav.encyclopediaSection("tls").title; lead = hub.short;
    // as on the site: the hub's first section heads the index of tails grouped by the arcanum they hold
    const tails = karmicTailHubPage(locale);
    page = textPage(hub, [...paragraphs(hub.intro, locale), ...sections(hub.sections.slice(1), locale), ...faq(hub.faq, locale)]);
    head = sections(hub.sections.slice(0, 1), locale);
    groups = tails.index.map((g) => ({ title: g.title, items: g.links.map((l) => ({ label: l.title, href: l.href })) }));
    after = [...panel(relatedPanel(locale, x.path, hub.related)), ...panel(tails.arcana)];
  } else if (family === "compatibility" && x.key === "tails") {
    text(c.categoryHub("compatibility-tails")); title ||= nav.encyclopediaSection("ptl").title;
    const tails = pairTailHubPage(locale);
    head = listHead(tails.list);
    // the site names a triple in its tooltip, the app next to it
    groups = tails.list.groups.map((g) => ({ title: g.title, items: g.links.map((l) => ({ label: `${l.title} · ${tails.names(l.title)}`, href: l.href })) }));
    after = [link(DP.encCompat.all[locale], "/encyclopedia/compatibility"), link(D.octagram.karmicTail[locale], "/encyclopedia/karmic-tail")];
  } else if (family === "compatibility") {
    text(c.categoryHub("compatibility")); title ||= nav.encyclopediaSection("cmp").title;
    const deck = compatibilityHubPage(locale);
    head = listHead(deck.deck);
    for (const n of deck.deck.numbers) add(`${n} · ${arcanumTitle(n)}`, e.compatibilityHref(n));
    if (deck.tails) after = [...heading(deck.tails.title), ...paragraph(deck.tails.text), link(deck.tails.link.title, deck.tails.link.href)];
  } else if (family === "combination") {
    text(c.categoryHub("combination")); title ||= nav.encyclopediaSection("cmb").title;
    head = listHead(hubList(locale, "combination"));
    for (const pair of e.allCombinationSlugs()) add(c.combinationContent(pair)!.title, `/encyclopedia/combination/${pair}`);
  } else return null;
  // category articles keep their canonical source; the menu is additional presentation data
  const base: Page = page ?? { source: { kind: "index", data: { title, links } }, title, lead, blocks: [] };
  // the library's sections and articles are its own two lists, read by the app's library screen
  const list = x.path === "/encyclopedia" ? links.map((row) => link(row.label, row.href)) : listBlocks(head, groups ?? [{ items: links }]);
  const blocks = [...base.blocks, ...list, ...after,
    ...(articles.length ? [{ type: "heading", text: D.enc.articles[locale], level: 2 } as ContentBlock, ...articles.map((row) => link(row.title, row.href))] : [])];
  return { ...base, title, lead, blocks };
}

// first match wins, as the route families never overlap in what they serve
export const FAMILIES: Family[] = [
  { when: (x) => x.family === "arcanum" && !!x.key && !x.child && /^\d{1,2}$/.test(x.key), build: arcanum },
  { when: (x) => x.family === "position" && !!x.key && !!x.child, build: intersection },
  { when: (x) => x.family === "position" && !!x.key && !x.child, build: position },
  { when: (x) => x.family === "chakra" && !!x.key && x.key !== "energy-field" && !x.child, build: chakra },
  { when: (x) => x.family === "combination" && !!x.key && !x.child, build: combination },
  { when: (x) => x.family === "character" && !!x.key && !x.child, build: character },
  { when: (x) => !!x.family && !!x.key && !x.child && (PERSONAL_SECTION_KEYS as readonly string[]).includes(x.family), build: personalSection },
  { when: (x) => x.family === "karmic-tail" && !!x.key && !x.child, build: karmicTail },
  { when: (x) => x.family === "compatibility" && x.key === "tails" && !!x.child, build: pairTail },
  { when: (x) => x.family === "compatibility" && !!x.key && x.key !== "tails" && !x.child, build: compatibility },
  { when: (x) => !!x.family && !x.key && x.e.hasHubRoute(x.family) && x.e.hubHref(x.family) === x.path,
    build: (x) => textArticle(x, x.c.hub(x.family!), (b) => [...b, ...panel(hubWhereNext(x.locale, x.family!))]) },
  { when: (x) => x.path === "/encyclopedia/chakra/energy-field", build: (x) => textArticle(x, x.c.categoryHub("energy-field")) },
  { when: (x) => x.path === "/encyclopedia/month", build: (x) => textArticle(x, x.c.categoryHub("month")) },
  { when: (x) => x.path === "/encyclopedia/day", build: (x) => textArticle(x, x.c.categoryHub("day")) },
  { when: (x) => x.family === "year" && !!x.key && !x.child, build: year },
  { when: (x) => x.path === x.e.YEAR_HUB, build: yearHub },
  { when: (x) => x.path === "/encyclopedia" || (!!x.family && (!x.key || (x.family === "compatibility" && x.key === "tails" && !x.child))), build: sectionList },
];
