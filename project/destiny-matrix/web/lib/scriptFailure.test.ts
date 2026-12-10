import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("a Google sign-in script that did not load is queued for Hawk", async () => {
  const stored = new Map<string, string>();
  const localStorage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v),
    removeItem: (k: string) => stored.delete(k) };
  const win = Object.assign(new EventTarget(), { fetch: vi.fn(), localStorage });
  vi.stubGlobal("window", win);
  vi.stubGlobal("location", { href: "https://arcana-sense.ru/login", origin: "https://arcana-sense.ru", pathname: "/login" });
  vi.stubGlobal("navigator", { onLine: true, userAgent: "Mozilla/5.0" });
  vi.stubGlobal("document", { visibilityState: "visible" });
  vi.resetModules();
  const { reportScriptFailure } = await import("./errors");
  reportScriptFailure("google-identity-services");
  win.dispatchEvent(new Event("pagehide"));
  expect(JSON.parse(stored.get("arcana.errors.pending") ?? "[]")).toEqual([expect.objectContaining({
    name: "ScriptLoadError", message: "google-identity-services did not load", level: "warning",
    tags: { kind: "script", script: "google-identity-services" },
  })]);
});
