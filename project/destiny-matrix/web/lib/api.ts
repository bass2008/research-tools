import type { IndividualPage, IndividualReading, IndividualRequest } from "./individualReading";
import type { IndividualOrder, IndividualTerms } from "./individualPricing";
import type { StoreOrder } from "./inApp";
import { reportBadFormat } from "./errors";
import { holdingList, type Holding } from "@/lib/holdings";
import { D } from "./i18n";
import { beginRetry, failureCause, waitForOnline, waitForRetry } from "./netwatch";

// Клиент к BFF (`web/app/api/**`), а не к api напрямую. Адрес всегда свой origin:
// токен лежит в httpOnly-куке, поэтому кросс-доменный базовый адрес её бы не отправил, а
// адрес апстрима в браузер не попадает вовсе.
import { SITE_LANG as defaultLocale, type Lang as Locale } from "./i18n/lang";
import { localized } from "./i18n/localized";
import type { Sex } from "./matrix";

export interface User {
  /** Missing on older servers means an existing password account. */
  has_password?: boolean;
  email_verified_at?: string | null;
  id: number;
  email: string;
}

export interface AccountDeletion { requested_at: string; delete_at: string; renewal_cancellation: "pending" | "complete" }

export interface AuthResponse {
  authenticated: boolean;
  user: User;
  deletion?: AccountDeletion;
  /** VK ID gave a full birth date and «Моя дата» is empty: the «Данные из VK ID» step follows */
  vk_birth?: { birth: string; sex: "m" | "f" };
  // the date choice of the «Данные из VK ID» form, carried through the letter and applied after its link
  vk_apply?: { birth: string; sex: "m" | "f"; save: boolean; create: boolean };
}

export interface SignupSent {
  verification_sent: true;
  email: string;
}

export interface GoogleAuthConfig { enabled: boolean; client_id: string | null }
export interface GoogleAuthChallenge { challenge: string; nonce: string; client_id: string }
function googleProfile(value: unknown): GoogleProfile | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  return typeof row.linked_at === "string"
    ? { email: typeof row.email === "string" ? row.email : null, linked_at: row.linked_at } : null;
}

function vkProfile(raw: unknown): MeResponse["vk"] {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  const text = (value: unknown) => typeof value === "string" && value ? value : null;
  const avatar = text(v.avatar);
  const url = text(v.url);
  const birth = text(v.birth);
  return { name: text(v.name), avatar: avatar?.startsWith("https://") ? avatar : null, linked_at: text(v.linked_at),
    url: url && /^https:\/\/vk\.com\/id[1-9]\d{0,19}$/.test(url) ? url : null,
    birth: birth && /^\d{4}-\d{2}-\d{2}$/.test(birth) ? birth : null, sex: v.sex === "m" || v.sex === "f" ? v.sex : null };
}

export interface VkStart {
  url: string;
  params: { client_id: string; redirect_uri: string; state: string; code_challenge: string; scope: string };
}

/** Что открыто — решают действующие права, поле тарифа у пользователя не хранится. */
export interface GoogleProfile { email: string | null; linked_at: string }

export interface MeResponse {
  vk?: { name: string | null; avatar: string | null; linked_at: string | null; url: string | null;
    birth: string | null; sex: "m" | "f" | null } | null;
  google?: boolean;
  /** привязанный аккаунт Google: почта последнего входа (null — привязан до того, как почту начали хранить) */
  google_profile?: GoogleProfile | null;
  google_play_subscriptions?: Array<{ order_id: string; expires_at: string | null; auto_renewing: boolean; access: boolean }>;
  pending_email_change?: PendingEmailChange | null;
  user: User;
  /** виды доступа: single | matrix | all */
  scopes: string[];
  can_store: boolean;
  unlimited: boolean;
  /** ближайшая дата окончания срочного права; null — бессрочно или прав нет */
  until: string | null;
  matrices_used: number;
  /** сколько дат можно держать в кабинете; null — без ограничения */
  matrices_limit: number | null;
  /** сколько дат куплено бессрочно — покупка и подписка бывают одновременно */
  owned: number;
  /** доступна ли админка: список админских почт живёт в конфиге апстрима */
  is_admin: boolean;
  /** доступ по продуктам: `unlimited` — подписка открывает любые разборы продукта */
  products: Record<string, { unlimited: boolean }>;
  /** сводка прав для экранов (`access.holdings`) */
  holdings: Holding[];
}

/** Как открыта матрица: витриной без оплаты, куплена бессрочно, выдана без оплаты, открыта
 * подпиской или закрыта. `granted` отличается от `forever` намеренно: знак купленного владения
 * подарку не принадлежит, а `open` не принадлежит никому — он снимается вместе с флагом. */
export type MatrixAccess = "open" | "forever" | "granted" | "subscription" | "locked";

export interface MatrixListItem {
  id: number;
  birth: string;
  sex: Sex;
  created_at: string;
  title: string | null;
  renamed?: boolean;
  access: MatrixAccess;
  /** до какого числа открыта по подписке; null — бессрочно или закрыта */
  access_until: string | null;
  /** открыта выданным правом, в том числе выданной подпиской */
  access_granted?: boolean;
}

/** Разбор любого продукта: продукт и введённые данные. */
export interface ReadingItem {
  can_delete?: boolean;
  id: number;
  product: string;
  inputs: Record<string, unknown>;
  /** у личного разбора — дата и пол, как в `MatrixListItem` */
  birth?: string;
  sex?: Sex;
  title: string | null;
  /** the title was given by the owner, not made from the dates */
  renamed?: boolean;
  created_at: string;
  access: MatrixAccess;
  access_until: string | null;
  access_granted?: boolean;
  unlocked?: boolean;
  today_hidden?: boolean;
}

/** Карточка сохранённой матрицы. Разделов здесь нет: разбор считает фронт. */
export interface MatrixCard extends MatrixListItem {
  unlocked: boolean;
}

/** Строка истории платежей. `tariff` — снимок на момент покупки, поэтому цена в истории не «плывёт». */
export interface PaymentItem {
  id: number;
  amount: number;
  /** a store charges in the buyer's currency: amount is in its minor units */
  currency?: string;
  /** a license tester's store purchase: nothing was charged */
  test?: boolean;
  tariff: { id?: string; name?: string; display_name?: string; price?: number; scope?: string[]; period_days?: number | null };
  matrix_id: number | null;
  /** какую дату открыл платёж: номер записи админу ничего не говорит */
  matrix?: MatrixListItem | null;
  /** разбор любого продукта, который открыл заказ */
  reading?: { id: number; product: string; title: string | null; birth?: string; sex?: "m" | "f" } | null;
  external_id: string;
  created_at: string;
  paid_at: string | null;
  refunded_at: string | null;
  /** Состояние, вычисленное сервером: new | paid | refunded | failed | abandoned. Экраны его
   *  только показывают — раньше каждый собирал исход из отметок сам, и порядок проверок решал
   *  результат: возвращённый платёж выглядел оплаченным. */
  state?: "new" | "paid" | "refunded" | "failed" | "abandoned";
  provider?: string;
  /** mock | tbank-test | tbank | robokassa-test | robokassa */
  provider_kind?: string;
}

export type AdminUserSort = "id" | "email" | "matrices" | "payments" | "spent" | "access" | "last_seen_at" | "app_seen_at" | "created_at";

/** Строка списка пользователей в админке. */
/** визит сайта (site_visits): пишет API по пульсу; окно приложения сюда не попадает */
export interface AdminVisit {
  id: number;
  started_at: string;
  /** от первого до последнего пульса; null — визит перенесён из старых ключей Метрики (до 06.12.2026) */
  duration_seconds: number | null;
  country: string | null;
  locale: string | null;
  site_origin: string | null;
  entry_path: string | null;
  metrika_client_id: string | null;
}

interface AdminAppVisitSet {
  /** ANDROID_ID телефона или id iPhone из связки ключей — переживает переустановку; null — приложение его ещё не присылало */
  device_id: string | null;
  /** модель телефона из проверок обновлений его установки; null — установка не сообщала */
  model: string | null;
  app_version: string;
  country: string | null;
  /** язык приложения, ru или en; null — визит записан до того, как язык начали записывать */
  locale: string | null;
  /** откуда сборка: rustore, google, apple или local (сборка разработчика) */
  source: string;
  /** время на экране, кратно 10 с (у группы — сумма); null — запуск записан до того, как его стали считать */
  duration_seconds: number | null;
}

/** группа: аккаунт, устройство, версия, язык и откуда; установки и AppMetrica ID (новые при переустановке) — списком */
export interface AdminAppVisit extends AdminAppVisitSet {
  /** ключ устройства: device_id, а у визитов без него — установка; по нему «Все визиты» */
  device: string | null;
  install_ids: string[]; appmetrica_ids: string[]; first_seen_at: string; last_seen_at: string;
}

/** один запуск */
export interface AdminAppLaunch extends AdminAppVisitSet {
  id: number; seen_at: string;
  /** EAS-Client-ID установки; null — строка записана до того, как приложение стало его присылать */
  install_id: string | null;
  /** null — в сборке нет SDK AppMetrica или он не ответил */
  appmetrica_id: string | null;
}

/** аккаунты группы, первым — с наибольшим временем в приложении; пусто — только запуски без входа */
/** аккаунт в списках визитов админки */
export type AdminLogin = { id: number; email: string };

export type AdminAppVisitGroupRow = AdminAppVisit & { users: AdminLogin[] };

/** user null — запуск без входа */
export type AdminAppLaunchRow = AdminAppLaunch & { user: AdminLogin | null };

/** магазин сборки, как его называет API (`api/app/app_updates.py` STORES) */
export type AppStore = "rustore" | "google" | "apple";

export interface AdminStoreVersion { store: AppStore; min_version: string; latest_version: string; url: string; updated_at: string | null }

export interface AdminAppDevice {
  client_id: string;
  device_id: string | null;
  /** аккаунт, под которым приложение вошло, — со слов самого приложения */
  account: { id: number; email: string | null } | null;
  model: string; runtime_version: string; channel: "test" | "production";
  /** dev или «магазин-prerelease» / «магазин-release»; "" — сборка, которая ещё не сообщала свой вид */
  build: string;
  /** номер обновления, на котором работает (2 у «1.0.2» на сборке 1.0.0); null — на JS из самой сборки */
  update: number | null;
  last_seen_at: string;
  /** первая проверка обновлений установки — её первый запуск; null — нет данных */
  installed_at: string | null;
}

/** телефон и его установки, свежие сверху; установка без device_id — сама себе устройство */
export interface AdminAppDeviceGroup { device_id: string | null; installs: AdminAppDevice[] }

export interface AdminAppUpdateEvent {
  id: number;
  /** applied — перешло на обновление, failed — не запустилось, embedded — вернулось на JS из сборки */
  kind: "applied" | "failed" | "embedded";
  created_at: string; client_id: string; model: string; runtime_version: string;
  account: { id: number; email: string | null } | null;
  update: number | null; previous: number | null; error: string;
  /** канал — магазин обновления (обновления собираются под магазин); null — у события нет обновления */
  store: AppStore | null;
}

export interface AdminAppUpdate {
  id: string; runtime_version: string; channel: "test" | "production"; number: number; critical: boolean; note: string;
  /** чьей сборке: обновление получают только сборки его магазина */
  store: AppStore;
  /** номер обновления, которое вернул этот откат */
  restores: number | null;
  created_at: string; rolled_back_at: string | null; alerted_at: string | null;
  /** устройств на этом обновлении и устройств, где оно не запустилось */
  adopted: number; failed: number;
  /** байт в целом JS обновления; null — файла не нашлось в хранилище */
  size: number | null;
  /** патчи вместо целого файла: from — номер обновления, с которого патч, null — JS самой сборки */
  patches: { from: number | null; size: number }[];
}

export interface IndividualQuote { count: number; full: number; discount: number; total: number; separately: number; owned_count?: number }

/** «Сведения» in the admin: what the users table has no room for. */
export interface AdminUserDetails {
  account: {
    email_verified_at: string | null; has_password: boolean; google_linked_at: string | null;
    checkout_pending_at: string | null; checkout_pending: boolean; auth_version: number;
    deletion_requested_at: string | null; deleted_at: string | null; deletion_locale: string | null; deletion_origin: string | null;
  };
  content: { readings: Record<string, number>; today_people: number; unread_notifications: number; pending_operations: string[] };
  money: {
    paid: number; first_paid_at: string | null; last_paid_at: string | null; unpaid: number; refunded: number;
    individual_paid: number; individual_statuses: Record<string, number>; discounted: { personal: number; pair: number };
  };
  visits: { clients: number; sites: string[]; countries: string[]; app_versions: string[] };
}

export interface AdminUser {
  id: number;
  email: string;
  created_at: string;
  last_seen_at: string | null;
  /** страна последнего визита по IP: код ISO или "unknown"; null — визитов с пульсом ещё не было */
  last_seen_country?: string | null;
  /** последний запуск приложения (`app_visits`); null — запусков под этим аккаунтом нет */
  app_seen_at: string | null;
  is_admin: boolean;
  matrices: number;
  payments: number;
  /** уплачено всего, копейки */
  spent: number;
  scopes: string[];
  owned: number;
  /** сколько дат открыто без оплаты: выдал админ или промо */
  granted: number;
  until: string | null;
  rights: number;
  /** сводка прав (`access.holdings`): верхние поля выше — только про личный разбор */
  holdings?: Holding[];
}

export interface ReportJobItem {
  id: number;
  matrix_id: number;
  locale: Locale;
  status: "running" | "done" | "failed" | "expired";
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  /** сколько заняла печать; по нему видно, хватает ли машине процессора */
  seconds: number | null;
  size_bytes: number | null;
  error: string | null;
}

export interface AdminReportJob extends ReportJobItem {
  user_id: number;
  email: string;
}

export interface SweepRun {
  id: number;
  status: "running" | "done";
  checked: number;
  changed: number;
  seconds: number | null;
  started_at: string;
  finished_at: string | null;
  error: string | null;
  log: Array<{
    payment: number; email: string; was: string; now?: string; paid?: boolean; provider_kind?: string;
    error?: string
  }>;
}

export interface AdminPayment extends PaymentItem {
  user_id: number;
  email: string;
}

export interface ApplicationSetting {
  component: "api" | "browser" | "web-public" | "web-server";
  name: string;
  value: string;
  source: "environment" | "default" | "generated";
  sensitive: boolean;
  configured: boolean;
}

export interface ApplicationSettings {
  frontend: { group: "frontend"; items: ApplicationSetting[] };
  backend: { group: "backend"; items: ApplicationSetting[]; warnings?: string[] };
}

export interface AdminUserCard {
  user: AdminUser;
  matrices: MatrixListItem[];
  /** разборы всех продуктов */
  readings?: ReadingItem[];
  payments: PaymentItem[];
  rights: Array<{
    id: number;
    scope: string[];
    matrix_id: number | null;
    starts_at: string;
    expires_at: string | null;
    revoked_at: string | null;
    note: string | null;
  }>;
}

export interface PaymentResponse {
  ok: true;
  payment_id: string;
  user: User;
  autoregistered: boolean;
  /** true — BFF получил токен и поставил куку; false — тариф начислен владельцу почты */
  authenticated: boolean;
  requires_login?: boolean;
  /** какая дата открыта платежом — по данным сервера, а не по состоянию браузера */
  matrix_id: number | null;
  matrix: { id: number; birth?: string; sex?: "m" | "f"; title: string | null; product?: string } | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly locale: Locale = defaultLocale,
    readonly messages: Partial<Record<Locale, string>> = {},
    readonly code?: string,
  ) {
    super(message);
  }

  messageFor(locale: Locale): string {
    return this.messages[locale] ?? (locale === this.locale ? this.message : D.apiErrors.status[locale](this.status));
  }
}

export interface Pulse {
  at: string;
  memory: {
    total_mb: number; used_mb: number; percent: number;
    swap_total_mb: number; swap_used_mb: number; swap_percent: number;
  };
  cpu: {
    load1: number; load5: number; load15: number; cores: number;
    percent: number; window_seconds: number;
  };
  contours: {
    title: string; percent: number; memory_mb: number;
    items: { name: string; percent: number; memory_mb: number }[];
  }[];
  disk: { path: string; total_gb: number; free_gb: number; used_gb: number; percent: number };
  data_disk: { path: string; total_gb: number; free_gb: number; used_gb: number; percent: number };
  online: {
    people: number;
    tabs: number;
    robots: number;
    // people in the app's window on the site's pages, kept apart from the site's own people
    app: number;
    pages: { path: string; people: number; tabs: number }[];
  };
  print: { active: number; waiting: number; failures_hour: number };
  payments: { stuck: number };
  errors: { last10min: number; hour: number };
  crawlers: { bot: string; requests: number; mb: number }[] | null;
  version: string;
}

export interface ErrorRow {
  id: number;
  at: string;
  method: string;
  path: string;
  status: number;
  message: string;
  trace: string | null;
}

export type AuditCategory = "all" | "success" | "failed" | "throttled";

export interface SecurityAuditRow {
  id: number;
  at: string;
  action: "login" | "register" | "reset" | "impersonate";
  outcome: "success" | "failed" | "throttled";
  email: string | null;
  ip: string | null;
  source: "site" | "mobile" | null;
}

export interface SecurityAuditPage {
  items: SecurityAuditRow[];
  total: number;
  page: number;
  page_size: number;
}

/** A locale-bound view; safe to use alongside other languages. */
export const forLocale = localized((L: Locale) => {

  const API_BASE = "/api";
  const RETRY_SHORT = [1500];
  const RETRY_LONG = [1500, 3000, 6000, 12000, 20000, 30000, 30000];
  const OFFLINE_WAIT = 60_000;

  interface RequestOptions extends RequestInit {
    /** "long": the person waits on this action (sign-in), so keep trying for about two minutes. */
    retry?: "long";
  }

  // Only requests that are safe to repeat are retried: a lost answer to a payment must not start a second one.
  async function send(path: string, init: RequestOptions, headers: Record<string, string>): Promise<Response> {
    const { retry, ...rest } = init;
    const method = rest.method ?? "GET";
    const schedule = retry === "long" ? RETRY_LONG : method === "GET" ? RETRY_SHORT : [];
    let stopRetry: (() => void) | null = null;
    let offlineWaits = 0;
    try {
      for (let attempt = 0; ; ) {
        try {
          return await fetch(`${API_BASE}${path}`, { ...rest, credentials: "same-origin", headers: { ...headers, ...rest.headers } });
        } catch (error) {
          const cause = failureCause(error);
          const phrase = cause === "offline" ? D.apiErrors.noInternet : D.apiErrors.unreachable;
          if (cause === "aborted" || !schedule.length) throw new ApiError(phrase[L], 0, L, phrase);
          if (cause === "offline" && offlineWaits < 3) {
            offlineWaits += 1;
            stopRetry ??= beginRetry();
            if (!(await waitForOnline(OFFLINE_WAIT))) throw new ApiError(phrase[L], 0, L, phrase);
            continue;
          }
          if (attempt >= schedule.length) throw new ApiError(phrase[L], 0, L, phrase);
          stopRetry ??= beginRetry();
          await waitForRetry(schedule[attempt]);
          attempt += 1;
        }
      }
    } finally {
      stopRetry?.();
    }
  }

  async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json", "Accept-Language": L };
    if (init.body) headers["Content-Type"] = "application/json";
    const method = init.method ?? "GET";
    const started = performance.now();
    const res = await send(path, init, headers);
    // Тело может быть не JSON: пока api не поднят, на /api/* приходит HTML-страница 404.
    // Ронять здесь исключение нельзя — иначе вызывающий не отличит отказ сервера от своей ошибки
    // и потеряет уже собранную почту.
    const text = await res.text();
    let data: unknown = null;
    let parsed = true;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        parsed = false;
      }
    }
    if (!res.ok) {
      if (!parsed && res.status < 500) reportBadFormat(method, API_BASE + path, res.status, performance.now() - started);
      const detail =
        parsed && data && typeof data === "object" && "detail" in data
          ? String((data as { detail: unknown }).detail)
          : res.status === 404
            ? D.apiErrors.missing[L]
            : D.apiErrors.status[L](res.status);
      const supplied = data && typeof data === "object" && "messages" in data ? data.messages : null;
      const messages: Partial<Record<Locale, string>> = {};
      if (supplied && typeof supplied === "object") {
        for (const locale of ["ru", "en"] as const) {
          const value = (supplied as Record<string, unknown>)[locale];
          if (typeof value === "string") messages[locale] = value;
        }
      }
      if (!parsed) {
        for (const locale of ["ru", "en"] as const) {
          messages[locale] = res.status === 404 ? D.apiErrors.missing[locale] : D.apiErrors.status[locale](res.status);
        }
      }
      const code = data && typeof data === "object" && "code" in data && typeof data.code === "string" ? data.code : undefined;
      throw new ApiError(detail, res.status, L, messages, code);
    }
    if (res.status === 204) return undefined as T;
    if (!parsed) {
      reportBadFormat(method, API_BASE + path, res.status, performance.now() - started);
      throw new ApiError(D.apiErrors.unexpected[L], res.status, L, D.apiErrors.unexpected);
    }
    return data as T;
  }

  function scopeList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === "string" && v.length > 0);
  }

  const api = {
    // without `purchase` the account waits for the email link (SignupSent); the checkout forms pass it
    register: (email: string, password: string, purchase = false, back = "") =>
      request<AuthResponse | SignupSent>("/auth/register", { method: "POST", body: JSON.stringify({ email, password, ...(purchase ? { purchase } : {}), ...(back ? { back } : {}) }) }),
    confirmSignup: (token: string) =>
      request<AuthResponse>("/auth/register/confirm", { method: "POST", body: JSON.stringify({ token }) }),

    login: (email: string, password: string, purchase = false) =>
      request<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify({ email, password, ...(purchase ? { purchase } : {}) }), retry: "long" }),

    googleConfig: () => request<GoogleAuthConfig>("/auth/google/config", { cache: "no-store" }),
    googleChallenge: () => request<GoogleAuthChallenge>("/auth/google/challenge", { method: "POST", body: "{}" }),
    googleLinkChallenge: () => request<GoogleAuthChallenge>("/auth/google/link/challenge", { method: "POST", body: "{}" }),
    googleLinkStart: (back: string) =>
      request<{ url: string }>("/auth/google/start", { method: "POST", body: JSON.stringify({ back }) }),
    googleLink: (credential: string, challenge: string) =>
      request<{ ok: boolean; google: GoogleProfile | null }>("/auth/google/link", { method: "POST", body: JSON.stringify({ credential, challenge }) }),
    // the account the page shows: another tab may have signed in as someone else meanwhile
    googleUnlink: (account: number) => request<{ ok: boolean }>(`/auth/google/link?account=${account}`, { method: "DELETE" }),
    vkConfig: () => request<{ enabled: boolean }>("/auth/vk/config", { cache: "no-store" }),
    vkStart: (back: string, deletion: string, from: string) =>
      request<VkStart>("/auth/vk/start", { method: "POST", body: JSON.stringify({ back, deletion, from }) }),
    vkEmail: (email: string, back: string, choice: { save_birth: boolean; create_matrix: boolean }) =>
      request<AuthResponse | SignupSent>("/auth/vk/email", { method: "POST", body: JSON.stringify({ email, back, ...choice }) }),
    letterWait: () => request<AuthResponse | { waiting: true }>("/auth/wait", { method: "POST" }),
    vkPending: () => request<{ pending: boolean; email: string | null; birth: string | null; sex: "m" | "f" | null }>(
      "/auth/vk/pending", { cache: "no-store" }),
    vkLinkStart: (back: string) =>
      request<VkStart>("/auth/vk/start", { method: "POST", body: JSON.stringify({ back, deletion: back, from: back, intent: "link" }) }),
    vkUnlink: () => request<{ ok: boolean }>("/auth/vk/link", { method: "DELETE" }),
    vkLinkConfirm: (token: string) =>
      request<AuthResponse>("/auth/vk/link/confirm", { method: "POST", body: JSON.stringify({ token }) }),

    accountDeletion: () => request<{ deletion: AccountDeletion; user: User }>("/mobile/account/deletion", { cache: "no-store" }),
    deleteAccount: (current_password: string) =>
      request<{ deletion: AccountDeletion }>("/mobile/account/delete", { method: "POST", body: JSON.stringify({ current_password }) }),
    restoreAccount: () => request<AuthResponse>("/mobile/account/restore", { method: "POST", body: "{}" }),
    // a third-party address answers with a letter (SignupSent): its link signs in, as VK ID's does
    googleLogin: (credential: string, challenge: string, back = "") =>
      request<AuthResponse | SignupSent>("/auth/google", { method: "POST", body: JSON.stringify({ credential, challenge, ...(back ? { back } : {}) }) }),
    googleLinkConfirm: (token: string) =>
      request<AuthResponse>("/auth/google/link/confirm", { method: "POST", body: JSON.stringify({ token }) }),

    logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),

    /** Ответ одинаков для существующей и неизвестной почты: форма не должна работать проверкой адресов. */
    resetRequest: (email: string) =>
      request<{ ok: true; sent: boolean }>("/auth/reset/request", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),

    resetApply: (token: string, password: string) =>
      request<AuthResponse>("/auth/reset/apply", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      }),

    // Признак доступа берётся только отсюда: в localStorage он не хранится, а лишь кешируется
    // для мгновенной отрисовки (см. lib/storage.ts).
    /** null — гость: сессии нет или она истекла. */
    me: async (): Promise<MeResponse | null> => {
      const raw = await request<Record<string, unknown>>("/auth/me");
      if (!raw.user) return null;
      const rights = (raw.access ?? {}) as Record<string, unknown>;
      return {
        user: raw.user as User,
        pending_email_change: raw.pending_email_change as PendingEmailChange | null,
        google_play_subscriptions: Array.isArray(raw.google_play_subscriptions) ? raw.google_play_subscriptions : [],
        vk: vkProfile(raw.vk),
        google: raw.google === true,
        google_profile: googleProfile(raw.google_profile),
        scopes: scopeList(rights.scopes),
        can_store: raw.can_store === true,
        unlimited: raw.unlimited === true,
        until: typeof raw.until === "string" ? raw.until : null,
        matrices_used: Number(raw.matrices_used ?? 0),
        matrices_limit: raw.matrices_limit === null || raw.matrices_limit === undefined
          ? null
          : Number(raw.matrices_limit),
        owned: Number(raw.owned ?? 0),
        is_admin: raw.is_admin === true,
        products: Object.fromEntries(Object.entries((rights.products ?? {}) as Record<string, Record<string, unknown>>)
          .map(([code, value]) => [code, { unlimited: value?.unlimited === true }])),
        holdings: holdingList(rights.holdings),
      };
    },

    removeReading: (id: number) => request<void>(`/readings/${id}`, { method: "DELETE" }),
    changePassword: (current_password: string, new_password: string) => request<AuthResponse>("/auth/password/change", {
      method: "POST", body: JSON.stringify({ current_password, new_password }) }),
    verifyEmail: () => request<EmailVerificationResponse>("/auth/email/verification/request", { method: "POST", body: "{}" }),
    changeEmail: (new_email: string, current_password: string) => request<EmailChangeResponse>("/auth/email/change/request", {
      method: "POST", body: JSON.stringify({ new_email, current_password }) }),
    confirmEmail: (kind: "change" | "verification", token: string) => request<EmailConfirmationResponse>(`/auth/email/${kind}/confirm`, {
      method: "POST", body: JSON.stringify({ token }) }),
    notifications: (page = 1, unread = false) => request<NotificationPage>(`/notifications?page=${page}&page_size=20&unread_only=${unread}&time_zone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`),
    readNotification: (id: number) => request<{ read_at: string }>(`/notifications/${id}/read`, { method: "POST", body: "{}" }),
    readAllNotifications: (through_id: number) => request<{ ok: boolean }>("/notifications/read-all", { method: "POST", body: JSON.stringify({ through_id }) }),
    individualReadings: (page = 1, product = "all") => request<IndividualPage>(`/individual-readings?page=${page}&page_size=20${product === "all" ? "" : `&product=${product}`}`),
    individualArticle: (id: number, token = "") => request<IndividualReading>(`/individual-readings/${id}/open`, { method: "POST", body: JSON.stringify({ token }) }),
    individualPdf: (id: number) => request<{ url: string }>(`/individual-readings/${id}/pdf`, { method: "POST", body: "{}" }),
    publicIndividual: (publicId: string) => request<IndividualReading>(`/individual-readings/public/${encodeURIComponent(publicId)}/open`, { method: "POST", body: "{}" }),
    publicIndividualPdf: (publicId: string) => request<{ url: string }>(`/individual-readings/public/${encodeURIComponent(publicId)}/pdf`, { method: "POST", body: "{}" }),
    examplePdf: (slug: string) => request<{ url: string }>(`/individual-examples/${encodeURIComponent(slug)}/pdf`, { method: "POST", body: "{}" }),
    shareReading: (id: number) => request<{ token: string }>(`/readings/${id}/share`, { method: "POST", body: "{}" }),
    showOnToday: (id: number, shown: boolean) => request<{ id: number; today_hidden: boolean }>(`/readings/${id}/today`, { method: "POST", body: JSON.stringify({ shown }) }),
    shareIndividual: (id: number) => request<{ token: string }>(`/individual-readings/${id}/share`, { method: "POST", body: "{}" }),
    individualTerms: () => request<IndividualTerms>("/individual-orders/terms"),
    /** What a filled order costs: the same rules and session as the payment. */
    individualQuote: (order: { persons: { birth?: string; sex: "f" | "m" }[]; readings: { kind: string; who: number[] }[] }) =>
      request<IndividualQuote>("/individual-orders/quote", { method: "POST", body: JSON.stringify(order) }),
    /** Order of individual readings: the price is counted by the server from the order. */
    individualOrder: (order: IndividualOrder, provider?: string) =>
      request<PaymentResponse & { order_id: string; payment_url: string | null; status: string }>(
        "/individual-orders/start", { method: "POST", body: JSON.stringify({ ...order, provider }) }),
    /** The same order paid in the app through Google Play: the server picks the product by its total. */
    individualStoreOrder: (order: IndividualOrder) =>
      request<StoreOrder>("/individual-orders/store", { method: "POST", body: JSON.stringify(order) }),
    adminIndividualReadings: (page = 1, status = "") => request<IndividualPage>(`/admin/individual-readings?page=${page}&page_size=20${status ? `&status=${status}` : ""}`),
    createIndividualReading: (payload: IndividualRequest) => request<IndividualReading>("/admin/individual-readings", { method: "POST", body: JSON.stringify(payload) }),
    approveIndividualReading: (id: number) => request<IndividualReading>(`/admin/individual-readings/${id}/approve`, { method: "POST", body: "{}" }),
    individualPreview: (id: number) => request<{ url: string }>(`/admin/individual-readings/${id}/preview`),
    adminNotifications: (params: URLSearchParams) => request<AdminNotificationPage>(`/admin/notifications?${params}&time_zone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`),

    matrices: () => request<{ items: MatrixListItem[] }>("/readings?product=personal"),

    /** Разборы кабинета: без продукта — все, с типом каждого. */
    readings: (product?: string) => request<{ items: ReadingItem[] }>(product ? `/readings?product=${encodeURIComponent(product)}` : "/readings"),

    renameReading: (id: number, title: string) =>
      request<ReadingItem>(`/readings/${id}`, { method: "PATCH", body: JSON.stringify({ title }) }),
    // a pair is named by its partners: the title is built from their names
    namePair: (id: number, names: { a: string; b: string }) =>
      request<ReadingItem>(`/readings/${id}`, { method: "PATCH", body: JSON.stringify({ names }) }),

    /** Сохранить разбор: дата уходит на сервер только по явному действию вошедшего человека. */
    saveReading: (product: string, inputs: unknown) =>
      request<ReadingItem>("/readings", { method: "POST", body: JSON.stringify({ product, inputs }) }),

    payments: () => request<{ items: PaymentItem[] }>("/payments"),

    admin: {
      users: (page = 1, pageSize = 10, sort: AdminUserSort = "last_seen_at", order: "asc" | "desc" = "desc", search = "") => {
        const q = new URLSearchParams({ page: String(page), page_size: String(pageSize), sort, order, search });
        return request<{ items: AdminUser[]; total: number; page: number; page_size: number }>(
          `/admin/users?${q.toString()}`,
        );
      },
      payments: (page = 1, pageSize = 10) => {
        const q = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
        return request<{ items: AdminPayment[]; total: number; paid_count: number; paid_amount: number }>(
          `/admin/payments?${q.toString()}`);
      },
      visits: (id: number) => request<{ items: AdminVisit[]; apps: AdminAppVisit[]; launches: AdminAppLaunch[]; launches_total: number }>(
        `/admin/users/${id}/visits`),
      appVisits: (page = 1, pageSize = 50, sort: "first" | "last" = "first") => request<{ items: AdminAppVisitGroupRow[]; total: number; page: number; page_size: number }>(
        `/admin/app-visits?page=${page}&page_size=${pageSize}${sort === "last" ? "&sort=last" : ""}`),
      deviceVisits: (device: string, page = 1, pageSize = 20) => request<{ items: AdminAppLaunchRow[]; total: number }>(
        `/admin/app-visits?grouped=false&page=${page}&page_size=${pageSize}&device=${encodeURIComponent(device)}`),
      storeVersions: () => request<{ items: AdminStoreVersion[] }>("/admin/app-versions"),
      setStoreVersion: (store: string, body: { min_version: string; latest_version: string; url: string }) =>
        request<{ ok: boolean }>(`/admin/app-versions/${store}`, { method: "PUT", body: JSON.stringify(body) }),
      appUpdates: () => request<{ items: AdminAppUpdate[] }>("/admin/app-updates"),
      appUpdateEvents: (kind: string, page = 1, pageSize = 50) => request<{ items: AdminAppUpdateEvent[]; total: number }>(
        `/admin/app-update-events?page=${page}&page_size=${pageSize}${kind ? `&kind=${kind}` : ""}`),
      appDevices: (page = 1, pageSize = 50) => request<{ items: AdminAppDeviceGroup[]; total: number }>(
        `/admin/app-devices?page=${page}&page_size=${pageSize}`),
      appUpdateAction: (id: string, action: "promote" | "rollback") =>
        request<{ ok: boolean; restored: number | null }>(`/admin/app-updates/${id}/${action}`, { method: "POST", body: "{}" }),
      details: (id: number) => request<AdminUserDetails>(`/admin/users/${id}/details`),
      user: (id: number) => request<AdminUserCard>(`/admin/users/${id}`),
      reports: (page = 1, pageSize = 10) => {
        const q = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
        return request<{
          items: AdminReportJob[]; running: number; failed: number;
          avg_seconds: number | null; total: number
        }>(
          `/admin/reports?${q.toString()}`,
        );
      },
      sweeps: (page = 1, pageSize = 10) => {
        const q = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
        return request<{ items: SweepRun[]; total: number }>(`/admin/sweeps?${q.toString()}`);
      },
      pulse: () => request<Pulse>("/admin/pulse"),
      settings: () => request<ApplicationSettings>("/admin/settings"),
      /** Что станет с доступом после возврата: текст считает сервер по тем же правам, что кабинет. */
      refundPreview: (id: number) => request<{ outcome: string }>(`/admin/payments/${id}/refund-preview`),
      /** Вернуть платёж: снимает права заказа и пишет покупателю письмо. */
      refund: (id: number) =>
        request<{ ok: true; status: string; refunded_at: string | null }>(
          `/admin/payments/${id}/refund`,
          { method: "POST" },
        ),
      errors: () => request<{ items: ErrorRow[]; hour: number }>("/admin/errors"),

      /** Войти под пользователем: кука сессии меняется на его, админ становится обычным посетителем. */
      impersonate: (userId: number) =>
        request<{ user: User; authenticated: boolean }>("/admin/impersonate", {
          method: "POST",
          body: JSON.stringify({ user_id: userId }),
        }),

      /** Выдать матрицу без оплаты: в кабинете она открыта, но помечена как выданная. */
      addMatrix: (userId: number, birth: string, sex: Sex) =>
        request<MatrixListItem & { granted_now?: boolean }>("/admin/matrices", {
          method: "POST",
          body: JSON.stringify({ user_id: userId, birth, sex }),
        }),

      /** Выдать разбор любого продукта без оплаты: так принимают продукт на тестовом контуре. */
      addReading: (userId: number, product: string, inputs: Record<string, unknown>) =>
        request<ReadingItem & { granted_now?: boolean }>("/admin/readings", {
          method: "POST",
          body: JSON.stringify({ user_id: userId, product, inputs }),
        }),

      /** Выдать подписку без оплаты: все продукты на срок предложения `month`. */
      addSubscription: (userId: number) =>
        request<{ ok: true; already: boolean; until: string | null }>("/admin/subscription", {
          method: "POST",
          body: JSON.stringify({ user_id: userId }),
        }),

      /** Подписанная ссылка на чужой готовый PDF — проверить, что человек получил нужный файл. */
      reportLink: (jobId: number) =>
        request<{ url: string }>(`/admin/report-link?job=${jobId}`),

      reportRebuild: (jobId: number) =>
        request<{ job_id: number; status: string; size_bytes: number | null; seconds: number | null }>(
          `/admin/report-rebuild?job=${jobId}`, { method: "POST" }),

      securityAudit: (category: AuditCategory, page: number, pageSize: number) => {
        const q = new URLSearchParams({
          category,
          page: String(page),
          page_size: String(pageSize),
        });
        return request<SecurityAuditPage>(`/admin/security-audit?${q.toString()}`);
      },
      clearSecurityAudit: () =>
        request<{ removed: number }>("/admin/security-audit", { method: "DELETE" }),
    },

    // Дата уходит на сервер только по явному действию авторизованного пользователя:
    // «сохранить матрицу в кабинет». Анонимный расчёт остаётся в браузере.
    saveMatrix: (birth: string, sex: Sex, title?: string) =>
      request<MatrixCard>("/matrices", {
        method: "POST",
        body: JSON.stringify({ birth, sex, title }),
      }),

    saveMyBirth: (birth: string, sex: Sex) =>
      request<unknown>("/people", { method: "PUT", body: JSON.stringify({ me: { birth, sex } }) }),

    /** `matrixId` — какую сохранённую дату открыть; без него право ждёт следующую сохранённую. */
    payMock: (
      tariff: string,
      email: string,
      target?: { matrixId?: number; birth?: string; sex?: "m" | "f" },
    ) =>
      request<PaymentResponse>("/payments/mock", {
        method: "POST",
        body: JSON.stringify({
          tariff,
          email,
          ...(target?.matrixId ? { matrix_id: target.matrixId } : {}),
          ...(target?.birth ? { birth: target.birth, sex: target.sex ?? "f" } : {}),
        }),
      }),

    payStart: (
      tariff: string,
      email: string,
      target?: { matrixId?: number; birth?: string; sex?: "m" | "f"; readingId?: number; inputs?: unknown },
      provider?: string,
      /** kopecks on the button: the server refuses to charge another sum (`price_changed`) */
      expectedAmount?: number,
    ) =>
      request<PaymentResponse & { order_id: string; payment_url: string | null; status: string }>(
        "/payments/start",
        {
          method: "POST",
          body: JSON.stringify({
            tariff,
            provider,
            email,
            ...(expectedAmount !== undefined ? { expected_amount: expectedAmount } : {}),
            ...(target?.matrixId ? { matrix_id: target.matrixId } : {}),
            ...(target?.birth ? { birth: target.birth, sex: target.sex ?? "f" } : {}),
            ...(target?.readingId ? { reading_id: target.readingId } : {}),
            ...(target?.inputs ? { inputs: target.inputs } : {}),
          }),
        },
      ),

    paySync: (orderId: string) =>
      request<{
        ok: true; status: string;
        /** состояние, решённое сервером: экраны его не пересчитывают */
        state: "new" | "paid" | "refunded" | "failed" | "abandoned";
        paid: boolean; matrix_id: number | null; product?: string | null;
        /** куплена подписка, а не разбор */
        subscription?: boolean;
        /** an order of individual readings: requests are written, nothing opens at once */
        individual?: boolean;
        until?: string | null;
        /** после возврата: что стало с доступом — текст сервера; открыт ли ещё разбор */
        outcome?: string;
        still_open?: boolean;
        payment_id: string;
        tariff: string;
      }>("/payments/sync", {
        method: "POST",
        body: JSON.stringify({ order_id: orderId }),
      }),

    payReceipt: (orderId: string) =>
      request<{
        ok: true; status: string;
        state: "new" | "paid" | "refunded" | "failed" | "abandoned";
        paid: boolean;
        /** чек без входа: разборы и кабинет не раскрывает */
        matrix_id?: null; product?: null;
        subscription: boolean;
        individual?: boolean;
        until: string | null;
        outcome?: string;
        payment_id: string;
        tariff: string;
      }>("/payments/receipt", {
        method: "POST",
        body: JSON.stringify({ order_id: orderId }),
      }),

    reportJobs: () =>
      request<{
        items: Array<{
          id: number; matrix_id: number; reading_id?: number; locale: Locale; status: string;
          size_bytes: number | null; seconds: number | null
        }>
      }>("/reports"),

    reportPdf: (readingId: number) =>
      request<{
        job_id: number; status: string; cached: boolean; url: string; size_bytes: number | null;
        seconds: number | null
      }>("/reports/pdf", {
        method: "POST",
        body: JSON.stringify({ reading_id: readingId }),
      }),

  };
  return { API_BASE, api };
});

// Compatibility for callers that explicitly use the deployment default.
export const { API_BASE, api } = forLocale(defaultLocale);

export interface PendingEmailChange {
  new_email: string;
  expires_at: string;
  require_old_confirmation: boolean;
  old_confirmed: boolean;
  new_confirmed: boolean;
}

export type EmailVerificationResponse =
  | { ok: true; already_verified: true }
  | { ok: true; expires_at: string; retry_after_seconds: number; pending_email_change: null };

export interface EmailChangeResponse {
  ok: true;
  expires_at: string;
  retry_after_seconds: number;
  pending_email_change: PendingEmailChange;
}

export type EmailConfirmationResponse =
  | { ok: true; verified: true }
  | { ok: true; changed: true }
  | { ok: true; changed: false; waiting_for: "new" | "old" };

export interface NotificationItem {
  delivery_id: number;
  notification_id: number;
  type: string;
  title: string;
  text: string;
  action: { label: string; href: string };
  created_at: string;
  delivered_at: string;
  read_at: string | null;
}

export interface NotificationListPage {
  items: NotificationItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface NotificationPage extends NotificationListPage {
  unread_count: number;
  through_id: number;
}

export interface AdminNotificationPage extends NotificationListPage {
  items: (NotificationItem & { user: { id: number; email: string } })[];
}
