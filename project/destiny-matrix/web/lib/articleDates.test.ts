import { describe, expect, it } from "vitest";

import { articleList } from "@/components/enc/EncShell";
import { ARTICLE_PUBLISHED } from "./articleDates";

describe("articles list", () => {
  it("knows the date of every article", () => {
    const missing = articleList().map((a) => a.href).filter((href) => !ARTICLE_PUBLISHED[href]);
    expect(missing).toEqual([]);
  });

  it("goes from the newest to the oldest and ends with the author", () => {
    const list = articleList().map((a) => a.href);
    expect(list[list.length - 1]).toBe("/encyclopedia/author");
    const dates = list.slice(0, -1).map((href) => ARTICLE_PUBLISHED[href]);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(list[0]).toBe("/encyclopedia/day");
  });
});
