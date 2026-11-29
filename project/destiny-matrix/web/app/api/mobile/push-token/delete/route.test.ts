import { afterEach, expect, it, vi } from "vitest";
const { cookieGet } = vi.hoisted(() => ({ cookieGet: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.ru" }), cookies: async () => ({ get: cookieGet }) }));
import { POST } from "./route";

const request = (headers: Record<string, string>) => new Request("https://0.0.0.0:3000/api/mobile/push-token/delete", {
  method: "POST", headers: { Host: "arcana-sense.ru", "Content-Type": "application/json", ...headers }, body: JSON.stringify({ token: "phone-token-1" }) });
afterEach(() => { vi.unstubAllGlobals(); cookieGet.mockReset(); });

it("takes the phone off after signing out, without any session and never with the site's cookie", async () => {
  cookieGet.mockReturnValue({ value: "site-session" });
  const fetch = vi.fn(async () => Response.json({ ok: true })); vi.stubGlobal("fetch", fetch);
  expect((await POST(request({ "X-Arcana-Client": "mobile" }))).status).toBe(200);
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toMatch(/\/mobile\/push-token\/delete$/);
  expect(new Headers(init.headers).get("Authorization")).toBeNull();
});

it("refuses a request that does not claim to be the app", async () => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  expect((await POST(request({ Origin: "https://other.example" }))).status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
});
