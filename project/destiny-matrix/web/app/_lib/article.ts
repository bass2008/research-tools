/** Server-only assembly. Native clients import mobileContentContract, never this module. */
import { forLocale as contentForLocale } from "@/lib/content";
import type { ArticleContent, ArcanumContent, ChakraContent, CombinationContent, PositionContent } from "@/lib/contentReader";
import { forLocale as arcanaForLocale } from "@/lib/arcana";
import { forLocale as encyclopediaForLocale } from "@/lib/encyclopedia";
import type { CombinationArticleReading } from "@/lib/combinationReading";
import type { PositionArcanumReading } from "@/lib/positionArcanum";
import type { Lang } from "@/lib/i18n/hosts";
import { D } from "@/lib/i18n";
import type { MobileArticle } from "@/lib/mobileContentContract";
import type { LongformReading } from "@/lib/readingTypes";
import { legalArticle } from "./legalArticle";
import type { LegalDoc } from "@/lib/legal/types";
import type { SiteProfile } from "@/lib/siteProfile";
import { FAMILIES, type Ctx } from "./articlePages";

type SourceMap = {
  arcanum: ArcanumContent;
  position: PositionContent;
  intersection: PositionArcanumReading;
  chakra: ChakraContent;
  combination: { entry: CombinationContent; reading: CombinationArticleReading };
  text: ArticleContent;
  reading: LongformReading;
  legal: LegalDoc;
  index: { title: string; links: Array<{ label: string; href: string }> };
};
export type ArticleSource = { [K in keyof SourceMap]: { kind: K; data: SourceMap[K] } }[keyof SourceMap];
export interface ArticleContext {
  locale: Lang;
  site?: SiteProfile;
  /** Explicit for future private article families; current encyclopedia articles are public. */
  access?: { userId: number; until: string | null } | null;
}
export interface ArticleResult { document: MobileArticle; source: ArticleSource }

/** Never turn a URL into a filesystem path. Only the explicit route families below resolve. */
export function article(rawPath: string, context: ArticleContext): ArticleResult | null {
  if (!rawPath.startsWith("/") || rawPath.startsWith("//") || /[\\\u0000-\u001f]/.test(rawPath)
    || /\/(?:\.|%2e){1,2}(?:\/|%2f|$)/i.test(rawPath) || rawPath.length > 2048) return null;
  const url = new URL(rawPath, "https://article.invalid");
  const path = url.pathname.replace(/\/$/, "");
  // Parameters used by existing article links. Native articles show all tabs in reading order.
  for (const key of url.searchParams.keys()) {
    if (key === "birth" && path.startsWith("/encyclopedia/years/")) continue;
    if (key === "group" && path === "/encyclopedia/position" && ["tochki", "razdely"].includes(url.searchParams.get("group") ?? "")) continue;
    if (key === "tab" && /^\/encyclopedia\/arcanum\/\d{1,2}$/.test(path)
      && ["meaning", "positions", "combos", "where"].includes(url.searchParams.get("tab") ?? "")) continue;
    return null;
  }
  if (url.searchParams.getAll("birth").length > 1) return null;
  if (url.searchParams.getAll("tab").length > 1) return null;
  if (url.searchParams.has("birth") && !/^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("birth")!)) return null;
  const locale = context.locale;
  const legal = legalArticle(path, locale, context.site);
  if (legal) return { document: legal.document, source: legal.doc ? { kind: "legal", data: legal.doc } : { kind: "index", data: { title: legal.document.title, links: [] } } };
  const e = encyclopediaForLocale(locale);
  const { arcanumTitle } = arcanaForLocale(locale);
  const match = /^\/encyclopedia\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(path);
  const x: Ctx = { locale, path, url, family: match?.[1], key: match?.[2], child: match?.[3], c: contentForLocale(locale), e, arcanumTitle,
    cards: (numbers) => ({ type: "cards", cards: numbers.map((n) => ({ arcanum: n, label: arcanumTitle(n), href: e.arcanumHref(n) })) }) };
  const page = FAMILIES.find((f) => f.when(x))?.build(x) ?? null;
  if (!page || !page.title) return null;
  const canonicalPath = path + (url.searchParams.size ? `?${url.searchParams}` : "");
  return { source: page.source, document: {
    schemaVersion: 1, path: canonicalPath, locale, title: page.title, lead: page.lead,
    breadcrumbs: [{ label: D.nav.home[locale], href: "/" }, { label: D.nav.encyclopedia[locale], href: "/encyclopedia" }, { label: page.title }],
    blocks: page.blocks, access: "public", accessUntil: null,
  } };
}

export function articleSource<K extends keyof SourceMap>(path: string, context: ArticleContext, kind: K): SourceMap[K] | null {
  const result = article(path, context);
  return result?.source.kind === kind ? result.source.data as SourceMap[K] : null;
}

/** Website pages retain their existing components while consuming the same article source. */
export function articleContentForLocale(locale: Lang) {
  const c = contentForLocale(locale);
  return { ...c,
    arcanumContent: (n: number) => articleSource(`/encyclopedia/arcanum/${n}`, { locale }, "arcanum"),
    positionContent: (key: string) => articleSource(`/encyclopedia/position/${key}`, { locale }, "position"),
    chakraContent: (key: string) => articleSource(`/encyclopedia/chakra/${key}`, { locale }, "chakra"),
    combinationContent: (key: string) => articleSource(`/encyclopedia/combination/${key}`, { locale }, "combination")?.entry ?? null,
    karmicTail: (key: string) => articleSource(`/encyclopedia/karmic-tail/${key}`, { locale }, "text"),
    pairTail: (key: string) => articleSource(`/encyclopedia/compatibility/tails/${key}`, { locale }, "text"),
    compatibilityArcanum: (key: string | number) => articleSource(`/encyclopedia/compatibility/${key}`, { locale }, "text"),
    yearArcanum: (key: string | number) => articleSource(`/encyclopedia/year/${key}`, { locale }, "text"),
    categoryHub: (key: string) => {
      const path = key === "energy-field" ? "/encyclopedia/chakra/energy-field" : key === "year" ? "/encyclopedia/year"
        : key === "compatibility-tails" ? "/encyclopedia/compatibility/tails" : `/encyclopedia/${key}`;
      return articleSource(path, { locale }, "text");
    },
  };
}
