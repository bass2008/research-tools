import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadingItem } from "@/lib/api";
import { cleanPeople, hideSavedPair, joinPeople, pairPeople, readLocalPeople, writeLocalPeople } from "./people";
import { shownPeople, unnamedName } from "./close";

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); },
  };
}

const ME = "1993-03-31";
const row = (id: number, a: object, b: object, extra: Partial<ReadingItem> = {}) =>
  ({ id, product: "pair", inputs: { a, b }, title: null, created_at: "", access: "locked", access_until: null, ...extra }) as ReadingItem;

beforeEach(() => { vi.stubGlobal("localStorage", memory()); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("people of «Сегодня»", () => {
  it("drops broken rows and duplicate ids", () => {
    expect(cleanPeople([{ id: "p1", name: "Аня", birth: "1990-07-14" }, { id: "p1", birth: "1990-07-14" }, { id: "a b", birth: "1990-01-01" }, null]))
      .toEqual([{ id: "p1", name: "Аня", birth: "1990-07-14" }]);
  });

  it("takes the other person of every saved pair that has my date and is not hidden", () => {
    const rows = [
      row(5, { birth: ME, name: "Сергей" }, { birth: "1994-12-27", name: "Вика" }),
      row(6, { birth: "1960-02-02" }, { birth: ME }, { access: "forever" }),
      row(7, { birth: ME }, { birth: "1985-05-05" }, { today_hidden: true }),
      row(8, { birth: "1970-01-01" }, { birth: "1971-01-01" }),
      { ...row(9, {}, {}), product: "personal" },
    ];
    expect(pairPeople(rows, ME)).toEqual([
      { id: "r5", name: "Вика", birth: "1994-12-27", saved: true, readingId: 5, reading: "/readings/5", paid: false },
      { id: "r6", name: "02.02.1960", birth: "1960-02-02", saved: true, readingId: 6, reading: "/readings/6", paid: true },
    ]);
  });

  it("calls a pair renamed in the account by its new name", () => {
    const rows = [{ ...row(5, { birth: ME }, { birth: "1994-12-27", name: "Вика" }), title: "Виктория", renamed: true },
      { ...row(6, { birth: ME }, { birth: "1960-02-02" }), title: "31.03.1993 и 02.02.1960", renamed: false }];
    expect(pairPeople(rows, ME).map((p) => p.name)).toEqual(["Виктория", "02.02.1960"]);
  });

  it("shows «Близкий N» in the language of the screen and numbers across both languages", () => {
    const list = [{ id: "p1", name: "Близкий 1", birth: "1990-07-14" }, { id: "p2", name: "Аня", birth: "1991-01-01" }];
    expect(shownPeople(list, "en").map((p) => p.name)).toEqual(["Someone close 1", "Аня"]);
    expect(shownPeople(list, "ru")).toEqual(list);
    expect(unnamedName([{ id: "p1", name: "Someone close 2", birth: "1990-07-14" }], "ru")).toBe("Близкий 3");
  });

  it("keeps only dates added by hand in the browser", () => {
    writeLocalPeople([{ id: "r5", name: "Вика", birth: "1994-12-27", saved: true }, { id: "p1", name: "Аня", birth: "1990-07-14" }]);
    expect(readLocalPeople()).toEqual([{ id: "p1", name: "Аня", birth: "1990-07-14" }]);
    expect(joinPeople([{ id: "r5", name: "Вика", birth: "1994-12-27", saved: true }], [{ id: "p2", name: "Вика", birth: "1994-12-27" }, { id: "p1", name: "Аня", birth: "1990-07-14" }]).map((p) => p.id))
      .toEqual(["r5", "p1"]);
  });

  it("hides a saved pair through the account", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    expect(await hideSavedPair("r12")).toBe(true);
    expect(fetch).toHaveBeenCalledWith("/api/readings/12/today", expect.objectContaining({ method: "POST", body: JSON.stringify({ shown: false }) }));
    expect(await hideSavedPair("p1")).toBe(false);
  });
});
