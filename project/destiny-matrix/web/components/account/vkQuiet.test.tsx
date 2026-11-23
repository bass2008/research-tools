import { afterEach, beforeEach, expect, it, vi } from "vitest";

// regression 22.11: VK SDK statistics refused by CORS or an ad blocker reached the console and Hawk
let original: typeof fetch;
const scope = globalThis as unknown as { window?: unknown; addEventListener?: unknown; removeEventListener?: unknown; location?: unknown };
beforeEach(() => {
  original = globalThis.fetch;
  vi.resetModules();
  scope.addEventListener = () => {};
  scope.removeEventListener = () => {};
  scope.location = new URL("https://arcana-sense.com/ru/login");
  scope.window = globalThis;
});
afterEach(() => {
  globalThis.fetch = original;
  delete scope.window; delete scope.addEventListener; delete scope.removeEventListener; delete scope.location;
});

it("answers a refused VK statistics request with an empty JSON instead of an error", async () => {
  globalThis.fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  const { quietVkStats } = await import("./VkIdSignIn");
  quietVkStats();
  for (const url of ["https://id.vk.ru/stat_events_vkid_sdk?app_id=1", "https://id.vk.ru/vkid_sdk_get_config?app_id=1",
    "https://api.vk.ru/method/statEvents.addVKID"]) {
    const response = await fetch(url, { method: "POST" });
    expect(await response.json()).toEqual({});
  }
});

it("leaves every other request, the sign-in included, to fail as it would", async () => {
  globalThis.fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  const { quietVkStats } = await import("./VkIdSignIn");
  quietVkStats();
  await expect(fetch("https://id.vk.ru/oauth2/auth", { method: "POST" })).rejects.toThrow("Failed to fetch");
  await expect(fetch("https://arcana-sense.com/api/auth/vk/start", { method: "POST" })).rejects.toThrow("Failed to fetch");
});
