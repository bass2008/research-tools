import { L } from "./i18n";
import { describe, expect, it } from "vitest";

import { ARCANA, arcanum, roman } from "./arcana";
import {
  CHAKRA_PAGES,
  ENCYCLOPEDIA_PAGE_COUNT,
  POSITIONS,
  POSITION_KEYS,
  encyclopediaIndex,
  positionByKey,
} from "./encyclopedia";
import { arcanumContent, chakraContent, combinationContent, positionContent } from "./content";
import { calculate } from "./matrix";
import { SECTION_KEYS, build } from "./sections";

describe("состав энциклопедии", () => {
  it("22 аркана с уникальными слагами и номерами", () => {
    expect(ARCANA).toHaveLength(22);
    expect(new Set(ARCANA.map((a) => a.slug)).size).toBe(22);
    expect(ARCANA.map((a) => a.n)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
  });

  it("40 позиций: 22 раздела и 18 точек матрицы", () => {
    expect(POSITIONS).toHaveLength(40);
    expect(POSITIONS.filter((p) => p.kind === "section")).toHaveLength(22);
    expect(POSITIONS.filter((p) => p.kind === "point")).toHaveLength(18);
    expect(new Set(POSITION_KEYS).size).toBe(40);
    for (const key of SECTION_KEYS) expect(positionByKey(key)).toBeDefined();
  });

  // Семнадцать точек лежат в расчёте отдельным числом. Партнёрская точка R1 — восемнадцатая —
  // живёт внутри линии отношений (`love[1]`): страница в энциклопедии у неё есть, своего поля в
  // матрице нет, и таблица «Все позиции карты» её не показывает.
  it("точки карты — ровно те, что есть в матрице", () => {
    const m = calculate("1987-06-14", "f") as unknown as Record<string, unknown>;
    const points = POSITIONS.filter((x) => x.kind === "point");
    const inMatrix = points.filter((p) => typeof m[p.key] === "number");
    expect(inMatrix).toHaveLength(17);
    expect(points.filter((p) => typeof m[p.key] !== "number").map((p) => p.key))
      .toEqual(["love_middle"]);
    expect(m.love).toEqual(expect.arrayContaining([expect.any(Number)]));
  });

  it("7 чакр", () => {
    expect(CHAKRA_PAGES).toHaveLength(7);
    expect(CHAKRA_PAGES.map((c) => c.index)).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });

  it("итого 70 статических страниц", () => {
    expect(ENCYCLOPEDIA_PAGE_COUNT).toBe(70);
  });
});

describe("канонический контент по контракту", () => {
  it("каждый аркан отдаёт полную запись", () => {
    for (let n = 1; n <= 22; n++) {
      const e = arcanumContent(n)!;
      expect(e.n).toBe(n);
      expect(e.roman).toBe(roman(n));
      expect(e.slug).toBe(arcanum(n).slug);
      expect(e.short.length).toBeGreaterThan(10);
      expect(e.keywords.length).toBeGreaterThanOrEqual(4);
      expect(e.meaning.length).toBeGreaterThanOrEqual(3);
      expect(e.meaning.join(" ").length).toBeGreaterThan(500);
      expect(e.plus.length).toBeGreaterThanOrEqual(3);
      expect(e.minus.length).toBeGreaterThanOrEqual(3);
      expect(Object.keys(e.inPositions)).toHaveLength(40);
      expect(e.seo.title).toContain(String(n));
      expect(e.seo.description.length).toBeGreaterThan(60);
    }
  });

  it("тексты сочетаний для разбора различаются для разных пар", () => {
    const slugs = Array.from({ length: 22 }, (_, i) => i + 1).flatMap((a) =>
      Array.from({ length: 22 - a }, (_, j) => `${a}-${a + j + 1}`));
    const texts = slugs.map((s) => {
      return combinationContent(s)!.meaning.join(" ");
    });
    expect(new Set(texts).size).toBe(231);
    for (const t of texts) expect(t.length).toBeGreaterThan(350);
  });
});

describe("перелинковка без тупиков", () => {
  it("индекс ведёт на все арканы, позиции и чакры", () => {
    const idx = encyclopediaIndex();
    expect(idx.arcana).toHaveLength(22);
    expect(idx.positions).toHaveLength(40);
    expect(idx.chakras).toHaveLength(7);
    for (const a of idx.arcana) expect(a.href).toBe(`/encyclopedia/arcanum/${a.n}`);
    for (const p of idx.positions) expect(p.href).toBe(`/encyclopedia/position/${p.key}`);
    for (const c of idx.chakras) expect(c.href).toBe(`/encyclopedia/chakra/${c.key}`);
  });

  it("каждая позиция отчёта ведёт на существующий аркан", () => {
    const m = calculate("1987-06-14", "m");
    for (const s of build(m, true)) {
      for (const p of s.positions) {
        expect(p.arcanum).toBeGreaterThanOrEqual(1);
        expect(p.arcanum).toBeLessThanOrEqual(22);
        expect(p.href).toBe(`/encyclopedia/arcanum/${p.arcanum}`);
      }
    }
  });
});

describe("формулировки", () => {
  const corpus = [
    ...ARCANA.flatMap((a) => {
      const content = arcanumContent(a.n)!;
      return [
        content.short, ...content.meaning, ...content.plus, ...content.minus,
        ...Object.values(content.inPositions),
      ];
    }),
    ...POSITIONS.flatMap((p) => {
      const content = positionContent(p.key)!;
      return [p.title, content.lead, ...content.meaning];
    }),
    ...CHAKRA_PAGES.flatMap((c) => {
      const content = chakraContent(c.key)!;
      return [c.title, c.hint, ...content.level, ...content.columns.map((column) => column.text)];
    }),
  ]
    .join(" ")
    .toLowerCase();

  it("нет медицинских формулировок", () => {
    for (const root of [
      "лечени", "лечить", "лечит", "диагноз", "заболеван", "исцел", "целител", "болезн",
      "симптом", "терапи", "препарат", "набор веса", "алкогол",
    ]) {
      const pattern = new RegExp(`(^|[^а-яёa-z0-9])${root}`, "i");
      expect(pattern.test(corpus), pattern.source).toBe(false);
    }
  });

  it("нет обещаний гарантий", () => {
    for (const bad of ["гарантиру", "обязательно исполн", "точно сбудется", "100% результат"]) {
      expect(corpus, bad).not.toContain(bad);
    }
  });

  // Латиница в русском названии аркана означала бы, что в корпус попало английское имя.
  // Английский корпус на латинице и написан, поэтому правило проверяется на своём языке.
  it.runIf(L === "ru")("нет латиницы в названиях арканов", () => {
    for (const a of ARCANA) expect(a.title, a.title).not.toMatch(/[A-Za-z]/);
  });

  it("у каждого аркана непустое название без служебных символов", () => {
    for (const a of ARCANA) {
      expect(a.title.trim().length, String(a.n)).toBeGreaterThan(2);
      expect(a.title, a.title).not.toMatch(/[<>{}]/);
    }
  });
});
