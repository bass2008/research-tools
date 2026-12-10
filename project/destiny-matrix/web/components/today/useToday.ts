"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "@/components/account/useSession";
import { useOfferMode } from "@/components/pay/useOfferMode";
import type { Lang } from "@/lib/i18n/lang";
import type { PairData, TodayData } from "@/lib/today/data";
import { openUnitKeys } from "@/lib/today/pairUnits";
import { joinPeople, loadAccountPeople, loadSavedPairs, readLocalPeople, type Person } from "@/lib/today/people";
import { shownPeople } from "@/lib/today/close";
import { useSavedDates } from "@/lib/useSavedDates";

export type Mode = "personal" | "pair";

const MODE_KEY = "today.mode";

export function storedMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === "pair" ? "pair" : "personal";
  } catch {
    return "personal";
  }
}

export function storeMode(mode: Mode): void {
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* quiet: the choice still applies to this visit */ }
}

async function load<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url);
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

// The corpus of the day for every visitor. The couple part only for «Совместимость», with the texts
// of the open spheres of the visitor's own couples (`couples`: own date and the close people's dates).
export function useTodayCorpus(locale: Lang, mode: Mode, couples: { me: string | null; births: string[] } | null) {
  const [today, setToday] = useState<{ locale: Lang; data: TodayData | null } | null>(null);
  const [pair, setPair] = useState<{ ask: string; data: PairData | null } | null>(null);
  useEffect(() => {
    let live = true;
    void load<TodayData>(`/api/today?lang=${locale}`).then((data) => { if (live) setToday({ locale, data }); });
    return () => { live = false; };
  }, [locale]);
  const texts = couples?.me ? openUnitKeys(couples.me, couples.births).join(",") : "";
  const ask = couples ? `/api/today?lang=${locale}&part=pair&texts=${encodeURIComponent(texts)}` : null;
  useEffect(() => {
    if (mode !== "pair" || !ask || pair?.ask === ask) return;
    let live = true;
    void load<PairData>(ask).then((data) => { if (live) setPair({ ask, data }); });
    return () => { live = false; };
  }, [mode, ask, pair?.ask]);
  const ready = today?.locale === locale && (mode !== "pair" || (!!ask && pair?.ask === ask));
  return { ready, today: today?.data ?? null, pair: mode === "pair" ? pair?.data ?? null : null };
}

// Texts of open spheres the widget meets later: a person added on the page, the sample couples.
export async function loadPairTexts(locale: Lang, keys: string[]): Promise<PairData["units"]> {
  return (await load<PairData["units"]>(`/api/today?lang=${locale}&part=pair-texts&texts=${encodeURIComponent(keys.join(","))}`)) ?? {};
}

// Saved pairs of the account plus the dates added by hand. The list sits in a ref: an edit inside
// the widget must not remount it.
export function useTodayPeople(me: string | null, lang: Lang) {
  const session = useSession();
  const people = useRef<Person[]>([]);
  const [keeper, setKeeper] = useState<{ account: boolean; birth: string | null } | null>(null);
  useEffect(() => {
    if (session.status === "loading") return;
    let live = true;
    if (session.status !== "user" || !me) {
      people.current = shownPeople(readLocalPeople(), lang);
      setKeeper({ account: session.status === "user", birth: me });
    } else {
      void Promise.all([loadSavedPairs(me), loadAccountPeople()]).then(([pairs, own]) => {
        if (!live) return;
        people.current = shownPeople(joinPeople(pairs ?? [], own ?? readLocalPeople()), lang);
        setKeeper({ account: own !== null, birth: me });
      });
    }
    return () => { live = false; };
  }, [session.status, me, lang]);
  return { people, keeper: keeper && keeper.birth === me ? keeper : null };
}

// Personal: a subscription or this very date bought. Couples: a subscription only.
export function useTodayPaid(mode: Mode, birth: string | null) {
  const { dates, ready } = useSavedDates();
  const personal = useOfferMode("personal");
  const couples = useOfferMode("pair");
  const paid = mode === "pair"
    ? couples !== "sell"
    : personal !== "sell" || dates.some((row) => row.birth === birth && row.access !== "locked");
  return { ready, paid, dates };
}
