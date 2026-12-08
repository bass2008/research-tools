import { requestSite } from "@/lib/siteProfile.server";
import { articleSource } from "@/app/_lib/article";
import PositionMap from "@/components/enc/PositionMap";
import ArcanumCard from "@/components/matrix/ArcanumCard";
import Sections from "@/components/enc/Sections";
import CalcPromo from "@/components/matrix/CalcPromo";
import CrumbsLd from "@/components/ui/CrumbsLd";
import Faq from "@/components/ui/Faq";
import JsonLd from "@/components/ui/JsonLd";
import { forLocale as localizedArcana } from "@/lib/arcana";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { D } from "@/lib/i18n";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedMatrixMap } from "@/lib/matrixMap";
import { forLocale as localizedPositionArcanum, positionMapCaption } from "@/lib/positionArcanum";
import { forLocale as localizedSchema } from "@/lib/schema";
import { forLocale as localizedSeo } from "@/lib/seo";
import { forLocale as localizedSite } from "@/lib/site";
import type { Metadata } from "next";
import Link from "@/components/ui/LocalizedLink";
import { notFound } from "next/navigation";

type Params = { key: string; n: string };

const forLocale = localized((L: Locale, site) => {
  const { arcanumTitle } = localizedArcana(L);
  const { arcanumHref, positionByKey } = localizedEncyclopedia(L);
  const { positionArcanumHref, positionArcanumLabel, positionArcanumSiblings, registryItem, registryItems } = localizedPositionArcanum(L);
  const { encyclopediaSectionCrumb } = localizedEncyclopediaNavigation(L);
  const { articleLd } = localizedSchema(L, site);
  const { NOT_FOUND_META } = localizedSeo(L, site);
  const { mapPointsFor } = localizedMatrixMap(L);
  const { pageMeta } = localizedSite(L, site);

  function data(params: Params) {
    const arcanum = Number(params.n);
    if (!Number.isInteger(arcanum)) return null;
    if (!registryItem(params.key, arcanum)) return null;
    return articleSource(`/encyclopedia/position/${params.key}/${arcanum}`, { locale: L }, "intersection");
  }
  return { arcanumTitle, arcanumHref, positionByKey, positionArcanumHref, positionArcanumLabel, positionArcanumSiblings, registryItem, registryItems, encyclopediaSectionCrumb, articleLd, NOT_FOUND_META, mapPointsFor, pageMeta, data };
});

export function generateStaticParams(): Params[] {
  const L = defaultLocale;
  const { registryItems } = forLocale(L);

  return registryItems().map((item) => ({ key: item.position, n: String(item.arcanum) }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const L = await publicLocale();
  const { positionArcanumHref, registryItem, NOT_FOUND_META, pageMeta, data } = forLocale(L, await requestSite());

  const resolved = await params;
  const reading = data(resolved);
  if (!reading) return NOT_FOUND_META;
  const item = registryItem(reading.position, reading.arcanum);
  return pageMeta({
    title: reading.seo.title,
    description: reading.seo.description,
    path: positionArcanumHref(reading.position, reading.arcanum),
    article: true,
    noindex: !item?.publication.index,
    follow: item?.publication.follow ?? true,
  });
}

export default async function PositionArcanumPage({ params }: { params: Promise<Params> }) {
  const L = await requestLocale();
  const { arcanumTitle, arcanumHref, positionByKey, positionArcanumHref, positionArcanumLabel, positionArcanumSiblings, encyclopediaSectionCrumb, articleLd, mapPointsFor, data } = forLocale(L, await requestSite());

  const reading = data(await params);
  if (!reading) notFound();
  const place = positionByKey(reading.position);
  const path = positionArcanumHref(reading.position, reading.arcanum);
  const siblings = positionArcanumSiblings(reading.position, reading.arcanum);
  // У пересечения та же схема, что у обзора позиции: вопрос «где это в карте» одинаков.
  const spots = mapPointsFor(reading.mapKeys);

  return (
    <>
      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          encyclopediaSectionCrumb(place?.kind === "section" ? "sec" : "pts"),
          { name: reading.positionTitle, path: reading.positionHref },
          { name: reading.title },
        ]}
      />
      <JsonLd
        data={articleLd({ headline: reading.seo.title, description: reading.seo.description, path })}
      />

      <div className="arc-top pos-top">
        <figure className="arc-side">
          <ArcanumCard locale={L} n={reading.arcanum} size="grid" eager decorative />
          <figcaption className="arc-cap">{reading.arcanum} · {arcanumTitle(reading.arcanum)}</figcaption>
        </figure>
        {/* the lead is two lines: the chart stands next to the card, otherwise half the screen beside it is empty */}
        <div className="arc-body">
          <PositionMap locale={L}
            highlight={spots}
            caption={positionMapCaption(L, reading.position, spots)}
          />
        </div>
      </div>

      <h1>{reading.title}</h1>
      <p className="dim prose">{reading.short}</p>

      <Sections items={reading.sections} locale={L} />

      <div className="section-gap">
        <CalcPromo locale={L}
          title={D.encLinks.promoCrossTitle[L]}
          lead={D.encLinks.promoCrossLead[L]}
          place="position-arcanum"
        />
      </div>

      <Faq locale={L} items={reading.faq} />

      <div className="panel section-gap">
        <h3>{D.encLinks.nearby[L]}</h3>
        <div className="cap">{D.encLinks.nearbyHint[L]}</div>
        <div className="taglist">
          <Link href={reading.positionHref}>{reading.positionTitle}</Link>
          <Link href={arcanumHref(reading.arcanum)}>
            {reading.arcanum} · {arcanumTitle(reading.arcanum)}
          </Link>
          {siblings.map((sib) => (
            <Link
              key={`${sib.position}-${sib.arcanum}`}
              href={positionArcanumHref(sib.position, sib.arcanum)}
              prefetch={false}
            >
              {positionArcanumLabel(sib)}
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
