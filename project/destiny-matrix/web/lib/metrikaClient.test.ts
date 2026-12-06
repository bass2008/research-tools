import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { linkMetrikaClient, METRIKA_RETURN_MS, METRIKA_WAIT_MS } from "./metrikaClient";

let page: EventTarget & { visibilityState: string };
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("document", page);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const sent = (fetch: ReturnType<typeof vi.fn>) => fetch.mock.calls.map((call) => JSON.parse(call[1].body));

it("saves the counter and exact string ClientID returned asynchronously", () => {
  let callback: (value: unknown) => void = () => {};
  const ym = vi.fn((_id, _action, cb) => { callback = cb; });
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("window", { ym }); vi.stubGlobal("fetch", fetch);
  linkMetrikaClient(111856670);
  expect(ym).toHaveBeenCalledWith(111856670, "getClientID", expect.any(Function));
  expect(fetch).not.toHaveBeenCalled();
  callback("1791351251663069918");
  vi.advanceTimersByTime(METRIKA_WAIT_MS * 2);
  expect(sent(fetch)).toEqual([{ counter_id: 111856670, client_id: "1791351251663069918", visitor: null }]);
});

it("ignores a late callback after logout or account change", () => {
  let callback: (value: unknown) => void = () => {};
  const fetch = vi.fn();
  vi.stubGlobal("window", { ym: (_id: number, _action: string, cb: typeof callback) => { callback = cb; } });
  vi.stubGlobal("fetch", fetch);
  const stop = linkMetrikaClient(111856670);
  stop(); callback("1791351251663069918");
  vi.advanceTimersByTime(METRIKA_WAIT_MS * 2);
  expect(fetch).not.toHaveBeenCalled();
});

it("records the visit without a ClientID when the counter is blocked or answers nonsense", () => {
  for (const window of [{}, { ym: (_id: number, _action: string, cb: (value: unknown) => void) => cb(undefined) }]) {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetch); vi.stubGlobal("window", window);
    expect(() => linkMetrikaClient(111856670)).not.toThrow();
    vi.advanceTimersByTime(METRIKA_WAIT_MS - 1);
    expect(fetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(sent(fetch)).toEqual([{ counter_id: 111856670, client_id: null, visitor: null }]);
  }
});

it("a site without a counter records the visit at once", () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetch); vi.stubGlobal("window", {});
  linkMetrikaClient(null);
  vi.advanceTimersByTime(0);
  expect(sent(fetch)).toEqual([{ counter_id: 0, client_id: null, visitor: null }]);
});

it("one page records one visit: a ClientID after the wait does not add a second row", () => {
  let callback: (value: unknown) => void = () => {};
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("window", { ym: (_id: number, _action: string, cb: typeof callback) => { callback = cb; } });
  vi.stubGlobal("fetch", fetch);
  linkMetrikaClient(111856670);
  vi.advanceTimersByTime(METRIKA_WAIT_MS);
  callback("1791351251663069918");
  expect(sent(fetch)).toEqual([{ counter_id: 111856670, client_id: null, visitor: null }]);
});

it("reads the answer to the end: an unread body keeps the request open in the browser", async () => {
  const text = vi.fn().mockResolvedValue('{"ok":true}');
  const fetch = vi.fn().mockResolvedValue({ ok: true, text });
  vi.stubGlobal("fetch", fetch); vi.stubGlobal("window", {});
  linkMetrikaClient(null);
  await vi.advanceTimersByTimeAsync(0);
  expect(text).toHaveBeenCalledOnce();
});

it("a return to the open tab moves the visit's time, at most once a minute", () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", { ym: (_id: number, _action: string, cb: (value: unknown) => void) => cb("1791351251663069918") });
  const turn = (state: string) => { page.visibilityState = state; page.dispatchEvent(new Event("visibilitychange")); };
  const stop = linkMetrikaClient(111856670);
  turn("hidden"); turn("visible");
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(METRIKA_RETURN_MS);
  turn("hidden");
  expect(fetch).toHaveBeenCalledTimes(1);
  turn("visible");
  expect(sent(fetch)).toEqual([1, 2].map(() => ({ counter_id: 111856670, client_id: "1791351251663069918", visitor: null })));
  stop();
  vi.advanceTimersByTime(METRIKA_RETURN_MS);
  turn("hidden"); turn("visible");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("a return before the first record does not send a visit ahead of the ClientID", () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetch); vi.stubGlobal("window", { ym: () => {} });
  linkMetrikaClient(111856670);
  vi.advanceTimersByTime(METRIKA_WAIT_MS - 1);
  page.dispatchEvent(new Event("visibilitychange"));
  expect(fetch).not.toHaveBeenCalled();
});

it("names the pulse's visitor, so the ClientID goes onto this browser's own visit", () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("window", {}); vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("localStorage", { getItem: (key: string) => key === "destiny.visitor" ? "browser-visitor-1" : null });
  linkMetrikaClient(null);
  vi.advanceTimersByTime(0);
  expect(sent(fetch)).toEqual([{ counter_id: 0, client_id: null, visitor: "browser-visitor-1" }]);
});
