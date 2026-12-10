import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "arcana-sense.ru", "x-arcana-path": "/individual" }),
  cookies: async () => ({ get: () => undefined, set: vi.fn() }),
}));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.resetModules(); });

it("the server's terms fall back to the defaults only with a line in the web log", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("down", { status: 503 })));
  const { individualTermsSeed } = await import("./tariffs.server");
  expect(await individualTermsSeed()).toBeNull();
  expect(log.mock.calls[0][0]).toBe("[bff] individual-terms: API ответил 503 на GET /individual-orders/terms");
});
