import { requestSite } from "@/lib/siteProfile.server";
import Related from "@/components/enc/Related";
import Sections from "@/components/enc/Sections";
import { ChakraList } from "@/components/enc/lists";
import ChakraAtlasExample from "@/components/matrix/ChakraAtlasExample";
import CrumbsLd from "@/components/ui/CrumbsLd";
import Faq from "@/components/ui/Faq";
import { hubList } from "@/app/_lib/encPages";
import JsonLd from "@/components/ui/JsonLd";
import { articleContentForLocale as localizedContent } from "@/app/_lib/article";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedSchema } from "@/lib/schema";
import { forLocale as localizedSite } from "@/lib/site";
import { forLocale as localizedMatrix } from "@/lib/matrix";
import { exampleDay } from "@/lib/today";
import type { Metadata } from "next";

const forLocale = localized((L: Locale, site) => {
  const { categoryHub } = localizedContent(L);
  const { CHAKRA_HUB, CHAKRA_PAGES, chakraHref } = localizedEncyclopedia(L);
  const { encyclopediaSection } = localizedEncyclopediaNavigation(L);
  const { articleLd, itemListLd } = localizedSchema(L, site);
  const { pageMeta } = localizedSite(L, site);

  const KEY = "chakra";

  const HUB = categoryHub(KEY);

  if (!HUB) throw new Error(`нет канонического материала хаба ${KEY}`);

  const metadata: Metadata = pageMeta({
    title: HUB.seo.title,
    description: HUB.seo.description,
    path: CHAKRA_HUB,
    article: true,
  });
  return { categoryHub, CHAKRA_HUB, CHAKRA_PAGES, chakraHref, encyclopediaSection, articleLd, itemListLd, HUB, metadata };
});

export default async function ChakraHubPage() {
  const L = await requestLocale();
  const site = await requestSite();
  const { categoryHub, CHAKRA_HUB, CHAKRA_PAGES, chakraHref, encyclopediaSection, articleLd, itemListLd, HUB } = forLocale(L, site);
  const { calculate, toIso } = localizedMatrix(L);
  const seed = exampleDay();
  const example = calculate(toIso({ ...seed, year: seed.year - 30 }), "f");

  const hub = HUB!;
  const list = hubList(L, "chakra");

  return (
    <>
      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          { name: encyclopediaSection("chk").title },
        ]}
      />
      <JsonLd
        data={articleLd({ headline: hub.seo.title, description: hub.seo.description, path: CHAKRA_HUB })}
      />
      <JsonLd
        data={itemListLd({
          name: encyclopediaSection("chk").title,
          items: CHAKRA_PAGES.map((c) => ({ name: c.title, path: chakraHref(c.key) })),
        })}
      />

      <h1>{hub.title}</h1>
      <p className="dim prose">{hub.short}</p>

      <ChakraAtlasExample site={site} locale={L} m={example}
        promoTitle={D.enc.promoChakraTitle[L]} promoLead={D.enc.promoChakraLead[L]}
        place="chakra-hub" />

      <div className="panel section-gap">
        <h2>{list.title}</h2>
        <div className="cap">{list.hint}</div>
        <ChakraList locale={L} field={!!categoryHub("energy-field")} />
      </div>

      <Sections items={hub.sections} locale={L} />

      <Faq locale={L} items={hub.faq} />

      <Related locale={L} path={CHAKRA_HUB} refs={hub.related} />
    </>
  );
}
export async function generateMetadata() {
  return forLocale(await publicLocale(), await requestSite()).metadata;
}
