import { describe, expect, it } from "vitest";
import { todayData } from "./data";
import { FREE_CHAPTERS, POINT_CHAPTERS, firstSentences, opening } from "./points";

describe("points of «Сегодня»", () => {
  it("cuts a text after whole sentences and tells whether more follows", () => {
    const text = "Первое. Второе! Третье? Четвёртое… Пятое.";
    expect(firstSentences(text, 3)).toBe("Первое. Второе! Третье?");
    expect(firstSentences("Одно.", 3)).toBe("Одно.");
    expect(opening(text)).toEqual({ text: "Первое. Второе!", cut: true });
    expect(opening("Первое. Второе.")).toEqual({ text: "Первое. Второе.", cut: false });
  });

  it("sends only the positions the point card shows: free chapters whole, the rest as an opening", () => {
    const data = todayData("ru");
    const wanted = new Set(Object.values(POINT_CHAPTERS).map(([, key]) => key));
    const free = new Set(Object.values(POINT_CHAPTERS).filter(([chapter]) => FREE_CHAPTERS.has(chapter)).map(([, key]) => key));
    for (const arcanum of Object.values(data.arcana)) {
      for (const [key, text] of Object.entries(arcanum.positions)) {
        expect(wanted.has(key), key).toBe(true);
        if (!free.has(key)) expect((text.match(/[^.!?…]+[.!?…]+[»"”]?\s*/g) ?? []).length).toBeLessThanOrEqual(3);
      }
    }
    expect(Object.keys(data.arcana[7].positions)).toContain("center");
  });
});
