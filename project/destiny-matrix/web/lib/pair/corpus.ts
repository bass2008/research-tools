// Корпус текстов пары читается только на сервере: толкования — товар, в клиентский чанк они
// не попадают (сторож — scripts/check-build.cjs). Браузер получает тексты по числам через BFF,
// и только открытые ему.
import fs from "node:fs";
import path from "node:path";
import { forLocale as localizedContent } from "../content";
import type { Lang as Locale } from "../i18n/lang";
import { businessMatrix, businessPoints, businessUnitKeys } from "./business";
import { pairChakraKeys } from "./chakraReading";
import { BRINGS, extraKeys, yearKeys } from "./extras";
import type { PairResult, Points } from "./engine";
import { FREE, MAIN, SPHERES, singleCard, sphereOf, unitKeys, visible, type OwnPart, type PairUnit, type RoleBlock, type WorkParts } from "./spheres";

const cache = new Map<Locale, Map<string, PairUnit>>();
const tailCache = new Map<Locale, Map<string, PairUnit>>();

export const PAIR_TAIL_HUB = "/encyclopedia/compatibility/tails";

// Хвост пары со статьёй читается из корпуса статей: короткая версия и подписи написаны по
// полной статье, чтобы разбор и энциклопедия не расходились. Без статьи остаётся юнит.
function tails(locale: Locale): Map<string, PairUnit> {
  const hit = tailCache.get(locale);
  if (hit) return hit;
  const file = path.join(process.cwd(), "content", locale, "compatibility-karmic-tails.json");
  type Raw = { key: string; report?: PairUnit["report"]; unit?: { title: string; captions: Record<string, string>; meaning: string } };
  const items: Raw[] = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { items: Raw[] }).items : [];
  const map = new Map<string, PairUnit>();
  for (const item of items) {
    if (!item.report?.length || !item.unit) continue;
    map.set(`tasks:${item.key}`, {
      unit: `tasks:${item.key}`, title: item.unit.title, captions: item.unit.captions, meaning: item.unit.meaning,
      text: null, report: item.report, article: `${PAIR_TAIL_HUB}/${item.key}`,
    });
  }
  tailCache.set(locale, map);
  return map;
}
// Corpora keyed by a number or a tail.
type Flat = "pair-years" | "pair-common-years" | "pair-own-tails" | "pair-energies";
const flatCache = new Map<string, Map<string, OwnPart>>();
function flat(locale: Locale, name: Flat): Map<string, OwnPart> {
  const id = `${locale}:${name}`;
  const hit = flatCache.get(id);
  if (hit) return hit;
  const file = path.join(process.cwd(), "content", locale, `${name}.json`);
  const items: Record<string, OwnPart> = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { items: Record<string, OwnPart> }).items : {};
  const map = new Map(Object.entries(items));
  flatCache.set(id, map);
  return map;
}
const OWN: Record<string, [Flat, string]> = {
  pyear: ["pair-years", "/encyclopedia/year/"], pcyear: ["pair-common-years", "/encyclopedia/year/"],
  ptail: ["pair-own-tails", "/encyclopedia/karmic-tail/"],
};
function own(locale: Locale, key: string): PairUnit | null {
  const [kind, id] = key.split(":");
  const [name, base] = OWN[kind];
  const part = flat(locale, name).get(id);
  return part ? { unit: key, part, article: `${base}${id}` } : null;
}

// What each partner brings: the personal corpus text of the same point of their own matrix.
const BRING_POSITIONS = new Set(Object.values(BRINGS));
function position(locale: Locale, key: string): PairUnit | null {
  const [, pos, raw] = key.split(":");
  const n = Number(raw);
  const content = localizedContent(locale);
  if (!BRING_POSITIONS.has(pos) || !content.hasArcanumInPosition(n, pos)) return null;
  return { unit: key, text: content.arcanumInPosition(n, pos) };
}

// The work compatibility units go on in scenes, keyed «family:energy».
const workCache = new Map<Locale, Record<string, WorkParts>>();
function work(locale: Locale): Record<string, WorkParts> {
  const hit = workCache.get(locale);
  if (hit) return hit;
  const file = path.join(process.cwd(), "content", locale, "pair-business.json");
  const items = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { items: Record<string, WorkParts> }).items : {};
  workCache.set(locale, items);
  return items;
}

// The opening of «N in compatibility», without the search phrase it starts with and the sentences
// about the article or how often N occurs.
const ABOUT = /^(Ниже|Below)\s|чаще всего|частая энергия|самых частых|у каждой (второй|третьей|четвёртой|пятой)|most often|frequent|most common|every (second|third|fourth|fifth)/i;
const SEARCH = /^\d+ (в совместимости (по )?матриц[аеы] судьбы|in destiny matrix compatibility)( is)? (— )?/i;
const opening = (short: string) => {
  const text = short.split(/(?<=[.!?…])\s+/).filter((s) => !ABOUT.test(s)).join(" ").replace(SEARCH, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const energyCache = new Map<Locale, Map<string, PairUnit>>();
function energies(locale: Locale): Map<string, PairUnit> {
  const hit = energyCache.get(locale);
  if (hit) return hit;
  const file = path.join(process.cwd(), "content", locale, "compatibility-arcana.json");
  type Raw = { n: number; short: string };
  const items: Raw[] = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { items: Raw[] }).items : [];
  const map = new Map<string, PairUnit>();
  for (const item of items) {
    const part = flat(locale, "pair-energies").get(String(item.n));
    map.set(`energy:${item.n}`, { unit: `energy:${item.n}`, ...(part ? { part } : { meaning: opening(item.short) }), article: `/encyclopedia/compatibility/${item.n}` });
  }
  energyCache.set(locale, map);
  return map;
}

const chakraCache = new Map<string, PairUnit>();

function load(locale: Locale): Map<string, PairUnit> {
  const hit = cache.get(locale);
  if (hit) return hit;
  // Перевода может не быть: тогда все разделы показываются заглушкой, а не падают.
  const file = path.join(process.cwd(), "content", locale, "pair-units.json");
  const items: PairUnit[] = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { items: PairUnit[] }).items : [];
  const map = new Map(items.map((u) => [u.unit, u]));
  cache.set(locale, map);
  return map;
}

type BlockText = Omit<RoleBlock, "role" | "n">;
const roleCache = new Map<Locale, Record<string, BlockText>>();

function roleBlocks(locale: Locale): Record<string, BlockText> {
  const hit = roleCache.get(locale);
  if (hit) return hit;
  const file = path.join(process.cwd(), "content", locale, "pair-roles.json");
  const items = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { items: Record<string, BlockText> }).items : {};
  roleCache.set(locale, items);
  return items;
}

// The sphere key lists its cards' numbers in the sphere's card order: «money:3-3-9» → L 3, R2 3, R 9.
// A one-card sphere reads its card in one merged text instead of the sphere unit followed by the card's block.
type Single = { title: string; caption: string; meaning: string; text: string[] } & WorkParts;
const singleCache = new Map<Locale, Record<string, Single>>();
function single(locale: Locale, key: string, found: PairUnit | null): PairUnit | null {
  let items = singleCache.get(locale);
  if (!items) {
    const file = path.join(process.cwd(), "content", locale, "pair-single.json");
    items = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { items: Record<string, Single> }).items : {};
    singleCache.set(locale, items);
  }
  const item = items[key];
  const card = singleCard(key);
  if (!item || !card) return null;
  const { title, caption, meaning, text, strength, risk, action } = item;
  return { ...(found ?? {}), unit: key, title, captions: { [card[0]]: caption }, meaning, text, parts: { strength, risk, action } };
}

// The karmic tail keeps its own long reading and gets no blocks.
function withBlocks(locale: Locale, key: string, found: PairUnit | null): PairUnit | null {
  if (!found) return found;
  const [id, nums] = key.split(":");
  const sphere = SPHERES.find((s) => s.id === id);
  if (!sphere || sphere.kind !== "cards" || id === "tasks" || !nums) return found;
  const values = nums.split(/[+-]/).map(Number);
  const corpus = roleBlocks(locale);
  const blocks = sphere.cards!.flatMap(([point, role], i): RoleBlock[] => {
    const text = corpus[`${id}.${role}:${values[i]}`];
    return text ? [{ ...text, role, point, n: values[i] }] : [];
  });
  return blocks.length ? { ...found, blocks } : found;
}

export function unit(locale: Locale, key: string): PairUnit | null {
  if (key.startsWith("chakra:")) {
    const found = /^chakra:(muladhara|svadhisthana|manipura|anahata|vishuddha|ajna|sahasrara|energy_field):(\d{1,2}-\d{1,2}-\d{1,2})$/.exec(key);
    if (!found) return null;
    const cacheKey = `${locale}:${key}`;
    const hit = chakraCache.get(cacheKey);
    if (hit) return hit;
    const file = path.join(process.cwd(), "content", "pair-chakras", locale, found[1], `${found[2]}.json`);
    if (!fs.existsSync(file)) return null;
    const body = JSON.parse(fs.readFileSync(file, "utf8")) as PairUnit;
    chakraCache.set(cacheKey, body);
    return body;
  }
  if (/^(ptail:\d{1,2}-\d{1,2}-\d{1,2}|pc?year:\d{1,2})$/.test(key)) return own(locale, key);
  if (/^ppos:[a-z_]+:\d{1,2}$/.test(key)) return position(locale, key);
  if (key.startsWith("energy:")) return energies(locale).get(key) ?? null;
  if (key.startsWith("tasks:")) {
    const article = tails(locale).get(key);
    if (article) return article;
  }
  const found = load(locale).get(key) ?? null;
  if (found && key.startsWith("business:")) {
    const parts = work(locale)[key.slice("business:".length)];
    return parts ? { ...found, work: parts } : found;
  }
  return single(locale, key, found) ?? withBlocks(locale, key, found);
}

/** Все юниты разбора пары: для открытого разбора — всех сфер. */
export function readingUnits(locale: Locale, a: Points, b: Points, p: Points): Record<string, PairUnit | null> {
  const out: Record<string, PairUnit | null> = {};
  for (const sphere of visible(a, b)) {
    for (const key of unitKeys(sphere, a, b, p)) out[key] = unit(locale, key);
  }
  for (const key of extraKeys(a, b, p)) out[key] = unit(locale, key);
  return out;
}

/** Бесплатная часть: тексты открытых сфер целиком, у главных карт платных сфер — только подпись.
 *  Нужны только числа пары: по ним дату не восстановить. */
export function previewUnits(locale: Locale, p: Points): Record<string, PairUnit | null> {
  const out: Record<string, PairUnit | null> = {};
  for (const id of FREE) out[sphereOf(id).key!(p)] = unit(locale, sphereOf(id).key!(p));
  for (const main of MAIN) {
    const key = sphereOf(main.sphere).key!(p);
    if (key in out) continue;
    const full = unit(locale, key);
    const caption = full?.captions?.[main.key];
    out[key] = caption ? { unit: key, captions: { [main.key]: caption }, ...(full?.article ? { article: full.article } : {}) } : null;
  }
  return out;
}

/** Юниты разбора пары вместе с деловым разделом: открытый разбор — все, иначе бесплатная часть. */
export function pairUnits(locale: Locale, result: PairResult, dates: { a: string; b: string }, unlocked: boolean):
  Record<string, PairUnit | null> {
  const { a, b, p } = result;
  const out = unlocked ? readingUnits(locale, a, b, p) : previewUnits(locale, p);
  const business = businessPoints(businessMatrix(dates.a, dates.b, locale));
  for (const key of businessUnitKeys(business, !unlocked)) out[key] = unit(locale, key);
  if (unlocked) for (const key of pairChakraKeys(locale, dates)) out[key] = unit(locale, key);
  if (unlocked) for (const key of yearKeys(dates)) out[key] = unit(locale, key);
  return out;
}

/** Числа, которые бесплатная часть берёт из пары, — и только они. */
export const PREVIEW_POINTS = ["A", "B", "E", "M", "N", "D", "spiritual"] as const;
