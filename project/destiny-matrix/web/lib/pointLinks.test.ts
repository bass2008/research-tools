import { describe, expect, it } from "vitest";

import { individualCardLinks } from "./individualCardLinks";
import { pointHref, pointLinksOf } from "./pointLinks";

// Decision 46: a chart point leads to its «N аркан в позиции» article when there is one.
describe("ссылки точек на статьи «аркан в позиции»", () => {
  const links = pointLinksOf([
    { position: "day", arcanum: 5 },
    { position: "relations", arcanum: 3 },
    { position: "money", arcanum: 3 },
    { position: "profession", arcanum: 4 },
  ]);

  it("своя страница точки и страница единственной линии через точку", () => {
    expect(links["day/5"]).toBe("/encyclopedia/position/day/5");
    expect(links["comfort_south/3"]).toBe("/encyclopedia/position/relations/3");
    expect(links["love_middle/3"]).toBe("/encyclopedia/position/relations/3");
    expect(links["comfort_east/3"]).toBe("/encyclopedia/position/money/3");
    expect(links["month/4"]).toBe("/encyclopedia/position/profession/4");
  });

  it("точка на двух линиях со страницами ссылки не получает", () => {
    expect(links["money_love_crossing/3"]).toBeUndefined();
  });

  it("без статьи — общая статья аркана", () => {
    expect(pointHref(links, "day", 5)).toBe("/encyclopedia/position/day/5");
    expect(pointHref(links, "day", 6)).toBe("/encyclopedia/arcanum/6");
    expect(pointHref(undefined, "day", 5)).toBe("/encyclopedia/arcanum/5");
  });

  it.each(["ru", "en"] as const)("%s: визитка — по всем 22 арканам", (L) => {
    const all = individualCardLinks(L);
    for (let n = 1; n <= 22; n++) expect(all[`day/${n}`]).toBe(`/encyclopedia/position/day/${n}`);
  });
});
