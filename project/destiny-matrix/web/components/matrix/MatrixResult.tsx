import LocalizedAnchor from "@/components/ui/LocalizedAnchor";
import { DEFAULT_SITE, type SiteProfile } from "@/lib/siteProfile";
import { cardColumns } from "@/lib/cardColumns";
import ArcanumCard from "@/components/matrix/ArcanumCard";
import ChakraTable, { type ChakraTableProps } from "@/components/matrix/ChakraTable";
import type { LongformReading } from "@/lib/readingTypes";
import Octagram from "@/components/matrix/Octagram";
import chakraMapStyles from "./ChakraMapHover.module.css";
import { forLocale as localizedArcana } from "@/lib/arcana";
import { D } from "@/lib/i18n";
import { birthLabel, forLocale as localizedMatrix, type Matrix } from "@/lib/matrix";
import { pointHref, type PointLinks } from "@/lib/pointLinks";

// Подписи точек — из публичного каталога, а не из lib/encyclopedia: та тянет за собой
// lib/sections.ts с толкованиями платных разделов, и они уехали бы в клиентский чанк.
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { forLocale as localizedPublicSpec } from "@/lib/publicSpec";
import { forLocale as localizedSite } from "@/lib/site";

export { birthLabel };

export const forLocale = localized((L: Locale, site) => {
  const { arcanum, arcanumTitle } = localizedArcana(L);
  const { birthLabel } = localizedMatrix(L);
  const { POINT_KEYS, POINT_LABELS, positionHref } = localizedPublicSpec(L);
  const { publicHref } = localizedSite(L, site);

  return { arcanum, arcanumTitle, birthLabel, POINT_KEYS, POINT_LABELS, positionHref, publicHref };
});

function Bub({ site = DEFAULT_SITE, locale: requestedLocale, ...localeProps }: ({ v: number; gold?: boolean; absolute?: boolean; to?: string }) & { locale?: Locale; site?: SiteProfile }) {
  const L = requestedLocale ?? defaultLocale;
  const { v, gold = false, absolute = false, to } = localeProps;
  const { arcanumTitle, publicHref } = forLocale(L, site);

  const target = to ?? `/encyclopedia/arcanum/${v}`;
  const href = absolute ? publicHref(target) : target;
  return (
    <LocalizedAnchor className={gold ? "bub g" : "bub"} href={href} title={arcanumTitle(v)}>
      {v}
    </LocalizedAnchor>
  );
}

export default function MatrixResult({ site = DEFAULT_SITE, locale: requestedLocale, ...localeProps }: ({
  m: Matrix;
  printing?: boolean;
  /** карта построена по дате-заглушке, а не по введённой: назвать её своей нельзя */
  example?: boolean;
  chakraReading?: LongformReading;
  chakraReadingStatus?: ChakraTableProps["readingStatus"];
  chakraUnlocked?: boolean;
  matrixId?: number | null;
  /** Статьи «N аркан в позиции» (Decision 46): реестр читает сервер, сюда приходит готовая таблица. */
  pointLinks?: PointLinks;
}) & { locale?: Locale; site?: SiteProfile }) {
  const L = requestedLocale ?? defaultLocale;
  const {
    m,
    printing = false,
    example = false,
    chakraReading,
    chakraReadingStatus,
    chakraUnlocked = false,
    matrixId,
    pointLinks,
  } = localeProps;
  const { arcanum, arcanumTitle, birthLabel, POINT_KEYS, POINT_LABELS, positionHref, publicHref } = forLocale(L, site);

  // в PDF относительный адрес указывает на внутренний хост службы печати
  const link = (path: string) => (printing ? publicHref(path) : path);

  // Имена — короткая форма канона из lib/encyclopedia.ts: одно число называется на сайте
  // одинаково в карте, в разборе, в таблице позиций и в справочнике. Второй строкой идёт
  // пояснение — оно объясняет, а не называет.
  const main: Array<[string, number, string, string]> = [
    [D.report.pointCenter[L], m.center, D.report.pointCenterHint[L], "center"],
    [D.report.pointPortrait[L], m.day, D.report.pointPortraitHint[L], "day"],
    [D.report.pointMaterial[L], m.year, D.report.pointMaterialHint[L], "year"],
    [D.report.pointKarmic[L], m.mission, D.report.pointKarmicHint[L], "mission"],
    [D.report.pointMoney[L], m.money[0], D.report.pointMoneyHint[L], "comfort_east"],
    [D.report.pointLove[L], m.love[0], D.report.pointLoveHint[L], "comfort_south"],
  ];

  return (
    <>
      <div className={`rgrid ${chakraMapStyles.scope}`}>
        <div className="panel">
          <h2>{example ? D.report.exampleChart[L] : D.report.yourChart[L]}</h2>
          <div className="cap">
            {example ? D.report.exampleHint[L] : D.report.allPositionsOf[L](birthLabel(m.birth))}
          </div>
          <Octagram site={site} locale={L} m={m} printing={printing} links={pointLinks} />
        </div>

        <div>
          <ChakraTable site={site} locale={L} m={m} heading="h2" printing={printing}
            reading={chakraReading} readingStatus={chakraReadingStatus} unlocked={chakraUnlocked} matrixId={matrixId} />

          <div className="mini">
            <div className="mb">
              <h3>{D.report.selfSearch[L]}</h3>
              <p>{D.report.selfSearchHint[L]}</p>
              <div className="row">
                {D.report.sky[L]}: <Bub site={site} locale={L} v={m.sky[0]} absolute={printing} to={pointHref(pointLinks, "month", m.sky[0])} /> <Bub site={site} locale={L} v={m.sky[1]} absolute={printing} to={pointHref(pointLinks, "mission", m.sky[1])} /> <Bub site={site} locale={L} v={m.sky[2]} gold absolute={printing} />
              </div>
              <div className="row">
                {D.report.ground[L]}: <Bub site={site} locale={L} v={m.ground[0]} absolute={printing} to={pointHref(pointLinks, "day", m.ground[0])} /> <Bub site={site} locale={L} v={m.ground[1]} absolute={printing} to={pointHref(pointLinks, "year", m.ground[1])} /> <Bub site={site} locale={L} v={m.ground[2]} gold absolute={printing} />
              </div>
              <div className="row">
                {D.report.personalPurpose[L]}: <Bub site={site} locale={L} v={m.purpose_personal} gold absolute={printing} to={pointHref(pointLinks, "purpose_personal", m.purpose_personal)} /> {arcanumTitle(m.purpose_personal)}
              </div>
            </div>
            <div className="mb">
              <h3>{D.report.socialisation[L]}</h3>
              <p>{D.report.socialisationHint[L]}</p>
              <div className="row">
                {D.report.maleBranch[L]}: <Bub site={site} locale={L} v={m.social_male[0]} absolute={printing} to={pointHref(pointLinks, "father_line", m.social_male[0])} /> <Bub site={site} locale={L} v={m.social_male[1]} absolute={printing} to={pointHref(pointLinks, "descendants", m.social_male[1])} /> <Bub site={site} locale={L} v={m.social_male[2]} gold absolute={printing} />
              </div>
              <div className="row">
                {D.report.femaleBranch[L]}: <Bub site={site} locale={L} v={m.social_female[0]} absolute={printing} to={pointHref(pointLinks, "mother_line", m.social_female[0])} /> <Bub site={site} locale={L} v={m.social_female[1]} absolute={printing} to={pointHref(pointLinks, "inheritance", m.social_female[1])} />{" "}
                <Bub site={site} locale={L} v={m.social_female[2]} gold absolute={printing} />
              </div>
              <div className="row">
                {D.report.socialPurpose[L]}: <Bub site={site} locale={L} v={m.purpose_social} gold absolute={printing} to={pointHref(pointLinks, "purpose_social", m.purpose_social)} /> {arcanumTitle(m.purpose_social)}
              </div>
            </div>
            <div className="mb">
              <h3>{D.report.spiritualPurpose[L]}</h3>
              <p>{D.report.spiritualPurposeHint[L]}</p>
              <div className="row">
                <Bub site={site} locale={L} v={m.harmony} gold absolute={printing} to={pointHref(pointLinks, "harmony", m.harmony)} /> {arcanumTitle(m.harmony)}
              </div>
            </div>
            <div className="mb">
              <h3>{D.report.planetaryPurpose[L]}</h3>
              <p>{D.report.planetaryPurposeHint[L]}</p>
              <div className="row">
                <Bub site={site} locale={L} v={m.planetary} gold absolute={printing} to={pointHref(pointLinks, "planetary", m.planetary)} /> {arcanumTitle(m.planetary)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="panel section-gap">
        <h2>{D.report.mainPoints[L]}</h2>
        <div className="cap">{D.report.mainPointsHint[L]}</div>
        <div className="mp" style={cardColumns(main.length)}>
          {main.map(([who, v, hint, point]) => (
            <LocalizedAnchor
              className="mpc"
              key={who}
              href={link(pointHref(pointLinks, point, v))}
              data-position={who}
              data-arcanum={v}
            >
              <ArcanumCard locale={L} n={v} size="grid" decorative half={printing} />
              <span className="mpcap">
                <span className="who">{who}</span>
                <span className="nm">
                  <span className="rn">{v}</span> {arcanumTitle(v)}
                </span>
                <span className="ds">{hint}</span>
              </span>
            </LocalizedAnchor>
          ))}
        </div>
      </div>

      <div className="panel section-gap">
        <h2>{D.report.allPositions[L]}</h2>
        <div className="cap">{D.report.allPositionsHint[L]}</div>
        <div className="tabscroll">
          <table className="postab short">
            <thead>
              <tr>
                <th>{D.report.columnPosition[L]}</th>
                <th>{D.report.columnArcanum[L]}</th>
                <th>{D.report.columnMeaning[L]}</th>
              </tr>
            </thead>
            <tbody>
              {POINT_KEYS.map((key) => {
                const v = m[key];
                return (
                  <tr key={key}>
                    <td className="pn">
                      <LocalizedAnchor href={link(positionHref(key))}>{POINT_LABELS[key]}</LocalizedAnchor>
                    </td>
                    <td>
                      <span className="ar">
                        <LocalizedAnchor href={link(pointHref(pointLinks, key, v))}>
                          {v} · <b>{arcanumTitle(v)}</b>
                        </LocalizedAnchor>
                      </span>
                    </td>
                    <td className="vl">{arcanum(v).short}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
