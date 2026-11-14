import { describe, expect, it } from "vitest";
import { todayCards } from "./cards";
import { pairCards } from "./pairCards";
import { workdaysFrom } from "../individualPricing";
import { addDays, chartPoints, dayNumber, monthNumber, noon } from "./model";

describe("«Завтра» compares tomorrow with the month tomorrow belongs to", () => {
  const birth = "1993-03-31", points = chartPoints(birth), cards = todayCards("ru", null);

  it("does not promise the leaving month's arcanum on the last evening of a month", () => {
    const m = cards.tomorrow({ birth, points, date: noon(2026, 9, 31) });
    expect(m.n).toBe(12);
    expect(monthNumber(birth, 2026, 10)).toBe(12);
    expect(m.light).not.toContain("совпадёт");
  });

  it("names the coincidence exactly when tomorrow's number is the arcanum of tomorrow's month", () => {
    for (let i = 0; i < 400; i++) {
      const today = addDays(noon(2026, 0, 1), i), next = addDays(today, 1);
      const same = dayNumber(birth, next) === monthNumber(birth, next.getFullYear(), next.getMonth() + 1);
      expect(cards.tomorrow({ birth, points, date: today }).light.includes("совпадёт"), today.toDateString()).toBe(same);
    }
  });
});

describe("a saved pair is on «Сегодня» only with the date entered there", () => {
  const row = { id: 7, product: "pair", inputs: { a: { birth: "1993-03-31" }, b: { birth: "1994-12-27" } } };
  it("matches either side and nothing else", async () => {
    const { pairOnToday } = await import("./close");
    expect(pairOnToday(row, "1993-03-31")).toBe(true);
    expect(pairOnToday(row, "1994-12-27")).toBe(true);
    expect(pairOnToday(row, "1988-05-15")).toBe(false);
    expect(pairOnToday(row, null)).toBe(false);
    expect(pairOnToday({ ...row, product: "personal" }, "1993-03-31")).toBe(false);
  });
});

describe("the birthday gift promises only what the order page promises", () => {
  const gift = (today: Date, birthday: Date) => pairCards("ru", null).birthdays.gift({
    date: birthday, days: Math.round((birthday.getTime() - today.getTime()) / 864e5), ready: 3, price: null });

  it("counts working days, as /individual does", () => {
    for (let i = 0; i < 60; i++) {
      const today = addDays(noon(2026, 10, 1), i), birthday = addDays(today, 4);
      const iso = (d: Date) => ({ day: d.getDate(), month: d.getMonth() + 1, year: d.getFullYear() });
      const ready = workdaysFrom(iso(today), 3);
      const key = `${birthday.getFullYear()}-${String(birthday.getMonth() + 1).padStart(2, "0")}-${String(birthday.getDate()).padStart(2, "0")}`;
      expect(gift(today, birthday).text.includes("успеваем"), today.toDateString()).toBe(ready <= key);
    }
  });

  it("names the last day an order still arrives on the birthday", () => {
    const text = gift(noon(2026, 10, 16), noon(2026, 10, 23)).text;
    expect(text).toContain("Готов за 3 рабочих дня");
    expect(text).toContain("до 18 ноября включительно");
    expect(gift(noon(2026, 10, 19), noon(2026, 10, 23)).text).toContain("чуть позже");
  });
});

describe("dates from the account on a new device", () => {
  it("offers each personal date once, with the owner's name when it was given", () => {
    const one = todayCards("ru", null).mine([{ birth: "1993-03-31", title: "Матрица 31 марта 1993" }, { birth: "1993-03-31", title: "x" }]);
    expect(one).toEqual({ kick: "Из вашего кабинета", title: "Это вы?", items: [{ birth: "1993-03-31", label: "Показать мой день · 31 марта 1993" }] });
    const two = todayCards("en", null).mine([{ birth: "1993-03-31", title: "Me" }, { birth: "1963-11-23", title: "Mum", renamed: true }]);
    expect(two?.title).toBe("Which date is yours?");
    expect(two?.items.map((i) => i.label)).toEqual(["Show my day · 31 March 1993", "Show my day · Mum, 23 November 1963"]);
    expect(todayCards("ru", null).mine([])).toBeNull();
    expect(todayCards("ru", null).mine([{ birth: "1993-03-31" }], "matrix")?.items[0].label).toBe("Показать мою матрицу · 31 марта 1993");
  });
});
