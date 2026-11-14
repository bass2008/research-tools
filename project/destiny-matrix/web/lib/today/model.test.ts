import { describe, expect, it } from "vitest";
import { dayPoints } from "@/lib/yearMatrix";
import { applyChange, canAddHand, mergePeople, nextBirthday, sameDayGroups, unnamedName } from "./close";
import { FREE_CHAPTERS, POINT_CHAPTERS } from "./points";
import { cellLit, chartPoints, checkBirth, dayLit, dayOf, monthNumber, parseBirth, themeOfDay, today, yearOf } from "./model";

const ME = "1993-03-31";
const points = chartPoints(ME);
const date = new Date(2026, 10, 11, 12);

describe("the day of «Сегодня»", () => {
  it("matches the worked example of the day forecast in «Prognostics»", () => {
    expect(dayPoints({ y: 1978, m: 3, d: 11 }, { y: 2023, m: 9, d: 20 })).toEqual({ A: 4, B: 12, C: 5, D: 21, E: 6 });
    expect(dayPoints({ y: 1990, m: 11, d: 3 }, { y: 2026, m: 11, d: 10 }).B).toBe(22);
  });

  it("matches the site's control example: 31.03.1993 on 11.11.2026", () => {
    const r = today(ME, date);
    expect(r.week.map((d) => d.n)).toEqual([5, 7, 9, 11, 13, 6, 8]);
    expect(r.summary).toEqual([4, 3, 22, 11, 4]);
    expect(monthNumber(ME, 2026, 11)).toBe(7);
    expect(yearOf(ME, 2026, 11)).toEqual({ n: 6, periods: [15, 12, 9], current: 2 });
    expect(themeOfDay(date)).toBe(10);
  });

  it("names a point of a chapter not read yet first, and every point that holds the number", () => {
    const free = (k: string) => FREE_CHAPTERS.has(POINT_CHAPTERS[k][0]);
    for (let n = 1; n <= 22; n++) {
      const lit = dayLit(points, n);
      expect(lit.sort()).toEqual(Object.keys(points).filter((k) => points[k] === n).sort());
      const ordered = dayLit(points, n);
      expect(ordered.findIndex(free) === -1 || ordered.slice(ordered.findIndex(free)).every(free)).toBe(true);
    }
    expect(dayOf(ME, points, date, cellLit).where).toEqual(cellLit(points, 5));
  });

  it("parses only real dates", () => {
    expect(parseBirth("1987-06-14")).toEqual({ y: 1987, m: 6, d: 14 });
    expect(parseBirth("1993-02-30")).toBeNull();
    expect(parseBirth("14.06.1987")).toBeNull();
  });
});

describe("one date check for every form", () => {
  const now = new Date(2026, 10, 13, 12);
  const check = (d: string, m: string, y: string, lang: "ru" | "en" = "ru") => checkBirth({ d, m, y }, now, lang);
  it("says what to fix", () => {
    expect(check("31", "3", "93")).toEqual({ field: "y", message: "Введите год полностью: четыре цифры" });
    expect(check("30", "2", "1993")).toEqual({ field: "d", message: "Проверьте число: в феврале 1993 года 28 дней" });
    expect(check("30", "2", "1993", "en")).toEqual({ field: "d", message: "Check the day: February 1993 has 28 days" });
    expect(check("1", "", "1993")).toEqual({ field: "m", message: "Выберите месяц" });
    expect(check("14", "11", "2026")).toEqual({ field: "d", message: "Проверьте дату: она ещё не наступила" });
    expect(check("31", "3", "1993")).toEqual({ iso: "1993-03-31" });
  });
});

describe("people close to you", () => {
  it("names the unnamed by the next free number and keeps a date added elsewhere", () => {
    const list = [{ id: "p1", name: "Близкий 2", birth: "1990-01-01" }];
    expect(unnamedName(list, "ru")).toBe("Близкий 3");
    const fresh = [...list, { id: "p9", name: "Оля", birth: "1991-01-01" }];
    expect(applyChange(fresh, { kind: "add", id: "p2", name: "", birth: "1992-01-01" }, "ru").map((p) => p.name)).toEqual(["Близкий 2", "Оля", "Близкий 3"]);
    expect(applyChange(fresh, { kind: "remove", id: "p1" }, "ru").map((p) => p.id)).toEqual(["p9"]);
    expect(applyChange(fresh, { kind: "edit", id: "p9", name: "", birth: "1991-02-02" }, "ru")[1]).toEqual({ id: "p9", name: "Оля", birth: "1991-02-02" });
  });

  it("finds the next birthday, 29 February in a common year on the 28th", () => {
    expect(nextBirthday("2000-02-29", new Date(2027, 0, 10))).toMatchObject({ days: 49, age: 27 });
    expect(nextBirthday("1990-11-13", new Date(2026, 10, 13, 9))).toMatchObject({ days: 0, age: 36 });
  });

  it("groups people who share today's number", () => {
    expect(sameDayGroups([5, 7, 5, 0, 7, 9])).toEqual([[0, 2], [1, 4]]);
  });
});

describe("signing in keeps the limit of dates added by hand", () => {
  const person = (id: string, birth: string) => ({ id, name: id, birth });
  it("adds the guest's dates only up to five", () => {
    const account = [person("p1700000000001", "1990-01-01"), person("p1700000000002", "1991-01-01")];
    const guest = [3, 4, 5, 6].map((i) => person(`p170000000000${i}`, `199${i}-01-01`));
    expect(mergePeople(account, guest).map((p) => p.id)).toEqual([...account, ...guest.slice(0, 3)].map((p) => p.id));
    expect(mergePeople(account, [])).toHaveLength(2);
  });

  it("gives a guest's «Близкий N» the next free number when the account already has it", () => {
    const account = [{ id: "p1", name: "Близкий 1", birth: "1990-01-01" }];
    const guest = [{ id: "p2", name: "Близкий 1", birth: "1991-01-01" }, { id: "p3", name: "Someone close 2", birth: "1992-01-01" }];
    expect(mergePeople(account, guest).map((p) => p.name)).toEqual(["Близкий 1", "Близкий 2", "Someone close 3"]);
  });
});

describe("«Сегодня» holds five close people at most (Decision 36)", () => {
  const person = (id: string, saved = false) => ({ id, name: id, birth: "1990-01-01", saved });
  it("counts saved pairs and dates added by hand together", () => {
    expect(canAddHand([person("r1", true), person("r2", true), person("p1"), person("p2")])).toBe(true);
    expect(canAddHand([person("r1", true), person("r2", true), person("p1"), person("p2"), person("p3")])).toBe(false);
    expect(canAddHand([{ ...person("d1"), demo: true }, person("p1"), person("p2"), person("p3"), person("p4")])).toBe(true);
  });

  it("forgets the dates added by hand for a person whose saved pair is hidden", () => {
    const list = [{ id: "p1", name: "Вика", birth: "1994-12-27" }, { id: "p2", name: "Аня", birth: "1990-07-14" }];
    expect(applyChange(list, { kind: "forget", birth: "1994-12-27" }, "ru").map((p) => p.id)).toEqual(["p2"]);
  });
});
