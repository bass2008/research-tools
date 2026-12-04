import { requestSite } from "@/lib/siteProfile.server";
import Related from "@/components/enc/Related";
import Sections from "@/components/enc/Sections";
import TailSearch from "@/components/enc/TailSearch";
import CalcPromo from "@/components/matrix/CalcPromo";
import { PriceOrFree } from "@/components/pay/Price";
import CrumbsLd from "@/components/ui/CrumbsLd";
import Faq from "@/components/ui/Faq";
import JsonLd from "@/components/ui/JsonLd";
import { forLocale as localizedArcana } from "@/lib/arcana";
import { articleContentForLocale as localizedContent } from "@/app/_lib/article";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { D } from "@/lib/i18n";
import { Panel } from "@/components/enc/Related";
import { karmicTailHubPage } from "@/app/_lib/encPages";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedSchema } from "@/lib/schema";
import { forLocale as localizedSite } from "@/lib/site";
import type { Metadata } from "next";
import Link from "@/components/ui/LocalizedLink";

const forLocale = localized((L: Locale, site) => {
  const { arcanumTitle } = localizedArcana(L);
  const { categoryHub } = localizedContent(L);
  const { KARMIC_TAIL_HUB, karmicTailHref, parseTail } = localizedEncyclopedia(L);
  const { articleLd, itemListLd } = localizedSchema(L, site);
  const { pageMeta } = localizedSite(L, site);
  const { encyclopediaSection } = localizedEncyclopediaNavigation(L);

  const KEY = "karmic-tail";

  const HUB = categoryHub(KEY);

  if (!HUB) throw new Error(`нет канонического материала хаба ${KEY}`);

  const metadata: Metadata = pageMeta({
    title: HUB.seo.title,
    description: HUB.seo.description,
    path: KARMIC_TAIL_HUB,
    article: true,
  });

  return { arcanumTitle, KARMIC_TAIL_HUB, karmicTailHref, parseTail, articleLd, itemListLd, encyclopediaSection, HUB, metadata };
});

export default async function KarmicTailHubPage() {
  const L = await requestLocale();
  const { arcanumTitle, KARMIC_TAIL_HUB, karmicTailHref, parseTail, articleLd, itemListLd, encyclopediaSection, HUB } = forLocale(L, await requestSite());

  const hub = HUB!;
  const page = karmicTailHubPage(L);
  const items = page.items;

  return (
    <>

      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          { name: encyclopediaSection("tls").title },
        ]}
      />
      <JsonLd
        data={articleLd({
          headline: hub.seo.title,
          description: hub.seo.description,
          path: KARMIC_TAIL_HUB,
        })}
      />
      {items.length ? (
        <JsonLd
          data={itemListLd({
            name: encyclopediaSection("tls").title,
            items: items.map((t) => ({ name: t.key, path: karmicTailHref(t.key) })),
          })}
        />
      ) : null}

      <h1>{hub.title}</h1>
      <p className="dim prose">{hub.short}</p>

      <div className="panel section-gap">
        <TailSearch locale={L} tails={items.map((t) => ({ key: t.key, href: karmicTailHref(t.key),
          names: (parseTail(t.key) ?? t.arcana).map((n) => arcanumTitle(n)).join(" · ") }))} />
      </div>

      <Sections items={hub.sections.slice(1)} locale={L} start={1} />

      <div className="section-gap">
        <CalcPromo locale={L}
          title={D.enc.promoTailTitle[L]}
          lead={D.enc.promoTailLead[L]}
          place="karmic-tail-hub"
        />
      </div>

      <Faq locale={L} items={hub.faq} />

      <div className="panel section-gap">
        <Sections items={hub.sections.slice(0, 1)} locale={L} />
        {page.index.map((group) => (
          <div className="section-gap" key={group.arcanum}>
            <h3>{group.title}</h3>
            <div className="taglist">
              {group.links.map((l) => (
                <Link key={l.href} href={l.href} prefetch={false}>
                  {l.title}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Related locale={L} path={KARMIC_TAIL_HUB} refs={hub.related} />

      <Panel panel={page.arcana} />

      <div className="allbox">
        <h3>{D.enc.buildYourChart[L]}</h3>
        <p>
          {D.enc.tailBuildText[L]} <PriceOrFree locale={L} />.
        </p>
        <Link className="btn" href="/#calc">
          {D.matrixPages.calcFree[L]}
        </Link>
      </div>
    </>
  );
}
export async function generateMetadata() {
  return forLocale(await publicLocale(), await requestSite()).metadata;
}
