import { afterEach, beforeEach, expect, it, vi } from "vitest";

const cookieGet = vi.fn();
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "arcana-sense.ru", "x-arcana-path": "/api/sections" }),
  cookies: async () => ({ get: cookieGet, set: vi.fn() }),
}));

import { readMatrixCard, readSavedMatrices, UpstreamDown } from "@/app/_lib/access";
import { GET as sections } from "@/app/api/sections/route";
import { GET as units } from "@/app/api/pair/units/route";
import { GET as webSession } from "@/app/api/mobile/web-session/route";

beforeEach(() => {
  cookieGet.mockReturnValue({ value: "token" });
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const refused = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });

it("an API outage is 503 for a paid reading, not the 404 that made the app wipe its copy, and it is written", async () => {
  vi.mocked(fetch).mockRejectedValue(refused());
  const res = await sections(new Request("https://arcana-sense.ru/api/sections?m=7"));
  expect(res.status).toBe(503);
  expect(vi.mocked(console.error).mock.calls[0][0]).toMatch(/^\[bff\] access: API не ответил на GET \/readings/);
});

it("an API 5xx is the same 503; a reading that is not the owner's stays 404", async () => {
  vi.mocked(fetch).mockResolvedValue(new Response('{"detail":"down"}', { status: 503 }));
  expect((await sections(new Request("https://arcana-sense.ru/api/sections?m=7"))).status).toBe(503);
  vi.mocked(fetch).mockResolvedValue(Response.json({ items: [] }));
  expect((await sections(new Request("https://arcana-sense.ru/api/sections?m=7"))).status).toBe(404);
});

it("a subscriber's pair reading is 503 when the API is down, not «no subscription»", async () => {
  vi.mocked(fetch).mockRejectedValue(refused());
  expect((await units(new Request("https://arcana-sense.ru/api/pair/units?keys=a:1"))).status).toBe(503);
});

it("server pages learn of the outage instead of printing a paid reading closed", async () => {
  vi.mocked(fetch).mockResolvedValue(new Response("oops", { status: 500 }));
  await expect(readSavedMatrices()).rejects.toBeInstanceOf(UpstreamDown);
  await expect(readMatrixCard(7)).rejects.toBeInstanceOf(UpstreamDown);
  vi.mocked(fetch).mockResolvedValue(new Response('{"detail":"no"}', { status: 404 }));
  await expect(readMatrixCard(7)).resolves.toEqual({ unlocked: false, plan: null });
});

const open = () => webSession(new Request("https://arcana-sense.ru/api/mobile/web-session?next=%2Fru%2Fpay%2Fsingle%3Fm%3D7",
  { headers: { "X-Arcana-Session": "app-token" } }));

it("the app's web window keeps its session through an API outage and writes why", async () => {
  vi.mocked(fetch).mockRejectedValue(refused());
  const res = await open();
  expect(res.status).toBe(302);
  expect(res.headers.get("set-cookie") ?? "").not.toMatch(/Max-Age=0/i);
  expect(vi.mocked(console.error).mock.calls.map(([line]) => line).join("\n")).toMatch(/\[bff\] web-session/);
});

it("the app's web window drops a session the API refused", async () => {
  vi.mocked(fetch).mockResolvedValue(new Response('{"detail":"no"}', { status: 401 }));
  expect((await open()).headers.get("set-cookie") ?? "").toMatch(/Max-Age=0/i);
});
