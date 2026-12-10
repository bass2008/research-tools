"use client";

// New Year 2026–27 layer (api/app/newyear.py): two flags, read by the server with the page (lib/newyear.server.ts).
// The design marks <html data-ny-design>, the sale <html data-ny-sale>; newyear.css draws by those marks. With both
// flags off nothing here renders. In January this folder, newyear.css, public/img/newyear and the
// few <NyXxx /> calls go away whole.
import { useLocale } from "@/components/ui/LocaleProvider";
import { useTariffs } from "@/components/pay/TariffsProvider";
import { forLocale as localizedTariffs, type Tariff } from "@/lib/tariffs";
import { createContext, useContext, useEffect, useState } from "react";

import type { NyFlags as Flags } from "@/lib/newyear.server";

const OFF: Flags = { design: false, sale: false };
const Ctx = createContext<Flags>(OFF);

const onSale = (t: Tariff | undefined): t is Tariff & { regular_price: number } =>
  !!t && typeof t.regular_price === "number" && t.regular_price > t.price;

const percent = (t: Tariff & { regular_price: number }) => Math.round((1 - t.price / t.regular_price) * 100);

export function NewYearProvider({ initial, children }: { initial: Flags | null; children: React.ReactNode }) {
  const [flags, setFlags] = useState<Flags>(initial ?? OFF);
  const single = useTariffs().find((t) => t.id === "single");
  const pct = flags.sale && onSale(single) ? `"−${percent(single)}%"` : "";
  // the server's flags come with the markup (no flash); the browser still asks, as a page kept for a minute may be older
  useEffect(() => {
    let alive = true;
    fetch("/api/newyear", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: Partial<Flags> | null) => {
        if (alive && body) setFlags({ design: body.design === true, sale: body.sale === true });
      })
      .catch(() => { /*quiet:  quiet: netwatch reports the request; the regular design stays */ });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-ny-design", flags.design);
    root.toggleAttribute("data-ny-sale", flags.sale && pct !== "");
    if (pct) root.style.setProperty("--ny-pct", pct);
    else root.style.removeProperty("--ny-pct");
  }, [flags, pct]);
  return <Ctx.Provider value={flags}>{children}</Ctx.Provider>;
}

export const useNewYear = () => useContext(Ctx);

const TEXT = {
  one: { ru: (p: number) => `Новогодняя скидка −${p}% до 31 декабря`, en: (p: number) => `New Year sale −${p}% until December 31` },
  all: { ru: "Новогодняя скидка на всё до 31 декабря", en: "New Year sale on everything until December 31" },
};

/** The red line with the reason and the date: above the hero's buy button, the paywall and the cards. */
export function NySaleLine({ all = false }: { all?: boolean }) {
  const L = useLocale();
  const { sale } = useNewYear();
  const items = useTariffs();
  const lead = items.find((t) => t.id === "single" && onSale(t)) ?? items.find((t) => t.per_reading !== false && onSale(t));
  if (!sale || !onSale(lead)) return null;
  const text = all ? TEXT.all[L] : TEXT.one[L](percent(lead));
  // the box measures the width the line has where it stands; newyear.css sizes the font by it and the text length
  return (
    <div className="ny-kick-box">
      <div className="ny-kick" data-testid="ny-sale-line" style={{ "--ny-len": text.length } as React.CSSProperties}>
        <i aria-hidden="true" />
        {text}
      </div>
    </div>
  );
}

/** The regular price, crossed out, beside the sale one. */
export function NyWas({ t }: { t: Tariff }) {
  const L = useLocale();
  const { sale } = useNewYear();
  if (!sale || !onSale(t)) return null;
  return <s className="ny-was" data-testid={`ny-was-${t.id}`}>{localizedTariffs(L).priceLabel({ ...t, price: t.regular_price })}</s>;
}

const MARK = "\u0000";

/** A phrase with the offer's price in it; during the sale the regular price stands crossed out before it. */
export function NyPhrase({ phrase, t }: { phrase: (price: string) => string; t: Tariff }) {
  const L = useLocale();
  const { sale } = useNewYear();
  const [before, after = ""] = phrase(MARK).split(MARK);
  return <>{before}{sale && onSale(t) ? <><NyWas t={t} /> </> : null}<span className="ny-price">{localizedTariffs(L).priceLabel(t)}</span>{after}</>;
}

/** The regular price label of an offer on sale, for texts built as strings (the pair's buttons). */
export function useWasLabel(t: Tariff | null | undefined): string | null {
  const L = useLocale();
  const { sale } = useNewYear();
  return sale && t && onSale(t) ? localizedTariffs(L).priceLabel({ ...t, price: t.regular_price }) : null;
}

/** The red bauble with the discount hanging over a plan card. */
export function NyBall({ t }: { t: Tariff }) {
  const { sale } = useNewYear();
  if (!sale || !onSale(t)) return null;
  return <span className="ny-ball" data-testid={`ny-ball-${t.id}`} aria-hidden="true">−{percent(t)}%</span>;
}
