import { forLocale as localizedArcana } from "./arcana";
import { ARTICLE_PUBLISHED } from "./articleDates";
import { forLocale as localizedContent } from "./content";
import { forLocale as localizedEncyclopedia } from "./encyclopedia";
import { forLocale as localizedEncyclopediaNavigation, type EncyclopediaSectionKey } from "./encyclopediaNavigation";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "./i18n/lang";
import { localized } from "./i18n/localized";
import { DAY_HREF, MONTH_HREF } from "./readingTypes";

// The encyclopedia's own structure — its sections and its articles. The site page and the app's
// library both read it, so the two cannot drift apart.
export const forLocale = localized((L: Locale) => {
  const { ARCANA } = localizedArcana(L);
  const { CHAKRA_PAGES, POSITIONS, allCombinationSlugs, hubCrumb, hubHref } = localizedEncyclopedia(L);
  const { categoryHub, compatibilityKeys, hub, hubKeys, karmicTails, pairTailKeys, yearKeys } = localizedContent(L);
  const { ENCYCLOPEDIA_SECTIONS } = localizedEncyclopediaNavigation(L);

  // Каркас справочника: первый экран, путь и меню разделов одни на все страницы энциклопедии
  // и на статьи-хабы, которые живут по своим адресам вне /encyclopedia.
  function encSections() {
    const counts: Record<EncyclopediaSectionKey, number> = {
      arc: ARCANA.length,
      sec: POSITIONS.filter((p) => p.kind === "section").length,
      pts: POSITIONS.filter((p) => p.kind !== "section").length,
      chk: CHAKRA_PAGES.length,
      tls: karmicTails().length,
      yer: yearKeys().length,
      cmp: compatibilityKeys().length,
      ptl: pairTailKeys().length,
      cmb: allCombinationSlugs().length,
      art: articlePaths().length,
    };
    return ENCYCLOPEDIA_SECTIONS.map((section) => ({ ...section, count: counts[section.key] }));
  }

  // «Кармический хвост» и «Матрица судьбы на год» — шапки своих разделов меню: в «Статьях» они вели бы
  // туда же, куда пункт раздела рядом.
  function articleList(): { href: string; title: string; crumb: string; short: string }[] {
    const hubs = hubKeys().map((key) => {
      const item = hub(key);
      if (!item) throw new Error(`нет канонического материала хаба ${key}`);
      return {
        href: hubHref(key),
        title: item.title,
        crumb: hubCrumb(key),
        short: item.short,
      };
    });
    const cats = [
      // статья о месяце приходит в язык отдельно: пока её нет, в списке её тоже нет
      ...(categoryHub("month") ? [{ key: "month", href: MONTH_HREF }] : []),
      ...(categoryHub("day") ? [{ key: "day", href: DAY_HREF }] : []),
    ].map(({ key, href }) => {
      const item = categoryHub(key);
      if (!item?.crumb) throw new Error(`нет канонического материала или crumb хаба ${key}`);
      return { href, title: item.title, crumb: item.crumb, short: item.short };
    });
    // от новых статей к старым; «Об авторе» замыкает список
    const author = hubHref("author");
    const date = (href: string) => ARTICLE_PUBLISHED[href] ?? "";
    const articles = [...hubs, ...cats].filter((a) => a.href !== author).sort((a, b) => date(b.href).localeCompare(date(a.href)));
    return [...articles, ...hubs.filter((a) => a.href === author)];
  }

  function articlePaths(): string[] {
    return articleList().map((a) => a.href);
  }

  return { encSections, articleList, articlePaths };
});

export const { encSections, articleList, articlePaths } = forLocale(defaultLocale);
