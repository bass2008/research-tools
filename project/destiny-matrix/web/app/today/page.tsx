import TodayHome from "@/components/today/TodayHome";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { publicLocale } from "@/lib/i18n/request";
import { forLocale as localizedSite } from "@/lib/site";
import { requestSite } from "@/lib/siteProfile.server";
import type { Metadata } from "next";
import { forLocale as localizedTariffs } from "@/lib/tariffs";
import { getTariffs, individualPrices } from "@/lib/tariffs.server";

const forLocale = localized((L: Locale, site) => {
  const { pageMeta } = localizedSite(L, site);
  return {
    metadata: pageMeta({ title: D.nav.today[L], description: D.nav.todayDescription[L], path: "/today", noindex: true }),
  };
});

export async function generateMetadata(): Promise<Metadata> {
  return forLocale(await publicLocale(), await requestSite()).metadata;
}

export default async function TodayPage() {
  const L = await publicLocale(), { money } = localizedTariffs(L);
  const [tariffs, individual] = await Promise.all([getTariffs(), individualPrices()]);
  const month = tariffs.find((t) => t.id === "month");
  const days = month?.period_days || 90;
  // a price never breaks between its digits and the sign
  const nb = (s: string) => s.replace(/ /g, "\u00a0");
  const prices = {
    month: month ? nb(`${money(month.price)} ₽`) : null,
    perDay: month ? nb(`${(month.price / 100 / days).toFixed(1).replace(".", L === "ru" ? "," : ".")} ₽`) : null,
    gift: nb(`${money(individual.first * 100)} ₽`),
  };
  return (
    <main id="content">
      <TodayHome prices={prices} />
    </main>
  );
}
