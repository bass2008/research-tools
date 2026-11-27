import { afterEach, describe, expect, it, vi } from "vitest";
const { cookieGet } = vi.hoisted(() => ({ cookieGet: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.ru" }), cookies: async () => ({ get: cookieGet }) }));
import { POST } from "./route";

const BODY = { app_version: "1.0.0 (1)", source: "rustore", install_id: "a83e3d46-0433-4965-a4e4-5d1b7c2f9e10" };

function request(headers: Record<string, string>) {
  return new Request("https://0.0.0.0:3000/api/mobile/visit", { method: "POST",
    headers: { Host: "arcana-sense.ru", "Content-Type": "application/json", ...headers }, body: JSON.stringify(BODY) });
}
const authorization = (fetch: ReturnType<typeof vi.fn>) => new Headers((fetch.mock.calls[0][1] as RequestInit).headers).get("Authorization");
afterEach(() => { vi.unstubAllGlobals(); cookieGet.mockReset(); });

describe("the app's visit", () => {
  it("goes through before a sign-in as a launch without an account", async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true })); vi.stubGlobal("fetch", fetch);
    expect((await POST(request({ "X-Arcana-Client": "mobile" }))).status).toBe(200);
    expect(authorization(fetch)).toBeNull();
  });
  it("never borrows the site's cookie for a request that is not the site's own page", async () => {
    cookieGet.mockReturnValue({ value: "site-session" });
    const fetch = vi.fn(async () => Response.json({ ok: true })); vi.stubGlobal("fetch", fetch);
    expect((await POST(request({ "X-Arcana-Client": "mobile", Origin: "https://other.example" }))).status).toBe(200);
    expect(authorization(fetch)).toBeNull();
  });
  it("carries the app's own session", async () => {
    const fetch = vi.fn(async () => Response.json({ ok: true })); vi.stubGlobal("fetch", fetch);
    expect((await POST(request({ "X-Arcana-Client": "mobile", "X-Arcana-Session": "app-session" }))).status).toBe(200);
    expect(authorization(fetch)).toBe("Bearer app-session");
  });
  it("refuses another site that does not even claim to be the app", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await POST(request({ Origin: "https://other.example" }))).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
});
