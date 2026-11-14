import { describe, expect, it } from "vitest";
import { forLocale } from "@/lib/encyclopedia";
import { nearbyPositions } from "./encPosition";

const { POSITIONS } = forLocale("ru");
const near = (key: string) => nearbyPositions(POSITIONS, POSITIONS.find((p) => p.key === key)!).map((p) => p.key);

describe("nearby in the chart", () => {
  it("shows the points a point is made of and the points made of it", () => {
    expect(near("comfort_west")).toEqual(["day", "center"]);
    expect(near("center")).toEqual(["day", "month", "year", "mission", "comfort_west", "comfort_north", "comfort_east", "comfort_south"]);
    expect(near("harmony")).toEqual(["planetary", "purpose_personal", "purpose_social"]);
  });

  it("shows the sections around a section in reading order", () => {
    const sections = POSITIONS.filter((p) => p.kind === "section");
    const list = nearbyPositions(POSITIONS, sections[0]);
    expect(list.map((p) => p.key)).toEqual(sections.slice(1, 5).map((p) => p.key));
  });
});
