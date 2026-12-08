import { requestSite } from "@/lib/siteProfile.server";
import { resolvePrintLinkSite } from "@/lib/siteProfile.config";
// Разбор, напечатанный сервером: сюда попадают толкования платных разделов, поэтому компонент
// серверный и вызывается только после того, как кука подтвердила тариф.
import MatrixResult, { forLocale as localizedMatrixResult } from "@/components/matrix/MatrixResult";
import ExampleRest from "@/components/matrix/ExampleRest";
import { EXAMPLE_FIRST } from "@/lib/exampleReading";
import IndividualLinksOffer from "@/components/individual/IndividualLinksOffer";
import OwnedReadingOffer from "@/components/individual/OwnedReadingOffer";
import ReportSections from "@/components/matrix/ReportSections";
import SavePdfButton from "@/components/matrix/SavePdfButton";
import ShareButton from "@/components/ui/ShareButton";
import UnlockCta from "@/components/pay/UnlockCta";
import LockIcon from "@/components/ui/LockIcon";
import { ALL_FREE } from "@/lib/access";
import { D } from "@/lib/i18n";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import type { Matrix } from "@/lib/matrix";
import { individualCardLinks } from "@/lib/individualCardLinks";
import type { SectionOut } from "@/lib/publicSpec";
import { forLocale as localizedSite } from "@/lib/site";
import Link from "@/components/ui/LocalizedLink";

export interface SavedMatrix {
  id: number;
  birth: string;
  sex: "m" | "f";
  title: string | null;
}

export const forLocale = localized((L: Locale, site) => {
  const { DISCLAIMER, SITE } = localizedSite(L, site);
  const { birthLabel } = localizedMatrixResult(L);
  const printedBy = `${SITE.name} · ${new URL(SITE.url).host}`;

  return { DISCLAIMER, birthLabel, printedBy };
});

export default async function ReportSheet({ locale: requestedLocale, ...localeProps }: ({
  matrix: Matrix;
  sections: SectionOut[];
  /** чем открыт разбор — только для страницы, в PDF не печатается */
  planName?: string;
  /** Доступ к платным разделам подтверждён именно для этой сохранённой матрицы. */
  unlocked: boolean;
  saved: SavedMatrix[];
  currentId: number;
  /** страница печатается в PDF: кнопки и переключатели в файл не нужны */
  printing?: boolean;
  /** Отчёт стоит внутри главной, где h1 и навигационная цепочка уже есть. */
  embedded?: boolean;
  /** Administrative preview does not use the owner's PDF download endpoint. */
  showPdf?: boolean;
  /** Opened by a share link: what the owner sees, without the owner's controls and purchases. */
  shared?: boolean;
  /** The sample reading: the first sections come with the page, the rest as the reader nears them. */
  example?: boolean;
}) & { locale?: Locale }) {
  const L = requestedLocale ?? defaultLocale;
  const site = await requestSite();
  const {
    matrix,
    sections,
    planName,
    unlocked,
    saved,
    currentId,
    printing = false,
    embedded = false,
    showPdf = true,
    shared = false,
    example = false,
  } = localeProps;
  const ownId = shared ? undefined : currentId;
  const linkSite = printing ? resolvePrintLinkSite(site, L) : site;
  const { DISCLAIMER, birthLabel, printedBy } = forLocale(L, site);

  const open = sections.filter((s) => !s.locked).length;
  const locked = sections.filter((s) => s.locked);
  const Heading = embedded ? "h2" : "h1";

  return (
    <>
      {printing || embedded || shared ? null : (
        <p className="crumbs">
          <Link href="/">{D.nav.home[L]}</Link> <span>/</span>{" "}
          <Link href="/account">{D.nav.account[L]}</Link> <span>/</span>{" "}
          <span>{D.nav.myReading[L]}</span>
        </p>
      )}
      <Heading>{D.sheet.title[L]}</Heading>
      <div className="rsub">
        <p className="dim">
          {birthLabel(matrix.birth)} ·{" "}
          {matrix.sex === "f" ? D.calc.femaleChartLabel[L] : D.calc.maleChartLabel[L]}
          {/* Чем открыт разбор, в PDF не печатаем: файл живёт дольше прав — после возврата или
              выдачи подпись в нём устарела бы. Живая подпись — на странице и в кабинете. */}
          {printing || shared ? null : <> · {!ALL_FREE && unlocked ? planName : D.sheet.freeAccess[L]}</>} —{" "}
          {D.sheet.openOf[L](open, sections.length)}
        </p>
        {printing || shared || locked.length || !showPdf ? null : (
          /* кнопка и её сообщение живут в одной ячейке: иначе текст ошибки становился третьим
             элементом строки и сдвигал кнопку от правого края.
             На закрытом разборе кнопки нет вовсе: она была активной и всегда отвечала
             «Разбор этой даты не оплачен» — обещание, которого страница не выполняет */
          <span className="pdfslot">
            <SavePdfButton locale={L} readingId={currentId} hint={birthLabel(matrix.birth)} />
            <ShareButton kind="reading" id={currentId} label={birthLabel(matrix.birth)} />
          </span>
        )}
      </div>

      <div className="section-gap">
        <MatrixResult site={linkSite} locale={L} m={matrix} printing={printing} pointLinks={individualCardLinks(L)}
          chakraUnlocked={unlocked || ALL_FREE} matrixId={ownId}
          chakraReading={unlocked || ALL_FREE ? sections.find((s) => s.key === "chakras")?.longform : undefined} />
      </div>

      {printing || shared ? null : <IndividualLinksOffer matrix={matrix} />}

      <ReportSections site={linkSite} locale={L} sections={example ? sections.slice(0, EXAMPLE_FIRST) : sections}
        matrixId={ownId} printing={printing} after={example ? <ExampleRest /> : null} />

      {locked.length || printing || shared ? null : <OwnedReadingOffer matrix={{ birth: matrix.birth, sex: matrix.sex }} />}

      {locked.length && !printing && !shared ? (
        <div className="allbox">
          <h3>{D.sheet.moreInFull[L](locked.length)}</h3>
          <p>{D.sheet.moreInFullText[L]}</p>
          <div className="alllist">
            {locked.map((s) => (
              <span key={s.key}>
                <LockIcon /> {s.title}
              </span>
            ))}
          </div>
          <UnlockCta locale={L} place="report_upgrade" matrixId={currentId}>
            {D.nav.buy[L]}
          </UnlockCta>
          <p className="small"><Link href="/matrix/example" data-testid="report-example-link">{D.report.exampleLink[L]}</Link></p>
        </div>
      ) : null}

      {/* Оговорку печатает подвал сайта, а страница печати подвала не выводит: в скачанном PDF
          её не было вовсе, хотя на каждой странице сайта она стоит. Файл уходит наружу и живёт
          отдельно от сайта, поэтому несёт её сам. */}
      {printing ? (
        <p className="small section-gap dim">
          {printedBy}
          <br />
          {DISCLAIMER}
        </p>
      ) : null}
    </>
  );
}
