import type { Metadata } from "next";
import ReportSheet from "@/components/matrix/ReportSheet";
import Link from "@/components/ui/LocalizedLink";
import { D } from "@/lib/i18n";
import { requestLocale } from "@/lib/i18n/request";
import { forLocale as localizedMatrix } from "@/lib/matrix";
import { forLocale as localizedSections } from "@/lib/sections";
import { forLocale as localizedSite } from "@/lib/site";
import { requestSite } from "@/lib/siteProfile.server";

export const dynamic = "force-dynamic";

// the same sample date as the reading bundled into the app (mobile/src/demo)
const BIRTH = "1992-08-12";

export async function generateMetadata(): Promise<Metadata> {
  const L = await requestLocale();
  return localizedSite(L, await requestSite()).pageMeta({ title: D.report.exampleTitle[L], description: D.report.exampleNote[L], path: "/matrix/example", noindex: true, follow: true });
}

export default async function ExampleReadingPage() {
  const L = await requestLocale();
  const matrix = localizedMatrix(L).calculate(BIRTH, "f");
  const { build, withPositionArticles } = localizedSections(L);
  return <main id="content" className="page"><div className="wrap">
    <h1>{D.report.exampleTitle[L]}</h1>
    <p className="shared-note" data-testid="example-note">{D.report.exampleNote[L]} <Link href="/">{D.report.sharedOwn[L]}</Link></p>
    <ReportSheet locale={L} matrix={matrix} sections={withPositionArticles(matrix, build(matrix, true))} unlocked saved={[]} currentId={0} shared embedded />
  </div></main>;
}
