import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { publicPath } from "@/lib/publicRouting";
import { requestLocale } from "@/lib/i18n/request";
import { serverSettings } from "@/lib/settings/server";
import { requestSite } from "@/lib/siteProfile.server";
import { vkDataStep } from "@/lib/vkStep";
import { sameOrigin } from "./sameOrigin";
import { D } from "@/lib/i18n";
import { heldWait, keepWait } from "./letterWait";
import { forward, json, jsonError, readJson, SESSION_COOKIE, setSession } from "./upstream";

// The browser keeps only the flow key and where to return; the PKCE verifier and state stay in the API.
export const VK_FLOW_COOKIE = "arcana_vkid";
// VK ID confirmed the person but gave no email: the ticket waits here while the form asks for one.
export const VK_TICKET_COOKIE = "arcana_vkid_ticket";
const FLOW_PATH = "/api/auth/vk";

interface Flow { challenge: string; back: string; deletion: string; from: string }

export function internalPath(value: unknown): value is string {
  return typeof value === "string" && value.length <= 600 && value.startsWith("/")
    && !value.startsWith("//") && !value.startsWith("/\\");
}

function readFlow(raw: string | undefined): Flow | null {
  if (!raw) return null;
  try {
    const flow = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<Flow>;
    return typeof flow.challenge === "string" && internalPath(flow.back) && internalPath(flow.deletion)
      && internalPath(flow.from) ? flow as Flow : null;
  } catch {
    return null;
  }
}

function flowCookie(res: NextResponse, value: string, maxAge: number, name = VK_FLOW_COOKIE): void {
  res.cookies.set({ name, value, httpOnly: true, sameSite: "lax",
    secure: serverSettings.get("sessionCookieSecure"), path: FLOW_PATH, maxAge });
}

interface VkSdkParams { client_id: string; redirect_uri: string; state: string; code_challenge: string; scope: string }

function sdkParams(value: unknown): value is VkSdkParams {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return typeof p.client_id === "string" && /^[1-9]\d{0,19}$/.test(p.client_id)
    && typeof p.redirect_uri === "string" && p.redirect_uri.endsWith("/api/auth/vk/callback")
    && ["state", "code_challenge", "scope"].every((key) => typeof p[key] === "string" && (p[key] as string).length > 0);
}

export async function vkStart(req: Request): Promise<NextResponse> {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  const { back, deletion, from, intent } = await readJson(req);
  if (!internalPath(back) || !internalPath(deletion) || !internalPath(from) || (intent !== undefined && intent !== "link"))
    return json({ detail: "Invalid VK ID request" }, 422);
  // linking from the cabinet attaches the code to the signed-in account (api/app/vk_id.py _link_from_cabinet)
  const reply = intent === "link"
    ? await forward("/auth/vk/link/challenge", { source: req, method: "POST", body: {}, auth: true })
    : await forward("/auth/vk/challenge", { source: req, method: "POST", body: {} });
  if (!reply.ok) return reply;
  const { challenge, url, params } = await reply.json() as { challenge?: unknown; url?: unknown; params?: unknown };
  if (typeof challenge !== "string" || typeof url !== "string" || !url.startsWith("https://id.vk.ru/authorize?")
      || !sdkParams(params))
    return json({ detail: "Invalid VK ID answer" }, 502);
  const out = json({ url, params });
  flowCookie(out, Buffer.from(JSON.stringify({ challenge, back, deletion, from })).toString("base64url"), 600);
  return out;
}

function withError(path: string, code: string): string {
  const url = new URL(path, "http://local");
  url.searchParams.set("vkid", code);
  return url.pathname + url.search;
}

export async function vkCallback(req: Request): Promise<NextResponse> {
  const query = new URL(req.url).searchParams;
  const flow = readFlow((await cookies()).get(VK_FLOW_COOKIE)?.value);
  const go = (target: string) => {
    const out = new NextResponse(null, { status: 303, headers: { Location: target,
      "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } });
    flowCookie(out, "", 0);
    return out;
  };
  if (!flow) return go(withError(publicPath("/login", await requestLocale(req), await requestSite(req)), "vk_invalid"));
  const code = query.get("code"), state = query.get("state"), device = query.get("device_id");
  if (!code || !state || !device) {
    // closing the VK window is not an error worth a message
    const failure = query.get("error");
    return go(failure && failure !== "access_denied" ? withError(flow.from, "vk_invalid") : flow.from);
  }
  const reply = await forward("/auth/vk", { source: req, method: "POST",
    body: { challenge: flow.challenge, state, code, device_id: device } });
  const data = await reply.json().catch(() => /* quiet: the status decides; the body only adds the code */ null) as { token?: unknown; deletion?: unknown; code?: unknown; ticket?: unknown; vk_birth?: unknown } | null;
  if (reply.ok && typeof data?.token === "string" && data.token) {
    // VK gave a birth date and «Моя дата» is empty: the step offering it comes before the destination
    const out = go(data.deletion ? flow.deletion : data.vk_birth ? vkDataStep(flow.back, flow.from) : flow.back);
    setSession(out, data.token);
    return out;
  }
  if (data?.code === "vk_email_required" && typeof data.ticket === "string" && data.ticket.length <= 2048) {
    // a new person or VK without email: the «Данные из VK ID» form picks the address (and the birth date)
    const out = go(vkDataStep(flow.back, flow.from));
    flowCookie(out, data.ticket, 30 * 60, VK_TICKET_COOKIE);
    return out;
  }
  const reason = typeof data?.code === "string" && /^vk_[a-z_]{1,40}$/.test(data.code) ? data.code : "vk_failed";
  return go(withError(flow.from, reason));
}

// what the «Данные из VK ID» form ticked about the VK date; a letter carries it to its link
function dateChoice(body: Record<string, unknown>): { save_birth: boolean; create_matrix: boolean } | null {
  const { save_birth = false, create_matrix = false } = body;
  return typeof save_birth === "boolean" && typeof create_matrix === "boolean" ? { save_birth, create_matrix } : null;
}

export async function vkEmail(req: Request): Promise<NextResponse> {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  const ticket = (await cookies()).get(VK_TICKET_COOKIE)?.value;
  const body = await readJson(req);
  const { email, back } = body, choice = dateChoice(body);
  if (typeof email !== "string" || !email.trim() || email.length > 200 || (back !== undefined && (typeof back !== "string" || back.length > 300)) || !choice)
    return json({ detail: "Invalid VK ID request" }, 422);
  if (!ticket) return jsonError(D.auth.vkErrInvalid, await requestLocale(req), 401);
  const out = await forward("/auth/vk/email", { source: req, method: "POST", capture: true, body: { ticket, email, back: back ?? "", ...choice, ...await heldWait() } });
  if (!out.ok) return out;
  const kept = await keepWait(out);
  flowCookie(kept, "", 0, VK_TICKET_COOKIE);
  return kept;
}

// What the email step offers next to «другая почта»: VK's own address from the parked ticket
export async function vkPending(req: Request): Promise<NextResponse> {
  const ticket = (await cookies()).get(VK_TICKET_COOKIE)?.value;
  if (!ticket) return json({ pending: false, email: null, birth: null, sex: null });
  return forward("/auth/vk/pending", { source: req, method: "POST", body: { ticket } });
}

export async function vkUnlink(req: Request): Promise<NextResponse> {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  return forward("/auth/vk/link", { source: req, method: "DELETE", auth: true });
}

export async function vkLinkConfirm(req: Request): Promise<NextResponse> {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  const { token } = await readJson(req);
  if (typeof token !== "string" || !token || token.length > 2048) return json({ detail: "Invalid VK ID link" }, 422);
  return forward("/auth/vk/link/confirm", { source: req, method: "POST", capture: true, body: { token } });
}

// The Android app holds the flow key itself and gets the session token in the body, never a cookie.
export async function vkNative(req: Request, action: "config" | "challenge" | "login" | "email" | "link" | "attach" | "detach"): Promise<NextResponse> {
  if (req.headers.has("origin") || req.headers.has("sec-fetch-site") || (await cookies()).get(SESSION_COOKIE))
    return json({ detail: "Native request required" }, 403);
  if (action === "config") return forward("/auth/vk/config?platform=android", { source: req });
  if (action === "challenge") return forward("/auth/vk/challenge", { source: req, method: "POST", body: { platform: "android" } });
  // the app's settings: the code from VK then goes to /mobile/auth/vk and is attached to this account (_link_from_cabinet)
  if (action === "attach") return forward("/auth/vk/link/challenge", { source: req, method: "POST", body: { platform: "android" }, auth: true });
  if (action === "detach") return forward("/auth/vk/link", { source: req, method: "DELETE", auth: true });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return json({ detail: "JSON required" }, 415);
  const body = await readJson(req);
  if (action === "email") {
    const { ticket, email } = body, choice = dateChoice(body);
    if (typeof ticket !== "string" || !ticket || ticket.length > 2048 || typeof email !== "string" || !email.trim() || email.length > 200 || !choice)
      return json({ detail: "Invalid VK ID request" }, 422);
    return forward("/auth/vk/email", { source: req, method: "POST", body: { ticket, email, ...choice } });
  }
  if (action === "link") {
    const { token } = body;
    if (typeof token !== "string" || !token || token.length > 2048) return json({ detail: "Invalid VK ID link" }, 422);
    return forward("/auth/vk/link/confirm", { source: req, method: "POST", body: { token } });
  }
  const { challenge, state, code, device_id } = body;
  if (![challenge, state, code, device_id].every((value) => typeof value === "string" && value.length > 0 && value.length <= 2048))
    return json({ detail: "Invalid VK ID request" }, 422);
  return forward("/auth/vk", { source: req, method: "POST", body: { challenge, state, code, device_id } });
}
