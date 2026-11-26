import { cookies } from "next/headers";
import { sameOrigin } from "./sameOrigin";
import { heldWait, keepWait } from "./letterWait";
import { forward, json, readJson, SESSION_COOKIE } from "./upstream";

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
  const body: unknown = await req.json().catch(() => null);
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
