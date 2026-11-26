import { afterEach, beforeEach, expect, it, vi } from "vitest";
const { cookieGet } = vi.hoisted(() => ({ cookieGet: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.com" }), cookies: async () => ({ get: cookieGet }) }));
import { POST as start } from "../auth/google/start/route";
import { GET as callbackGet, POST as callbackPost } from "../auth/google/callback/route";
import { GOOGLE_ANSWER_COOKIE, GOOGLE_FLOW_COOKIE } from "./googleAuth";
import { SESSION_COOKIE } from "./upstream";

const CLIENT = "123-arcana.apps.googleusercontent.com";
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

beforeEach(() => cookieGet.mockReturnValue(undefined));
afterEach(() => { vi.unstubAllGlobals(); cookieGet.mockReset(); });

function jar(values: Record<string, string>) {
  cookieGet.mockImplementation((name: string) => name in values ? { value: values[name] } : undefined);
}
function startReq(body: unknown = { back: "/ru/account" }, origin = "https://arcana-sense.com") {
  return new Request("https://0.0.0.0:3000/api/auth/google/start", { method: "POST", headers: {
    Host: "arcana-sense.com", Origin: origin, "Content-Type": "application/json", "Accept-Language": "ru" }, body: JSON.stringify(body) });
}
function fromGoogle(fields: Record<string, string>) {
  return new Request("https://0.0.0.0:3000/api/auth/google/callback", { method: "POST", headers: {
    Host: "arcana-sense.com", Origin: "https://accounts.google.com", "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(fields).toString() });
}
const back = () => new Request("https://0.0.0.0:3000/api/auth/google/callback", { headers: { Host: "arcana-sense.com", "Accept-Language": "ru" } });
const flow = { challenge: "one-use-challenge", state: "the-state", back: "/ru/account" };

it("start asks the API for the session's link challenge and sends the page to Google's account choice", async () => {
  jar({ [SESSION_COOKIE]: "session-secret" });
  const fetcher = vi.fn(async (..._args: unknown[]) => Response.json({ challenge: "one-use-challenge", nonce: "the-nonce", client_id: CLIENT }));
  vi.stubGlobal("fetch", fetcher);
  const response = await start(startReq());
  const { url } = await response.json() as { url: string };
  const sent = new URL(url);
  expect(sent.origin + sent.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  expect(Object.fromEntries(sent.searchParams)).toMatchObject({ client_id: CLIENT, nonce: "the-nonce",
    redirect_uri: "https://arcana-sense.com/api/auth/google/callback", response_type: "id_token",
    response_mode: "form_post", scope: "openid email", prompt: "select_account" });
  expect(url).not.toContain("one-use-challenge");
  const cookie = response.headers.get("set-cookie") ?? "";
  expect(cookie).toContain(`${GOOGLE_FLOW_COOKIE}=`);
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("Path=/api/auth/google");
  const saved = JSON.parse(Buffer.from(cookie.split(`${GOOGLE_FLOW_COOKIE}=`)[1].split(";")[0], "base64url").toString());
  expect(saved).toEqual({ challenge: "one-use-challenge", state: sent.searchParams.get("state"), back: "/ru/account" });
  const [target, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(String(target)).toMatch(/\/api\/auth\/google\/link\/challenge$/);
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer session-secret");
});

it("start refuses foreign origins, outside return paths and a foreign client", async () => {
  jar({ [SESSION_COOKIE]: "session-secret" });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ challenge: "c", nonce: "n", client_id: "evil.example" })));
  expect((await start(startReq({ back: "/ru/account" }, "https://other.example"))).status).toBe(403);
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", 5]) expect((await start(startReq({ back: bad }))).status).toBe(422);
  expect((await start(startReq())).status).toBe(502);
});

it("Google's cross-site post keeps its answer for the same-site visit it is bounced to, without calling the API", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const response = await callbackPost(fromGoogle({ id_token: "google-id-token", state: "the-state" }));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/api/auth/google/callback");
  const cookie = response.headers.get("set-cookie") ?? "";
  expect(cookie).toContain(`${GOOGLE_ANSWER_COOKIE}=`);
  expect(cookie).toContain("HttpOnly");
  expect(fetcher).not.toHaveBeenCalled();
});

it("the bounced visit links with the session and the flow's challenge, then returns to the cabinet", async () => {
  jar({ [SESSION_COOKIE]: "session-secret", [GOOGLE_FLOW_COOKIE]: encode(flow),
    [GOOGLE_ANSWER_COOKIE]: encode({ id_token: "google-id-token", state: "the-state" }) });
  const fetcher = vi.fn(async (..._args: unknown[]) => Response.json({ ok: true, google: { email: "owner@gmail.com" } }));
  vi.stubGlobal("fetch", fetcher);
  const response = await callbackGet(back());
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/ru/account");
  const [target, init] = fetcher.mock.calls[0] as [string, RequestInit];
  expect(String(target)).toMatch(/\/api\/auth\/google\/link$/);
  expect(JSON.parse(String(init.body))).toEqual({ credential: "google-id-token", challenge: "one-use-challenge" });
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer session-secret");
  // both flow cookies end with the visit
  expect((response.headers.get("set-cookie") ?? "").match(/Max-Age=0/g)?.length).toBe(2);
});

it.each([
  ["another browser's state", { id_token: "t", state: "other" }, "/ru/account?google=google_invalid"],
  ["closed Google window", { error: "access_denied", state: "the-state" }, "/ru/account"],
  ["Google's own failure", { error: "server_error", state: "the-state" }, "/ru/account?google=google_failed"],
])("%s returns to the cabinet without asking the API", async (_name, answer, location) => {
  jar({ [SESSION_COOKIE]: "s", [GOOGLE_FLOW_COOKIE]: encode(flow), [GOOGLE_ANSWER_COOKIE]: encode(answer) });
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect((await callbackGet(back())).headers.get("location")).toBe(location);
  expect(fetcher).not.toHaveBeenCalled();
});

it("a refusal of the API comes back as its code, an expired flow as google_invalid", async () => {
  jar({ [SESSION_COOKIE]: "s", [GOOGLE_FLOW_COOKIE]: encode(flow), [GOOGLE_ANSWER_COOKIE]: encode({ id_token: "t", state: "the-state" }) });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "taken", code: "google_taken" }, { status: 409 })));
  expect((await callbackGet(back())).headers.get("location")).toBe("/ru/account?google=google_taken");
  jar({});
  expect((await callbackGet(back())).headers.get("location")).toMatch(/\/account\?google=google_invalid$/);
});
