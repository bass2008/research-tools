import { describe, expect, it } from "vitest";

import { config, middleware } from "./middleware";

// Заголовок, которым Next передаёт вниз изменённый список заголовков запроса.
const forwarded = (response: ReturnType<typeof middleware>) =>
  response.headers.get("x-middleware-override-headers");

function call(headers: Record<string, string>, pathname = "/ru/encyclopedia/method") {
  const request = {
    url: new URL(pathname, "https://arcana-sense.ru").toString(),
    method: "GET",
    headers: new Headers({ host: "arcana-sense.ru", ...headers }),
    nextUrl: new URL(pathname, "https://arcana-sense.ru"),
  } as unknown as Parameters<typeof middleware>[0];
  return middleware(request);
}

describe("missing content keeps its localized HTML before streaming", () => {
  it.each(["arcana-sense.ru", "arcana-sense.com"])("returns the standalone 404 for %s", (host) => {
    for (const path of ["/encyclopedia/arcanum/99", "/encyclopedia/chakra/nope",
      "/encyclopedia/position/not-real/7", "/encyclopedia/position/center/99",
      "/encyclopedia/year/99",
      "/encyclopedia/karmic-tail/1-2-3"]) {
      const response = call({ host }, path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get("x-middleware-rewrite"), path).toContain("/_missing-content");
    }
    for (const path of ["/encyclopedia/arcanum/7", "/encyclopedia/chakra/anahata",
      "/encyclopedia/year/7", "/api/matrices"]) {
      expect(call({ host }, path).headers.get("x-middleware-rewrite"), path).toBeNull();
    }
  });
});

// RFC 9110 §13.1.3: при наличии `If-None-Match` дату надо игнорировать. Next её не игнорирует и
// теряет совпавший отпечаток — вместо `304` уходит полное тело. Здесь сторожится обход.
describe("условные заголовки", () => {
  it("снимает дату, когда пришёл отпечаток", () => {
    const list = forwarded(call({ "if-none-match": '"abc"', "if-modified-since": "Mon, 01 Sep 2026 00:00:00 GMT" }));
    expect(list).not.toContain("if-modified-since");
    expect(list).toContain("if-none-match");
  });

  // Без отпечатка снимать нечего: пусть Next разбирается сам, как разбирался бы без middleware.
  it.each([["без условий", {}], ["с одной датой", { "if-modified-since": "Mon, 01 Sep 2026 00:00:00 GMT" }],
           ["с пустым отпечатком", { "if-none-match": "" }],
           ["с пробелами вместо отпечатка", { "if-none-match": "   " }]])(
    "запрос %s не трогает", (_name, extra) => {
      const response = call({ "user-agent": "probe", ...extra });
      for (const [key, value] of Object.entries(extra)) {
        expect(response.headers.get(`x-middleware-request-${key}`)).toBe(value.trim());
      }
      expect(response.headers.get("x-middleware-request-user-agent")).toBe("probe");
    });

  // §13.1.2: `*` подходит любому существующему представлению, значит на несуществующем адресе
  // условие ложно. Next отвечает на него `304` и там, где живой ответ `404`.
  it("снимает звёздочку целиком", () => {
    const list = forwarded(call({ "if-none-match": "*", "user-agent": "probe" }));
    expect(list).not.toContain("if-none-match");
    expect(list).toContain("user-agent");
  });

  it("звёздочку в списке с тегами не трогает", () => {
    expect(forwarded(call({ "if-none-match": '"a", *' }))).toContain("if-none-match");
  });

  it("остальные заголовки доезжают", () => {
    const list = forwarded(call({ "if-none-match": '"abc"', "if-modified-since": "x", "user-agent": "probe" }));
    expect(list).toContain("user-agent");
  });
});

describe("список адресов", () => {
  const covers = (path: string) =>
    config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(path));

  it.each(["/", "/o-metode", "/encyclopedia/arcanum/7", "/report", "/sitemap.xml", "/health-other", "/health/nested",
    "/img/arcana/gen-01.webp", "/icon.svg", "/og.png"])(
    "покрывает %s", (path) => expect(covers(path)).toBe(true),
  );

  it.each(["/_next/static/chunks/main.js", "/_next/image"])(
    "не трогает статику %s", (path) => expect(covers(path)).toBe(false),
  );

  it("не загружает профиль домена и контент для проверки frontend", () => {
    expect(covers("/health")).toBe(false);
  });
});

describe("domain and public locale isolation", () => {
  it("rejects unknown Host even if forwarded/internal headers claim a known site", () => {
    const response = call({ host: "evil.example", "x-forwarded-host": "arcana-sense.com", "x-arcana-path": "/account" });
    expect(response.status).toBe(421);
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("overwrites visitor-supplied render context", () => {
    const response = call({ host: "arcana-sense.com", "x-arcana-path": "/account", "x-arcana-interactive": "1" }, "/en/encyclopedia");
    expect(response.headers.get("x-middleware-request-x-arcana-path")).toBe("/encyclopedia");
    expect(response.headers.get("x-middleware-request-x-arcana-interactive")).toBe("0");
  });

  it("removes public lang links without setting a language cookie", () => {
    const response = call({ host: "arcana-sense.com" }, "/en/encyclopedia/arcanum/4?lang=ru&tab=meaning");
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("https://arcana-sense.com/en/encyclopedia/arcanum/4?tab=meaning");
    expect(response.headers.has("set-cookie")).toBe(false);
  });

  it("allows language links for private reports on both domains", () => {
    expect(call({ host: "arcana-sense.com" }, "/report?lang=ru").headers.get("location")).toBe("https://arcana-sense.com/ru/report");
    expect(call({ host: "arcana-sense.ru" }, "/report?lang=en").headers.get("location")).toBe("https://arcana-sense.ru/en/report");
  });

  it("marks interactive RSC responses as private and non-indexable", () => {
    const response = call({ host: "arcana-sense.com", rsc: "1", cookie: "arcana_locale=ru" }, "/en/encyclopedia");
    expect(response.headers.get("x-middleware-request-x-arcana-interactive")).toBe("1");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});

describe("Cache-Control", () => {
  it.each(["arcana-sense.ru", "arcana-sense.com"])("caches public files for a day on %s", (host) => {
    for (const path of ["/img/arcana/gen-01.webp", "/img/newyear/tree.svg", "/fonts/manrope-400.woff2",
      "/icon.svg", "/og.png", "/og-en.png", "/og.svg", "/og-en.svg"]) {
      expect(call({ host }, path).headers.get("cache-control"), path).toBe("public, max-age=86400");
    }
  });

  it.each(["arcana-sense.ru", "arcana-sense.com"])("leaves a content page's HTML to Next and keeps the rest private on %s", (host) => {
    for (const path of ["/ru/encyclopedia/arcanum/7", "/en/encyclopedia/arcanum/7", "/en/contacts", "/ru/privacy"]) {
      const response = call({ host }, path);
      expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname, path).toBe(`/${host}${path}`);
      expect(response.headers.get("cache-control"), path).toBeNull();
    }
    // pages with forms stay in app/(live): rendered per request, the typed input survives a language switch
    for (const [path, target] of [["/en/", "/"], ["/ru/account", "/account"], ["/en/login", "/login"], ["/ru/compatibility", "/compatibility"]]) {
      const response = call({ host }, path);
      expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname, path).toBe(target);
      expect(response.headers.get("cache-control"), path).toBe("private, no-store");
    }
    for (const path of ["/api/tariffs", "/ru/img/arcana/gen-01.webp", "/og.png.html", "/images/x.webp", "/img", "/imgx",
      "/fonts", "/.well-known/assetlinks.json", "/sitemap.xml"]) {
      expect(call({ host }, path).headers.get("cache-control"), path).toBe("private, no-store");
    }
    expect(call({ host, rsc: "1" }, "/ru/encyclopedia").headers.get("cache-control")).toBe("private, no-store");
    expect(call({ host }, "/api/today").headers.get("cache-control")).toBeNull();
  });
});

describe("a letter's sign-in link", () => {
  it("hands the token to the sign-in route and returns to the same page without it", () => {
    const response = call({}, "/ru/account?tab=profile&login=abc.def.ghi");
    expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname).toBe("/api/auth/mail-login");
    expect(response.headers.get("x-middleware-request-x-arcana-mail-login")).toBe("abc.def.ghi");
    expect(response.headers.get("x-middleware-request-x-arcana-mail-return")).toBe("/ru/account?tab=profile");
    expect(call({}, "/api/sections?login=abc").headers.get("x-middleware-rewrite")).toBeNull();
  });
});
