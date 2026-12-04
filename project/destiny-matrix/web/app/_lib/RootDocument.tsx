import { NotificationsProvider } from "@/components/account/NotificationsProvider";
import { requestSite } from "@/lib/siteProfile.server";
import { resolveMetrika } from "@/lib/siteProfile.config";
import TariffsProvider from "@/components/pay/TariffsProvider";
import { NewYearProvider } from "@/components/newyear/NewYear";
import { newYearFlags } from "@/lib/newyear.server";
import "@/components/newyear/newyear.css";
import Footer from "@/components/ui/Footer";
import Header from "@/components/ui/Header";
import { IN_APP_SCRIPT } from "@/lib/inApp";
import LocaleProvider from "@/components/ui/LocaleProvider";
import Metrika from "@/components/ui/Metrika";
import PulseBeacon from "@/components/ui/PulseBeacon";
import ErrorReporter from "@/components/ui/ErrorReporter";
import NetworkBanner from "@/components/ui/NetworkBanner";
import InstantHistoryScroll from "@/components/ui/InstantHistoryScroll";
import LanguageHistoryGuard from "@/components/ui/LanguageHistoryGuard";
import { D } from "@/lib/i18n";
import { buildInfo } from "@/lib/version";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale, publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedSeo } from "@/lib/seo";
import { forLocale as localizedSite } from "@/lib/site";
import type { Metadata, Viewport } from "next";
import { FONT_CLASS, FONT_VARS } from "@/app/fonts";
import "@/app/globals.css";

export const VIEWPORT: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0e8f88",
};

const forLocale = localized((L: Locale, site) => {
  const { SITE } = localizedSite(L, site);
  const { verification } = localizedSeo(L, site);

  const metadata: Metadata = {
    metadataBase: new URL(SITE.url),
    title: {
      default: D.meta.siteTitle[L],
      template: "%s — Arcana Sense",
    },
    description: D.meta.siteDescription[L],
    applicationName: SITE.name,
    // canonical задаёт каждая страница сама (pageMeta): в корневом layout он делал главную
    // канонической для всех 404, потому что при notFound() метаданные сегмента отбрасываются

    openGraph: {
      type: "website",
      // без явного значения og:title наследует заголовок главной — и 404 представлялся ею
      title: SITE.name,
      siteName: SITE.name,
      locale: D.meta.ogLocale[L],
      url: SITE.url,
      images: [{ url: SITE.ogImage, width: SITE.ogWidth, height: SITE.ogHeight, alt: SITE.name }],
    },
    twitter: { card: "summary_large_image", images: [SITE.ogImage] },
    icons: { icon: "/icon.svg", shortcut: "/icon.svg", apple: "/icon.svg" },
    formatDetection: { telephone: false },
    verification: verification(),
  };
  return { SITE, verification, metadata };
});

/** The document of both root layouts: app/[site]/[lang] (pages rendered once) and app/(live) (per request). */
export default async function RootDocument({ children }: { children: React.ReactNode }) {
  const L = await requestLocale();
  const host = await requestSite();
  // Metrika follows the page language, not the domain (tools/seo/domain-migration.md, Release 2)
  const site = { ...host, metrikaId: resolveMetrika(host, L) };
  const ny = await newYearFlags();

  return (
    // the header fitter marks <html data-bnav> before hydration; that attribute is not React's
    // without data-scroll-behavior Next animates a new page's jump to the top from the old depth
    <html lang={D.meta.htmlLang[L]} className={FONT_CLASS} data-metrika-id={site.metrikaId ?? 0} data-scroll-behavior="smooth" data-ny-design={ny?.design ? "" : undefined} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: FONT_VARS }} />
        <script dangerouslySetInnerHTML={{ __html: IN_APP_SCRIPT }} />
      </head>
      <body>
        <LocaleProvider locale={L} site={site}>
          <TariffsProvider product="personal" locale={L}>
            <NewYearProvider initial={ny}>
            <NotificationsProvider>
              <Header locale={L} />
              {children}
              <Footer locale={L} />
            </NotificationsProvider>
            </NewYearProvider>
          </TariffsProvider>
          <Metrika />
          <PulseBeacon />
          <ErrorReporter release={buildInfo().commit} />
          <NetworkBanner />
          <InstantHistoryScroll />
          <LanguageHistoryGuard />
        </LocaleProvider>
      </body>
    </html>
  );
}
export async function rootMetadata() {
  return forLocale(await publicLocale(), await requestSite()).metadata;
}
