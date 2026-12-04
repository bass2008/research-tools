import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/i18n/request", () => ({ requestLocale: async () => "ru" }));
import { GET } from "./route";

const get = (query: string, headers: Record<string, string> = {}) =>
  GET(new Request(`https://arcana-sense.ru/api/today?${query}`, { headers }));

describe("/api/today", () => {
  it("tags the corpus and answers an unchanged one with an empty 304", async () => {
    const first = await get("lang=ru");
    expect(first.status).toBe(200);
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^"[\w-]{27}"$/);
    expect(first.headers.get("cache-control")).toBe("public, max-age=3600, stale-while-revalidate=86400");
    expect((await first.json())).toBeTruthy();
    for (const tag of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const again = await get("lang=ru", { "If-None-Match": tag });
      expect(again.status, tag).toBe(304);
      expect(await again.text()).toBe("");
      expect(again.headers.get("etag")).toBe(etag);
    }
  });

  it("gives each language and part its own tag, and a stale tag the full body", async () => {
    const ru = (await get("lang=ru")).headers.get("etag");
    const en = (await get("lang=en")).headers.get("etag");
    const pair = (await get("lang=ru&part=pair")).headers.get("etag");
    expect(new Set([ru, en, pair]).size).toBe(3);
    const stale = await get("lang=ru", { "If-None-Match": '"stale"' });
    expect(stale.status).toBe(200);
    expect((await stale.text()).length).toBeGreaterThan(1000);
  });
});
