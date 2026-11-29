// Sections of the couple's reading past the spheres: each partner's own karmic tail, the energies of the
// points the reading reads, each partner's year and the couple's. Shared by the site, the print and the app.
import type { Points, PointKey } from "./engine";
import { SPHERES, type OwnPart, type RoleId } from "./spheres";
import { fold } from "../matrix";
import { yearOf } from "../today/model";

export type ExtraId = "arrival" | "energies" | "year";
export const EXTRAS: ExtraId[] = ["arrival", "energies", "year"];

// every point a sphere reads, in reading order; H and I only amplify a sphere's card
const POINTS: Array<[PointKey, RoleId]> = SPHERES.flatMap((s) => (s.kind === "characters" ? [] : s.cards ?? []));

export interface PairEnergy { n: number; points: PointKey[]; roles: RoleId[] }

export function pairEnergies(p: Points): PairEnergy[] {
  const found = new Map<number, PairEnergy>();
  POINTS.forEach(([point, role]) => {
    const n = p[point];
    const item = found.get(n) ?? found.set(n, { n, points: [], roles: [] }).get(n)!;
    if (!item.points.includes(point)) item.points.push(point);
    if (!item.roles.includes(role)) item.roles.push(role);
  });
  const order = [...found.keys()];
  return [...found.values()].sort((x, y) => y.points.length - x.points.length || order.indexOf(x.n) - order.indexOf(y.n));
}

export const tailOf = (who: Points) => `${who.M}-${who.N}-${who.D}`;

export interface Arrival { who: "a" | "b" | "both"; tail: string; cards: number[] }

export function arrivals(a: Points, b: Points): Arrival[] {
  const ta = tailOf(a), tb = tailOf(b);
  const cards = (t: string) => t.split("-").map(Number);
  return ta === tb ? [{ who: "both", tail: ta, cards: cards(ta) }]
    : [{ who: "a", tail: ta, cards: cards(ta) }, { who: "b", tail: tb, cards: cards(tb) }];
}

export const energyKey = (n: number) => `energy:${n}`;
export const yearKey = (n: number) => `pyear:${n}`;
export const commonYearKey = (n: number) => `pcyear:${n}`;

// The current and the next year by the day the reading is opened or printed. The couple's own year
// arcanum folds the two partners' years the way the pair matrix folds its points.
export interface PairYear { year: number; a: number; b: number; common: number }
export function pairYears(dates: { a: string; b: string }, now = new Date()): PairYear[] {
  const y = now.getFullYear();
  return [y, y + 1].map((year) => {
    const a = yearOf(dates.a, year).n, b = yearOf(dates.b, year).n;
    return { year, a, b, common: fold(a + b) };
  });
}
export type YearWho = "a" | "b" | "both" | "common";
export interface YearRow { who: YearWho; n: number; key: string; mode: "one" | "both"; readIn?: { year: number; who: YearWho } }
// A year arcanum read once in the section is not read again for the next year: the row points back to it.
export function yearRows(dates: { a: string; b: string }, now?: Date): Array<{ year: number; rows: YearRow[] }> {
  const read = new Map<string, { year: number; who: YearWho }>();
  return pairYears(dates, now).map((y) => {
    const people: Array<[YearWho, number]> = y.a === y.b ? [["both", y.a]] : [["a", y.a], ["b", y.b]];
    const rows = [...people, ["common", y.common] as [YearWho, number]].map(([who, n]): YearRow => {
      const key = who === "common" ? commonYearKey(n) : yearKey(n);
      const mode = who === "both" ? "both" : "one";
      const seen = read.get(`${key}:${mode}`);
      if (!seen) read.set(`${key}:${mode}`, { year: y.year, who });
      return { who, n, key, mode, ...(seen ? { readIn: seen } : {}) };
    });
    return { year: y.year, rows };
  });
}

export type PartLabel = "essence" | "strength" | "partner" | "risk" | "action" | "both";
// Essence, risk and action speak of one partner; when both share the number only the text for both fits.
export function partLines(part: OwnPart, kind: "one" | "both" | "short"): Array<[PartLabel, string]> {
  if (kind === "both" && part.both) return [["both", part.both]];
  if (kind === "short") return [["essence", part.essence]];
  const middle: Array<[PartLabel, string]> = part.strength ? [["strength", part.strength]] : part.partner ? [["partner", part.partner]] : [];
  return [["essence", part.essence], ...middle, ["risk", part.risk], ["action", part.action]];
}

export const yearKeys = (dates: { a: string; b: string }, now?: Date) =>
  [...new Set(pairYears(dates, now).flatMap((x) => [yearKey(x.a), yearKey(x.b), commonYearKey(x.common)]))];
export const arrivalKey = (tail: string) => `ptail:${tail}`;

// What each partner brings to a card of the couple: the same point of their own matrix, read by the
// personal corpus position that tells the most about it.
export const BRINGS: Partial<Record<RoleId, string>> = {
  image: "day", create: "month", atmosphere: "center", seen: "character", fills: "father_line", material: "year",
  moneyIn: "comfort_east", moneyPath: "resources", moneyLeak: "money", success: "relations", connects: "love_middle",
  language: "comfort_south", spoils: "mother_line", values: "harmony",
};
const bringsKey = (role: RoleId, n: number) => `ppos:${BRINGS[role]}:${n}`;
export interface Bring { who: "a" | "b" | "both"; n: number; key: string }
export function brings(role: RoleId, point: PointKey, a: Points, b: Points): Bring[] {
  if (!BRINGS[role]) return [];
  const na = a[point], nb = b[point];
  return na === nb ? [{ who: "both", n: na, key: bringsKey(role, na) }]
    : [{ who: "a", n: na, key: bringsKey(role, na) }, { who: "b", n: nb, key: bringsKey(role, nb) }];
}

export function extraKeys(a: Points, b: Points, p: Points): string[] {
  return [...new Set([
    ...arrivals(a, b).map((x) => arrivalKey(x.tail)), ...pairEnergies(p).map((x) => energyKey(x.n)),
    ...POINTS.flatMap(([point, role]) => brings(role, point, a, b).map((x) => x.key)),
  ])];
}

// the cards a chapter of the contents carries
export function extraCards(id: ExtraId, a: Points, b: Points, p: Points, dates: { a: string; b: string }): number[] {
  if (id === "year") return [...new Set(pairYears(dates).flatMap((x) => [x.a, x.b]))].slice(0, 3);
  if (id === "arrival") return [...new Set(arrivals(a, b).flatMap((x) => x.cards))].slice(0, 3);
  return pairEnergies(p).slice(0, 3).map((x) => x.n);
}
