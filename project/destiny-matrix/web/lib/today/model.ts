import type { Lang } from "../i18n/lang";
import { computePair, personalPoints } from "../pair/engine";
import { dayPoints, generalDay, monthPoints, yearPoints } from "../yearMatrix";
import { FREE_CHAPTERS, POINT_CHAPTERS } from "./points";
import { ruPlural } from "../i18n/format";

export interface Birth { y: number; m: number; d: number }
export interface Day { date: Date; key: string; n: number; where: string[] }

const pad = (n: number) => String(n).padStart(2, "0");
export const keyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12);
export const addDays = (date: Date, days: number) => noon(date.getFullYear(), date.getMonth(), date.getDate() + days);
export const dmy = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
export const isEvening = (now: Date) => now.getHours() >= 18;
const parts = (date: Date) => ({ y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() });

export function isRealDate(y: number, m: number, d: number): boolean {
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d && y >= 1900 && y <= 2100;
}

export function parseBirth(iso?: string | null): Birth | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  return isRealDate(y, mo, d) ? { y, m: mo, d } : null;
}

export function dateOf(iso?: string | null): Date | null {
  const b = parseBirth(iso);
  return b ? noon(b.y, b.m - 1, b.d) : null;
}

const birthOf = (birth: string | Birth) => (typeof birth === "string" ? parseBirth(birth) : birth);

// the 22 points of the chart that «Сегодня» lights up; the couple engine computes the same ones
export const CHART_POINTS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "S", "T", "R", "R1", "R2"] as const;

export function chartPoints(iso: string): Record<string, number> {
  const all = personalPoints(iso) as unknown as Record<string, number>;
  return Object.fromEntries(CHART_POINTS.map((k) => [k, all[k]]));
}

export function dayNumber(birth: string | Birth, date: Date): number {
  const b = birthOf(birth);
  return b ? dayPoints(b, parts(date)).E : 0;
}

// the shared theme of a day is the general energy of the date, the same number /encyclopedia/day shows
export const themeOfDay = (date: Date) => generalDay(parts(date));

export function monthNumber(birth: string | Birth, year: number, month: number): number {
  const b = birthOf(birth);
  return b ? monthPoints(b, year, month).E : 0;
}

export const periodOf = (month: number) => (month <= 4 ? 0 : month <= 8 ? 1 : 2);

export function yearOf(birth: string | Birth, year: number, month = 1) {
  const p = yearPoints(birthOf(birth) ?? { y: 0, m: 0, d: 0 }, year);
  return { n: p.E, periods: [p.P1, p.P2, p.P3] as [number, number, number], current: periodOf(month) };
}

// «Мой день», the dial, «Точка дня», «Завтра», the theme: chart order, points of a free chapter
// last — the first point named leads to a chapter not read yet.
export function dayLit(points: Record<string, number>, n: number): string[] {
  const free = (k: string) => (FREE_CHAPTERS.has(POINT_CHAPTERS[k]?.[0]) ? 1 : 0);
  return CHART_POINTS.filter((k) => points[k] === n).sort((a, b) => free(a) - free(b));
}

export const CELL_ORDER = ["R", "L", "R2", "R1", "N", "Q", "O", "P", "D", "F", "G", "H", "I", "J", "S", "T", "A", "B", "C", "E", "K", "M"];
export const cellLit = (points: Record<string, number>, n: number) => CELL_ORDER.filter((k) => points[k] === n);

// someone close and «Ближайшие 7 дней»: the money and relationship crossings first, the corners last
export const PAIR_ORDER = ["R", "L", "R2", "R1", "N", "Q", "D", "P", "I", "F", "G", "H", "J", "O", "S", "T", "A", "B", "C", "E", "K", "M"];
export const pairLit = (points: Record<string, number>, n: number) => PAIR_ORDER.filter((k) => points[k] === n);

export function dayOf(birth: string | Birth, points: Record<string, number>, date: Date, lit = dayLit): Day {
  const n = dayNumber(birth, date);
  return { date, key: keyOf(date), n, where: lit(points, n) };
}

export function today(birth: string, date: Date = new Date()) {
  const points = chartPoints(birth);
  const y = date.getFullYear(), m = date.getMonth() + 1;
  const week = Array.from({ length: 7 }, (_, i) => dayOf(birth, points, new Date(y, date.getMonth(), date.getDate() + i)));
  const year = yearOf(birth, y, m);
  return {
    birth, date, points, summary: [points.A, points.B, points.C, points.D, points.E],
    day: week[0], week,
    month: { n: monthNumber(birth, y, m) },
    year,
    theme: themeOfDay(date),
  };
}
export type TodayView = ReturnType<typeof today>;

export const couple = (a: string, b: string) => computePair(a, b);

// «Энергия дня»: the arcanum's words without its own title, five at most
export const energyWords = (keywords: string[], title: string) => keywords.filter((k) => k.toLowerCase() !== title.toLowerCase()).slice(0, 5);

export type Coincidence = "centre" | "month" | "year" | "theme";

// what the energy of a date can coincide with on that same date: the month and year of that date
export function dayContext(birth: string | Birth, points: Record<string, number>, date: Date) {
  const y = date.getFullYear(), m = date.getMonth() + 1;
  return { centre: points.E, month: monthNumber(birth, y, m), year: yearOf(birth, y, m).n, theme: themeOfDay(date) };
}

export function coincidences(n: number, ctx: { centre: number; month: number; year: number; theme: number }): Coincidence[] {
  const out: Coincidence[] = [];
  if (n === ctx.centre) out.push("centre");
  if (n === ctx.month) out.push("month");
  if (n === ctx.year) out.push("year");
  if (n === ctx.theme) out.push("theme");
  return out;
}

export interface BirthInput { d: string; m: string; y: string }
export type BirthCheck = { iso: string } | { field: "d" | "m" | "y"; message: string };

const MONTH_IN = {
  ru: ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
export { ruPlural };

export function checkBirth(input: BirthInput, now: Date, lang: Lang): BirthCheck {
  const ru = lang === "ru";
  const ds = input.d.trim(), ms = input.m.trim(), ys = input.y.trim();
  const bad = (field: "d" | "m" | "y", r: string, e: string): BirthCheck => ({ field, message: ru ? r : e });
  if (!ds) return bad("d", "Введите число", "Enter the day");
  if (!/^\d{1,2}$/.test(ds) || +ds < 1 || +ds > 31) return bad("d", "Проверьте число: от 1 до 31", "Check the day: from 1 to 31");
  if (!ms) return bad("m", "Выберите месяц", "Choose the month");
  if (!/^\d{1,2}$/.test(ms) || +ms < 1 || +ms > 12) return bad("m", "Проверьте месяц: от 1 до 12", "Check the month: from 1 to 12");
  if (!ys) return bad("y", "Введите год", "Enter the year");
  if (!/^\d{4}$/.test(ys)) return bad("y", "Введите год полностью: четыре цифры", "Enter the full year: four digits");
  const d = +ds, m = +ms, y = +ys, last = now.getFullYear();
  if (y < 1900) return bad("y", "Проверьте год: расчёт работает с 1900 года", "Check the year: the calculation works from 1900");
  if (y > last) return bad("y", `Проверьте год: дата рождения — не позже ${last}`, `Check the year: the date of birth cannot be later than ${last}`);
  if (!isRealDate(y, m, d)) {
    const dim = new Date(y, m, 0).getDate();
    return bad("d", `Проверьте число: в ${MONTH_IN.ru[m - 1]} ${y} года ${dim} ${ruPlural(dim, "день", "дня", "дней")}`,
      `Check the day: ${MONTH_IN.en[m - 1]} ${y} has ${dim} days`);
  }
  if (noon(y, m - 1, d) > noon(now.getFullYear(), now.getMonth(), now.getDate())) return bad("d", "Проверьте дату: она ещё не наступила", "Check the date: it has not come yet");
  return { iso: `${y}-${pad(m)}-${pad(d)}` };
}
