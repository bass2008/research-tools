import { DP } from "../i18n/dict/pair";
import type { Lang as Locale } from "../i18n/lang";
import { computePair, type PairResult } from "./engine";
import { pairTitle } from "./title";

interface Partner {
  birth?: unknown;
  name?: unknown;
}

/** A saved pair's label from the account and the date entered as one's own, when the screen knows it. */
export interface PairLabel {
  title?: string | null;
  renamed?: boolean;
  me?: string | null;
}

const typed = (p: Partner | undefined) => (typeof p?.name === "string" ? p.name.trim() : "");

/** How each person of a pair is called on every screen: the typed name, then «Вы» for one's own date, then the
 *  name the pair was given in the account — it names the other person, as on «Сегодня». */
export function pairNames(a: Partner | undefined, b: Partner | undefined, L: Locale, label: PairLabel = {}): { a: string; b: string } {
  const names = { a: typed(a), b: typed(b) };
  const me = label.me ? (a?.birth === label.me ? "a" : b?.birth === label.me ? "b" : null) : null;
  if (me && !names[me]) names[me] = DP.you[L];
  const given = label.renamed && typeof label.title === "string" ? label.title.trim() : "";
  const other = me === "a" ? "b" : me === "b" ? "a" : !names.b ? "b" : !names.a ? "a" : null;
  if (given && other && !names[other]) names[other] = given;
  return { a: names.a || DP.partnerA[L], b: names.b || DP.partnerB[L] };
}

/** Ввод сохранённой пары → расчёт и подписи. null — ввод испорчен или дата невозможна. */
export function pairView(inputs: Record<string, unknown>, L: Locale, label: PairLabel = {}): {
  result: PairResult; title: string; names: { a: string; b: string }; dates: { a: string; b: string };
} | null {
  const a = inputs.a as Partner | undefined;
  const b = inputs.b as Partner | undefined;
  if (typeof a?.birth !== "string" || typeof b?.birth !== "string") return null;
  const given = label.renamed && typeof label.title === "string" ? label.title.trim() : "";
  try {
    return {
      result: computePair(a.birth, b.birth, L),
      title: given || pairTitle(L, { birth: a.birth, name: typed(a) || null }, { birth: b.birth, name: typed(b) || null }),
      names: pairNames(a, b, L, label),
      dates: { a: a.birth, b: b.birth },
    };
  } catch {
    return null;
  }
}
