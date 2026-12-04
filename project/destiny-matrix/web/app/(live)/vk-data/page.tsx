import { requestSite } from "@/lib/siteProfile.server";
import VkDataStep from "@/components/account/VkDataStep";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale } from "@/lib/i18n/request";
import { forLocale as localizedSite } from "@/lib/site";
import type { Metadata } from "next";

const forLocale = localized((L: Locale, site) => {
  const { pageMeta } = localizedSite(L, site);
  const metadata: Metadata = pageMeta({
    title: D.auth.vkDataTitle[L],
    description: D.auth.vkDataDescription[L],
    path: "/vk-data",
    noindex: true,
  });
  return { metadata };
});

export default async function VkDataPage() {
  const L = await requestLocale();
  return (
    <main id="content" className="page">
      <div className="wrap">
        <VkDataStep locale={L} />
      </div>
    </main>
  );
}

export async function generateMetadata() {
  return forLocale(await requestLocale(), await requestSite()).metadata;
}
