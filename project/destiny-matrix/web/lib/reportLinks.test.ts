import { describe, expect, it } from "vitest";

import fixture from "./__fixtures__/sections.json";
import { calculate } from "./matrix";
import { mapPointsBySymbol } from "./matrixMap";
import { pointHref, pointLinksOf } from "./pointLinks";
import { registryItems } from "./positionArcanum";
import { build, withLockedPreview, withPositionArticles } from "./sections";

// Decision 47: every card of the personal report leads to the encyclopedia — the arcanum article always, and the
// «N аркан в …» article whenever the chart sends that point there (Decision 46).
const LINKS = pointLinksOf(registryItems());
const SELECTORS = new Map(fixture.sections.map((s) => [s.key, s.positions.map((p) => p.selector)]));
const OWN = new Set(registryItems().map((row) => row.position));

// a date every 41 days over 1900–2025 covers every reachable value of the points without building 46 000 reports
const dates: string[] = [];
for (let t = Date.UTC(1900, 0, 1); t < Date.UTC(2026, 0, 1); t += 41 * 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));

// builds reports for hundreds of dates: under the gate's load this takes longer than the default 5 s
describe("ссылки личного отчёта в энциклопедию", { timeout: 30_000 }, () => {
  it("каждая карточка ведёт на статью аркана — в открытом и в закрытом разделе", () => {
    const broken: string[] = [];
    for (const date of dates) {
      const m = calculate(date, "f");
      for (const s of [...build(m, true), ...withLockedPreview(m, build(m, false))]) {
        for (const p of s.positions) {
          if (p.href !== `/encyclopedia/arcanum/${p.arcanum}`) broken.push(`${date} ${s.key} ${p.label}: ${p.href}`);
        }
      }
    }
    expect(broken.slice(0, 10)).toEqual([]);
  });

  it("карточка точки со статьёй ведёт и на неё — туда же, куда кружок схемы", () => {
    const missing: string[] = [];
    let linked = 0;
    for (const date of dates) {
      const m = calculate(date, "f");
      for (const s of withPositionArticles(m, build(m, true))) {
        const symbols = SELECTORS.get(s.key) ?? [];
        const seen = new Set<string>();
        s.positions.forEach((p, i) => {
          const point = symbols.length === s.positions.length ? mapPointsBySymbol([symbols[i]!])[0]?.key : undefined;
          const chart = point ? pointHref(LINKS, point, p.arcanum) : null;
          const expected = chart && !chart.startsWith("/encyclopedia/arcanum/") ? chart : null;
          const mark = `${expected}`;
          if (!expected || seen.has(mark)) return;
          seen.add(mark);
          if (!p.article) missing.push(`${date} ${s.key} ${p.label} ${p.arcanum}: нет ссылки на ${expected}`);
          else linked++;
        });
      }
    }
    expect(missing.slice(0, 10)).toEqual([]);
    expect(linked).toBeGreaterThan(0);
  });

  it("у переписанных позиций статья есть у каждой карточки", () => {
    const missing: string[] = [];
    for (const date of dates) {
      const m = calculate(date, "f");
      for (const s of withPositionArticles(m, build(m, true))) {
        const symbols = SELECTORS.get(s.key) ?? [];
        const keys = fixture.sections.find((x) => x.key === s.key)?.positions.map((p) => p.position_key) ?? [];
        if (keys.length !== s.positions.length) continue;
        const seen = new Set<string>();
        s.positions.forEach((p, i) => {
          const mark = `${keys[i]}:${p.arcanum}`;
          if (!OWN.has(keys[i]!) || seen.has(mark)) return;
          seen.add(mark);
          if (!p.article) missing.push(`${date} ${s.key} ${symbols[i]} ${keys[i]}/${p.arcanum}`);
        });
      }
    }
    expect(missing.slice(0, 10)).toEqual([]);
  });
});
