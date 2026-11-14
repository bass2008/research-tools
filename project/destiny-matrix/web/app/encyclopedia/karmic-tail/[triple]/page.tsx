import { requestSite } from "@/lib/siteProfile.server";
import Related from "@/components/enc/Related";
import TocHeading from "@/components/enc/TocHeading";
import Sections, { Paragraphs } from "@/components/enc/Sections";
import ArcanumCard from "@/components/matrix/ArcanumCard";
import CalcPromo from "@/components/matrix/CalcPromo";
import { PriceOrFree } from "@/components/pay/Price";
import CrumbsLd from "@/components/ui/CrumbsLd";
import { Panel } from "@/components/enc/Related";
import { karmicTailPage } from "@/app/_lib/encPages";
import { Fragment } from "react";
import Faq from "@/components/ui/Faq";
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

type Params = { triple: string };

// Перечень адресов полный: неизвестный отдаётся готовым 404 (_not-found), а не
// динамическим рендером — у того пустое тело и заголовок главной.
export const dynamicParams = false;

const forLocale = localized((L: Locale, site) => {
  const { arcanumTitle } = localizedArcana(L);
  const { karmicTail, karmicTailKeys } = localizedContent(L);
  const { arcanumHref, karmicTailHref } = localizedEncyclopedia(L);
  const { articleLd } = localizedSchema(L, site);
  const { NOT_FOUND_META } = localizedSeo(L, site);
  const { pageMeta } = localizedSite(L, site);
  const { encyclopediaSectionCrumb } = localizedEncyclopediaNavigation(L);

  return { arcanumTitle, karmicTail, karmicTailKeys, arcanumHref, karmicTailHref, articleLd, NOT_FOUND_META, pageMeta, encyclopediaSectionCrumb };
});

export function generateStaticParams(): Params[] {
  const L = defaultLocale;
  const { karmicTailKeys } = forLocale(L);

  // Корпус обязан быть полным: build-content.py проверяет точное равенство реестру метода.
  return karmicTailKeys().map((triple) => ({ triple }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const L = await publicLocale();
  const { karmicTail, karmicTailHref, NOT_FOUND_META, pageMeta } = forLocale(L, await requestSite());

  const triple = (await params).triple;
  const item = karmicTail(triple);
  if (!item) return NOT_FOUND_META;
  return pageMeta({
    title: item.seo.title,
    description: item.seo.description,
    path: karmicTailHref(item.key),
    article: true,
    noindex: !item.publication.index,
    follow: item.publication.follow,
  });
}

export default async function KarmicTailPage({ params }: { params: Promise<Params> }) {
  const L = await requestLocale();
  const { arcanumTitle, arcanumHref, karmicTailHref, articleLd, encyclopediaSectionCrumb } = forLocale(L, await requestSite());

  const triple = (await params).triple;
  const page = karmicTailPage(L, triple);
  if (!page) notFound();
  const { item, formula, arcana: displayArcana, compatibility, personalSections, pairTwin } = page;

  return (
    <>

      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          // цепочка обязана совпадать с видимой крошкой: разное имя и разный адрес в разметке
          // означали бы, что поисковику показывают не тот путь, что человеку
          encyclopediaSectionCrumb("tls"),
          { name: item.key },
        ]}
      />
      <JsonLd
        data={articleLd({
          headline: item.seo.title,
          description: item.seo.description,
          path: karmicTailHref(item.key),
          keywords: item.seo.queries,
        })}
      />

      <h1>{item.title}</h1>
      <p className="dim prose">{item.short}</p>

      <div className="tail-deck section-gap">
        {displayArcana.map((n, i) => (
          <Link className="ecard tail-card" key={`${n}-${i}`} href={arcanumHref(n)}>
            <ArcanumCard locale={L} n={n} size="big" eager={i === 0} decorative />
            <div className="tail-card-label">
              <div className="num">{D.encTail.arcanumNumber[L](n)}</div>
              <div className="nm">{arcanumTitle(n)}</div>
            </div>
          </Link>
        ))}
      </div>

      {item.intro.length ? <div className="section-gap"><Paragraphs items={item.intro} locale={L} /></div> : null}

      <Sections items={personalSections} locale={L} />

      {compatibility ? (
        <div className="panel section-gap" data-testid="tail-compatibility">
          <TocHeading id="compatibility">{D.encTail.inCompatibilityTitle[L]}</TocHeading>
          <Paragraphs items={compatibility.paragraphs} locale={L} />
          {pairTwin ? (
            <p className="encref" data-testid="tail-pair-article">
              <Link href={pairTwin.href}>{pairTwin.title} →</Link>
            </p>
          ) : null}
          <p className="encref">
            {page.compatibilityLinks.map((l, i) => (
              <Fragment key={l.href}>{i ? " · " : null}<Link href={l.href}>{l.title}</Link></Fragment>
            ))}
          </p>
        </div>
      ) : null}

      <div className="panel section-gap">
        <TocHeading id="formula">{page.howCounted.title}</TocHeading>
        <div className="cap">{page.howCounted.hint}</div>
        {formula ? (
          <p style={{ margin: 0 }}>
            {D.encTail.formulaHead[L]}{" "}
            <strong>{formula.triple.join("–")}</strong>
            {D.encTail.formulaTail[L](formula.sampleBirth.split("-").reverse().join("."))}
          </p>
        ) : (
          <p style={{ margin: 0 }}>
            {D.encTail.notReachable[L]}
          </p>
        )}
      </div>

      <div className="section-gap">
        <CalcPromo locale={L}
          title={D.enc.buildYourChart[L]}
          // Тройка с подписью и толкованием живёт в разделе «Кармический хвост», а он
          // платный: обещать её в бесплатном расчёте — прямая неправда.
          lead={D.enc.promoTailLead[L]}
          place="karmic-tail"
        />
      </div>

      <Faq locale={L} items={item.faq} />

      <Related locale={L}
        path={karmicTailHref(item.key)}
        refs={item.related}
        hint={page.relatedHint}
      />

      <Panel panel={page.whereNext} />

      <div className="allbox">
        {/* обещать «найдите эту тройку у себя» можно только там, где движок её вообще
              выдаёт: у половины страниц набор формулой не складывается */}
        <h3>{formula ? D.encTail.findYourTail[L] : D.encYear.buildYourChart[L]}</h3>
        <p>
          {formula ? D.encTail.octagramFree[L] : D.encTail.octagramFreeOther[L]}{" "}
          {D.encTail.tailInReading[L]} <PriceOrFree locale={L} />.
        </p>
        <Link className="btn" href="/#calc">
          {D.matrixPages.calcFree[L]}
        </Link>
      </div>
    </>
  );
}
