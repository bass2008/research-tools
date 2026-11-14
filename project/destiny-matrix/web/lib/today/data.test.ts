import { describe, expect, it } from "vitest";

import { pairData, pairTexts, todayData } from "./data";
import { openUnitKeys } from "./pairUnits";

describe("today data", () => {
  it("reads every month centre with its step from the month article", () => {
    const months = todayData("ru").months;
    expect(Object.keys(months)).toHaveLength(17);
    expect(months[3]).toMatchObject({ title: "вырастить и собрать" });
    expect(months[3].step).toMatch(/^выбрать одно дело/);
    expect(months[3].text).not.toMatch(/\*\*/);
  });

  it("keeps the 22 year arcana and position texts", () => {
    const data = todayData("ru");
    expect(Object.keys(data.years)).toHaveLength(22);
    // only the positions of the point card travel: the day point whole, chapter keys not at all
    expect(data.arcana[1].positions.day.length).toBeGreaterThan(100);
    expect(data.arcana[1].positions.character).toBeUndefined();
    expect(Object.keys(data.themes)).toHaveLength(22);
  });

  it("sends the text of the free spheres only", () => {
    for (const locale of ["ru", "en"] as const) {
      const { spheres, units } = pairData(locale);
      const free = new Set(spheres.filter((s) => s.free).map((s) => s.id));
      expect([...free].sort()).toEqual(["atmosphere", "meet"]);
      for (const [key, unit] of Object.entries(units)) {
        if (free.has(key.split(":")[0])) continue;
        expect(unit, key).toEqual({ t: unit.t });
      }
      expect(units["meet:2+2"].x).toBeTruthy();
    }
  });

  it("sends the texts of the visitor's own couples only", () => {
    const keys = openUnitKeys("1993-03-31", ["1990-07-14", "1988-01-02"]);
    expect(keys.map((k) => k.split(":")[0]).sort()).toEqual(["atmosphere", "atmosphere", "meet", "meet"]);
    const { units } = pairData("ru", new Set(keys));
    const sent = Object.keys(units).filter((key) => units[key].x !== undefined || units[key].m != null);
    expect(sent.sort()).toEqual(keys);
    expect(Object.keys(pairTexts("ru", new Set([...keys, "money:1-2-3"]))).sort()).toEqual(keys);
  });
});
