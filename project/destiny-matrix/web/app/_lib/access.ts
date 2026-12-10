import type { IndividualReading } from "@/lib/individualReading";
import { D } from "@/lib/i18n";
import type { ReadingItem } from "@/lib/api";
import { SITE_LANG, type Lang } from "@/lib/i18n/lang";
import { requestLocale } from "@/lib/i18n/request";
// Доступ к платным разделам определяется здесь — на сервере, по httpOnly-куке. В браузер
// признак доступа не отдаётся и из JavaScript не читается: страница либо напечатана с
// разделами, либо без них.
//
// Каталог `_lib` приватный: App Router не делает из папок с подчёркиванием маршрутов.
import { upstreamFailure, upstreamRefused } from "../api/_lib/failures";
import { sessionToken, upstreamUrl } from "../api/_lib/upstream";

/** The API did not answer (no connection, 5xx, not JSON): this is no «no access», and the caller must not say it is. */
export class UpstreamDown extends Error {
  constructor(public path: string, public status: number) { super(`API did not answer ${path}: ${status || "no connection"}`); }
}
const down = (res: { status: number }) => res.status === 0 || res.status >= 500;

export interface SavedMatrix {
  id: number;
  birth: string;
  sex: "m" | "f";
  title: string | null;
  created_at?: string;
  /** запись уже открыта покупкой или подпиской: страница разбора выбирает такую первой */
  unlocked?: boolean;
}

export interface Access {
  /** кука есть и апстрим её принял */
  authenticated: boolean;
  email: string | null;
  /** виды доступа из действующих прав: single | matrix | all. Пусто — платных разделов нет */
  scopes: string[];
  /** есть хоть одно действующее право: разовое привязано к своей матрице.
   *
   *  Это признак покупки, а не доступа. Открыт ли разбор конкретной записи, решает сервер и
   *  присылает в списке матриц полем `access` — фронт читает его как `unlocked`. Выводить
   *  доступ из прав фронт не должен: на витрине без кассы прав не заводят вовсе
   *  (`api/app/access.py`), и страница «Мой разбор» отвечала «матрица не выбрана» тому, у кого
   *  в кабинете лежала открытая запись. */
  paid: boolean;
  /** витрина без оплаты: сервер открыл всё сам, покупкой это не является */
  allFree: boolean;
  /** право открывать любые даты */
  unlimited: boolean;
  /** продукты, открытые подпиской целиком */
  subscribed: string[];
  /** до какого числа действует срочное право; null — бессрочно или прав нет */
  until: string | null;
  used: number;
  /** апстрим не ответил: доступа нет, но человеку нужно объяснить, почему */
  offline: boolean;
}

const NO_ACCESS: Access = {
  authenticated: false,
  email: null,
  scopes: [],
  paid: false,
  allFree: false,
  unlimited: false,
  subscribed: [],
  until: null,
  used: 0,
  offline: false,
};

async function upstream(path: string, token: string, locale?: Lang): Promise<{ ok: boolean; status: number; body: unknown }> {
  const started = Date.now();
  try {
    const res = await fetch(upstreamUrl(path), {
      headers: { Accept: "application/json", "Accept-Language": locale ?? await requestLocale(), Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        upstreamRefused("access", "GET", path, res.status, "не JSON");
        return { ok: false, status: 502, body: null };
      }
    }
    if (res.status >= 500) upstreamRefused("access", "GET", path, res.status);
    return { ok: res.ok, status: res.status, body };
  } catch (error) {
    upstreamFailure("access", "GET", path, started, error);
    return { ok: false, status: 0, body: null };
  }
}

function scopeList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.length > 0);
}

export async function readAccess(): Promise<Access> {
  const token = await sessionToken();
  if (!token) return NO_ACCESS;

  const me = await upstream("/auth/me", token);
  if (!me.ok) {
    // 401 — кука мертва, всё остальное — апстрим молчит; и там и там платного не печатаем
    return { ...NO_ACCESS, offline: me.status !== 401 };
  }
  const raw = (me.body ?? {}) as Record<string, unknown>;
  const user = (raw.user ?? {}) as Record<string, unknown>;
  const rights = (raw.access ?? {}) as Record<string, unknown>;
  const scopes = scopeList(rights.scopes);
  const allFree = rights.all_free === true;
  return {
    authenticated: true,
    email: typeof user.email === "string" ? user.email : null,
    scopes,
    allFree,
    paid: scopes.length > 0,
    unlimited: raw.unlimited === true,
    subscribed: Object.entries((rights.products ?? {}) as Record<string, { unlimited?: unknown } | null>)
      .filter(([, p]) => p?.unlimited === true).map(([code]) => code),
    until: typeof raw.until === "string" ? raw.until : null,
    used: Number(raw.matrices_used ?? 0),
    offline: false,
  };
}

/**
 * Открыт ли платный разбор именно этой матрицы. Решает апстрим: разовое право привязано к
 * матрице, и повторять здесь его правила означало бы держать две копии одной логики.
 */
export async function readMatrixUnlocked(id: number): Promise<boolean> {
  return (await readMatrixCard(id)).unlocked;
}

/** Открыт ли разбор и чем: подпись для шапки (`access.plan_label`) решает апстрим по правам. */
export async function readMatrixCard(id: number): Promise<{ unlocked: boolean; plan: string | null }> {
  const token = await sessionToken();
  if (!token) return { unlocked: false, plan: null };
  const res = await upstream(`/matrices/${id}`, token);
  if (down(res)) throw new UpstreamDown("/matrices/:id", res.status);
  const body = (res.ok ? res.body : null) as { unlocked?: unknown; plan?: unknown } | null;
  return { unlocked: body?.unlocked === true, plan: typeof body?.plan === "string" ? body.plan : null };
}

export interface PrintPage {
  id: number;
  birth: string;
  sex: "m" | "f";
  title: string | null;
  unlocked: boolean;
  plan: string;
}

/**
 * Страница печати: её открывает браузерный сервис, у которого куки владельца нет и быть не
 * должно. Вместо неё — пропуск на одну матрицу, живущий минуту.
 */
export async function readPrintPage(id: number, token: string, L: Lang = SITE_LANG): Promise<PrintPage | null> {
  const res = await upstream(`/reports/page/${id}?t=${encodeURIComponent(token)}`, "", L);
  if (down(res)) throw new UpstreamDown("/reports/page/:id", res.status);
  if (!res.ok || !res.body || typeof res.body !== "object") return null;
  const row = res.body as Record<string, unknown>;
  const birth = String(row.birth ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  return {
    id: Number(row.id),
    birth,
    sex: row.sex === "f" ? "f" : "m",
    title: typeof row.title === "string" ? row.title : null,
    unlocked: row.unlocked === true,
    plan: typeof row.plan === "string" ? row.plan : D.sheet.planReading[L],
  };
}

/**
 * Сохранённые матрицы владельца куки. Список — единственный источник дат: чужой `id` в него не
 * попадает, поэтому проверка «моя ли это матрица» сводится к поиску по нему.
 */
export async function readSavedMatrices(): Promise<SavedMatrix[]> {
  const token = await sessionToken();
  if (!token) return [];
  const res = await upstream("/readings?product=personal", token);
  if (down(res)) throw new UpstreamDown("/readings", res.status);
  if (!res.ok) return [];
  const items = (res.body as { items?: unknown })?.items;
  if (!Array.isArray(items)) return [];
  const out: SavedMatrix[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = Number(row.id);
    const birth = String(row.birth ?? "");
    const sex = row.sex === "f" ? "f" : "m";
    if (!Number.isInteger(id) || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) continue;
    out.push({
      id,
      birth,
      sex,
      title: typeof row.title === "string" ? row.title : null,
      created_at: typeof row.created_at === "string" ? row.created_at : undefined,
      unlocked: row.access !== "locked",
    });
  }
  // самая свежая первой: этот порядок видит кабинет и списки выбора даты
  return out.sort((a, b) => b.id - a.id);
}

export function pickMatrix(saved: SavedMatrix[], wanted?: string | string[]): SavedMatrix | null {
  const raw = Array.isArray(wanted) ? wanted[0] : wanted;
  // адрес назвал запись — показываем только её. Нечисловое значение раньше проваливалось
  // в «самую свежую», и страница молча показывала не то, что стоит в адресе.
  if (raw !== undefined && raw !== "") {
    return /^\d+$/.test(raw) ? saved.find((m) => m.id === Number(raw)) ?? null : null;
  }
  // без параметра открываем оплаченную: человек заплатил за одну дату, а список отсортирован
  // по свежести, и «Мой разбор» показывал последнюю сохранённую
  return saved.find((m) => m.unlocked) ?? saved[0] ?? null;
}

/** Разбор любого продукта владельца — как его отдаёт апстрим: продукт, ввод и признак оплаты. */
export interface ReadingRow {
  id: number;
  product: string;
  inputs: Record<string, unknown>;
  title: string | null;
  renamed?: boolean;
  unlocked: boolean;
  plan?: string;
}

function readingRow(body: unknown): ReadingRow | null {
  if (!body || typeof body !== "object") return null;
  const row = body as Record<string, unknown>;
  if (typeof row.product !== "string" || !row.inputs || typeof row.inputs !== "object") return null;
  return {
    id: Number(row.id),
    product: row.product,
    inputs: row.inputs as Record<string, unknown>,
    title: typeof row.title === "string" ? row.title : null,
    renamed: row.renamed === true,
    unlocked: row.unlocked === true,
    plan: typeof row.plan === "string" ? row.plan : undefined,
  };
}

export async function readReading(id: number): Promise<ReadingRow | null> {
  const token = await sessionToken();
  if (!token) return null;
  const res = await upstream(`/readings/${id}`, token);
  if (down(res)) throw new UpstreamDown("/readings/:id", res.status);
  return res.ok ? readingRow(res.body) : null;
}

/** Read-only administrative preview; owner routes keep their normal access rules. */
export async function readAdminReading(id: number): Promise<(ReadingRow & { owner: { id: number; email: string } }) | null> {
  const token = await sessionToken();
  if (!token) return null;
  const res = await upstream(`/admin/readings/${id}`, token);
  if (down(res)) throw new UpstreamDown("/admin/readings/:id", res.status);
  const row = res.ok ? readingRow(res.body) : null;
  if (!row) return null;
  const { owner } = res.body as { owner: { id: number; email: string } };
  return { ...row, owner };
}

/** Страница печати разбора любого продукта: пропуск на один разбор, живущий минуту. */
export async function readPrintReading(id: number, token: string, L: Lang = SITE_LANG): Promise<ReadingRow | null> {
  const res = await upstream(`/reports/page/${id}?t=${encodeURIComponent(token)}`, "", L);
  if (down(res)) throw new UpstreamDown("/reports/page/:id", res.status);
  return res.ok ? readingRow(res.body) : null;
}

export async function readPrintIndividual(id: number, token: string, L: Lang = SITE_LANG): Promise<IndividualReading | null> {
  const res = await upstream(`/individual-readings/${id}/print?t=${encodeURIComponent(token)}`, "", L);
  if (down(res)) throw new UpstreamDown("/individual-readings/:id/print", res.status);
  return res.ok && res.body && typeof res.body === "object" ? res.body as IndividualReading : null;
}

/** Разбор по ссылке «поделиться»: без входа, ровно то, что видит владелец. */
export async function readShared(token: string, L: Lang = SITE_LANG): Promise<(ReadingRow & { shared: "reading" }) | (IndividualReading & { shared: "individual" }) | null> {
  if (!/^[\w.-]{20,1000}$/.test(token)) return null;
  const res = await upstream(`/shared/${encodeURIComponent(token)}`, "", L);
  // an outage is no «this link does not exist»: the page shows an error with a retry instead of a 404
  if (down(res)) throw new UpstreamDown("/shared/:token", res.status);
  if (!res.ok || !res.body || typeof res.body !== "object") return null;
  const body = res.body as Record<string, unknown>;
  if (body.shared === "individual") return { ...(body as unknown as IndividualReading), shared: "individual" };
  const row = readingRow(body);
  return row ? { ...row, shared: "reading" } : null;
}

/** Разборы продукта в кабинете — для страниц, которые открывают «свою» запись, как /report. */
export async function readReadings(product: string): Promise<ReadingItem[]> {
  const token = await sessionToken();
  if (!token) return [];
  const res = await upstream(`/readings?product=${encodeURIComponent(product)}`, token);
  if (down(res)) throw new UpstreamDown("/readings", res.status);
  const items = res.ok && res.body && typeof res.body === "object" ? (res.body as { items?: unknown }).items : null;
  return Array.isArray(items) ? (items as ReadingItem[]) : [];
}
