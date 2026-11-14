import { describe, expect, it } from "vitest";
import { calculate } from "./matrix";
import { dayPoints, generalDay, monthPoints, yearMatrix, yearPoints } from "./yearMatrix";

// The year example (07.10.1988, 2027) states the centre and the three periods in its own text.
describe("матрица года", () => {
  it("совпадает с примером разбора года: центр Сила, периоды Суд, Император, Влюблённые", () => {
    expect(yearMatrix({ y: 1988, m: 10, d: 7 }, 2027)).toEqual({ centre: 11, periods: [20, 4, 6] });
  });
});

// «Прогностика»: 28.07.1991 на 2023 — А 6, Б 8, В 9, Г 5, Д 10, Е 14, Ё 17, Ж 14, З 11; трети 10, 20, 3.
// Прогноз на месяц: 30.06.1998 на июнь 2023 — А 7, Б 12, В 7, Г 8, Д 7, Е 19, Ё 19, Ж 15, З 15.
describe("точки матрицы года и месяца по примерам книги", () => {
  it("год", () => {
    const p = yearPoints({ y: 1991, m: 7, d: 28 }, 2023);
    expect(["A", "B", "C", "D", "E", "F", "G", "H", "I", "P1", "P2", "P3"].map((k) => p[k as keyof typeof p]))
      .toEqual([6, 8, 9, 5, 10, 14, 17, 14, 11, 10, 20, 3]);
  });
  it("месяц", () => {
    const p = monthPoints({ y: 1998, m: 6, d: 30 }, 2023, 6);
    expect(["A", "B", "C", "D", "E", "F", "G", "H", "I"].map((k) => p[k as keyof typeof p])).toEqual([7, 12, 7, 8, 7, 19, 19, 15, 15]);
  });
  it("день месяца складывается целиком: декабрь 2027 для 07.10.1988", () => {
    expect(monthPoints({ y: 1988, m: 10, d: 7 }, 2027, 12).A).toBe(3);
  });
});

// Прогноз на день: 20.09.2023 для 11.03.1978 — А 4, Б 12, В 5, Г 21, центр 6.
describe("матрица дня", () => {
  it("совпадает с примером книги", () => {
    expect(dayPoints({ y: 1978, m: 3, d: 11 }, { y: 2023, m: 9, d: 20 })).toEqual({ A: 4, B: 12, C: 5, D: 21, E: 6 });
  });
  it("месяц складывается без правила двенадцати", () => {
    expect(dayPoints({ y: 1990, m: 11, d: 3 }, { y: 2026, m: 11, d: 10 }).B).toBe(22);
  });
  it("даёт числа из статьи «Матрица дня»", () => {
    expect(calculate("2026-11-11").center).toBe(10);
    expect(dayPoints({ y: 1979, m: 6, d: 28 }, { y: 2026, m: 11, d: 11 }).E).toBe(13);
  });
});

describe("общая энергия дня", () => {
  it("равна центру схемы по самой дате", () => {
    for (let t = Date.UTC(1950, 0, 1); t <= Date.UTC(2026, 10, 12); t += 7 * 86_400_000) {
      const day = new Date(t), y = day.getUTCFullYear(), m = day.getUTCMonth() + 1, d = day.getUTCDate();
      const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      expect(generalDay({ y, m, d }), iso).toBe(calculate(iso).center);
    }
  });

  it("считается и на будущие даты: пример статьи 5 января 2030 — 22", () => {
    expect(generalDay({ y: 2030, m: 1, d: 5 })).toBe(22);
  });
});
