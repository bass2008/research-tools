import { legalDocument } from "@/app/_lib/legalArticle";
import { requestSite } from "@/lib/siteProfile.server";
import LegalDocView from "@/components/legal/LegalDoc";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedSite } from "@/lib/site";
import type { Metadata } from "next";

const forLocale = localized((L: Locale, site) => {
  const { pageMeta } = localizedSite(L, site);
  const metadata: Metadata = pageMeta({
    title: D.pages.appTermsTitle[L],
    description: D.pages.appTermsDescription[L],
    path: "/app-purchase-terms",
  });
  return { metadata };
});

export default async function AppTermsPage() {
  const L = await requestLocale();
  return <LegalDocView locale={L} doc={legalDocument("/app-purchase-terms", L)!} crumb={D.nav.appTerms[L]} />;
}

export async function generateMetadata() {
  return forLocale(await publicLocale(), await requestSite()).metadata;
}
