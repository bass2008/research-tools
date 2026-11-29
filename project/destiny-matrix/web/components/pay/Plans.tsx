"use client";

import { NyBall, NyPhrase, NySaleLine, NyWas } from "@/components/newyear/NewYear";
import { useTariffs, usePaymentProviders } from "@/components/pay/TariffsProvider";
import { useOfferMode } from "@/components/pay/useOfferMode";
import { useLocale } from "@/components/ui/LocaleProvider";
import { track } from "@/lib/analytics";
import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import { shelfOrder, type Tariff } from "@/lib/tariffs";
import Link from "@/components/ui/LocalizedLink";
import { appSignInHref, useAppGuest } from "./AppSignIn";

import { forLocale } from "@/lib/payPlans";

export { forLocale };

/** Номер сохранённой записи, которую откроет разовая покупка своего продукта. */
export type PlanCarry = { m?: string; r?: string };

// the products whose form the app's /purchase opens after sign-in (mobile/src/native/authReturn.ts)
const APP_CHECKOUTS = ["single", "pair", "month"];

function aimOf(t: Tariff, carry: PlanCarry | undefined): string {
  if (t.per_reading === false || !carry) return "";
  const product = t.products?.[0] ?? "personal";
  if (product === "pair") return carry.r ? `?r=${carry.r}` : "";
  return product === "personal" && carry.m ? `?m=${carry.m}` : "";
}

export default function Plans({ locale: requestedLocale, ...localeProps }: ({ place?: string; carry?: PlanCarry }) & { locale?: Locale }) {
  const activeLocale = useLocale();
  const L = requestedLocale ?? activeLocale;
  const { place = "plans", carry } = localeProps;
  const { capLabel, periodLabel, priceLabel, features, title } = forLocale(L);

  // after a client navigation the list comes from /api/tariffs in its own order
  const tariffs = shelfOrder(useTariffs());
  const providers = usePaymentProviders();
  const appGuest = useAppGuest();
  // на витрине без оплаты и подписчику предлагать нечего: всё и так открыто
  if (useOfferMode() !== "sell") return null;
  if (providers?.length === 0) return <div className="panel" id="plans">{D.pay.regionUnavailable[L]}</div>;
  // цена ещё не подтверждена базой: показывать блок с ценой из кода нельзя — по ней всё равно
  // не купить, платёж идёт в тот же API
  if (!tariffs.length) return null;
  // Сравнивать не с чем, пока продаём один тариф: ни шапки «Одна дата», ни выделения
  // «выгоднее» — они появятся сами, когда в витрине снова станет больше одного тарифа.
  const compare = tariffs.length > 1;
  // Выделяем самый дорогой: он должен выглядеть дороже. Считаем по цене, чтобы выделение
  // не зависело от id и порядка.
  const premium = tariffs.reduce((a, b) => (b.price > a.price ? b : a), tariffs[0]);
  return (
    <>
    <NySaleLine all />
    <div className={!compare ? "plans single" : tariffs.length > 2 ? "plans three" : "plans"} id="plans">
      {tariffs.map((t) => (
        <div className={compare && t.id === premium?.id ? "plan premium" : "plan"} key={t.id}>
          <NyBall t={t} />
          {compare ? <div className="pcap">{capLabel(t)}{t.id === premium?.id ? <span className="plan-value"> · {D.pay.betterValue[L]}</span> : null}</div> : null}
          <div className="in">
            <h3>{title(t)}</h3>
            <div className="price">
              {priceLabel(t)} <NyWas t={t} /> <s>{periodLabel(t)}</s>
            </div>
            <ul>
              {features(t).map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            {(() => {
              const props = {
                className: "btn wide",
                "data-testid": `plan-${t.id}`,
                onClick: () => {
                  track("buy_click", { tariff: t.id, place });
                  track("tariff_select", { tariff: t.id, place });
                },
                children: <NyPhrase phrase={D.pay.buyFor[L]} t={t} />,
              };
              // a guest in the app's window signs in to the app first and comes back to this tariff's form
              return appGuest && APP_CHECKOUTS.includes(t.id)
                ? <a {...props} href={appSignInHref(L, `/purchase?product=${t.id}`)} />
                : <Link {...props} href={`/pay/${t.id}${aimOf(t, carry)}`} />;
            })()}
          </div>
        </div>
      ))}
    </div>
    </>
  );
}
