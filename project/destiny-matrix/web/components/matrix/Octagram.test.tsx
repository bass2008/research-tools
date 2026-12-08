import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Octagram from "./Octagram";
import { calculate } from "@/lib/matrix";
import { individualCardLinks } from "@/lib/individualCardLinks";
import { MAP_POINTS, mapPoint, mapXY } from "@/lib/matrixMap";

// Дата с непустыми линиями: она же разобрана во внешнем источнике метода (линия любви 15–5–8).
const M = calculate({ year: 1990, month: 7, day: 15 }, "f");
const html = renderToStaticMarkup(<Octagram m={M} />);

/** Кружки точек. Кольца рисуются классом `ring` и без заливки — по ней точки и отличаются. */
function dots(markup: string) {
  return [...markup.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="[^"]*">/g)].map(
    (m) => ({ x: Number(m[1]), y: Number(m[2]), r: Number(m[3]) }),
  );
}

describe("октаграмма", () => {
  it("рисует точку Q и у матрицы, сохранённой до появления тройки", () => {
    const { material_karma: _saved, ...legacy } = M;
    expect(() => renderToStaticMarkup(<Octagram m={legacy as typeof M} />)).not.toThrow();
  });

  it("рисует все точки метода, а не только тринадцать", () => {
    expect(dots(html).length).toBe(MAP_POINTS.length);
  });

  // Ради этого правка и делалась: человек читает «10 под сердцем», а на карте такого места нет.
  it("ставит точки второго порядка туда же, где их показывает энциклопедия", () => {
    const placed = dots(html);
    for (const key of [
      "karmic_tail_middle", "material_attitude", "money_love_crossing", "love_middle", "money_middle",
      "ajna_physics", "ajna_energy", "anahata_physics", "anahata_energy",
    ]) {
      const [x, y] = mapXY(mapPoint(key)!);
      expect(
        placed.some((d) => Math.abs(d.x - x) < 0.2 && Math.abs(d.y - y) < 0.2),
        `нет точки ${key} в (${x.toFixed(1)}, ${y.toFixed(1)})`,
      ).toBe(true);
    }
  });

  it("берёт значения из линий движка, а не пересчитывает по-своему", () => {
    // Подпись узла собирает словарь языка, поэтому и ожидание собирается им же: берём подпись
    // точки схемы и читаем номер аркана из того же заголовка.
    const shown = (key: string) => {
      const point = MAP_POINTS.find((p) => p.key === key)!;
      const label = `${point.label} · ${point.symbol}`;
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return Number(new RegExp(`<title>${escaped}[^<]*?(\\d+)`).exec(html)?.[1]);
    };
    expect(shown("love_middle")).toBe(M.love[1]);
    expect(shown("money_love_crossing")).toBe(M.love[2]);
    expect(shown("money_middle")).toBe(M.money[1]);
    expect(shown("karmic_tail_middle")).toBe(M.karmic_tail[1]);
    expect(shown("material_attitude")).toBe(M.material_karma[1]);
    expect(shown("ajna_energy")).toBe(M.talent[1]);
    const anahata = M.chakras.find((c) => c.key === "anahata")!;
    expect(shown("anahata_physics")).toBe(anahata.physics);
    expect(shown("anahata_energy")).toBe(anahata.energy);
    expect(shown("ajna_physics")).toBe(M.chakras.find((c) => c.key === "ajna")!.physics);
  });

  // Восемь новых кружков втиснуты между уже стоявшими: R1 отходит от R всего на 55 единиц
  // viewBox, N от M — на 53. Наложение здесь не падение, а нечитаемая карта.
  it("не даёт кружкам наезжать друг на друга", () => {
    const placed = dots(html);
    const touching: string[] = [];
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!, b = placed[j]!;
        const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
        if (gap < 4) touching.push(`(${a.x},${a.y}) и (${b.x},${b.y}): зазор ${gap.toFixed(1)}`);
      }
    }
    expect(touching).toEqual([]);
  });

  // Подписи «небо» стояли на радиусе 195 — ровно там, где теперь сидят P и N.
  it("держит подписи осей в стороне от кружков", () => {
    const labels = [...html.matchAll(/<text class="lbl" x="([\d.]+)" y="([\d.]+)">/g)].map((m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
    }));
    expect(labels.length).toBe(4);
    for (const label of labels) {
      for (const dot of dots(html)) {
        // подпись занимает примерно 34 × 9 единиц viewBox; проверяем её габарит, а не точку
        const dx = Math.max(0, Math.abs(label.x - dot.x) - 17);
        const dy = Math.max(0, Math.abs(label.y - dot.y) - 5);
        expect(
          Math.hypot(dx, dy),
          `подпись (${label.x}, ${label.y}) задевает кружок (${dot.x}, ${dot.y})`,
        ).toBeGreaterThan(dot.r);
      }
    }
  });

  it("делает каждую точку ссылкой на свой аркан", () => {
    const links = [...html.matchAll(/<a[^>]*href="\/(?:ru|en)\/encyclopedia\/arcanum\/(\d+)"/g)];
    expect(links.length).toBe(MAP_POINTS.length);
    for (const link of links) {
      expect(Number(link[1])).toBeGreaterThanOrEqual(1);
      expect(Number(link[1])).toBeLessThanOrEqual(22);
    }
  });

  it("на странице карты обходится без ссылок", () => {
    const plain = renderToStaticMarkup(<Octagram m={M} linked={false} />);
    expect(plain).not.toContain("<a href");
    expect(dots(plain).length).toBe(MAP_POINTS.length);
  });

  it("связывает чакры с позициями, даже когда номера арканов повторяются", () => {
    const repeated = renderToStaticMarkup(<Octagram m={calculate("1993-03-31", "m")} />);
    const points = [...repeated.matchAll(/data-map-point="([^"]+)" data-map-chakras="([^"]+)"/g)];
    const expected: Record<string, string[]> = {
      muladhara: ["year", "mission"],
      svadhisthana: ["comfort_east", "comfort_south"],
      manipura: ["center"],
      anahata: ["anahata_physics", "anahata_energy"],
      vishuddha: ["comfort_west", "comfort_north"],
      ajna: ["ajna_physics", "ajna_energy"],
      sahasrara: ["day", "month"],
    };
    for (const [chakra, keys] of Object.entries(expected)) {
      expect(points.filter((point) => point[2] === chakra).map((point) => point[1]).sort())
        .toEqual([...keys].sort());
    }
    expect(points).toHaveLength(13);
  });

  it("не добавляет подсветку в PDF", () => {
    const printed = renderToStaticMarkup(<Octagram m={M} printing />);
    expect(printed).not.toContain("data-chakra-halo");
    expect(printed).not.toContain("data-map-chakras");
    expect(dots(printed)).toHaveLength(MAP_POINTS.length);
  });

  // Decision 46: the point leads to «N аркан в визитке», not to the general article of the arcanum.
  it("ведёт точку на статью «аркан в позиции», если она есть", () => {
    const linked = renderToStaticMarkup(<Octagram m={M} links={individualCardLinks("ru")} />);
    expect(linked).toMatch(new RegExp(`href="(?:/[a-z]{2})?/encyclopedia/position/day/${M.day}"`));
    expect(linked).toMatch(new RegExp(`href="(?:/[a-z]{2})?/encyclopedia/position/center/${M.center}"`));
    expect(linked).toMatch(new RegExp(`href="(?:/[a-z]{2})?/encyclopedia/arcanum/${M.father_line}"`));
    expect(html).not.toContain("/encyclopedia/position/day/");
  });
});
