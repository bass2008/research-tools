import { describe, expect, it } from "vitest";
import { configuredSites } from "./siteProfile";
import { sitemapForSite } from "./sitemapEntries";

describe("карта международного домена, который открывается по-русски", () => {
  it("перечисляет только свои английские адреса: русская главная на «/» канонична на .ru", () => {
    const com = configuredSites().find((site) => site.origin === "https://arcana-sense.com")!;
    expect(com.rootLocale).toBe("ru");
    const urls = sitemapForSite(com).map((entry) => entry.url);
    expect(urls.length).toBeGreaterThan(100);
    expect(urls.every((url) => url.startsWith("https://arcana-sense.com/en"))).toBe(true);
  });
});
