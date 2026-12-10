import { afterEach, expect, it, vi } from "vitest";
import { acceptNotification } from "./notify";
import { rawForward } from "./rawUpstream";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const refused = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });

it("a bank notification the API never got leaves the reason in the web log", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(refused()));
  const response = await acceptNotification(new Request("https://arcana-sense.ru/api/payments/notify/tbank", {
    method: "POST", body: "{}",
  }), "/payments/notify/tbank");
  expect(response.status).toBe(502);
  expect(log.mock.calls[0][0]).toMatch(/^\[bff\] notify: API не ответил на POST \/payments\/notify\/tbank за \d+ мс: TypeError ECONNREFUSED$/);
});

it("a refused bank notification names the API's status", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 500 })));
  await acceptNotification(new Request("https://arcana-sense.ru/api/payments/notify/tbank", { method: "POST", body: "{}" }),
    "/payments/notify/tbank");
  expect(log.mock.calls[0][0]).toBe("[bff] notify: API ответил 500 на POST /payments/notify/tbank");
});

it("a raw request the API never got is written without ids or the query", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(refused()));
  const response = await rawForward(new Request("https://arcana-sense.com/api/mobile/updates/manifest"),
    "/mobile/updates/123/manifest?runtime=1.1.1", [], []);
  expect(response.status).toBe(502);
  expect(log.mock.calls[0][0]).toMatch(/^\[bff\] raw: API не ответил на GET \/mobile\/updates\/:id\/manifest за \d+ мс: TypeError ECONNREFUSED$/);
});

it("a store notification the API never got is written; the store sends it again", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(refused()));
  const { POST } = await import("@/app/api/mobile/billing/rtdn/route");
  const response = await POST(new Request("https://arcana-sense.ru/api/mobile/billing/rtdn", { method: "POST", body: "{}" }));
  expect(response.status).toBe(502);
  expect(log.mock.calls[0][0]).toMatch(/^\[bff\] store-notice: API не ответил на POST \/mobile\/billing\/rtdn/);
});
