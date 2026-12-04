import { publicPath } from "@/lib/publicRouting";
import { requestSite } from "@/lib/siteProfile.server";
import IndividualStrip from "@/components/pay/IndividualStrip";
import { PayChoice } from "@/components/pay/Subscribed";
import TariffsProvider from "@/components/pay/TariffsProvider";
import { ALL_FREE } from "@/lib/access";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { localized } from "@/lib/i18n/localized";
import { requestLocale } from "@/lib/i18n/request";
import { forLocale as localizedSite } from "@/lib/site";
import { type BuyFor } from "@/lib/readingLinks";
import { shelfOrder } from "@/lib/tariffs";
import { allOffers, getBilling } from "@/lib/tariffs.server";
import { cartFromQuery, defaultYearFor } from "@/lib/individualPricing";
import type { Metadata } from "next";
import Link from "@/components/ui/LocalizedLink";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

const forLocale = localized((L: Locale, site) => {
  const { pageMeta } = localizedSite(L, site);

  const metadata: Metadata = pageMeta({
    title: D.pay.pageTitle[L],
    description: D.pay.pageDescription[L],
    path: "/pay",
    noindex: true,
  });
  return { pageMeta, metadata };
});

// Automatic offers (docs/payments.md): the product of the page "Buy" was pressed on, or all three;
// `for=all` (Buy on the landing, the line under the offers) — all three, then the gold section of individual readings.
// An individual set in the address belongs to the landing's order form; old links still carry it here.
export default async function PayChoicePage({ searchParams }: { searchParams: Search }) {
  const L = await requestLocale();

  // на витрине без оплаты кассы нет: страница не существует, а не показывает пустой прайс
  if (ALL_FREE) notFound();
  const params = await searchParams;
  const one = (key: string) => String((Array.isArray(params[key]) ? params[key]![0] : params[key]) ?? "");
  if (cartFromQuery(one).cart) {
    const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) =>
      (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((x): [string, string] => [k, x])));
    redirect(publicPath(`/individual?${query}`, L));
  }
  const id = (key: string) => (/^\d+$/.test(one(key)) ? one(key) : undefined);
  const asked = one("for");
  const everything = asked === "all";
  const flow: BuyFor | null = asked === "personal" || asked === "pair" ? asked : id("m") ? "personal" : id("r") ? "pair" : null;
  const carry = flow === "pair" ? { r: id("r") } : flow === "personal" ? { m: id("m") } : {};
  const [{ providers }, all] = await Promise.all([getBilling(), allOffers()]);
  const offers = shelfOrder(all.filter((t) => !flow || (t.products ?? ["personal"]).some((p) => p === flow || p === "*")));
  const now = new Date();
  return (
    <main id="content" className="page">
      <div className="wrap">
        <p className="crumbs">
          <Link href="/">{D.nav.home[L]}</Link> <span>/</span> <span>{D.encLinks.payTitle[L]}</span>
        </p>
        <h1>{D.pay.chooseTitle[L]}</h1>
        {offers.length ? (
          <TariffsProvider product={flow ?? "all"} locale={L} server={offers} providers={providers}>
            <PayChoice locale={L} pair={flow === "pair"} carry={carry} providers={providers ?? []} everything={everything}
              serverYear={defaultYearFor({ month: now.getMonth() + 1, year: now.getFullYear() })} />
          </TariffsProvider>
        ) : (
          <div className="panel paybox">
            <h3>{D.encLinks.priceUnknownTitle[L]}</h3>
            <p className="dim">{D.encLinks.priceUnknownText[L]}</p>
          </div>
        )}
        {!everything && <IndividualStrip />}
      </div>
    </main>
  );
}

export async function generateMetadata() {
  return forLocale(await requestLocale(), await requestSite()).metadata;
}
