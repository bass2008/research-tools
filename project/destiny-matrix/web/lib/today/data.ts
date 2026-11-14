import fs from "node:fs";
import path from "node:path";
import type { Lang } from "@/lib/i18n/lang";
import { DP } from "@/lib/i18n/dict/pair";
import { forLocale as mapForLocale } from "@/lib/matrixMap";
import { FREE, SPHERES } from "@/lib/pair/spheres";
import { FREE_CHAPTERS, POINT_CHAPTERS, firstSentences } from "@/lib/today/points";
import { dailyContent } from "@/lib/today/themes";
import type { PointKey } from "@/lib/pair/engine";

type Bag = Record<string, unknown>;

export interface TodayArcanum {
  n: number; title: string; short: string;
  keywords: string[]; plus: string[]; minus: string[]; positions: Record<string, string>;
}
export interface TodayData {
  arcana: Record<number, TodayArcanum>;
  themes: Record<number, ReturnType<typeof dailyContent>>;
  months: Record<number, { title: string; text: string; step: string }>;
  years: Record<number, { title: string; short: string }>;
  labels: Record<string, string>;
}

function items(locale: Lang, file: string): Bag[] {
  const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", locale, file), "utf8")) as { items: Bag[] };
  return raw.items;
}

// The month article lists every month centre as «N · Name: title» followed by «text **Step:** step».
function months(locale: Lang): TodayData["months"] {
  const hub = items(locale, "category-hubs.json").find((item) => item.key === "month");
  const out: TodayData["months"] = {};
  for (const section of (hub?.sections ?? []) as Array<{ paragraphs?: unknown[] }>) {
    const paragraphs = section.paragraphs ?? [];
    paragraphs.forEach((p, i) => {
      const head = typeof p === "object" && p && "h3" in p ? /^(\d+) · [^:]+: (.+)$/.exec(String((p as { h3: string }).h3)) : null;
      const body = paragraphs[i + 1];
      if (!head || typeof body !== "string") return;
      const [text, step = ""] = body.split(/\s*\*\*[^*]+:\*\*\s*/);
      out[Number(head[1])] = { title: head[2], text, step };
    });
  }
  return out;
}

// Only the positions the widgets show: free chapters in full, the rest as the opening of the point card.
function positions(all: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [chapter, key] of Object.values(POINT_CHAPTERS)) {
    const text = all[key];
    if (typeof text === "string") out[key] = FREE_CHAPTERS.has(chapter) ? text : firstSentences(text, 3);
  }
  return out;
}

export function todayData(locale: Lang): TodayData {
  const arcana: TodayData["arcana"] = {};
  for (const a of items(locale, "arcana.json")) {
    const n = Number(a.n);
    arcana[n] = {
      n, title: String(a.title), short: String(a.short),
      keywords: a.keywords as string[], plus: a.plus as string[], minus: a.minus as string[],
      positions: positions(a.in_positions as Record<string, string>),
    };
  }
  const years: TodayData["years"] = {};
  for (const y of items(locale, "year-arcana.json")) {
    const n = Number(y.n);
    if (Number.isInteger(n) && n >= 1 && n <= 22) years[n] = { title: String(y.title), short: String(y.short) };
  }
  const themes: TodayData["themes"] = {};
  for (let n = 1; n <= 22; n++) themes[n] = dailyContent(locale, n);
  const labels = Object.fromEntries(mapForLocale(locale).MAP_POINTS.map((p) => [p.symbol, p.label]));
  return { arcana, themes, months: months(locale), years, labels };
}

export interface PairData {
  spheres: Array<{ id: string; title: string; lead: string; cards: Array<[PointKey, string]>; free: boolean }>;
  units: Record<string, { t?: string | null; m?: string | null; x?: string[] }>;
}

function unitText(u: Bag): PairData["units"][string] {
  const text = u.text as string[] | string | null | undefined;
  return {
    t: u.title as string | null, m: u.meaning as string | null,
    x: Array.isArray(text) ? text : text ? [text] : undefined,
  };
}

// Titles of every unit, texts only of the open spheres asked for (`texts`): a visitor reads the
// units of their own couples, not all 461 combinations.
export function pairData(locale: Lang, texts?: Set<string>): PairData {
  const spheres = SPHERES.map((s) => ({
    id: s.id, title: DP.sphere[s.id].title[locale], lead: DP.sphere[s.id].lead[locale],
    cards: (s.cards ?? []).map(([point, role]): [PointKey, string] => [point, DP.role[role][locale]]),
    free: FREE.includes(s.id),
  }));
  const units: PairData["units"] = {};
  const free = new Set<string>(FREE);
  for (const u of items(locale, "pair-units.json")) {
    const key = String(u.unit);
    // paid spheres travel without their text: the widget shows only the title under the lock
    if (!free.has(key.split(":")[0]) || (texts && !texts.has(key))) { units[key] = { t: u.title as string | null }; continue; }
    units[key] = unitText(u);
  }
  return { spheres, units };
}

export function pairTexts(locale: Lang, keys: Set<string>): PairData["units"] {
  const free = new Set<string>(FREE);
  const out: PairData["units"] = {};
  for (const u of items(locale, "pair-units.json")) {
    const key = String(u.unit);
    if (keys.has(key) && free.has(key.split(":")[0])) out[key] = unitText(u);
  }
  return out;
}
