// Дата рождения живёт только в браузере: localStorage (помнится и гостю), никогда не в URL и не в аналитике.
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
    /* сервер или старый браузер — синхронизировать нечего */
  }
}

export function saveBirth(v: StoredBirth): void {
  memory = v;
  calculationRequest = v;
  try {
    localStorage.setItem(BIRTH_KEY, JSON.stringify(v));
    // Нужна и между страницами: форма в энциклопедии сохраняет дату, затем открывает главную.
    sessionStorage.setItem(CALCULATION_REQUEST_KEY, JSON.stringify(v));
  } catch {
    /* приватный режим: дата остаётся в памяти вкладки */
  }
  announce(v);
}

/** Привести сохранённую дату к тому, что открыто на экране. От `saveBirth` отличается тем, что
 * не заводит запрос расчёта: это не новое действие человека, а согласование с уже открытой
 * купленной записью. */
export function alignBirth(v: StoredBirth): void {
  memory = v;
  try {
    localStorage.setItem(BIRTH_KEY, JSON.stringify(v));
  } catch {
    /* приватный режим: дата остаётся в памяти вкладки */
  }
  // Отметка `aligned` нужна, чтобы согласование не выглядело как нажатие «Рассчитать»: иначе
  // навигация уводила человека с текущей страницы на главную к открытому разбору.
  try {
    window.dispatchEvent(new CustomEvent(BIRTH_EVENT, { detail: { ...v, aligned: true } }));
  } catch {
    /* сервер или старый браузер */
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
    /* приватный режим: остаётся память модуля */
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

export function clearBirth(): void {
  memory = null;
  calculationRequest = null;
  try {
    localStorage.removeItem(BIRTH_KEY);
    sessionStorage.removeItem(BIRTH_KEY);
    sessionStorage.removeItem(CALCULATION_REQUEST_KEY);
  } catch {
    /* ignore */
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
    /* ignore */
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
    /* ignore */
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
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch {
    /* ignore */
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

export function savePair(v: StoredPair): void {
  pairMemory = v;
  try {
    sessionStorage.setItem(PAIR_KEY, JSON.stringify(v));
  } catch {
    /* приватный режим: пара остаётся в памяти вкладки */
  }
  try {
    window.dispatchEvent(new CustomEvent(PAIR_EVENT, { detail: v }));
  } catch {
    /* сервер */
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
    /* приватный режим */
  }
  return pairMemory;
}
