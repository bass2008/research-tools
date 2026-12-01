"use client";

import { D } from "@/lib/i18n";
import { type Lang as Locale } from "@/lib/i18n/lang";
import type { PaymentProvider } from "@/lib/tariffs";

const NAMES: Record<string, { name: keyof typeof D.pay; sub?: keyof typeof D.pay }> = {
  tbank: { name: "tbank", sub: "tbankSub" },
  robokassa: { name: "robokassa", sub: "robokassaSub" },
  mock: { name: "mock" },
};

function countryName(code: string | null | undefined, L: Locale): string | null {
  if (!code || !/^[A-Z]{2}$/.test(code)) return null;
  try {
    const name = new Intl.DisplayNames([L], { type: "region" }).of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
}

// The api puts the method recommended for the visitor's country first (docs/robokassa.md)
export default function PaymentMethods({ locale: L, providers, value, onChange, country, disabled, variant = "pay" }: {
  locale: Locale; providers: PaymentProvider[]; value: string | undefined; onChange: (id: string) => void;
  country?: string | null; disabled?: boolean; variant?: "pay" | "landing";
}) {
  if (providers.length < 2) return null;
  const where = countryName(country, L);
  const phrase = (key: keyof typeof D.pay) => (D.pay[key] as Record<Locale, string>)[L];
  const landing = variant === "landing";
  return (
    <div className={landing ? "lp-fl pay-methods" : "pay-methods"} role="radiogroup" aria-label={D.pay.paymentMethod[L]}
      data-testid="payment-methods">
      <p className="pay-methods-lead" data-testid="payment-methods-lead">{where ? D.pay.methodFor[L](where) : D.pay.methodRecommended[L]}</p>
      <div className={landing ? "lp-opts" : "tchoice"}>
        {providers.map((item, index) => {
          const names = NAMES[item.provider];
          return (
            <label key={item.id} className={landing ? "lp-opt" : item.id === value ? "topt on" : "topt"}>
              <input type="radio" name="payment-provider" value={item.id} checked={item.id === value} disabled={disabled}
                onChange={() => onChange(item.id)} data-testid={`payment-method-${item.provider}`} />
              <span>
                {landing ? <b>{names ? phrase(names.name) : item.provider}</b>
                  : <span className="tname">{names ? phrase(names.name) : item.provider}</span>}
                {names?.sub && (landing ? <small>{phrase(names.sub)}</small> : <span className="tsub">{phrase(names.sub)}</span>)}
              </span>
              {index === 0 && <span className="pay-rec">{D.pay.recommended[L]}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
}
