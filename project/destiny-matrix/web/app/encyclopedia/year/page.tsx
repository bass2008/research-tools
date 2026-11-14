import { requestSite } from "@/lib/siteProfile.server";
import Related from "@/components/enc/Related";
import Sections from "@/components/enc/Sections";
import CalcPromo from "@/components/matrix/CalcPromo";
import { PriceOrFree } from "@/components/pay/Price";
import CrumbsLd from "@/components/ui/CrumbsLd";
import Faq from "@/components/ui/Faq";
import { Panel } from "@/components/enc/Related";
import { yearHubPanels } from "@/app/_lib/encPages";
import JsonLd from "@/components/ui/JsonLd";
import { forLocale as localizedArcana } from "@/lib/arcana";
import { articleContentForLocale as localizedContent } from "@/app/_lib/article";
import { forLocale as localizedEncyclopedia } from "@/lib/encyclopedia";
import { forLocale as localizedEncyclopediaNavigation } from "@/lib/encyclopediaNavigation";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedSchema } from "@/lib/schema";
import { forLocale as localizedSite } from "@/lib/site";
import { forLocale as localizedText } from "@/lib/text";
import type { Metadata } from "next";
import Link from "@/components/ui/LocalizedLink";

const forLocale = localized((L: Locale, site) => {
  const { arcanumTitle } = localizedArcana(L);
  const { categoryHub, yearArcanum, yearKeys } = localizedContent(L);
  const { YEAR_HUB, yearHref } = localizedEncyclopedia(L);
  const { articleLd, itemListLd } = localizedSchema(L, site);
  const { clip } = localizedText(L);
  const { pageMeta } = localizedSite(L, site);
  const { encyclopediaSection } = localizedEncyclopediaNavigation(L);

  const KEY = "year";

  const HUB = categoryHub(KEY);

  if (!HUB) throw new Error(`нет канонического материала хаба ${KEY}`);

  const metadata: Metadata = pageMeta({
    title: HUB.seo.title,
    description: HUB.seo.description,
    path: YEAR_HUB,
    article: true,
  });
  return { arcanumTitle, yearArcanum, yearKeys, YEAR_HUB, yearHref, articleLd, itemListLd, clip, encyclopediaSection, HUB, metadata };
});

export default async function YearHubPage() {
  const L = await requestLocale();
  const { arcanumTitle, yearArcanum, yearKeys, YEAR_HUB, yearHref, articleLd, itemListLd, clip, encyclopediaSection, HUB } = forLocale(L, await requestSite());

  const hub = HUB!;
  // Год берётся на сборке, а не от даты публикации корпуса: иначе с первого января хаб утверждал
  // бы прошлогодний аркан, пока кто-нибудь не сдвинет `CONTENT_PUBLISHED`.
  const panels = yearHubPanels(L);
  const keys = yearKeys();
  const arcana = keys
    .map((key) => ({ key, n: /^\d{1,2}$/.test(key) ? Number(key) : null }))
    .filter((x) => x.n !== null && x.n >= 1 && x.n <= 22)
    .sort((a, b) => (a.n as number) - (b.n as number));
  const stamps = keys.filter((key) => /^\d{4}$/.test(key));

  return (
    <>
      <JsonLd
        data={articleLd({
          headline: hub.seo.title,
          description: hub.seo.description,
          path: YEAR_HUB,
        })}
      />
      {arcana.length ? (
        <JsonLd
          data={itemListLd({
            name: D.encYear.yearArcana[L],
            items: arcana.map((a) => ({
              name: D.encYear.yearOf[L](String(a.key)),
              path: yearHref(a.key),
            })),
          })}
        />
      ) : null}

      <CrumbsLd locale={L}
        trail={[
          { name: D.nav.home[L], path: "/" },
          { name: D.nav.encyclopedia[L], path: "/encyclopedia" },
          { name: encyclopediaSection("yer").title },
        ]}
      />

      <h1>{hub.title}</h1>
      <p className="dim prose">{hub.short}</p>

      <Sections items={hub.sections} locale={L} />

      {/* Расчёт живёт на хабе, а не на 23 страницах арканов: одинаковый блок на каждой поднимал
            их похожесть между собой с 10,9 до 21,5 процента, а это лучший по различимости раздел
            сайта и единственный с полной индексацией. Здесь же он к месту — на сам хаб идёт
            отдельный спрос «матрица судьбы рассчитать на год», 905 показов в месяц. */}
      <div className="panel section-gap" id="raschet">
        <h2>{panels.count.title}</h2>
        <div className="cap">{panels.count.hint}</div>
        <p>
          <b>{panels.count.calendar.label}</b>
          {panels.count.calendar.text}
        </p>
        <p>
          <b>{panels.count.personal.label}</b>
          {panels.count.personal.text}
          {panels.count.personal.example}
        </p>
        <p className="small" style={{ marginBottom: 0 }}>{panels.count.note}</p>
      </div>

      <div className="section-gap">
        <CalcPromo locale={L}
          title={D.enc.buildYourChart[L]}
          // Персональный год движок не считает вовсе: обещать его расчёт нельзя, пока такого
          // раздела нет ни в бесплатной части, ни в платной.
          lead={D.encYear.promoLead[L]}
          place="na-god-hub"
        />
      </div>

      {arcana.length ? (
        <div className="panel section-gap">
          <h2>{D.encYear.allArcanaInYear[L]}</h2>
          <div className="cap">{D.encYear.allArcanaInYearHint[L]}</div>
          <div className="cardgrid">
            {arcana.map((a) => (
              <Link className="ecard" key={a.key} href={yearHref(a.key)} prefetch={false}>
                <div className="num">{D.encYear.yearOf[L](String(a.key))}</div>
                <div className="nm">{arcanumTitle(a.n as number)}</div>
                <div className="ds">{clip(yearArcanum(a.key)?.short ?? "", 120)}</div>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {stamps.length ? (
        <div className="panel section-gap">
          <h3>{D.encYear.yearForecast[L]}</h3>
          <div className="cap">{D.encYear.yearForecastHint[L]}</div>
          <div className="taglist">
            {stamps.map((key) => (
              <Link key={key} href={yearHref(key)} prefetch={false}>
                {D.encYear.matrixForKey[L](key)}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <Faq locale={L} items={hub.faq} />

      <Related locale={L} path={YEAR_HUB} refs={hub.related} />

      {/* Год и десятилетие отвечают на разные вопросы, и перелинковка между ними была
            односторонней: статья десятилетий сюда не вела, а отсюда — тем более. */}
      <div className="panel section-gap">
        <h3>{panels.decade.title}</h3>
        <div className="cap">{panels.decade.hint}</div>
        <p className="prose">
          {panels.decade.lead}{" "}
          <Link href={panels.decade.link.href}>{panels.decade.link.title}</Link>{" "}
          {panels.decade.tail}
        </p>
      </div>

      <Panel panel={panels.outside} />

      <div className="allbox">
        <h3>{D.encYear.buildYourChart[L]}</h3>
        <p>
          {D.encYear.yearFrameLead[L]} {D.encYear.fullReadingAll[L]} <PriceOrFree locale={L} />.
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
