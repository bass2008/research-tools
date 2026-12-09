import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.com" }), cookies: async () => ({ get: () => ({ value: "site-session" }) }) }));
import { POST } from "./route";

const BODY = { store: "google", reason: "server_off", country: "NL", app_version: "1.1.1" };
function request(headers: Record<string, string>, body: string = JSON.stringify(BODY)) {
  return new Request("https://0.0.0.0:3000/api/mobile/billing/unavailable", { method: "POST",
    headers: { Host: "arcana-sense.com", "Content-Type": "application/json", ...headers }, body });
}
afterEach(() => { vi.unstubAllGlobals(); });

describe("the app's payment failure", () => {
  it("reaches the API with its body and without any session, from the app", async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true, emailed: true })); vi.stubGlobal("fetch", fetch);
    const response = await POST(request({ "X-Arcana-Client": "mobile" }));
    expect(response.status).toBe(200);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/mobile\/billing\/unavailable$/);
    expect(JSON.parse(String(init.body))).toEqual(BODY);
    expect(new Headers(init.headers).get("Authorization")).toBeNull();
  });
  it("refuses another site that does not claim to be the app", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await POST(request({ Origin: "https://other.example" }))).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("takes JSON only", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await POST(request({ "X-Arcana-Client": "mobile", "Content-Type": "text/plain" }, "x"))).status).toBe(415);
    expect(fetch).not.toHaveBeenCalled();
  });
});
