// Дата рождения живёт в браузере: localStorage (помнится и гостю), никогда не в URL и не в аналитике;
// у вошедшего она ещё и в аккаунте (syncAccountChoice ниже).
// Токена здесь нет намеренно: сессия — httpOnly-кука, которую ставит BFF, из JS она не читается.
import type { Sex } from "./matrix";

export const BIRTH_KEY = "destiny.birth";
const CALCULATION_REQUEST_KEY = "destiny.calculation-request";
const TARIFF_CACHE_KEY = "destiny.tariff-cache";

// старые ключи: доступ открывался строкой в localStorage, теперь их надо забыть
const LEGACY_KEYS = ["destiny.token", "destiny.unlocked", "destiny.lead"];

export interface StoredBirth {
  birth: string;
  sex: Sex;
}

// Запрет на хранилище (приватный режим, «блокировать данные сайтов») раньше означал, что
// дату негде удержать: /pay не видел её и требовал ввести заново — купить было нельзя.
// Память модуля живёт столько же, сколько вкладка, и наружу так же не уходит.
let memory: StoredBirth | null = null;
// Одноразовая отметка отличается от самой сохранённой даты: по ней страница понимает, что
// человек только что нажал «Рассчитать», а не просто вернулся на главную со старой датой.
let calculationRequest: StoredBirth | null = null;

/** Дата поменялась в одной форме — об этом узнают все формы страницы. */
export const BIRTH_EVENT = "destiny:birth";

function announce(v: StoredBirth | null): void {
  try {
    // the same mark the header sets before the first paint: a known date moves the encyclopedia above the calculator on a phone
    document.documentElement.toggleAttribute("data-birth", !!v);
    window.dispatchEvent(new CustomEvent(BIRTH_EVENT, { detail: v }));
  } catch {
    /* quiet: сервер или старый браузер — синхронизировать нечего */
  }
}

export function saveBirth(v: StoredBirth): void {
  shareChoice({ me: v });
  memory = v;
  calculationRequest = v;
  try {
    localStorage.setItem(BIRTH_KEY, JSON.stringify(v));
    // Нужна и между страницами: форма в энциклопедии сохраняет дату, затем открывает главную.
    sessionStorage.setItem(CALCULATION_REQUEST_KEY, JSON.stringify(v));
  } catch {
    /* quiet: приватный режим: дата остаётся в памяти вкладки */
  }
  announce(v);
}

/** Привести сохранённую дату к тому, что открыто на экране. От `saveBirth` отличается тем, что
 * не заводит запрос расчёта: это не новое действие человека, а согласование с уже открытой
 * купленной записью. */
export function alignBirth(v: StoredBirth, share = true): void {
  if (share) shareChoice({ me: v });
  memory = v;
  try {
    localStorage.setItem(BIRTH_KEY, JSON.stringify(v));
  } catch {
    /* quiet: приватный режим: дата остаётся в памяти вкладки */
  }
  // Отметка `aligned` нужна, чтобы согласование не выглядело как нажатие «Рассчитать»: иначе
  // навигация уводила человека с текущей страницы на главную к открытому разбору.
  try {
    window.dispatchEvent(new CustomEvent(BIRTH_EVENT, { detail: { ...v, aligned: true } }));
  } catch {
    /* quiet: сервер или старый браузер */
  }
}

/** Забрать одноразовый запрос расчёта. Купленная дата по нему может сразу открыть серверный
 * полный разбор; обычное возвращение на главную автоматической навигации не вызывает. */
export function takeCalculationRequest(): StoredBirth | null {
  let stored: StoredBirth | null = null;
  try {
    const raw = sessionStorage.getItem(CALCULATION_REQUEST_KEY);
    sessionStorage.removeItem(CALCULATION_REQUEST_KEY);
    if (raw) {
      const value = JSON.parse(raw) as StoredBirth;
      if (typeof value?.birth === "string" && (value.sex === "m" || value.sex === "f")) {
        stored = value;
      }
    }
  } catch {
    /* quiet: приватный режим: остаётся память модуля */
  }
  const pending = stored ?? calculationRequest;
  calculationRequest = null;
  return pending;
}

export function loadBirth(): StoredBirth | null {
  try {
    let raw = localStorage.getItem(BIRTH_KEY);
    if (!raw) {
      // migrate a date saved by the tab-scoped version
      raw = sessionStorage.getItem(BIRTH_KEY);
      if (raw) {
        localStorage.setItem(BIRTH_KEY, raw);
        sessionStorage.removeItem(BIRTH_KEY);
      }
    }
    if (!raw) return memory;
    const v = JSON.parse(raw) as StoredBirth;
    if (typeof v?.birth !== "string" || (v.sex !== "m" && v.sex !== "f")) return null;
    return v;
  } catch {
    return memory;
  }
}

// `share` only for the visitor's own «Забыть дату»: a sign-out or another person signing in clears the browser,
// not the account
export function clearBirth(share = false): void {
  if (share) shareChoice({ me: null });
  memory = null;
  calculationRequest = null;
  try {
    localStorage.removeItem(BIRTH_KEY);
    sessionStorage.removeItem(BIRTH_KEY);
    sessionStorage.removeItem(CALCULATION_REQUEST_KEY);
  } catch {
    /* quiet: ignore */
  }
  announce(null);
}

/** Подсказка «права были» — только чтобы не мигать замками до ответа `/auth/me`.
 * Доступ она не открывает: разделы печатает сервер, проверив куку. */
export function cachePaid(paid: boolean): void {
  try {
    if (paid) localStorage.setItem(TARIFF_CACHE_KEY, "1");
    else localStorage.removeItem(TARIFF_CACHE_KEY);
  } catch {
    /* quiet: ignore */
  }
}

// A hint for the header before the session answers: the place for the bell and «Выйти» is held
// from the first paint, so the header does not rebuild on load. html[data-signed] is set by an
// inline script in the header.
export const SIGNED_KEY = "arcana.signed";

export function rememberSigned(signed: boolean): void {
  try {
    if (signed) localStorage.setItem(SIGNED_KEY, "1");
    else localStorage.removeItem(SIGNED_KEY);
  } catch {
    /* quiet: ignore */
  }
  if (signed) document.documentElement.setAttribute("data-signed", "");
  else document.documentElement.removeAttribute("data-signed");
}

export function cachedPaid(): boolean {
  try {
    return localStorage.getItem(TARIFF_CACHE_KEY) !== null;
  } catch {
    return false;
  }
}

export function forgetSession(): void {
  try {
    localStorage.removeItem(TARIFF_CACHE_KEY);
    localStorage.removeItem(OWNER_KEY);
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch {
    /* quiet: ignore */
  }
}

// Who was signed in when the browser kept its data. A letter's link swaps the session on the server
// and loads the page anew, so the tab has no memory of the previous person to compare with.
const OWNER_KEY = "destiny.owner";

function fingerprint(email: string): string {
  let hash = 0x811c9dc5;
  for (const char of email.trim().toLowerCase()) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash.toString(16);
}

/** Records the signed-in person; true when the browser's data belonged to someone else. */
export function claimOwner(email: string | null): boolean {
  if (!email) return false;
  try {
    const before = localStorage.getItem(OWNER_KEY);
    localStorage.setItem(OWNER_KEY, fingerprint(email));
    return before !== null && before !== fingerprint(email);
  } catch {
    return false;
  }
}


// Пара для расчёта совместимости живёт так же, как дата: в sessionStorage, не в URL.
const PAIR_KEY = "destiny.pair";

export interface StoredPartner {
  birth: string;
  name?: string;
}

export interface StoredPair {
  a: StoredPartner;
  b: StoredPartner;
}

let pairMemory: StoredPair | null = null;

export const PAIR_EVENT = "destiny:pair";

function validPair(value: unknown): value is StoredPair {
  const pair = value as StoredPair | null;
  const ok = (p: StoredPartner | undefined) => typeof p?.birth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.birth);
  return Boolean(pair) && ok(pair!.a) && ok(pair!.b);
}

export function savePair(v: StoredPair, share = true): void {
  if (share) shareChoice({ pair: v });
  pairMemory = v;
  try {
    sessionStorage.setItem(PAIR_KEY, JSON.stringify(v));
  } catch {
    /* quiet: приватный режим: пара остаётся в памяти вкладки */
  }
  try {
    window.dispatchEvent(new CustomEvent(PAIR_EVENT, { detail: v }));
  } catch {
    /* quiet: сервер */
  }
}

export function loadPair(): StoredPair | null {
  try {
    const raw = sessionStorage.getItem(PAIR_KEY);
    if (raw) {
      const value = JSON.parse(raw) as unknown;
      if (validPair(value)) return value;
    }
  } catch {
    /* quiet: приватный режим */
  }
  return pairMemory;
}

// The registration letter opens in a new tab, which has no sessionStorage of the tab that asked to save.
const HELD_PAIR_KEY = "destiny.pair.held";
const HELD_PAIR_TTL = 24 * 3600 * 1000;

export function holdPair(): void {
  const pair = loadPair();
  if (!pair) return;
  try {
    localStorage.setItem(HELD_PAIR_KEY, JSON.stringify({ pair, at: Date.now() }));
  } catch {
    /* quiet: приватный режим */
  }
}

export function restoreHeldPair(): void {
  try {
    const raw = localStorage.getItem(HELD_PAIR_KEY);
    localStorage.removeItem(HELD_PAIR_KEY);
    const held = raw ? JSON.parse(raw) as { pair?: unknown; at?: number } : null;
    if (held && Date.now() - (held.at ?? 0) < HELD_PAIR_TTL && validPair(held.pair)) savePair(held.pair);
  } catch {
    /* quiet: приватный режим */
  }
}

// «Моя дата» and the chosen couple of a signed-in visitor live in the account (/api/people), so the site and the
// app show the same choice; a guest keeps them in the browser. Only a choice made by hand is sent there.
interface AccountChoice { me?: StoredBirth | null; pair?: StoredPair | null }

export function wasSigned(): boolean {
  try { return localStorage.getItem(SIGNED_KEY) === "1"; } catch { return false; }
}

function toAccount(choice: AccountChoice): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if ("me" in choice) body.me = choice.me ? { birth: choice.me.birth, sex: choice.me.sex } : null;
  if ("pair" in choice) body.pair = choice.pair
    ? { a: choice.pair.a.birth, b: choice.pair.b.birth, a_name: choice.pair.a.name ?? "", b_name: choice.pair.b.name ?? "" } : null;
  return body;
}

function shareChoice(choice: AccountChoice): void {
  if (!wasSigned()) return;
  try {
    void fetch("/api/people", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(toAccount(choice)) })
      .catch(() => { /*quiet:  quiet: netwatch reports the request; the choice stays on this device */ });
  } catch {
    /* quiet: сервер */
  }
}

function fromAccount(value: unknown): AccountChoice {
  const v = value as { me?: { birth?: unknown; sex?: unknown } | null; pair?: { a?: unknown; b?: unknown; a_name?: unknown; b_name?: unknown } | null };
  const date = (x: unknown) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null;
  const me = v?.me && date(v.me.birth) && (v.me.sex === "m" || v.me.sex === "f") ? { birth: date(v.me.birth)!, sex: v.me.sex as Sex } : null;
  const a = date(v?.pair?.a), b = date(v?.pair?.b);
  const name = (x: unknown) => typeof x === "string" && x ? { name: x } : {};
  const pair = a && b ? { a: { birth: a, ...name(v!.pair!.a_name) }, b: { birth: b, ...name(v!.pair!.b_name) } } : null;
  return { me, pair };
}

/** Called when the session answers with a user. Opening the site writes nothing to the account: it takes the
 * account's choice (what was chosen by hand, otherwise the first saved matrix and couple) and keeps its own only when
 * the account has none. */
export async function syncAccountChoice(): Promise<void> {
  let account: AccountChoice;
  try {
    const r = await fetch("/api/people");
    if (!r.ok) return;
    account = fromAccount(await r.json());
  } catch {
    return;
  }
  const me = loadBirth(), pair = loadPair();
  if (account.me && (!me || me.birth !== account.me.birth || me.sex !== account.me.sex)) alignBirth(account.me, false);
  const samePair = (x: StoredPair | null | undefined, y: StoredPair | null | undefined) =>
    JSON.stringify(toAccount({ pair: x ?? null }).pair) === JSON.stringify(toAccount({ pair: y ?? null }).pair);
  if (account.pair && !samePair(account.pair, pair)) savePair(account.pair, false);
}
