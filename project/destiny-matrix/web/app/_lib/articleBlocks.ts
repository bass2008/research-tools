import { forLocale as textForLocale } from "@/lib/text";
import type { Paragraph, QA, Section } from "@/lib/contentReader";
import type { Lang } from "@/lib/i18n/hosts";
import { D } from "@/lib/i18n";
import { DP } from "@/lib/i18n/dict/pair";
import type { ContentBlock } from "@/lib/mobileContentContract";
import type { ChakraReadingRow, LongformReading, ReadingRoleParts } from "@/lib/readingTypes";
import type { LinkPanel } from "@/lib/encyclopediaPanels";

// The blocks /api/content builds the app's articles from; each page model turns into them.

export function paragraph(text: string): ContentBlock[] { return text ? [{ type: "paragraph", text }] : []; }
export function heading(text: string, level: 2 | 3 = 2, toc?: string): ContentBlock[] { return text ? [{ type: "heading", text, level, ...(toc ? { toc } : {}) }] : []; }
export function link(label: string, href: string, caption?: string): ContentBlock { return caption ? { type: "link", label, href, caption } : { type: "link", label, href }; }

export interface ListGroup { title?: string; items: Array<{ label: string; href: string; caption?: string }> }
// the section's own list, marked as such: the blocks before it that head it, its group headings and its items
export function listBlocks(head: ContentBlock[], groups: ListGroup[]): ContentBlock[] {
  const marked = head.map((b): ContentBlock => b.type === "heading" || b.type === "paragraph" ? { ...b, list: "head" } : b);
  return [...marked, ...groups.flatMap((g): ContentBlock[] => [
    ...(g.title ? [{ type: "heading", text: g.title, level: 3, list: "group" } as ContentBlock] : []),
    ...g.items.map((i): ContentBlock => ({ type: "link", label: i.label, href: i.href, ...(i.caption ? { caption: i.caption } : {}), list: g.title ? { group: g.title } : {} })),
  ])];
}
// a titled list of links: a heading, its hint and the links, as the site's panel shows them
export function listHead(l: { title: string; hint: string }): ContentBlock[] {
  return [...heading(l.title), ...paragraph(l.hint)];
}

export function panel(p: LinkPanel | null, level: 2 | 3 = 3): ContentBlock[] {
  return p ? [...heading(p.title, level), ...paragraph(p.hint ?? ""), ...p.links.map((l) => link(l.title, l.href))] : [];
}

export function chakraBlocks(row: ChakraReadingRow): ContentBlock[] {
  return [...heading(row.title), ...paragraph(row.topic), ...heading(row.heading, 3), {
    type: "cards", cards: row.cells.map((cell) => ({ arcanum: cell.arcanum, label: cell.title, href: `/encyclopedia/arcanum/${cell.arcanum}` })),
  }, ...row.cells.flatMap((cell) => paragraph(cell.caption)), ...row.paragraphs.flatMap(paragraph)];
}

export function paragraphs(items: Paragraph[], locale: Lang, pairLink?: { label: string; href: string }): ContentBlock[] {
  return items.flatMap((item): ContentBlock[] => {
    if (typeof item === "string") return paragraph(item);
    if ("h3" in item) return heading(item.h3, 3);
    if ("ul" in item) return [{ type: "list", items: item.ul, ordered: false }];
    if ("ol" in item) return [{ type: "list", items: item.ol, ordered: true }];
    if ("table" in item) return [{ type: "table", ...item.table }];
    if ("chakra_reading" in item) return [...chakraBlocks(item.chakra_reading.row), ...paragraph(item.chakra_reading.note ?? "")];
    return item.slot === "pair" ? [link(pairLink?.label ?? DP.encCompat.calcButton[locale], pairLink?.href ?? "/compatibility")]
      : [link(D.matrixPages.calcMatrix[locale], "/#calc")];
  });
}
export function sections(items: Section[], locale: Lang, pairLink?: { label: string; href: string }): ContentBlock[] {
  return items.flatMap((item) => [...heading(item.h2, 2, item.toc), ...paragraphs(item.paragraphs, locale, pairLink)]);
}
export function faq(items: QA[], locale: Lang): ContentBlock[] {
  return items.length ? [...heading(D.octagram.faqTitle[locale]), ...items.flatMap((item) => [...heading(item.q, 3), ...paragraph(item.a)])] : [];
}

export function roleParts(role: ReadingRoleParts, locale: Lang): ContentBlock[] {
  const { sentence } = textForLocale(locale);
  return (["essence", "strength", "risk", "action"] as const).flatMap((key) => paragraph(`**${D.sheet[key][locale]}** ${sentence(role[key])}`));
}

/** Preserves the same role, interaction, chakra and year data as CharacterReadingView. */
export function readingBlocks(reading: LongformReading, locale: Lang): ContentBlock[] {
  if (reading.layout === "chakras") return [
    ...(reading.chakraRows ?? []).flatMap((row) => [...chakraBlocks(row), link(D.sheet.chakraMore[locale](row.title), `/encyclopedia/chakra/${row.key}`)]),
    ...(reading.energyField ? [...chakraBlocks(reading.energyField), link(D.sheet.energyFieldMore[locale], "/encyclopedia/chakra/energy-field")] : []),
    ...paragraph(reading.chakraNote ?? ""),
  ];
  const blocks: ContentBlock[] = [...paragraph(reading.summary), ...heading(reading.rolesTitle), ...paragraph(reading.rolesLead)];
  if (reading.layout === "years" && reading.agePeriods) {
    for (const period of reading.agePeriods) blocks.push(
      ...heading(D.sheet.ageRange[locale](period.from, period.to), 3),
      ...paragraph(period.current ? D.sheet.currentStage[locale] : period.next ? D.sheet.nextStage[locale] : ""),
      link(`${period.arcanum} · ${period.title}`, `/encyclopedia/arcanum/${period.arcanum}`), ...roleParts(period, locale),
    );
  } else {
    for (const role of reading.roles) blocks.push(...heading(role.label, 3),
      { type: "cards", cards: [{ arcanum: role.arcanum, label: role.title, href: `/encyclopedia/arcanum/${role.arcanum}` }] },
      ...paragraph(role.question), ...(role.sameAs ? paragraph(D.sheet.sameAsRole[locale](role.sameAs.label)) : roleParts(role, locale)),
    );
  }
  blocks.push(...heading(reading.interactionsTitle), ...paragraph(reading.interactionsLead));
  for (const interaction of reading.interactions) blocks.push(...heading(interaction.title, 3), ...paragraph(interaction.caption ?? ""),
    ...interaction.paragraphs.flatMap(paragraph), ...(interaction.href && interaction.linkLabel ? [link(interaction.linkLabel, interaction.href)] : []));
  blocks.push(...heading(D.sheet.conclusionTitle[locale]), ...heading(D.sheet.mainStrength[locale], 3), ...paragraph(reading.strength),
    ...heading(D.sheet.mainTension[locale], 3), ...paragraph(reading.tension), ...heading(D.sheet.practicalStep[locale], 3), ...paragraph(reading.practice));
  return blocks;
}
