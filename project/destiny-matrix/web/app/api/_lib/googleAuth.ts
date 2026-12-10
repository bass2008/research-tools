import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { publicPath } from "@/lib/publicRouting";
import { requestLocale } from "@/lib/i18n/request";
import { serverSettings } from "@/lib/settings/server";
import { requestSite } from "@/lib/siteProfile.server";
import { sameOrigin } from "./sameOrigin";
import { heldWait, keepWait } from "./letterWait";
import { forward, json, readJson, SESSION_COOKIE } from "./upstream";
import { internalPath } from "./vkAuth";

type Action = "config" | "challenge" | "login";

/** Web receives an HttpOnly session. Native endpoints never accept browser credentials. */
export async function googleAuth(req: Request, action: Action, native = false) {
  if (native) {
    if (req.headers.has("origin") || req.headers.has("sec-fetch-site") || (await cookies()).get(SESSION_COOKIE))
      return json({ detail: "Native request required" }, 403);
  } else if (action !== "config" && !sameOrigin(req)) {
    return json({ detail: "Forbidden origin" }, 403);
  }
  if (action === "config") return forward("/auth/google/config", { source: req });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? ""))
    return json({ detail: "JSON required" }, 415);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("object required");
    body = parsed as Record<string, unknown>;
  } catch { return json({ detail: "Invalid JSON" }, 400); }
  if (action === "challenge") return forward("/auth/google/challenge", { source: req, method: "POST", body: {} });
  const { credential, challenge, back } = body;
  if (typeof credential !== "string" || !credential.trim() || credential.length > 16_384
    || typeof challenge !== "string" || !challenge.trim() || challenge.length > 2048)
    return json({ detail: "Invalid Google sign-in request" }, 422);
  // a third-party address signs in from a letter (api/app/google_sign_in.py): the site keeps its wait key in a cookie
  const out = await forward("/auth/google", { source: req, method: "POST", capture: !native,
    body: { credential, challenge, ...(typeof back === "string" && back ? { back: back.slice(0, 300) } : {}),
      ...(native ? {} : await heldWait()) } });
  return native ? out : keepWait(out);
}

export async function googleLinkConfirm(req: Request) {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  const { token } = await readJson(req);
  if (typeof token !== "string" || !token || token.length > 4096) return json({ detail: "Invalid Google link" }, 422);
  return forward("/auth/google/link/confirm", { source: req, method: "POST", capture: true, body: { token } });
}

/** «Способы входа»: the open site session links or unlinks Google; the browser never sees the API token. */
export async function googleLink(req: Request, action: "challenge" | "link" | "unlink") {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  if (action === "unlink") {
    const account = new URL(req.url).searchParams.get("account");
    return forward(`/auth/google/link${account && /^\d{1,12}$/.test(account) ? `?account=${account}` : ""}`,
      { source: req, method: "DELETE", auth: true });
  }
  if (action === "challenge") return forward("/auth/google/link/challenge", { source: req, method: "POST", body: {}, auth: true });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return json({ detail: "JSON required" }, 415);
  const body: unknown = await req.json().catch(() => /* quiet: a body that is not JSON is refused below */ null);
  const { credential, challenge } = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (typeof credential !== "string" || !credential.trim() || credential.length > 16_384
    || typeof challenge !== "string" || !challenge.trim() || challenge.length > 2048)
    return json({ detail: "Invalid Google link request" }, 422);
  return forward("/auth/google/link", { source: req, method: "POST", auth: true, body: { credential, challenge } });
}

/** The app's «Способы входа»: the native session links or unlinks Google (the credential comes from Credential Manager). */
export async function googleNativeLink(req: Request, action: "challenge" | "link" | "unlink") {
  if (req.headers.has("origin") || req.headers.has("sec-fetch-site") || (await cookies()).get(SESSION_COOKIE))
    return json({ detail: "Native request required" }, 403);
  if (action === "unlink") return forward("/auth/google/link", { source: req, method: "DELETE", auth: true });
  if (action === "challenge") return forward("/auth/google/link/challenge", { source: req, method: "POST", body: {}, auth: true });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return json({ detail: "JSON required" }, 415);
  const { credential, challenge } = await readJson(req);
  if (typeof credential !== "string" || !credential.trim() || credential.length > 16_384
    || typeof challenge !== "string" || !challenge.trim() || challenge.length > 2048)
    return json({ detail: "Invalid Google link request" }, 422);
  return forward("/auth/google/link", { source: req, method: "POST", auth: true, body: { credential, challenge } });
}

// «Привязать» in «Способы входа»: our own button, Google's account choice in its own window (OpenID Connect, id_token).
// The browser keeps the flow key and where to return; the API checks the token exactly as from the GIS button.
export const GOOGLE_FLOW_COOKIE = "arcana_google";
// Google posts the answer from its own site, and a cross-site POST carries no SameSite=Lax cookie, the session included:
// the answer waits here for the same-site GET it is bounced to
export const GOOGLE_ANSWER_COOKIE = "arcana_google_answer";
const FLOW_PATH = "/api/auth/google";
const CALLBACK = "/api/auth/google/callback";

interface Flow { challenge: string; state: string; back: string }
interface Answer { id_token?: string; state?: string; error?: string }

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decode<T>(raw: string | undefined, valid: (value: Record<string, unknown>) => boolean): T | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    return value && typeof value === "object" && valid(value) ? value as T : null;
  } catch {
    return null;
  }
}

function cookie(res: NextResponse, name: string, value: string, maxAge: number): void {
  res.cookies.set({ name, value, httpOnly: true, sameSite: "lax",
    secure: serverSettings.get("sessionCookieSecure"), path: FLOW_PATH, maxAge });
}

export async function googleLinkStart(req: Request): Promise<NextResponse> {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  const { back } = await readJson(req);
  if (!internalPath(back)) return json({ detail: "Invalid Google link request" }, 422);
  const reply = await forward("/auth/google/link/challenge", { source: req, method: "POST", body: {}, auth: true });
  if (!reply.ok) return reply;
  const { challenge, nonce, client_id } = await reply.json() as Record<string, unknown>;
  if (typeof challenge !== "string" || typeof nonce !== "string" || typeof client_id !== "string"
      || !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(client_id))
    return json({ detail: "Invalid Google answer" }, 502);
  const state = randomBytes(24).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  for (const [key, value] of Object.entries({ client_id, redirect_uri: (await requestSite(req)).origin + CALLBACK,
    response_type: "id_token", response_mode: "form_post", scope: "openid email", nonce, state,
    prompt: "select_account", hl: await requestLocale(req) })) url.searchParams.set(key, value);
  const out = json({ url: url.toString() });
  cookie(out, GOOGLE_FLOW_COOKIE, encode({ challenge, state, back }), 600);
  return out;
}

function withError(path: string, code: string): string {
  const url = new URL(path, "http://local");
  url.searchParams.set("google", code);
  return url.pathname + url.search;
}

function leave(target: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: target,
    "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

export async function googleCallback(req: Request): Promise<NextResponse> {
  if (req.method === "POST") {
    const form = await req.formData().catch(() => /* quiet: a form that does not parse is refused below */ null);
    const field = (name: string, limit: number) => {
      const value = form?.get(name);
      return typeof value === "string" && value.length <= limit ? value : undefined;
    };
    const out = leave(CALLBACK);
    cookie(out, GOOGLE_ANSWER_COOKIE, encode({ id_token: field("id_token", 3000), state: field("state", 200),
      error: field("error", 100) }), 120);
    return out;
  }
  const jar = await cookies();
  const flow = decode<Flow>(jar.get(GOOGLE_FLOW_COOKIE)?.value, (v) =>
    typeof v.challenge === "string" && typeof v.state === "string" && internalPath(v.back));
  const answer = decode<Answer>(jar.get(GOOGLE_ANSWER_COOKIE)?.value, () => true);
  const go = (target: string) => {
    const out = leave(target);
    cookie(out, GOOGLE_FLOW_COOKIE, "", 0);
    cookie(out, GOOGLE_ANSWER_COOKIE, "", 0);
    return out;
  };
  if (!flow) return go(withError(publicPath("/account", await requestLocale(req), await requestSite(req)), "google_invalid"));
  if (!answer || answer.state !== flow.state) return go(withError(flow.back, "google_invalid"));
  // closing Google's window is not an error worth a message
  if (!answer.id_token) return go(!answer.error || answer.error === "access_denied" ? flow.back : withError(flow.back, "google_failed"));
  const reply = await forward("/auth/google/link", { source: req, method: "POST", auth: true,
    body: { credential: answer.id_token, challenge: flow.challenge } });
  if (reply.ok) return go(flow.back);
  const data = await reply.json().catch(() => /* quiet: the status decides; the body only adds the code */ null) as { code?: unknown } | null;
  return go(withError(flow.back, typeof data?.code === "string" && /^google_[a-z_]{1,40}$/.test(data.code) ? data.code : "google_failed"));
}
