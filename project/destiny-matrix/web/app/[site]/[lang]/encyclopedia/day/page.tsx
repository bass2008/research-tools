import { requestSite } from "@/lib/siteProfile.server";
import DayEnergy from "@/components/enc/DayEnergy";
import Related from "@/components/enc/Related";
import Sections, { Paragraphs } from "@/components/enc/Sections";
import CrumbsLd from "@/components/ui/CrumbsLd";
import Faq from "@/components/ui/Faq";
import JsonLd from "@/components/ui/JsonLd";
import { articleContentForLocale as localizedContent } from "@/app/_lib/article";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { DAY_ANCHOR, DAY_HREF } from "@/lib/readingTypes";
import { forLocale as localizedSchema } from "@/lib/schema";
import { forLocale as localizedSeo } from "@/lib/seo";
import { forLocale as localizedSite } from "@/lib/site";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

const KEY = "day";

const forLocale = localized((L: Locale, site) => {
  const { categoryHub } = localizedContent(L);
  const { encyclopediaSectionCrumb } = localizedEncyclopediaNavigation(L);
  const { articleLd } = localizedSchema(L, site);
  const { pageMeta } = localizedSite(L, site);
  const { NOT_FOUND_META } = localizedSeo(L, site);
  return { article: categoryHub(KEY), encyclopediaSectionCrumb, articleLd, pageMeta, NOT_FOUND_META };
});

export async function generateMetadata(): Promise<Metadata> {
  const { article, pageMeta, NOT_FOUND_META } = forLocale(await publicLocale(), await requestSite());
  if (!article) return NOT_FOUND_META;
  return pageMeta({ title: article.seo.title, description: article.seo.description, path: DAY_HREF, article: true });
}

export default async function DayPage() {
  const L = await requestLocale();
  const { article, encyclopediaSectionCrumb, articleLd } = forLocale(L, await requestSite());
  if (!article) notFound();

  return (
    <>
      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          encyclopediaSectionCrumb("art"),
          { name: article.crumb ?? article.title },
        ]}
      />
      <JsonLd data={articleLd({ headline: article.seo.title, description: article.seo.description, path: DAY_HREF })} />

      <h1>{article.title}</h1>
      <p className="dim prose">{article.short}</p>
      <DayEnergy locale={L} />
      {article.intro.length ? <div className="section-gap"><Paragraphs items={article.intro} locale={L} /></div> : null}

      <Sections items={article.sections} locale={L} h3Anchor={DAY_ANCHOR} />

      {article.faq.length ? <div id="questions"><Faq locale={L} items={article.faq} /></div> : null}

      <Related locale={L} path={DAY_HREF} refs={article.related} />
    </>
  );
}
