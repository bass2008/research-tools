import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { D } from "@/lib/i18n";
import { requestLocale } from "@/lib/i18n/request";
import { serverSettings } from "@/lib/settings/server";
import { sameOrigin } from "./sameOrigin";
import { forward, json, jsonError, readJson, SESSION_COOKIE } from "./upstream";

// A sign-in letter went out (VK ID, registration): the form keeps its wait key here and signs in once the
// letter's link is opened anywhere (api/app/letter_wait.py).
export const WAIT_COOKIE = "arcana_wait";
const WAIT_PATH = "/api/auth";
const WAIT_SECONDS = 24 * 3600;

function waitCookie(res: NextResponse, value: string, maxAge: number): void {
  res.cookies.set({ name: WAIT_COOKIE, value, httpOnly: true, sameSite: "lax",
    secure: serverSettings.get("sessionCookieSecure"), path: WAIT_PATH, maxAge });
}

// a repeated letter from this browser carries the same key, so the page signs in whichever letter is opened
export async function heldWait(): Promise<{ wait?: string }> {
  const wait = (await cookies()).get(WAIT_COOKIE)?.value;
  return wait && wait.length >= 20 && wait.length <= 100 ? { wait } : {};
}

export async function keepWait(out: NextResponse): Promise<NextResponse> {
  if (!out.ok) return out;
  const data: unknown = await out.clone().json().catch(() => /* quiet: the answer passes on as it is */ null);
  if (!data || typeof data !== "object" || typeof (data as { wait?: unknown }).wait !== "string") return out;
  const { wait, ...rest } = data as Record<string, unknown> & { wait: string };
  const sent = json(rest, out.status);
  waitCookie(sent, wait, WAIT_SECONDS);
  return sent;
}

export async function letterWait(req: Request): Promise<NextResponse> {
  if (!sameOrigin(req)) return json({ detail: "Forbidden origin" }, 403);
  const wait = (await cookies()).get(WAIT_COOKIE)?.value;
  if (!wait) return jsonError(D.auth.vkErrInvalid, await requestLocale(req), 400);
  const out = await forward("/auth/wait", { source: req, method: "POST", capture: true, body: { wait } });
  const data: unknown = out.ok ? await out.clone().json().catch(() => /* quiet: the answer passes on as it is */ null) : null;
  if (!out.ok || (data as { authenticated?: unknown } | null)?.authenticated === true) waitCookie(out, "", 0);
  return out;
}

export async function nativeLetterWait(req: Request): Promise<NextResponse> {
  if (req.headers.has("origin") || req.headers.has("sec-fetch-site") || (await cookies()).get(SESSION_COOKIE))
    return json({ detail: "Native request required" }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return json({ detail: "JSON required" }, 415);
  const { wait } = await readJson(req);
  if (typeof wait !== "string" || wait.length < 20 || wait.length > 100) return json({ detail: "Invalid wait request" }, 422);
  return forward("/auth/wait", { source: req, method: "POST", body: { wait } });
}
