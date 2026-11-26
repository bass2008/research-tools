import { afterEach, beforeEach, expect, it, vi } from "vitest";
const { cookieGet } = vi.hoisted(() => ({ cookieGet: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.com" }), cookies: async () => ({ get: cookieGet }) }));
import { POST as webLogin } from "../auth/google/route";
import { POST as webChallenge } from "../auth/google/challenge/route";
import { GET as webConfig } from "../auth/google/config/route";
import { POST as nativeLogin } from "../mobile/auth/google/route";
import { POST as nativeChallenge } from "../mobile/auth/google/challenge/route";
import { GET as nativeConfig } from "../mobile/auth/google/config/route";
import { POST as nativeLinkChallenge } from "../mobile/auth/google/link/challenge/route";
import { POST as nativeLink, DELETE as nativeUnlink } from "../mobile/auth/google/link/route";

beforeEach(() => cookieGet.mockReturnValue(undefined));
afterEach(() => { vi.unstubAllGlobals(); cookieGet.mockReset(); });
const payload = { credential: "google-id-token", challenge: "one-use-challenge" };
function req(body: unknown = payload, native = false, origin = "https://arcana-sense.com") {
  return new Request("https://0.0.0.0:3000/api/auth/google", { method: "POST", headers: {
    Host: "arcana-sense.com", "Content-Type": "application/json", "Accept-Language": "en",
    ...(!native ? { Origin: origin } : {}),
  }, body: JSON.stringify(body) });
}
it("captures web login in HttpOnly only, preserving password state and restore-only metadata", async () => {
  const deletion = { requested_at: "2026-11-09", delete_at: "2026-12-09", renewal_cancellation: "complete" };
  const fetcher = vi.fn(async () => Response.json({ token: "session-secret", user: { id: 5, has_password: false }, deletion }));
  vi.stubGlobal("fetch", fetcher);
  const response = await webLogin(req());
  expect(await response.json()).toEqual({ authenticated: true, user: { id: 5, has_password: false }, deletion });
  expect(response.headers.get("set-cookie")).toContain("session-secret");
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  expect(response.headers.get("set-cookie")).toContain("SameSite=lax");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(fetcher).toHaveBeenCalledOnce();
});
it.each([webLogin, webChallenge])("rejects cross-origin, missing-origin and non-JSON web mutation", async handler => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  for (const origin of ["https://other.example", "null", "https://arcana-sense.com.evil.test"]) {
    const request = req(payload, false, origin); request.headers.set("X-Arcana-Session", "untrusted");
    expect((await handler(request)).status).toBe(403);
  }
  expect((await handler(req(payload, true))).status).toBe(403);
  for (const type of ["text/plain", "application/jsonp"]) {
    const request = req(); request.headers.set("content-type", type);
    expect((await handler(request)).status).toBe(415);
  }
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([nativeLogin, nativeChallenge, nativeConfig])("native mode rejects browser origins, fetch metadata and session cookies", async handler => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  expect((await handler(req())).status).toBe(403);
  const request = req(payload, true); request.headers.set("Sec-Fetch-Site", "same-origin");
  expect((await handler(request)).status).toBe(403);
  cookieGet.mockReturnValue({ value: "browser-session" });
  expect((await handler(req(payload, true))).status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});
it("returns native token without a cookie and forwards only credential and challenge", async () => {
  const fetcher = vi.fn(async () => Response.json({ token: "native-token", user: { id: 5, has_password: true } }));
  vi.stubGlobal("fetch", fetcher);
  const response = await nativeLogin(req({ ...payload, current_password: "existing-password", email: "victim@example.test", user: { id: 1 } }, true));
  expect(await response.json()).toEqual({ token: "native-token", user: { id: 5, has_password: true } });
  expect(response.headers.get("set-cookie")).toBeNull();
  const init = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(String(init[1].body))).toEqual(payload);
  expect(new Headers(init[1].headers).get("Authorization")).toBeNull();
});
it.each([webLogin, nativeLogin])("preserves an explicit refusal code without capturing a session", async handler => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "Taken", code: "google_taken" }, { status: 409 })));
  const response = await handler(req(payload, handler === nativeLogin));
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ detail: "Taken", code: "google_taken" });
  expect(response.headers.get("set-cookie")).toBeNull();
});
it.each([{}, [], { ...payload, credential: "" }, { ...payload, challenge: 4 }])("rejects malformed credential payload before upstream: %j", async body => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  expect((await webLogin(req(body))).status).toBeGreaterThanOrEqual(400);
  expect(fetcher).not.toHaveBeenCalled();
});
it("rejects malformed challenge JSON and passes a server nonce unchanged", async () => {
  const data = { challenge: "server-challenge", nonce: "server-nonce", client_id: "client.apps.googleusercontent.com" };
  const fetcher = vi.fn(async () => Response.json(data)); vi.stubGlobal("fetch", fetcher);
  const bad = req(); Object.defineProperty(bad, "json", { value: async () => { throw new SyntaxError(); } });
  expect((await webChallenge(bad)).status).toBe(400); expect(fetcher).not.toHaveBeenCalled();
  expect(await (await webChallenge(req({}))).json()).toEqual(data);
});
it.each([webConfig, nativeConfig])("passes disabled configuration without inventing a client ID", async handler => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ enabled: false, client_id: null })));
  const response = await handler(req({}, true));
  expect(response.status).toBe(200); expect(await response.json()).toEqual({ enabled: false, client_id: null });
  expect(response.headers.get("set-cookie")).toBeNull();
});
it("returns a controlled upstream error when Google configuration is unavailable", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Offline"); }));
  expect((await webConfig(req({}, true))).status).toBe(502);
});

it("a third-party address: the site keeps the letter's wait key in a cookie and sends back the way back", async () => {
  cookieGet.mockImplementation((name: string) => name === "arcana_wait" ? { value: "held-wait-key-from-an-earlier-letter" } : undefined);
  const fetcher = vi.fn(async () => Response.json({ ok: true, verification_sent: true, email: "ivan@mail.ru", wait: "wait-key-of-this-letter-000" }));
  vi.stubGlobal("fetch", fetcher);
  const response = await webLogin(req({ ...payload, back: "?return=pair" }));
  const body = await response.json();
  expect(body).toMatchObject({ verification_sent: true, email: "ivan@mail.ru", authenticated: false });
  expect(body).not.toHaveProperty("wait");
  expect(response.headers.get("set-cookie")).toContain("arcana_wait=wait-key-of-this-letter-000");
  const init = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(String(init[1].body))).toEqual({ ...payload, back: "?return=pair", wait: "held-wait-key-from-an-earlier-letter" });
});

it("the app links Google with its own session header only: never from a browser, the credential checked first", async () => {
  const fetcher = vi.fn(async () => Response.json({ ok: true })); vi.stubGlobal("fetch", fetcher);
  for (const handler of [nativeLinkChallenge, nativeLink, nativeUnlink]) expect((await handler(req(payload))).status).toBe(403);
  expect((await nativeLink(req({ credential: "", challenge: "x" }, true))).status).toBe(422);
  expect(fetcher).not.toHaveBeenCalled();
  const app = (body: unknown) => { const r = req(body, true); r.headers.set("X-Arcana-Session", "native-token"); return r; };
  expect((await nativeLink(app(payload))).status).toBe(200);
  const init = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(init[0]).toContain("/auth/google/link");
  expect(JSON.parse(String(init[1].body))).toEqual(payload);
  expect(new Headers(init[1].headers).get("Authorization")).toBe("Bearer native-token");
});
