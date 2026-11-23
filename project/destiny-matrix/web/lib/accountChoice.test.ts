import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearBirth, loadBirth, loadPair, saveBirth, savePair, syncAccountChoice } from "./storage";

const me = { birth: "1993-03-31", sex: "m" as const };
const pair = { a: { birth: "1993-03-31" }, b: { birth: "1994-12-27", name: "Вика" } };
let account: { me: unknown; pair: unknown };
const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
  if (init?.method === "PUT") account = { ...account, ...JSON.parse(String(init.body)) };
  return new Response(JSON.stringify({ items: [], ...account }), { status: 200 });
});

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}
const rememberSigned = (signed: boolean) => signed ? localStorage.setItem("arcana.signed", "1") : localStorage.removeItem("arcana.signed");

beforeEach(() => {
  account = { me: null, pair: null };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("sessionStorage", memoryStorage());
});
afterEach(() => { clearBirth(); vi.unstubAllGlobals(); });

const puts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init!.body)));

describe("the choice of a signed-in visitor lives in the account", () => {
  it("keeps a guest's date in the browser only", () => {
    rememberSigned(false);
    saveBirth(me);
    expect(puts()).toEqual([]);
  });

  it("sends a signed-in visitor's date and couple to the account", () => {
    rememberSigned(true);
    saveBirth(me); savePair(pair);
    expect(puts()).toEqual([{ me }, { pair: { a: "1993-03-31", b: "1994-12-27", a_name: "", b_name: "Вика" } }]);
  });

  it("writes nothing to the account on a visit, even when the account has no choice", async () => {
    rememberSigned(true);
    localStorage.setItem("destiny.birth", JSON.stringify(me));
    await syncAccountChoice();
    expect(puts()).toEqual([]);
    expect(loadBirth()).toEqual(me);
  });

  it("takes the account's choice on a signed-in visit: it may have changed in the app", async () => {
    rememberSigned(true);
    localStorage.setItem("destiny.birth", JSON.stringify(me));
    account = { me: { birth: "2000-01-01", sex: "f" }, pair: { a: "2000-01-01", b: "1999-05-27", a_name: "", b_name: "" } };
    await syncAccountChoice();
    expect(loadBirth()).toEqual({ birth: "2000-01-01", sex: "f" });
    expect(loadPair()).toEqual({ a: { birth: "2000-01-01" }, b: { birth: "1999-05-27" } });
    expect(puts()).toEqual([]);
  });

  it("does not wipe the account's date on sign-out, only on the visitor's own «Забыть дату»", () => {
    rememberSigned(true);
    clearBirth();
    expect(puts()).toEqual([]);
    clearBirth(true);
    expect(puts()).toEqual([{ me: null }]);
  });
});
