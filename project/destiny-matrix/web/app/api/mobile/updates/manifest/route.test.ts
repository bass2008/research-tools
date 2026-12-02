import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/siteProfile.server", () => ({ requestSiteHeaders: async () => ({}) }));
import { GET } from "./route";

afterEach(() => vi.unstubAllGlobals());

it("passes the store the build names to the API, so each store's build gets its own updates", async () => {
  const fetched = vi.fn(async (_url: string, _init: { headers: Record<string, string> }) => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetched);
  await GET(new Request("https://arcana-sense.com/api/mobile/updates/manifest", {
    headers: { "expo-platform": "android", "expo-runtime-version": "1.0.0", "arcana-store": "google", cookie: "x=1" } }));
  const headers = fetched.mock.calls[0][1].headers;
  expect(headers["arcana-store"]).toBe("google");
  expect(headers["expo-runtime-version"]).toBe("1.0.0");
  expect(headers.cookie).toBeUndefined();
});
