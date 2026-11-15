import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  claimOwner,
  clearBirth,
  forgetSession,
  loadBirth,
  saveBirth,
  takeCalculationRequest,
} from "./storage";

afterEach(() => clearBirth());

describe("calculation request", () => {
  it("is consumed once without losing the selected birth", () => {
    const birth = { birth: "1993-03-31", sex: "m" as const };

    saveBirth(birth);

    expect(takeCalculationRequest()).toEqual(birth);
    expect(takeCalculationRequest()).toBeNull();
    expect(loadBirth()).toEqual(birth);
  });
});

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

describe("birth", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
  });
  afterEach(() => {
    clearBirth();
    vi.unstubAllGlobals();
  });

  it("survives the tab: kept in localStorage", () => {
    const birth = { birth: "1993-03-31", sex: "f" as const };
    saveBirth(birth);
    expect(JSON.parse(localStorage.getItem("destiny.birth") ?? "null")).toEqual(birth);
    expect(sessionStorage.getItem("destiny.birth")).toBeNull();
  });

  it("moves a tab-scoped date into localStorage", () => {
    const birth = { birth: "1988-11-28", sex: "m" as const };
    sessionStorage.setItem("destiny.birth", JSON.stringify(birth));
    expect(loadBirth()).toEqual(birth);
    expect(sessionStorage.getItem("destiny.birth")).toBeNull();
    expect(JSON.parse(localStorage.getItem("destiny.birth") ?? "null")).toEqual(birth);
  });

  it("is removed on clear", () => {
    saveBirth({ birth: "1993-03-31", sex: "f" });
    clearBirth();
    expect(localStorage.getItem("destiny.birth")).toBeNull();
    expect(loadBirth()).toBeNull();
  });
});

describe("owner of the browser's data", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it("tells a page loaded under another person, not the same one or a guest's sign-up", () => {
    expect(claimOwner("a@example.ru")).toBe(false);
    expect(claimOwner("A@example.ru ")).toBe(false);
    expect(claimOwner("b@example.ru")).toBe(true);
    forgetSession();
    expect(claimOwner("c@example.ru")).toBe(false);
    expect(localStorage.getItem("destiny.owner")).not.toContain("example");
  });
});
