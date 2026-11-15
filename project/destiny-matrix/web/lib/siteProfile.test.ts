import { domainMoveTarget, publicPath, publicUrl } from "./publicRouting";
import { describe, expect, it } from "vitest";
import { configuredSites, metrikaFor, printLinkSite, siteForHost } from "./siteProfile";
import { forLocale as siteView } from "./site";
import { forLocale as schemaView } from "./schema";
import { forLocale as seoView } from "./seo";
import { renderLocale, selectedLocale, PATH_HEADER, INTERACTIVE_HEADER } from "./i18n/requestPolicy";
import { robotsForSite } from "./robotsPolicy";
import { sitemapForSite } from "./sitemapEntries";

const sites = configuredSites();
const ru = siteForHost("arcana-sense.ru", sites)!;
const com = siteForHost("arcana-sense.com", sites)!;

describe("one frontend, domain profiles", () => {
  it("uses the public language for PDF links without changing their deployment", () => {
    expect(printLinkSite(com, "ru", sites).origin).toBe(ru.origin);
    expect(printLinkSite(ru, "en", sites).origin).toBe(com.origin);
    for (const origins of [
      ["https://test.arcana-sense.ru", "https://test.arcana-sense.com"],
      ["http://localhost:3000", "http://127.0.0.1:3000"],
    ]) {
      const configured = configuredSites(JSON.stringify(origins.map((origin, i) => ({
        origin, defaultLocale: i ? "en" : "ru", locales: i ? ["ru", "en"] : ["ru"],
      }))));
      const international = configured.find((profile) => profile.origin === origins[1])!;
      expect(siteView("ru", printLinkSite(international, "ru", configured))
        .publicHref("/encyclopedia/arcanum/8")).toBe(`${origins[0]}/ru/encyclopedia/arcanum/8`);
      expect(printLinkSite(international, "en", configured)).toBe(international);
    }
  });

  it("does not send a test PDF to production when a public locale profile is missing", () => {
    const configured = configuredSites(JSON.stringify([{
      origin: "https://test.arcana-sense.com", defaultLocale: "en", locales: ["ru", "en"],
    }]));
    expect(() => printLinkSite(configured.at(-1)!, "ru", configured)).toThrow();
  });
  it("resolves only known domains and normalizes case/default ports", () => {
    expect(siteForHost("ARCANA-SENSE.COM:443", sites)).toBe(com);
    expect(siteForHost("arcana-sense.ru.", sites)).toBe(ru);
    for (const host of [null, "unknown.com", "arcana-sense.ru.evil.com", "arcana-sense.com, evil.com", "arcana-sense.com/path"]) {
      expect(siteForHost(host, sites)).toBeNull();
    }
  });

  it("accepts local aliases at runtime and keeps them out of search", () => {
    const local = siteForHost("web:3000", configuredSites(JSON.stringify([{
      origin: "http://127.0.0.1:3000", hosts: ["web:3000", "127.0.0.1:3000"],
      defaultLocale: "en", locales: ["en", "ru"], indexable: true,
    }])))!;
    expect(local.defaultLocale).toBe("en");
    expect(local.indexable).toBe(false);
    expect(sitemapForSite(local)).toEqual([]);
    expect(robotsForSite(local).rules).toEqual([{ userAgent: "*", disallow: "/" }]);
  });

  it("rejects unavailable translations and ambiguous host ownership", () => {
    const profile = { origin: "http://localhost:3000", defaultLocale: "en", locales: ["en", "de"] };
    expect(() => configuredSites(JSON.stringify([profile]))).toThrow();
    expect(() => configuredSites(JSON.stringify([{ ...profile, locales: ["en"], hosts: ["arcana-sense.ru"] }]))).toThrow();
  });

  it.each([ru, com])("keeps public HTML in the domain language: $origin", (site) => {
    for (const userAgent of ["Mozilla/5.0", "Googlebot", "YandexBot"]) {
      for (const locale of ["ru", "en"]) {
        const headers = new Headers({ "user-agent": userAgent, "accept-language": locale,
          cookie: `arcana_locale=${locale}`, [PATH_HEADER]: "/encyclopedia/arcanum/4" });
        expect(renderLocale(headers, site)).toBe(site.defaultLocale);
      }
    }
  });

  it("keeps public refreshes stable and uses explicit choice only for private pages", () => {
    const headers = new Headers({ cookie: "arcana_locale=ru", "accept-language": "en" });
    headers.set(INTERACTIVE_HEADER, "1");
    expect(renderLocale(headers, com)).toBe("en");
    headers.set(INTERACTIVE_HEADER, "0");
    headers.set(PATH_HEADER, "/account");
    expect(renderLocale(headers, com)).toBe("ru");
    headers.set("cookie", "arcana_locale=en");
    expect(renderLocale(headers, ru)).toBe("en");
  });

  it("starts with the domain default regardless of browser language", () => {
    const headers = new Headers({ "accept-language": "ru-RU" });
    headers.set(INTERACTIVE_HEADER, "1");
    expect(renderLocale(headers, com)).toBe("en");
  });

  it("uses the same explicit API precedence with and without a source Request", () => {
    const headers = new Headers({ "accept-language": "en", cookie: "arcana_locale=ru", [PATH_HEADER]: "/api/matrices" });
    expect(selectedLocale(headers, com, true)).toBe("en");
    expect(renderLocale(headers, com)).toBe("en");
    expect(renderLocale(headers, ru)).toBe("en");
  });

  it("names one seller on every domain and in every language", () => {
    const russianOnCom = siteView("ru", com);
    expect(russianOnCom.SITE.url).toBe("https://arcana-sense.com");
    // one payment connection serves both domains and both languages, so one seller does
    expect(russianOnCom.LEGAL).toEqual(siteView("ru", ru).LEGAL);
    expect(russianOnCom.LEGAL.inn).not.toBe("");
    for (const site of [ru, com]) {
      const english = siteView("en", site).LEGAL;
      expect(english.inn).toBe(russianOnCom.LEGAL.inn);
      expect(english.entity).toContain("Borodaenko");
      expect(english.bank).toBe("T-Bank");
    }
    // Interleaving the same language on two hosts must not contaminate cached factories.
    for (const site of [ru, com, com, ru]) {
      const opts = { title: "Article", description: "Description", path: "/encyclopedia/arcanum/4" };
      expect(siteView("ru", site).pageMeta(opts).alternates?.canonical).toBe("https://arcana-sense.ru/ru" + opts.path);
      const article = schemaView(site.defaultLocale, site).articleLd({ ...opts, headline: "Article" });
      expect(article.inLanguage).toBe(site.defaultLocale);
      expect(article.mainEntityOfPage["@id"]).toBe(site.origin + publicPath(opts.path, site.defaultLocale));
      expect(article.publisher.url).toBe(site.origin);
    }
  });

  it("takes the error collector address from the contour profile and fails closed on garbage", () => {
    const profile = (errorsDsn?: string) => JSON.stringify([{
      origin: "https://test.arcana-sense.ru", defaultLocale: "ru", locales: ["ru"], errorsDsn,
    }]);
    const dsn = "https://abc123@k1.hawk.so/0";
    expect(siteForHost("test.arcana-sense.ru", configuredSites(profile(dsn)))?.errorsDsn).toBe(dsn);
    expect(siteForHost("test.arcana-sense.ru", configuredSites(profile("")))?.errorsDsn).toBeUndefined();
    expect(ru.errorsDsn).toBeUndefined();
    for (const bad of ["http://abc@k1.hawk.so/0", "https://k1.hawk.so/0", "https://abc@k1.hawk.so/x"]) {
      expect(() => configuredSites(profile(bad))).toThrow("Invalid errors DSN");
    }
  });

  it("keeps verification codes specific to the domain", () => {
    const site = { ...com, verification: { google: "international-code" } };
    expect(seoView("ru", site).verification()).toEqual({ google: "international-code" });
    expect(seoView("ru", ru).verification()).toBeUndefined();
  });

  it.each([ru, com])("generates sitemap and robots for the current host: $origin", (site) => {
    const sitemap = sitemapForSite(site);
    expect(sitemap.length).toBeGreaterThan(200);
    expect(sitemap.every((item) => new URL(item.url).origin === site.origin)).toBe(true);
    expect(robotsForSite(site).sitemap).toBe(site.origin + "/sitemap.xml");
  });
});

describe("domain switch (tools/seo/domain-migration.md)", () => {
  const RU = "https://arcana-sense.ru", COM = "https://arcana-sense.com";
  const production = (moved: boolean) => configuredSites(JSON.stringify([
    { origin: RU, defaultLocale: "ru", locales: ["ru", "en"], metrikaId: 111856670, ...(moved ? { movedTo: COM } : {}) },
    { origin: COM, defaultLocale: "en", locales: ["en", "ru"], metrikaId: 112840069 },
  ]));
  const pick = (all: ReturnType<typeof production>, origin: string) => all.find((site) => site.origin === origin)!;
  const page = "/encyclopedia/arcanum/4";

  it("off (Release 2): Russian pages of .com point to .ru and .com lists no Russian addresses", () => {
    const all = production(false), com = pick(all, COM);
    expect(publicPath("/", "ru", com)).toBe("/ru/");
    expect(publicUrl(page, com, "ru")).toBe(`${RU}/ru${page}`);
    const urls = sitemapForSite(com).map((entry) => entry.url);
    expect(urls.some((url) => url.includes("/ru/") || url === `${COM}/`)).toBe(false);
    expect(printLinkSite(com, "ru", all).origin).toBe(RU);
    // one seller: legal pages have one address per language, like every other page
    const ru = pick(all, RU);
    expect(publicUrl("/terms", com, "ru")).toBe(`${RU}/ru/terms`);
    expect(publicUrl("/contacts", com, "en")).toBe(`${COM}/en/contacts`);
    expect(publicUrl("/terms", ru, "en")).toBe(`${COM}/en/terms`);
  });

  it("on (Release 3): .com takes the Russian home at «/», canonicals and the sitemap", () => {
    const all = production(true), com = pick(all, COM), ru = pick(all, RU);
    expect(publicPath("/", "ru", com)).toBe("/");
    expect(publicPath("/", "en", com)).toBe("/en/");
    expect(publicUrl(page, com, "ru")).toBe(`${COM}/ru${page}`);
    expect(siteView("ru", com).pageMeta({ title: "A", description: "D", path: page }).alternates?.canonical).toBe(`${COM}/ru${page}`);
    const urls = sitemapForSite(com).map((entry) => entry.url);
    expect(urls).toContain(`${COM}/`);
    expect(urls).toContain(`${COM}/ru/encyclopedia`);
    expect(urls).toContain(`${COM}/en/encyclopedia`);
    expect(urls.some((url) => url.startsWith(RU))).toBe(false);
    expect(sitemapForSite(ru)).toEqual([]);
    expect(printLinkSite(com, "ru", all).origin).toBe(COM);
    expect(publicUrl("/terms", com, "ru")).toBe(`${COM}/ru/terms`);
  });

  it("moves the domain with the path kept; unprefixed and service addresses stay on the old host", () => {
    expect(domainMoveTarget("/", COM)).toBe(`${COM}/`);
    expect(domainMoveTarget("/ru/", COM)).toBe(`${COM}/`);
    expect(domainMoveTarget("/ru/year/7", COM)).toBe(`${COM}/ru/year/7`);
    expect(domainMoveTarget("/en/encyclopedia", COM)).toBe(`${COM}/en/encyclopedia`);
    expect(domainMoveTarget("/robots.txt", COM)).toBe(`${COM}/robots.txt`);
    expect(domainMoveTarget("/sitemap.xml", COM)).toBe(`${COM}/sitemap.xml`);
    for (const path of ["/encyclopedia", "/api/payments/notify/tbank", "/version/current.txt", "/og.png"]) {
      expect(domainMoveTarget(path, COM), path).toBeNull();
    }
  });

  it("counts every page in the counter of its language, on both domains", () => {
    const all = production(false);
    expect(metrikaFor(pick(all, COM), "ru", all)).toBe(111856670);
    expect(metrikaFor(pick(all, COM), "en", all)).toBe(112840069);
    expect(metrikaFor(pick(all, RU), "en", all)).toBe(112840069);
  });

  it("rejects a move to an unknown, its own or a moved origin", () => {
    for (const movedTo of ["https://elsewhere.example", RU]) {
      expect(() => configuredSites(JSON.stringify([{ origin: RU, defaultLocale: "ru", locales: ["ru"], movedTo }]))).toThrow();
    }
  });
});
