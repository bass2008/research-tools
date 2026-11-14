import { requestSite } from "@/lib/siteProfile.server";
import { articleSource } from "@/app/_lib/article";
import ArcanumCard from "@/components/matrix/ArcanumCard";
import { PriceOrFree } from "@/components/pay/Price";
import CrumbsLd from "@/components/ui/CrumbsLd";
import { Panel } from "@/components/enc/Related";
import { combinationPage } from "@/app/_lib/encPages";
import JsonLd from "@/components/ui/JsonLd";
import { forLocale as localizedArcana } from "@/lib/arcana";
import { articleContentForLocale as localizedContent } from "@/app/_lib/article";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { D } from "@/lib/i18n";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedSchema } from "@/lib/schema";
import { forLocale as localizedSeo } from "@/lib/seo";
import { forLocale as localizedSite } from "@/lib/site";
import { forLocale as localizedText } from "@/lib/text";
import type { Metadata } from "next";
import Link from "@/components/ui/LocalizedLink";
import { notFound } from "next/navigation";

type Params = { pair: string };

// Перечень адресов полный: неизвестный отдаётся готовым 404 (_not-found), а не
// динамическим рендером — у того пустое тело и заголовок главной.
export const dynamicParams = false;

const forLocale = localized((L: Locale, site) => {
  const { arcanum } = localizedArcana(L);
  const { allCombinationSlugs, arcanumHref, combinationHref, parseCombinationSlug } = localizedEncyclopedia(L);
  const { combinationContent } = localizedContent(L);
  const { pageMeta } = localizedSite(L, site);
  const { sentence } = localizedText(L);
  const { articleLd } = localizedSchema(L, site);
  const { NOT_FOUND_META } = localizedSeo(L, site);
  const { encyclopediaSectionCrumb } = localizedEncyclopediaNavigation(L);

  return { arcanum, allCombinationSlugs, arcanumHref, combinationHref, parseCombinationSlug, combinationContent, pageMeta, sentence, articleLd, NOT_FOUND_META, encyclopediaSectionCrumb };
});

export function generateStaticParams(): Params[] {
  const L = defaultLocale;
  const { allCombinationSlugs } = forLocale(L);

  return allCombinationSlugs().map((pair) => ({ pair }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const L = await publicLocale();
  const { combinationHref, parseCombinationSlug, combinationContent, pageMeta, NOT_FOUND_META } = forLocale(L, await requestSite());

  const pair = parseCombinationSlug((await params).pair);
  // Пустые метаданные оставляли на 404 заголовок главной: в истории браузера и в выдаче
  // несуществующая страница выглядела как главная.
  if (!pair) return NOT_FOUND_META;
  const [a, b] = pair;
  const extra = combinationContent(`${a}-${b}`);
  if (!extra) throw new Error(`нет канонического материала сочетания ${a}-${b}`);
  return pageMeta({
    title: extra.seo.title,
    description: extra.seo.description,
    path: combinationHref(a, b),
    article: true,
    noindex: true,
    follow: true,
  });
}

export default async function CombinationPage({ params }: { params: Promise<Params> }) {
  const L = await requestLocale();
  const { arcanum, arcanumHref, combinationHref, parseCombinationSlug, combinationContent, sentence, articleLd, encyclopediaSectionCrumb } = forLocale(L, await requestSite());

  const pair = parseCombinationSlug((await params).pair);
  if (!pair) notFound();
  const [a, b] = pair;
  const c = combinationContent(`${a}-${b}`);
  if (!c) throw new Error(`нет канонического материала сочетания ${a}-${b}`);
  const x = arcanum(a);
  const y = arcanum(b);
  const article = articleSource(`/encyclopedia/combination/${a}-${b}`, { locale: L }, "combination")!.reading;
  const page = combinationPage(L, a, b);

  return (
    <>

      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          encyclopediaSectionCrumb("cmb"),
          { name: D.encCombination.pairCrumb[L](a, b) },
        ]}
      />
      <JsonLd
        data={articleLd({
          headline: c.seo.title,
          description: c.seo.description,
          path: combinationHref(a, b),
          keywords: D.encCombination.keywords[L](a, b),
        })}
      />

      {/* Первый экран как на странице аркана: слева пара карт — здесь их две, поэтому крупнее,
            чем миниатюры в блоке сочетаний; справа заголовок, лид и вход в расчёт. */}
      <div className="arc-top pair">
        <figure className="arc-side pair">
          <ArcanumCard locale={L} n={a} size="grid" eager decorative />
          <ArcanumCard locale={L} n={b} size="grid" eager decorative />
          <figcaption className="arc-cap">
            {D.encCombination.cardPair[L](a, x.title, b, y.title)}
          </figcaption>
        </figure>

        <div className="arc-body">
          <h1>
            {D.encCombination.h1[L](a, b, c.title)}
          </h1>
          <p className="hero-lead">{sentence(c.short)}</p>
          <div className="taglist">
            <Link href={arcanumHref(a)}>
              {a} · {x.title}
            </Link>
            <Link href={arcanumHref(b)}>
              {b} · {y.title}
            </Link>
          </div>
        </div>
      </div>

      <div className="prose section-gap">
        {c.meaning.map((text, i) => (
          <p key={i}>{text}</p>
        ))}
      </div>

      <h2 className="vh">{page.title}</h2>
      <div className="twocol section-gap">
        {[{ list: page.gives, cls: "plus" }, { list: page.stumbles, cls: "minus" }].map(({ list, cls }) => (
          <div className="panel" key={cls}>
            <h3>{list.title}</h3>
            <div className="cap">{list.hint}</div>
            <ul className={`pmlist ${cls}`}>
              {list.items.map((p, i) => (
                <li key={`${p}-${i}`}>{p}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {article.groups.map((group) => (
        <div className="section-gap" key={group.key}>
          <h2>{D.encCombination.groupTitle[L](group.title, a, b)}</h2>
          <p className="dim prose">{group.lead}</p>
          {group.contexts.map((context) => (
            <section className="section-gap" key={context.key}>
              <h3>{context.title}</h3>
              <p className="dim prose">{context.question}.</p>
              <div className="twocol">
                {context.variants.map((variant) => (
                  <div className="panel" key={`${context.key}-${variant.order}`}>
                    <h3>{variant.heading}</h3>
                    <div className="cap">{D.encCombination.variantOrder[L](variant.order)}</div>
                    {variant.paragraphs.map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          ))}
          <p className="encref">
            <Link href={group.href}>{group.linkLabel}</Link>
          </p>
        </div>
      ))}

      <div className="panel section-gap">
        <h2>{D.encCombination.howToCheck[L]}</h2>
        <div className="cap">{D.encCombination.howToCheckHint[L]}</div>
        {article.practice.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>

      <Panel panel={page.neighbours} level={2} />

      <div className="allbox">
        <h2>{D.encCombination.pairInYourChart[L]}</h2>
        <p>
          {D.encCombination.calcLead[L]}
        </p>
        <Link className="btn" href="/#calc">
          {D.matrixPages.calcMatrix[L]}
        </Link>
        <p className="small" style={{ marginTop: 10 }}>
          {D.encCombination.fullReading[L]} <PriceOrFree locale={L} />.
        </p>
      </div>
    </>
  );
}
