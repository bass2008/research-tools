import { afterEach, beforeEach, expect, it, vi } from "vitest";
const { cookieGet } = vi.hoisted(() => ({ cookieGet: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.com" }), cookies: async () => ({ get: cookieGet }) }));
import { POST as start } from "../auth/vk/start/route";
import { GET as callback } from "../auth/vk/callback/route";
import { GET as config } from "../auth/vk/config/route";
import { POST as nativeLogin } from "../mobile/auth/vk/route";
import { POST as nativeChallenge } from "../mobile/auth/vk/challenge/route";
import { GET as nativeConfig } from "../mobile/auth/vk/config/route";
import { POST as emailRoute } from "../auth/vk/email/route";
import { POST as waitRoute } from "../auth/wait/route";
import { POST as registerRoute } from "../auth/register/route";
import { POST as nativeWaitRoute } from "../mobile/auth/wait/route";
import { POST as linkRoute } from "../auth/vk/link/confirm/route";
import { DELETE as unlinkRoute } from "../auth/vk/link/route";
import { POST as nativeEmail } from "../mobile/auth/vk/email/route";
import { POST as nativeAttach, DELETE as nativeDetach } from "../mobile/auth/vk/link/route";
import { GET as pendingRoute } from "../auth/vk/pending/route";
import { VK_FLOW_COOKIE, VK_TICKET_COOKIE } from "./vkAuth";
import { WAIT_COOKIE as VK_WAIT_COOKIE } from "./letterWait";

beforeEach(() => cookieGet.mockReturnValue(undefined));
afterEach(() => { vi.unstubAllGlobals(); cookieGet.mockReset(); });

const paths = { back: "/ru/account", deletion: "/ru/account/delete", from: "/ru/login?order=arcana-1-0123abcd" };
const AUTHORIZE = "https://id.vk.ru/authorize?client_id=1&state=s";

function startReq(body: unknown = paths, origin = "https://arcana-sense.com") {
  return new Request("https://0.0.0.0:3000/api/auth/vk/start", { method: "POST", headers: {
    Host: "arcana-sense.com", Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
function back(query: string) {
  return new Request(`https://0.0.0.0:3000/api/auth/vk/callback?${query}`, { headers: { Host: "arcana-sense.com", "Accept-Language": "ru" } });
}
function flow(value: Record<string, unknown> = { challenge: "flow-key", ...paths }) {
  cookieGet.mockImplementation((name: string) => name === VK_FLOW_COOKIE
    ? { value: Buffer.from(JSON.stringify(value)).toString("base64url") } : undefined);
}

const PARAMS = { client_id: "54915116", redirect_uri: "https://arcana-sense.com/api/auth/vk/callback", state: "s",
  code_challenge: "c", scope: "vkid.personal_info email" };

it("start keeps the flow key in an HttpOnly cookie and gives the page only the VK link and SDK parameters", async () => {
  const fetcher = vi.fn(async () => Response.json({ challenge: "flow-key", url: AUTHORIZE, params: PARAMS }));
  vi.stubGlobal("fetch", fetcher);
  const response = await start(startReq());
  expect(await response.json()).toEqual({ url: AUTHORIZE, params: PARAMS });
  const cookie = response.headers.get("set-cookie") ?? "";
  expect(cookie).toContain(`${VK_FLOW_COOKIE}=`);
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("Path=/api/auth/vk");
  expect(cookie).not.toContain("flow-key");
  expect(String((fetcher.mock.calls[0] as unknown as [string])[0])).toMatch(/\/api\/auth\/vk\/challenge$/);
});

it("start refuses foreign origins, outside return paths and a foreign authorize link", async () => {
  const fetcher = vi.fn(async () => Response.json({ challenge: "flow-key", url: "https://evil.example/authorize", params: PARAMS }));
  vi.stubGlobal("fetch", fetcher);
  expect((await start(startReq(paths, "https://other.example"))).status).toBe(403);
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", 5])
    expect((await start(startReq({ ...paths, back: bad }))).status).toBe(422);
  expect(fetcher).not.toHaveBeenCalled();
  const response = await start(startReq());
  expect(response.status).toBe(502);
  expect(response.headers.get("set-cookie")).toBeNull();
  fetcher.mockImplementation(async () => Response.json({ challenge: "flow-key", url: AUTHORIZE,
    params: { ...PARAMS, redirect_uri: "https://evil.example/cb" } }));
  expect((await start(startReq())).status).toBe(502);
});

it("callback signs in, clears the flow and opens the destination", async () => {
  flow();
  const fetcher = vi.fn(async () => Response.json({ token: "session-secret", user: { id: 5 } }));
  vi.stubGlobal("fetch", fetcher);
  const response = await callback(back("code=c1&state=s1&device_id=d1&type=code_v2"));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/ru/account");
  const cookies = response.headers.get("set-cookie") ?? "";
  expect(cookies).toContain("session-secret");
  expect(cookies).toMatch(new RegExp(`${VK_FLOW_COOKIE}=;`));
  const init = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(String(init[1].body))).toEqual({ challenge: "flow-key", state: "s1", code: "c1", device_id: "d1" });
});

it("callback sends an account waiting for deletion to its restore page", async () => {
  flow();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ token: "restore-only", deletion: { delete_at: "2026-12-22" } })));
  expect((await callback(back("code=c&state=s&device_id=d"))).headers.get("location")).toBe("/ru/account/delete");
});

it.each([
  [{ code: "vk_password_only" }, "vk_password_only"], [{ code: "vk_other_link" }, "vk_other_link"],
  [{ code: "<script>" }, "vk_failed"], [{}, "vk_failed"],
])("callback returns API refusal %j to the form as a code", async (body, code) => {
  flow();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "x", ...body }, { status: 422 })));
  const response = await callback(back("code=c&state=s&device_id=d"));
  expect(response.headers.get("location")).toBe(`/ru/login?order=arcana-1-0123abcd&vkid=${code}`);
  expect(response.headers.get("set-cookie")).not.toContain("arcana_session");
});

it("closing the VK window returns silently; other VK errors and lost flows say so", async () => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  flow();
  expect((await callback(back("error=access_denied&state=s"))).headers.get("location")).toBe(paths.from);
  expect((await callback(back("error=server_error&state=s"))).headers.get("location")).toBe(`${paths.from}&vkid=vk_invalid`);
  flow({ challenge: "flow-key", ...paths, back: "https://evil.example" });
  expect((await callback(back("code=c&state=s&device_id=d"))).headers.get("location")).toBe("/ru/login?vkid=vk_invalid");
  cookieGet.mockReturnValue(undefined);
  expect((await callback(back("code=c&state=s&device_id=d"))).headers.get("location")).toBe("/ru/login?vkid=vk_invalid");
  expect(fetcher).not.toHaveBeenCalled();
});

it("config is a plain read of the API switch", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ enabled: false })));
  expect(await (await config(new Request("https://0.0.0.0:3000/api/auth/vk/config", { headers: { Host: "arcana-sense.com" } }))).json())
    .toEqual({ enabled: false });
});

function nativeReq(body: unknown = {}, headers: Record<string, string> = {}) {
  return new Request("https://0.0.0.0:3000/api/mobile/auth/vk", { method: "POST", headers: {
    Host: "arcana-sense.com", "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
}

it.each([nativeLogin, nativeChallenge, nativeConfig, nativeAttach, nativeDetach])("native VK routes refuse browsers and browser sessions", async (handler) => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  expect((await handler(nativeReq({}, { Origin: "https://arcana-sense.com" }))).status).toBe(403);
  expect((await handler(nativeReq({}, { "Sec-Fetch-Site": "same-origin" }))).status).toBe(403);
  cookieGet.mockReturnValue({ value: "browser-session" });
  expect((await handler(nativeReq())).status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});

it("native challenge asks for the Android application and login returns the token in the body", async () => {
  const fetcher = vi.fn(async (url: string) => String(url).endsWith("/auth/vk/challenge")
    ? Response.json({ challenge: "k", url: AUTHORIZE, params: PARAMS })
    : Response.json({ token: "native-token", user: { id: 5 } }));
  vi.stubGlobal("fetch", fetcher);
  await nativeChallenge(nativeReq());
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ platform: "android" });
  const response = await nativeLogin(nativeReq({ challenge: "k", state: "s", code: "c", device_id: "d", user: { id: 1 } }));
  expect(await response.json()).toEqual({ token: "native-token", user: { id: 5 } });
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(JSON.parse(String((fetcher.mock.calls[1] as unknown as [string, RequestInit])[1].body)))
    .toEqual({ challenge: "k", state: "s", code: "c", device_id: "d" });
  expect((await nativeLogin(nativeReq({ challenge: "k", state: "s", code: "", device_id: "d" }))).status).toBe(422);
});

it("the app links and unlinks VK ID for its own session", async () => {
  const fetcher = vi.fn(async (url: string) => String(url).endsWith("/auth/vk/link/challenge")
    ? Response.json({ challenge: "k", url: AUTHORIZE, params: PARAMS }) : Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetcher);
  expect((await nativeAttach(nativeReq())).status).toBe(401);
  expect(fetcher).not.toHaveBeenCalled();
  const session = { "X-Arcana-Session": "app-token" };
  expect(await (await nativeAttach(nativeReq({}, session))).json()).toEqual({ challenge: "k", url: AUTHORIZE, params: PARAMS });
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toMatch(/\/auth\/vk\/link\/challenge$/);
  expect(JSON.parse(String(init.body))).toEqual({ platform: "android" });
  expect((init.headers as Record<string, string>).Authorization).toBe("Bearer app-token");
  expect(await (await nativeDetach(nativeReq({}, session))).json()).toEqual({ ok: true });
  const [detachUrl, detach] = fetcher.mock.calls[1] as unknown as [string, RequestInit];
  expect(detachUrl).toMatch(/\/auth\/vk\/link$/);
  expect(detach.method).toBe("DELETE");
});

it("native config reads the Android switch", async () => {
  const fetcher = vi.fn(async () => Response.json({ enabled: true }));
  vi.stubGlobal("fetch", fetcher);
  const response = await nativeConfig(new Request("https://0.0.0.0:3000/api/mobile/auth/vk/config", { headers: { Host: "arcana-sense.com" } }));
  expect(await response.json()).toEqual({ enabled: true });
  expect(String((fetcher.mock.calls[0] as unknown as [string])[0])).toMatch(/\/auth\/vk\/config\?platform=android$/);
});

it("callback parks the ticket of a new person and opens the «Данные из VK ID» step with the email choice", async () => {
  flow();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "x", code: "vk_email_required", ticket: "ticket-from-api" }, { status: 409 })));
  const response = await callback(back("code=c&state=s&device_id=d"));
  expect(response.headers.get("location"))
    .toBe(`/ru/vk-data?next=${encodeURIComponent(paths.back)}&from=${encodeURIComponent(paths.from)}`);
  const cookies = response.headers.get("set-cookie") ?? "";
  expect(cookies).toContain(`${VK_TICKET_COOKIE}=ticket-from-api`);
  expect(cookies).toContain("HttpOnly");
});

function postJson(url: string, body: unknown, origin = "https://arcana-sense.com") {
  return new Request(url, { method: "POST", headers: { Host: "arcana-sense.com", Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body) });
}

it("email step sends the parked ticket, keeps the session in a cookie and drops the ticket", async () => {
  cookieGet.mockImplementation((name: string) => name === VK_TICKET_COOKIE ? { value: "parked" } : undefined);
  const fetcher = vi.fn(async () => Response.json({ token: "session-secret", user: { id: 9 } }));
  vi.stubGlobal("fetch", fetcher);
  const response = await emailRoute(postJson("https://0.0.0.0:3000/api/auth/vk/email", { email: "new@yandex.ru", back: "?order=x" }));
  expect(await response.json()).toEqual({ authenticated: true, user: { id: 9 } });
  const cookies = response.headers.get("set-cookie") ?? "";
  expect(cookies).toContain("session-secret");
  expect(cookies).toMatch(new RegExp(`${VK_TICKET_COOKIE}=;`));
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)))
    .toEqual({ ticket: "parked", email: "new@yandex.ru", back: "?order=x", save_birth: false, create_matrix: false });
});

it("email step carries the VK date choice to the API and refuses a malformed one", async () => {
  cookieGet.mockImplementation((name: string) => name === VK_TICKET_COOKIE ? { value: "parked" } : undefined);
  const fetcher = vi.fn(async () => Response.json({ ok: true, verification_sent: true, email: "new@yandex.ru" }));
  vi.stubGlobal("fetch", fetcher);
  await emailRoute(postJson("https://0.0.0.0:3000/api/auth/vk/email", { email: "new@yandex.ru", save_birth: false, create_matrix: true }));
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)))
    .toMatchObject({ save_birth: false, create_matrix: true });
  const bad = await emailRoute(postJson("https://0.0.0.0:3000/api/auth/vk/email", { email: "new@yandex.ru", save_birth: "yes" }));
  expect(bad.status).toBe(422);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("email step without a ticket or from another origin is refused before the API", async () => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  expect((await emailRoute(postJson("https://0.0.0.0:3000/api/auth/vk/email", { email: "a@b.ru" }))).status).toBe(401);
  cookieGet.mockImplementation((name: string) => name === VK_TICKET_COOKIE ? { value: "parked" } : undefined);
  expect((await emailRoute(postJson("https://0.0.0.0:3000/api/auth/vk/email", { email: "a@b.ru" }, "https://evil.example"))).status).toBe(403);
  expect((await linkRoute(postJson("https://0.0.0.0:3000/api/auth/vk/link/confirm", { token: "t" }, "https://evil.example"))).status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});

it("link confirmation from the letter signs in with a session cookie", async () => {
  const fetcher = vi.fn(async () => Response.json({ token: "linked-session", user: { id: 5 } }));
  vi.stubGlobal("fetch", fetcher);
  const response = await linkRoute(postJson("https://0.0.0.0:3000/api/auth/vk/link/confirm", { token: "letter-token" }));
  expect(response.headers.get("set-cookie")).toContain("linked-session");
  expect(String((fetcher.mock.calls[0] as unknown as [string])[0])).toMatch(/\/auth\/vk\/link\/confirm$/);
});

it("native email step forwards the app's ticket and returns the token in the body", async () => {
  const fetcher = vi.fn(async () => Response.json({ token: "native-token", user: { id: 5 } }));
  vi.stubGlobal("fetch", fetcher);
  const response = await nativeEmail(nativeReq({ ticket: "app-ticket", email: "new@yandex.ru" }));
  expect(await response.json()).toEqual({ token: "native-token", user: { id: 5 } });
  expect(response.headers.get("set-cookie")).toBeNull();
});

it("unlink goes to the API with the session and refuses foreign origins", async () => {
  cookieGet.mockImplementation((name: string) => name === "arcana_session" || name.includes("session") ? { value: "session-token" } : undefined);
  const fetcher = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetcher);
  const request = (origin: string) => new Request("https://0.0.0.0:3000/api/auth/vk/link", { method: "DELETE", headers: { Host: "arcana-sense.com", Origin: origin } });
  expect((await unlinkRoute(request("https://evil.example"))).status).toBe(403);
  expect(await (await unlinkRoute(request("https://arcana-sense.com"))).json()).toEqual({ ok: true });
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toMatch(/\/auth\/vk\/link$/);
  expect(init.method).toBe("DELETE");
});

// regression 22.11: a lost ticket answered in English on the Russian form
it("email step without a ticket answers in the page's language", async () => {
  vi.stubGlobal("fetch", vi.fn());
  const request = new Request("https://0.0.0.0:3000/api/auth/vk/email", { method: "POST", headers: { Host: "arcana-sense.com",
    Origin: "https://arcana-sense.com", "Content-Type": "application/json", "Accept-Language": "ru" }, body: JSON.stringify({ email: "a@b.ru" }) });
  const body = await (await emailRoute(request)).json();
  expect(body.detail).toMatch(/[А-Яа-я]/);
  expect(body.messages.en).toMatch(/^VK ID sign-in/);
});

it("a sign-in with a VK birth date and an empty «Моя дата» opens the «Данные из VK ID» step first", async () => {
  flow();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ token: "session", user: { id: 5 }, vk_birth: { birth: "1993-03-31", sex: "m" } })));
  const response = await callback(back("code=c&state=s&device_id=d"));
  // the step keeps the sign-in form's address: it relocalizes the way on and keeps «return», «order», «reading»
  expect(response.headers.get("location"))
    .toBe(`/ru/vk-data?next=%2Fru%2Faccount&from=${encodeURIComponent(paths.from)}`);
  expect(response.headers.get("set-cookie")).toContain("session");
});

it("the email step learns VK's own address from the parked ticket, never from the address bar", async () => {
  cookieGet.mockImplementation((name: string) => name === VK_TICKET_COOKIE ? { value: "parked" } : undefined);
  const fetcher = vi.fn(async () => Response.json({ email: "sergey@vk.com" }));
  vi.stubGlobal("fetch", fetcher);
  const response = await pendingRoute(new Request("https://0.0.0.0:3000/api/auth/vk/pending", { headers: { Host: "arcana-sense.com" } }));
  expect(await response.json()).toEqual({ email: "sergey@vk.com" });
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ ticket: "parked" });
  cookieGet.mockReturnValue(undefined);
  expect(await (await pendingRoute(new Request("https://0.0.0.0:3000/api/auth/vk/pending", { headers: { Host: "arcana-sense.com" } }))).json())
    .toEqual({ pending: false, email: null, birth: null, sex: null });
});

it("a sent letter hides its wait key from the page and keeps it in an HttpOnly cookie", async () => {
  cookieGet.mockImplementation((name: string) => name === VK_TICKET_COOKIE ? { value: "parked" } : undefined);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true, verification_sent: true, email: "new@yandex.ru", wait: "wait-key-from-api" })));
  const response = await emailRoute(postJson("https://0.0.0.0:3000/api/auth/vk/email", { email: "new@yandex.ru" }));
  expect(await response.json()).toEqual({ ok: true, verification_sent: true, email: "new@yandex.ru", authenticated: false });
  const cookies = response.headers.get("set-cookie") ?? "";
  expect(cookies).toContain(`${VK_WAIT_COOKIE}=wait-key-from-api`);
  expect(response.headers.getSetCookie().find(c => c.startsWith(`${VK_WAIT_COOKIE}=`))).toMatch(/HttpOnly/i);
  expect(cookies).toMatch(new RegExp(`${VK_TICKET_COOKIE}=;`));
});

it("the waiting form asks with its cookie, signs in once the letter is opened and drops the key", async () => {
  cookieGet.mockImplementation((name: string) => name === VK_WAIT_COOKIE ? { value: "wait-key" } : undefined);
  const fetcher = vi.fn(async () => Response.json({ waiting: true }));
  vi.stubGlobal("fetch", fetcher);
  const waiting = await waitRoute(postJson("https://0.0.0.0:3000/api/auth/wait", {}));
  expect(await waiting.json()).toEqual({ waiting: true, authenticated: false });
  expect(waiting.headers.get("set-cookie") ?? "").not.toContain(VK_WAIT_COOKIE);
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ wait: "wait-key" });
  fetcher.mockImplementation(async () => Response.json({ token: "session-secret", user: { id: 9 } }));
  const signed = await waitRoute(postJson("https://0.0.0.0:3000/api/auth/wait", {}));
  expect(await signed.json()).toEqual({ authenticated: true, user: { id: 9 } });
  const cookies = signed.headers.get("set-cookie") ?? "";
  expect(cookies).toContain("session-secret");
  expect(cookies).toMatch(new RegExp(`${VK_WAIT_COOKIE}=;`));
});

it("waiting without a key or from another origin never reaches the API", async () => {
  const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
  cookieGet.mockImplementation(() => undefined);
  expect((await waitRoute(postJson("https://0.0.0.0:3000/api/auth/wait", {}))).status).toBe(400);
  cookieGet.mockImplementation((name: string) => name === VK_WAIT_COOKIE ? { value: "wait-key" } : undefined);
  expect((await waitRoute(postJson("https://0.0.0.0:3000/api/auth/wait", {}, "https://evil.example"))).status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});

it("the registration letter keeps its wait key in the same cookie: the sign-up page waits like the VK form", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true, verification_sent: true, email: "new@yandex.ru", wait: "signup-wait-key" })));
  const response = await registerRoute(postJson("https://0.0.0.0:3000/api/auth/register", { email: "new@yandex.ru", password: "secret123" }));
  expect(await response.json()).toEqual({ ok: true, verification_sent: true, email: "new@yandex.ru", authenticated: false });
  const kept = response.headers.getSetCookie().find(c => c.startsWith(`${VK_WAIT_COOKIE}=signup-wait-key`)) ?? "";
  expect(kept).toMatch(/HttpOnly/i);
  expect(kept).toMatch(/Path=\/api\/auth(;|$)/i);
});

it("a repeated letter from this browser hands the held wait key to the API, so either letter signs the page in", async () => {
  const held = "h".repeat(43);
  cookieGet.mockImplementation((name: string) => name === VK_WAIT_COOKIE ? { value: held } : name === VK_TICKET_COOKIE ? { value: "parked" } : undefined);
  const fetcher = vi.fn(async () => Response.json({ ok: true, verification_sent: true, email: "new@yandex.ru", wait: held }));
  vi.stubGlobal("fetch", fetcher);
  await emailRoute(postJson("https://0.0.0.0:3000/api/auth/vk/email", { email: "new@yandex.ru" }));
  await registerRoute(postJson("https://0.0.0.0:3000/api/auth/register", { email: "new@yandex.ru", password: "secret123" }));
  await registerRoute(postJson("https://0.0.0.0:3000/api/auth/register", { email: "new@yandex.ru", password: "secret123", purchase: true }));
  const sent = fetcher.mock.calls.map(call => JSON.parse(String((call as unknown as [string, RequestInit])[1].body)));
  expect(sent.map(body => body.wait)).toEqual([held, held, undefined]);
});

it("the app asks with the key in the body and only as a native request", async () => {
  const fetcher = vi.fn(async () => Response.json({ waiting: true }));
  vi.stubGlobal("fetch", fetcher);
  expect(await (await nativeWaitRoute(nativeReq({ wait: "w".repeat(43) }))).json()).toEqual({ waiting: true });
  expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ wait: "w".repeat(43) });
  expect((await nativeWaitRoute(nativeReq({ wait: "short" }))).status).toBe(422);
  expect((await nativeWaitRoute(nativeReq({ wait: "w".repeat(43) }, { origin: "https://evil.example" }))).status).toBe(403);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
