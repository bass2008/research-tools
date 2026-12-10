import { upstreamFailure } from "./failures";
import { requestSiteHeaders } from "@/lib/siteProfile.server";
import { clientKind } from "@/lib/inApp";
import { requestLocale } from "@/lib/i18n/request";
// BFF: единственный путь браузера к api. Адрес апстрима — серверная переменная
// API_INTERNAL_URL (в бандл не попадает, префикса NEXT_PUBLIC_ у неё нет намеренно), токен
// живёт в httpOnly-куке и в JS недоступен.
import { D } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n/hosts";
import { apiUpstream, serverSettings } from "@/lib/settings/server";
import { cookies, headers as requestHeaders } from "next/headers";
import { NextResponse } from "next/server";
import { isIP } from "node:net";

export const SESSION_COOKIE = serverSettings.get("sessionCookieName");

// срок как у JWT в api (jwt_ttl_days = 30)
const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

const DEFAULT_UPSTREAM = "http://127.0.0.1:8010";

// Кука сессии с флагом secure по http не ставится вовсе — в проде это правильно, но в
// контейнере, который слушают на http://localhost, вход просто перестаёт работать. Поэтому
// флаг отделён от NODE_ENV: SESSION_COOKIE_SECURE=0 разрешает http, на домене с TLS не трогать.
const SESSION_SECURE = serverSettings.get("sessionCookieSecure");

/** Адрес апстрима без хвостового `/api`: он дописывается сам. */
export function upstreamBase(): string {
  const raw = apiUpstream(DEFAULT_UPSTREAM);
  return raw.replace(/\/+$/, "").replace(/\/api$/, "");
}

export function upstreamUrl(path: string): string {
  return `${upstreamBase()}/api${path}`;
}

export async function sessionToken(request?: Request): Promise<string | null> {
  const jar = await cookies();
  // A cookie always wins, including when an attacker supplies a second credential.
  const cookie = jar.get(SESSION_COOKIE);
  if (cookie) return cookie.value || null;
  const source = request?.headers ?? await requestHeaders();
  return source.get("X-Arcana-Session")?.trim() || null;
}

/** Explicit credentials do not need cookie CSRF checks. The API still verifies the JWT. */
export async function isNativeSessionRequest(request: Request): Promise<boolean> {
  return !(await cookies()).get(SESSION_COOKIE) && Boolean(request.headers.get("X-Arcana-Session")?.trim());
}

export function json(body: unknown, status = 200): NextResponse {
  // no-store обязателен: иначе признак доступа и почта пользователя осядут в кеше браузера
  // или промежуточного прокси и уедут следующему посетителю.
  return NextResponse.json(body as Record<string, unknown>, {
    status,
    headers: { "Cache-Control": "no-store, private" },
  });
}

/** Keep the current detail compatible; messages let an open form switch language later. */
export function jsonError(message: Record<Lang, string> | ((locale: Lang) => string), locale: Lang, status: number): NextResponse {
  const messages = typeof message === "function" ? { ru: message("ru"), en: message("en") } : message;
  return json({ detail: messages[locale], messages }, status);
}

export function setSession(res: NextResponse, token: string): void {
  res.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: SESSION_SECURE,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export function dropSession(res: NextResponse): NextResponse {
  res.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: SESSION_SECURE,
    path: "/",
    maxAge: 0,
  });
  return res;
}

export const COUNTRY_HEADER = "X-Arcana-Country";

interface ForwardOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** подставить Authorization из куки; без куки — 401 без обращения к апстриму */
  auth?: boolean;
  /** подставить Authorization, если кука есть; без неё всё равно обратиться к апстриму */
  optionalAuth?: boolean;
  body?: unknown;
  /** забрать token из ответа в куку и убрать его из тела */
  capture?: boolean;
  agent?: string | null;
  /** Исходный запрос к BFF: из него переносим только авторитетный IP, записанный nginx. */
  source?: Request;
}

/**
 * nginx перезаписывает X-Real-IP своим $remote_addr, поэтому этому единственному заголовку
 * можно доверять. X-Forwarded-For намеренно не читаем: клиент может прислать свой первый
 * элемент, а $proxy_add_x_forwarded_for лишь допишет реальный адрес справа.
 */
export function trustedClientIp(req: Request): string | null {
  const value = req.headers.get("x-real-ip")?.trim() ?? "";
  return isIP(value) ? value : null;
}

// The security log names its source: the app marks its requests, its BFF routes are its own (older builds).
export function requestClient(req: Request): "mobile" | "site" {
  if (clientKind(req) === "app") return "mobile";
  try {
    return new URL(req.url).pathname.startsWith("/api/mobile/") ? "mobile" : "site";
  } catch {
    return "site";
  }
}

/** Проксировать запрос в api. Тело всегда JSON, ошибки — в форме контракта `{detail}`. */
export async function forward(path: string, opts: ForwardOptions = {}): Promise<NextResponse> {
  const L = await requestLocale(opts.source);
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json", "Accept-Language": L, ...await requestSiteHeaders(opts.source) };

  const clientIp = opts.source ? trustedClientIp(opts.source) : null;
  if (clientIp) headers["X-Real-IP"] = clientIp;
  if (opts.source && requestClient(opts.source) === "mobile") headers["X-Arcana-Client"] = "mobile";

  if (opts.auth || opts.optionalAuth) {
    const token = await sessionToken(opts.source);
    if (!token && opts.auth) return jsonError(D.bffErrors.noSession, L, 401);
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  // User-Agent пробрасываем только там, где он нужен: по нему api отличает роботов от людей
  // в счётчике присутствия. Собственный агент node-сервера сделал бы роботами всех.
  if (opts.agent) headers["User-Agent"] = opts.agent;
  let payload: string | undefined;
  if (opts.body !== undefined) {
    payload = JSON.stringify(opts.body);
    headers["Content-Type"] = "application/json";
  }

  let res: Response;
  const started = Date.now();
  try {
    res = await fetch(upstreamUrl(path), { method, headers, body: payload, cache: "no-store" });
  } catch (error) {
    upstreamFailure("forward", method, path, started, error);
    return jsonError(D.bffErrors.upstreamDown, L, 502);
  }

  // the API names the country only where it decided by it (docs/user-country-ip.md)
  const country = res.headers.get(COUNTRY_HEADER);
  const pass = (out: NextResponse) => {
    if (country) out.headers.set(COUNTRY_HEADER, country);
    return out;
  };

  // апстрим может ответить не-JSON (HTML 404 прокси, 502 балансировщика) — наверх всё равно
  // уходит JSON, иначе клиент не отличит отказ сервера от своей ошибки
  if (res.status === 204) return pass(new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store, private" } }));
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      return pass(jsonError((locale) => res.ok ? D.apiErrors.unexpected[locale] : D.apiErrors.status[locale](res.status),
        L, res.ok ? 502 : res.status));
    }
  }

  if (!opts.capture || !res.ok || !isRecord(data)) return pass(json(data, res.status));

  const { token, ...rest } = data as Record<string, unknown> & { token?: unknown };
  const out = json({ ...rest, authenticated: typeof token === "string" && token.length > 0 }, res.status);
  if (typeof token === "string" && token) setSession(out, token);
  return pass(out);
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return isRecord(body) ? body : {};
  } catch {
    return {};
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
