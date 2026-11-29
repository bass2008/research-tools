import { requestSite } from "@/lib/siteProfile.server";
import { Panel } from "@/components/enc/Related";
import { arcanumPage } from "@/app/_lib/encArcanum";
import { Paragraphs } from "@/components/enc/Sections";
import TocHeading from "@/components/enc/TocHeading";
import CalcPromo from "@/components/matrix/CalcPromo";
import ArcanumCard, { forLocale as localizedArcanumCard } from "@/components/matrix/ArcanumCard";
import { PriceOrFree } from "@/components/pay/Price";
import CrumbsLd from "@/components/ui/CrumbsLd";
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
import type { Metadata } from "next";
import Link from "@/components/ui/LocalizedLink";
import { notFound } from "next/navigation";
import { Fragment } from "react";

type Params = { n: string };

// Перечень адресов полный: неизвестный отдаётся готовым 404 (_not-found), а не
// динамическим рендером — у того пустое тело и заголовок главной.
export const dynamicParams = false;

const forLocale = localized((L: Locale, site) => {
  const { arcanumImage } = localizedArcanumCard(L);
  const { ARCANA } = localizedArcana(L);
  const { arcanumHref } = localizedEncyclopedia(L);
  const { arcanumContent } = localizedContent(L);
  const { pageMeta } = localizedSite(L, site);
  const { articleLd } = localizedSchema(L, site);
  const { NOT_FOUND_META } = localizedSeo(L, site);
  const { encyclopediaSectionCrumb } = localizedEncyclopediaNavigation(L);

  function entry(n: number) {
    const value = arcanumContent(n);
    if (!value) throw new Error(`нет канонического материала для аркана ${n}`);
    return value;
  }

  function num(raw: string): number | null {
    if (!/^\d{1,2}$/.test(raw)) return null;
    const n = Number(raw);
    return n >= 1 && n <= 22 ? n : null;
  }
  return { arcanumImage, ARCANA, arcanumHref, pageMeta, articleLd, NOT_FOUND_META, encyclopediaSectionCrumb, entry, num };
});

export function generateStaticParams(): Params[] {
  const L = defaultLocale;
  const { ARCANA } = forLocale(L);

  return ARCANA.map((a) => ({ n: String(a.n) }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const L = await publicLocale();
  const { arcanumHref, pageMeta, NOT_FOUND_META, entry, num } = forLocale(L, await requestSite());

  const n = num((await params).n);
  // Пустые метаданные оставляли на 404 заголовок главной: в истории браузера и в выдаче
  // несуществующая страница выглядела как главная.
  if (!n) return NOT_FOUND_META;
  const e = entry(n);
  const seo = e.article?.seo ?? e.seo;
  return pageMeta({
    title: seo.title,
    description: seo.description,
    path: arcanumHref(n),
    article: true,
  });
}

export default async function ArcanumPage({ params }: { params: Promise<Params> }) {
  const L = await requestLocale();
  const { arcanumImage, ARCANA, arcanumHref, articleLd, encyclopediaSectionCrumb, entry, num } = forLocale(L, await requestSite());

  const n = num((await params).n);
  if (!n) notFound();
  const e = entry(n);
  const prev = n === 1 ? 22 : n - 1;
  const next = n === 22 ? 1 : n + 1;

  // обратная ссылка на хвосты: аркан — самая посещаемая страница справочника, и без неё
  // разобранные тройки висели бы только на своём хабе
  const page = arcanumPage(L, n);

  const elsewhereTab = (
    <>
      {[page.where.crossings, page.where.tails].map((panel, i) => panel ? (
        <Fragment key={i}>
          <h3 className="section-gap">{panel.title}</h3>
          <div className="cap">{panel.hint}</div>
          <div className="taglist">
            {panel.links.map((l) => (
              <Link key={l.href} href={l.href} prefetch={i === 0 ? false : undefined}>
                {l.title}
              </Link>
            ))}
          </div>
        </Fragment>
      ) : null)}
    </>
  );

  const crumbs = (
    <CrumbsLd locale={L}
      trail={[
        { name: D.nav.home[L], path: "/" },
        { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
        encyclopediaSectionCrumb("arc"),
        { name: `${n} · ${e.title}` },
      ]}
    />
  );

  if (e.article) {
    const a = e.article;
    // калькулятор — после первой трети статьи: раньше он перебивает ответ, позже до него не доходят
    const calcAt = Math.min(a.sections.length - 1, Math.max(1, Math.round(a.sections.length / 3)));
    const waiteAt = a.sections.findIndex((section) => /Уэйт|Waite/i.test(section.h2));
    // the article marks its couple section with {"slot": "pair"}; the link goes where the mark is
    const pairLink = (
      <p className="encref">
        <Link href={page.pairLink.href}>{page.pairLink.title} →</Link>
      </p>
    );
    return (
      <>
        {crumbs}
        <JsonLd
          data={articleLd({
            headline: a.seo.title,
            description: a.seo.description,
            path: arcanumHref(n),
            image: arcanumImage(n),
            keywords: e.keywords,
          })}
        />
        <div className="arc-top arc-hero">
          <figure className="arc-side">
            <ArcanumCard locale={L} n={n} size="grid" eager decorative />
            <figcaption className="arc-cap">
              {n} · {e.title}
            </figcaption>
          </figure>
          <div className="arc-body">
            <p className="arc-eyebrow">{D.encArcanum.eyebrow[L](n)}</p>
            <h1>{a.title}</h1>
            <p className="hero-lead">{a.short}</p>
          </div>
        </div>

        <div className="arc-article" data-toc-root="">
          {a.sections.map((section, i) => (
            <Fragment key={section.h2}>
              {i === calcAt ? (
                <CalcPromo locale={L} arcanum={n} title={D.encArcanum.calcTitle[L](e.title)} place="arcanum" />
              ) : null}
              <section className="arc-sec">
                <Paragraphs
                  locale={L}
                  items={section.paragraphs}
                  slots={{ pair: pairLink }}
                  head={
                    <>
                      <TocHeading id={`s${i + 1}`} label={section.toc}>{section.h2}</TocHeading>
                      {i === waiteAt ? (
                        <figure className="arc-waite">
                          <img src={`/img/arcana/waite/${n}.webp`} width={360} height={620} loading="lazy" decoding="async"
                            alt={D.encArcanum.waiteCaption[L](e.title)} />
                          <figcaption>{D.encArcanum.waiteCaption[L](e.title)}</figcaption>
                        </figure>
                      ) : null}
                    </>
                  }
                />
              </section>
            </Fragment>
          ))}
        </div>

        <nav className="arc-nb" aria-label={D.encArcanum.neighbors[L]}>
          <Link href={arcanumHref(prev)}>
            <small>← {D.encArcanum.arcanumNumber[L](prev)}</small>
            <b>{ARCANA[prev - 1].title}</b>
          </Link>
          <Link href={arcanumHref(next)}>
            <small>{D.encArcanum.arcanumNumber[L](next)} →</small>
            <b>{ARCANA[next - 1].title}</b>
          </Link>
        </nav>

        <section className="section-gap">
          <h2>{D.encArcanum.tabWhere[L]}</h2>
          {elsewhereTab}
        </section>

        <Panel panel={page.related} />

        <div className="allbox">
          <h3>{D.encArcanum.whereInYourChart[L]}</h3>
          <p>{D.encArcanum.whereInChartArticle[L](n, e.title)}</p>
          <Link className="btn" href="/#calc">
            {D.matrixPages.calcFree[L]}
          </Link>
          <p className="small" style={{ marginTop: 10 }}>
            {D.encArcanum.fullReadingAll[L]} <PriceOrFree locale={L} />.
          </p>
        </div>
      </>
    );
  }

  notFound();
}
