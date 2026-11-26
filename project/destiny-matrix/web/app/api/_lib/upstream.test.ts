import { afterEach, describe, expect, it, vi } from "vitest";

const { cookieGet } = vi.hoisted(() => ({ cookieGet: vi.fn() }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: `arcana-sense.${process.env.NEXT_PUBLIC_SITE_LANG === "en" ? "com" : "ru"}`, "x-arcana-path": "/api/test" }),
  cookies: async () => ({ get: cookieGet }),
}));

import { forward, trustedClientIp } from "./upstream";
import { POST as pulse } from "../pulse/route";

function stubUpstream() {
  const spy = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", spy);
  return spy;
}

afterEach(() => {
  vi.unstubAllGlobals();
  cookieGet.mockReset();
});

describe("доверенный IP в цепочке nginx → BFF → API", () => {
  it("replaces a forged RU context with the COM Host, even when Russian is selected", async () => {
    const spy = stubUpstream();
    const source = new Request("https://arcana-sense.com/api/payments/start", {
      headers: {
        "Accept-Language": "ru",
        "X-Arcana-Site-Origin": "https://arcana-sense.ru",
        "X-Forwarded-Host": "arcana-sense.ru",
      },
    });
    await forward("/payments/start", { source });
    const headers = new Headers(spy.mock.calls[0][1]?.headers);
    expect(headers.get("X-Arcana-Site-Origin")).toBe("https://arcana-sense.com");
    expect(headers.get("Accept-Language")).toBe("ru");
    expect(headers.get("X-Forwarded-Host")).toBeNull();
  });

  it("forwards a supported request language independently of the session", async () => {
    const spy = stubUpstream();
    const source = new Request("https://arcana-sense.com/api/tariffs", {
      headers: { "Accept-Language": "de-DE,en-US;q=0.8,ru;q=0.5" },
    });
    await forward("/tariffs", { source });
    expect(new Headers(spy.mock.calls[0][1]?.headers).get("accept-language")).toBe("en");
  });

  it("передаёт X-Real-IP от nginx и не переносит поддельный X-Forwarded-For", async () => {
    const spy = stubUpstream();
    const source = new Request("https://arcana-sense.ru/api/auth/login", {
      headers: {
        "X-Real-IP": "40.69.0.186",
        "X-Forwarded-For": "203.0.113.77, 40.69.0.186",
      },
    });

    expect(trustedClientIp(source)).toBe("40.69.0.186");
    await forward("/auth/login", { method: "POST", body: {}, source });

    const [, init] = spy.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get("x-real-ip")).toBe("40.69.0.186");
    expect(headers.get("x-forwarded-for")).toBeNull();
  });

  it("не отправляет заголовок, если вместо IP пришёл мусор", async () => {
    const spy = stubUpstream();
    const source = new Request("https://arcana-sense.ru/api/auth/login", {
      headers: {
        "X-Real-IP": "not-an-ip",
        "X-Forwarded-For": "203.0.113.77",
      },
    });

    expect(trustedClientIp(source)).toBeNull();
    await forward("/auth/login", { method: "POST", body: {}, source });

    const [, init] = spy.mock.calls[0];
    expect(new Headers(init?.headers).get("x-real-ip")).toBeNull();
  });
});

describe("необязательная сессия BFF", () => {
  it("accepts a native session without overwriting Basic Auth at the edge", async () => {
    const spy = stubUpstream();
    const source = new Request("https://arcana-sense.com/api/auth/me", { headers: {
      "X-Arcana-Session": "mobile-jwt", Authorization: "Basic dGVzdDp0ZXN0",
    } });
    await forward("/auth/me", { auth: true, source });
    expect(new Headers(spy.mock.calls[0][1]?.headers).get("authorization")).toBe("Bearer mobile-jwt");
  });

  it("prefers a cookie over a conflicting native credential", async () => {
    const spy = stubUpstream();
    cookieGet.mockReturnValue({ value: "cookie-jwt" });
    const source = new Request("https://arcana-sense.com/api/auth/me", { headers: { "X-Arcana-Session": "mobile-jwt" } });
    await forward("/auth/me", { auth: true, source });
    expect(new Headers(spy.mock.calls[0][1]?.headers).get("authorization")).toBe("Bearer cookie-jwt");
  });

  it("does not treat a rejected native credential as authenticated", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "Invalid token" }, { status: 401 })));
    const source = new Request("https://arcana-sense.com/api/auth/me", { headers: { "X-Arcana-Session": "expired" } });
    expect((await forward("/auth/me", { auth: true, source })).status).toBe(401);
  });

  it("передаёт JWT авторизованного pulse", async () => {
    const spy = stubUpstream();
    cookieGet.mockReturnValue({ value: "signed-session" });

    await forward("/pulse", { method: "POST", body: {}, optionalAuth: true });

    const [, init] = spy.mock.calls[0];
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer signed-session");
  });

  it("не отклоняет pulse гостя", async () => {
    const spy = stubUpstream();
    cookieGet.mockReturnValue(undefined);

    const answer = await forward("/pulse", { method: "POST", body: {}, optionalAuth: true });

    expect(answer.status).toBe(200);
    const [, init] = spy.mock.calls[0];
    expect(new Headers(init?.headers).get("authorization")).toBeNull();
  });
});

describe("страна посетителя (docs/user-country-ip.md)", () => {
  it("passes the API country header to the browser, also on a refusal", async () => {
    for (const status of [200, 403]) {
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ enabled: false }, { status, headers: { "X-Arcana-Country": "RU" } })));
      const answer = await forward("/auth/google/config", { source: new Request("https://arcana-sense.ru/api/auth/google/config") });
      expect(answer.headers.get("x-arcana-country")).toBe("RU");
    }
  });

  it("adds no country where the API did not name one", async () => {
    stubUpstream();
    expect((await forward("/tariffs")).headers.get("x-arcana-country")).toBeNull();
  });

  it("the pulse carries the visitor's address, not the BFF's, and returns the country", async () => {
    const spy = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      Response.json({ ok: true }, { headers: { "X-Arcana-Country": "KZ" } }));
    vi.stubGlobal("fetch", spy);
    const answer = await pulse(new Request("https://arcana-sense.ru/api/pulse", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": "2.132.0.1" },
      body: JSON.stringify({ visitor: "visitor-1", path: "/" }),
    }));
    expect(new Headers(spy.mock.calls[0][1]?.headers).get("x-real-ip")).toBe("2.132.0.1");
    expect(answer.headers.get("x-arcana-country")).toBe("KZ");
  });
});

describe("источник попытки для журнала безопасности", () => {
  it("marks the app by its header or its own routes, the site otherwise", async () => {
    for (const [url, extra, expected] of [
      ["https://arcana-sense.ru/api/auth/reset/request", { "X-Arcana-Client": "mobile" }, "mobile"],
      ["https://arcana-sense.ru/api/mobile/auth/login", {}, "mobile"],
      ["https://arcana-sense.ru/api/auth/register", { "User-Agent": "Mozilla/5.0 (Linux; Android 15) ArcanaSenseApp/1" }, "mobile"],
      ["https://arcana-sense.ru/api/auth/login", {}, null],
    ] as const) {
      const spy = stubUpstream();
      await forward("/auth/login", { method: "POST", body: {}, source: new Request(url, { method: "POST", headers: extra }) });
      expect(new Headers(spy.mock.calls[0][1]?.headers).get("X-Arcana-Client"), url).toBe(expected);
      vi.unstubAllGlobals();
    }
  });
});
