import { requestSite } from "@/lib/siteProfile.server";
import PositionMap from "@/components/enc/PositionMap";
import { Panel } from "@/components/enc/Related";
import { positionPage, type PositionPart } from "@/app/_lib/encPosition";
import { Fragment } from "react";
import Sections from "@/components/enc/Sections";
import TocHeading from "@/components/enc/TocHeading";
import FamilyReadingOffer from "@/components/individual/FamilyReadingOffer";
import CalcPromo from "@/components/matrix/CalcPromo";
import ChakraAtlasExample from "@/components/matrix/ChakraAtlasExample";
import Price, { OfferText } from "@/components/pay/Price";
import CrumbsLd from "@/components/ui/CrumbsLd";
import Faq from "@/components/ui/Faq";
import JsonLd from "@/components/ui/JsonLd";
import { articleContentForLocale as localizedContent } from "@/app/_lib/article";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { D } from "@/lib/i18n";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedMatrix } from "@/lib/matrix";
import { forLocale as localizedSchema } from "@/lib/schema";
import { forLocale as localizedSeo } from "@/lib/seo";
import { forLocale as localizedSite } from "@/lib/site";
import { exampleDay } from "@/lib/today";
import type { Metadata } from "next";
import Link from "@/components/ui/LocalizedLink";
import { notFound } from "next/navigation";

type Params = { key: string };

// Перечень адресов полный: неизвестный отдаётся готовым 404 (_not-found), а не
// динамическим рендером — у того пустое тело и заголовок главной.
export const dynamicParams = false;

const forLocale = localized((L: Locale, site) => {
  const { POSITIONS, positionByKey, positionHref } = localizedEncyclopedia(L);
  const { positionContent } = localizedContent(L);
  const { calculate, toIso } = localizedMatrix(L);
  const { pageMeta } = localizedSite(L, site);
  const { articleLd } = localizedSchema(L, site);
  const { NOT_FOUND_META } = localizedSeo(L, site);
  const { encyclopediaSectionCrumb } = localizedEncyclopediaNavigation(L);

  return { POSITIONS, positionByKey, positionHref, positionContent, calculate, toIso, pageMeta, articleLd, NOT_FOUND_META, encyclopediaSectionCrumb };
});

export function generateStaticParams(): Params[] {
  const L = defaultLocale;
  const { POSITIONS } = forLocale(L);

  return POSITIONS.map((p) => ({ key: p.key }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const L = await publicLocale();
  const { positionByKey, positionHref, positionContent, pageMeta, NOT_FOUND_META } = forLocale(L, await requestSite());

  const p = positionByKey((await params).key);
  // Пустые метаданные оставляли на 404 заголовок главной: в истории браузера и в выдаче
  // несуществующая страница выглядела как главная.
  if (!p) return NOT_FOUND_META;
  const extra = positionContent(p.key);
  if (!extra) throw new Error(`нет канонического материала позиции ${p.key}`);
  return pageMeta({
    title: extra.seo.title,
    description: extra.seo.description,
    path: positionHref(p.key),
    article: true,
  });
}

export default async function PositionPage({ params }: { params: Promise<Params> }) {
  const L = await requestLocale();
  const site = await requestSite();
  const { positionHref, articleLd, encyclopediaSectionCrumb, calculate, toIso } = forLocale(L, site);

  const page = positionPage(L, (await params).key);
  if (!page) notFound();
  const { p, extra, spots, guide, parts } = page;
  const seed = exampleDay();
  const slots = guide ? {
    calc: <ChakraAtlasExample site={site} locale={L} m={calculate(toIso({ ...seed, year: seed.year - 30 }), "f")}
      promoTitle={D.enc.promoChakraTitle[L]} promoLead={D.enc.promoChakraLead[L]} place="chakra-guide" />,
  } : undefined;

  const part = (x: PositionPart) => {
    switch (x.slot) {
      case "map":
        return <PositionMap locale={L}
          highlight={spots}
          caption={spots.length === 1
            ? D.encPosition.whereOnePoint[L](`${spots[0]!.label} · ${spots[0]!.symbol}`)
            : D.encPosition.whereSeveralPoints[L](
              spots.map((s) => `${s.label} · ${s.symbol}`).join(", "),
            )}
        />;
      case "formula":
        return <div className="panel section-gap">
          <TocHeading id="formula">{x.title}</TocHeading>
          <div className="cap">{x.hint}</div>
          <p style={{ margin: 0 }}>{x.text}</p>
          {x.inReport ? (
            <p className="small" style={{ marginTop: 10, marginBottom: 0 }}>
              {D.encPosition.sectionInReport[L]}{" "}
              {x.inReport.free ? (
                D.encPosition.openFree[L]
              ) : (
                <OfferText free={D.encPosition.openFree[L]} subscription={D.encPosition.opensBySubscription[L]}>
                  {D.encPosition.opensInFull[L]} <Price locale={L} />.
                </OfferText>
              )}{" "}
              <Link href="/report">{D.encPosition.seeYourReport[L]}</Link>
            </p>
          ) : null}
        </div>;
      case "meaning":
        return <div className="prose section-gap">
          {x.paragraphs.map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </div>;
      case "sections":
        return <Sections items={extra.sections} locale={L} slots={slots} />;
      case "familyOffer":
        return <FamilyReadingOffer variant="line" />;
      case "moreAboutCharacter":
        return <p className="encref">
          <Link href={x.link.href}>
            {x.link.title}
          </Link>
        </p>;
      case "example":
        return <div className="panel section-gap">
          <TocHeading id="example">{x.title}</TocHeading>
          <div className="cap">{x.hint}</div>
          <p>{x.text}</p>
          <p className="encref">
            <Link href={x.link.href}>
              {x.link.title}
            </Link>
          </p>
        </div>;
      case "reading":
        return <div className="panel">
          <h3>{x.title}</h3>
          <div className="cap">{x.hint}</div>
          <p style={{ margin: 0 }}>{x.text}</p>
        </div>;
      case "promo":
        return <div className="section-gap">
          <CalcPromo locale={L} title={D.enc.buildYourChart[L]} lead={x.lead} place="position" />
        </div>;
      case "crossings":
        return <div className="panel section-gap">
          <h2>{x.panel.title}</h2>
          <div className="cap">{x.panel.hint}</div>
          <div className="taglist">
            {x.panel.links.map((l) => (
              <Link key={l.href} href={l.href} prefetch={false}>
                {l.title}
              </Link>
            ))}
          </div>
        </div>;
      case "faq":
        return <Faq locale={L} items={extra.faq} />;
      case "lines":
      case "sectionPositions":
      case "nearby":
        return <div className="panel section-gap">
          <h2>{x.panel.title}</h2>
          <div className="cap">{x.panel.hint}</div>
          <div className="taglist">
            {x.panel.links.map((l) => (
              <Link key={l.href} href={l.href}>
                {l.title}
              </Link>
            ))}
          </div>
        </div>;
      case "allArcana":
        return <div className="panel section-gap">
          <h2>{x.title}</h2>
          <div className="cap">{x.hint}</div>
          <div className="cardgrid">
            {x.cards.map((a) => (
              <Link className="ecard" key={a.n} href={a.href}>
                <div className="num">{a.num}</div>
                <div className="nm">{a.title}</div>
                <div className="ds">{a.text}</div>
              </Link>
            ))}
          </div>
        </div>;
      case "related":
        return <Panel panel={x.panel} />;
      case "seeInChart":
        return <div className="allbox">
          <h2>{D.encPosition.seeInYourChart[L]}</h2>
          <p>{D.encPosition.seeInYourChartText[L]}</p>
          <Link className="btn" href="/#calc">
            {D.matrixPages.calcMatrix[L]}
          </Link>
        </div>;
    }
  };

  return (
    <>

      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          encyclopediaSectionCrumb(p.kind === "section" ? "sec" : "pts"),
          { name: p.title },
        ]}
      />
      <JsonLd
        data={articleLd({
          headline: extra.seo.title,
          description: extra.seo.description,
          path: positionHref(p.key),
        })}
      />

      <h1>{extra.h1 ?? p.title}</h1>
      <p className="dim prose">{extra.lead}</p>

      {parts.map((x) => <Fragment key={x.slot}>{part(x)}</Fragment>)}
    </>
  );
}
