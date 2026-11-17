import type { Lang } from "../i18n/lang";
import { dmy, isRealDate, noon, parseBirth } from "./model";

export interface Person {
  id: string;
  name: string;
  birth: string;
  // the other person of a pair saved in the account: hidden from «Сегодня», never deleted from here
  saved?: boolean;
  // a saved pair: its reading, and whether it is open (bought, granted or by a subscription)
  readingId?: number;
  reading?: string;
  paid?: boolean;
  // «Посмотреть на примере»: made-up people, never stored
  demo?: boolean;
}

// «Сегодня» holds at most this many close people: saved pairs and dates added by hand together (Decision 36)
export const MAX_CLOSE = 5;

const DEMO = [{ id: "demo-anya", birth: "1996-02-05" }, { id: "demo-mama", birth: "1963-11-23" }, { id: "demo-misha", birth: "2015-07-23" }];
export const demoPeople = (names: string[]): Person[] => DEMO.map((p, i) => ({ ...p, name: names[i], demo: true }));
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function cleanPeople(list: unknown): Person[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: Person[] = [];
  for (const raw of list) {
    const p = raw as Partial<Person> | null;
    if (!p || typeof p.id !== "string" || !ID.test(p.id) || typeof p.birth !== "string" || !DATE.test(p.birth) || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ id: p.id, name: typeof p.name === "string" ? p.name.trim().slice(0, 40) : "", birth: p.birth });
  }
  return out;
}

export interface PairRow { id: number; product: string; today_hidden?: boolean; access?: string; title?: string | null; renamed?: boolean; inputs: Record<string, unknown> }

const side = (row: PairRow, key: "a" | "b") => {
  const v = row.inputs[key];
  return (v && typeof v === "object" ? v : {}) as { birth?: unknown; name?: unknown };
};

// «Сегодня» shows a saved pair only when one of its dates is the date entered there
export const pairOnToday = (row: PairRow, me: string | null | undefined) =>
  row.product === "pair" && !!me && (side(row, "a").birth === me || side(row, "b").birth === me);

export function pairPeople(rows: PairRow[], me: string): Person[] {
  const out: Person[] = [];
  for (const row of rows) {
    if (row.product !== "pair" || row.today_hidden) continue;
    const a = side(row, "a"), b = side(row, "b");
    const other = a.birth === me ? b : b.birth === me ? a : null;
    const birth = other?.birth;
    if (typeof birth !== "string" || !DATE.test(birth) || out.some((p) => p.birth === birth)) continue;
    // a pair renamed in the account is called by that name everywhere
    const given = row.renamed && typeof row.title === "string" ? row.title : other?.name;
    const name = typeof given === "string" ? given.trim().slice(0, 40) : "";
    out.push({
      id: `r${row.id}`, name: name || dmy(birth), birth, saved: true,
      readingId: row.id, reading: `/readings/${row.id}`, paid: row.access !== "locked",
    });
  }
  return out;
}

// saved pairs first; a date added by hand that repeats a saved person is shown once
export function joinPeople(saved: Person[], hand: Person[]): Person[] {
  const births = new Set(saved.map((p) => p.birth));
  return [...saved, ...hand.filter((p) => !births.has(p.birth))];
}

// a guest's dates join the account on sign-in, up to the limit; a guest's «Близкий N» whose number the account
// already has takes the next free number
export function mergePeople(account: Person[], device: Person[]): Person[] {
  const ids = new Set(account.map((p) => p.id)), same = new Set(account.map((p) => `${p.name}|${p.birth}`));
  const guests = device.filter((p) => ID.test(p.id) && !ids.has(p.id) && !same.has(`${p.name}|${p.birth}`));
  const out = [...account];
  const numberOf = (p: Person) => UNNAMED.exec(p.name)?.[1];
  for (const guest of guests.slice(0, Math.max(0, MAX_CLOSE - handAdded(account).length))) {
    const n = numberOf(guest);
    if (n === undefined || !out.some((p) => numberOf(p) === n)) { out.push(guest); continue; }
    let next = 1;
    while (out.some((p) => numberOf(p) === String(next))) next++;
    out.push({ ...guest, name: guest.name.slice(0, -n.length) + next });
  }
  return out.slice(0, 50);
}

export const handAdded = (list: Person[]) => list.filter((p) => !p.saved);
// the limit counts everyone shown: saved pairs and dates added by hand
export const canAddHand = (list: Person[]) => list.filter((p) => !p.demo).length < MAX_CLOSE;

// a couple is open with a subscription or when this very pair is bought
export const coupleOpen = (subscribed: boolean, person: Pick<Person, "paid">) => subscribed || !!person.paid;

// The two of the couple dial, in the order they were picked: with two people it is them, from three on the last two
// picked. A pair that lost someone is filled from the row's start, so «Я» comes back first.
export function pairIds(all: string[], picked: string[]): string[] {
  if (all.length < 2) return [];
  const ids = picked.filter((id, i, list) => list.indexOf(id) === i && all.includes(id)).slice(-2);
  for (let i = 0; ids.length < 2 && i < all.length; i++) if (!ids.includes(all[i])) ids.unshift(all[i]);
  return ids;
}

// a tap puts the person into the pair instead of the one picked earlier
export function pickInto(all: string[], picked: string[], id: string): string[] {
  if (all.length < 3) return picked;
  const ids = pairIds(all, picked);
  return ids.includes(id) ? [...ids.filter((x) => x !== id), id] : [ids[1], id];
}

export const initialOf = (name: string) => (Array.from(name.trim())[0] ?? "?").toUpperCase();

const unnamedWord = (lang: Lang) => (lang === "ru" ? "Близкий " : "Someone close ");
const UNNAMED = /^(?:Близкий|Someone close) (\d{1,3})$/;

// a person added without a name keeps «Близкий N» in the language it was added in; the screen shows its own language
export const shownName = (name: string, lang: Lang) => {
  const m = UNNAMED.exec(name);
  return m ? unnamedWord(lang) + m[1] : name;
};
export const shownPeople = (list: Person[], lang: Lang) => list.map((p) => (UNNAMED.test(p.name) ? { ...p, name: shownName(p.name, lang) } : p));

export function unnamedName(list: Person[], lang: Lang): string {
  const word = unnamedWord(lang);
  let num = handAdded(list).length + 1;
  while (list.some((p) => shownName(p.name, lang) === word + num)) num++;
  return word + num;
}

export type PeopleChange =
  | { kind: "add"; id: string; name: string; birth: string }
  | { kind: "edit"; id: string; name: string; birth: string }
  | { kind: "remove"; id: string }
  // a saved pair hidden from «Сегодня» takes its person away: a date added by hand for them must not take its place
  | { kind: "forget"; birth: string };

// applied to the newest list from the account, so a date added on another device is kept
export function applyChange(list: Person[], change: PeopleChange, lang: Lang): Person[] {
  const hand = handAdded(list);
  if (change.kind === "remove") return hand.filter((p) => p.id !== change.id);
  if (change.kind === "forget") return hand.filter((p) => p.birth !== change.birth);
  const name = change.name.trim().slice(0, 40);
  if (change.kind === "edit") return hand.map((p) => (p.id === change.id ? { id: p.id, name: name || p.name, birth: change.birth } : p));
  if (hand.some((p) => p.id === change.id)) return hand;
  return [...hand, { id: change.id, name: name || unnamedName(list, lang), birth: change.birth }];
}

export const newPersonId = () => `p${Date.now().toString(36)}`;

export function nextBirthday(birth: string, today: Date) {
  const b = parseBirth(birth);
  if (!b) return null;
  const at = (year: number) => noon(year, b.m - 1, b.m === 2 && b.d === 29 && !isRealDate(year, 2, 29) ? 28 : b.d);
  const start = noon(today.getFullYear(), today.getMonth(), today.getDate());
  let date = at(start.getFullYear());
  if (date < start) date = at(start.getFullYear() + 1);
  return { date, days: Math.round((date.getTime() - start.getTime()) / 864e5), age: date.getFullYear() - b.y };
}
export const BIRTHDAY_SOON = 14;

// people of the row who share today's number, by number; neighbours in a group are joined by an arc
export function sameDayGroups(numbers: number[]): number[][] {
  const by = new Map<number, number[]>();
  numbers.forEach((n, i) => { if (n) by.set(n, [...(by.get(n) ?? []), i]); });
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, group]) => group).filter((group) => group.length > 1);
}
export const groupArcs = (groups: number[][]) => groups.flatMap((g) => g.slice(1).map((i, k) => [g[k], i] as [number, number]));

// two people whose days coincide all seven days of the week shown
export function steadyPairs(weeks: number[][]): [number, number][] {
  const out: [number, number][] = [];
  weeks.forEach((a, ia) => weeks.forEach((b, ib) => { if (ib > ia && a.every((n, i) => n === b[i])) out.push([ia, ib]); }));
  return out;
}
