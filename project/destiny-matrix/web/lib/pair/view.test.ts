import { describe, expect, it } from "vitest";
import { pairNames, pairView } from "./view";

const a = { birth: "1993-03-31" }, b = { birth: "1990-10-10" };

describe("one name of a pair on every screen", () => {
  it("calls the other person by the name the pair got in the account", () => {
    expect(pairNames(a, b, "ru", { title: "Олег", renamed: true })).toEqual({ a: "Партнёр 1", b: "Олег" });
    expect(pairNames(a, b, "ru", { title: "Олег", renamed: true, me: "1990-10-10" })).toEqual({ a: "Олег", b: "Вы" });
  });

  it("keeps typed names and ignores a title that was never given", () => {
    expect(pairNames({ ...a, name: "Сергей" }, b, "ru", { title: "Пара 31 марта", renamed: false })).toEqual({ a: "Сергей", b: "Партнёр 2" });
    expect(pairNames({ ...a, name: "Сергей" }, { ...b, name: "Вика" }, "ru", { title: "Олег", renamed: true, me: a.birth })).toEqual({ a: "Сергей", b: "Вика" });
  });

  it("titles the saved pair page by the given name", () => {
    expect(pairView({ a, b }, "ru", { title: "Олег", renamed: true })?.title).toBe("Олег");
    expect(pairView({ a, b }, "ru")?.title).not.toBe("Олег");
  });
});
