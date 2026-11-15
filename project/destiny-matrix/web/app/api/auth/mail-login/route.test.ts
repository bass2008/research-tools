import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "arcana-sense.ru" }), cookies: async () => ({ get: () => undefined }) }));
import { GET } from "./route";

const open = (token: string, to: string) => GET(new Request("https://0.0.0.0:3000/ru/account", {
  headers: { Host: "arcana-sense.ru", "x-arcana-mail-login": token, "x-arcana-mail-return": to } }));
afterEach(() => vi.unstubAllGlobals());

describe("sign-in link from a letter", () => {
  it("sets the session and goes back to the page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ token: "letter-session" })));
    const out = await open("t", "/ru/account?tab=profile");
    expect(out.status).toBe(303);
    expect(out.headers.get("location")).toBe("/ru/account?tab=profile");
    expect(out.headers.get("set-cookie")).toContain("letter-session");
  });
  it("keeps an expired link a plain visit and never leaves the site", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "old" }, { status: 400 })));
    const out = await open("t", "//evil.example/");
    expect(out.headers.get("location")).toBe("/");
    expect(out.headers.get("set-cookie")).toBeNull();
  });
});
