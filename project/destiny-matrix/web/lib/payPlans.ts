import { D } from "./i18n";
import { type Lang as Locale } from "./i18n/lang";
import { localized } from "./i18n/localized";
import { forLocale as localizedTariffs, type Tariff } from "./tariffs";

// The offers of «Купить» (/pay on the site, the Buy screen of the app): one title and one list of
// what is included per tariff, so both say the same.
export const forLocale = localized((L: Locale) => {
  const { capLabel, periodLabel, priceLabel } = localizedTariffs(L);

  // Состав тарифа выводится из scope, а не хранится списком: тариф правят в базе, и отдельный
  // список возможностей разошёлся бы с правами, которые реально выдаёт оплата.
  function features(t: Tariff): string[] {
    if (t.products?.length === 1 && t.products[0] === "pair") {
      return [D.pay.pairSections[L], D.pay.pairDates[L], D.pay.noSubscription[L], D.pay.opensAtOnce[L], D.pay.downloadsAsPdf[L]];
    }
    const unlimited = t.scope.includes("all");
    const everything = t.products?.includes("*") ?? false;
    return [
      everything ? D.pay.allReadings[L] : D.pay.allSections[L],
      unlimited ? (everything ? D.pay.unlimitedReadings[L] : D.pay.unlimitedDates[L]) : D.pay.singleDate[L],
      ...(t.scope.includes("matrix") ? [D.pay.storedInAccount[L]] : []),
      ...(t.period_days === null
        ? [D.pay.noSubscription[L], D.pay.opensAtOnce[L], D.pay.downloadsAsPdf[L]]
        : [D.pay.openedFor[L](periodLabel(t)), D.pay.noAutomaticCharges[L], D.pay.opensAtOnce[L]]),
    ];
  }
  // Short titles that fit one line; "automatic" is said in the card cap.
  function title(t: Tariff): string {
    if (t.period_days !== null) return t.name;
    return t.products?.length === 1 && t.products[0] === "pair" ? D.pay.pairTitle[L] : t.scope.includes("all") ? t.name : D.pay.singleTitle[L];
  }
  return { capLabel, periodLabel, priceLabel, features, title };
});

