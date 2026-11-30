import { describe, expect, it } from "vitest";

import { pairInputs, pairNamesKey } from "./inputs";

describe("пара для покупки и сохранения", () => {
  it("кладёт введённое имя рядом с его датой и не пишет пустое", () => {
    expect(pairInputs({ a: "1988-07-14", b: "1990-11-03" }, { a: " Anna ", b: "" }))
      .toEqual({ a: { birth: "1988-07-14", name: "Anna" }, b: { birth: "1990-11-03" } });
    expect(pairInputs({ a: "1988-07-14", b: "1990-11-03" }))
      .toEqual({ a: { birth: "1988-07-14" }, b: { birth: "1990-11-03" } });
  });

  it("узнаёт ту же пару в любом порядке и видит смену имён", () => {
    const anna = { birth: "1988-07-14", name: "Anna" }, kostya = { birth: "1990-11-03", name: "Konstantin" };
    expect(pairNamesKey(anna, kostya)).toBe(pairNamesKey(kostya, anna));
    expect(pairNamesKey(anna, kostya)).not.toBe(pairNamesKey({ birth: "1988-07-14" }, kostya));
  });
});
