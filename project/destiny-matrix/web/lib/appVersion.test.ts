import { describe, expect, it } from "vitest";
import { appFileSize, appVersionLabel } from "./appVersion";

describe("appVersionLabel", () => {
  it("counts the JS update in the third number, as the app's settings show it", () => {
    expect(appVersionLabel("1.0.0", 1)).toBe("1.0.1");
    expect(appVersionLabel("1.2.0", 7)).toBe("1.2.7");
  });
  it("names the build's own JS by the build's version", () => {
    expect(appVersionLabel("1.0.0", null)).toBe("1.0.0");
    expect(appVersionLabel("1.0.0", 0)).toBe("1.0.0");
  });
  it("never writes a plus: a version it cannot count in stays as it is", () => {
    expect(appVersionLabel("dev", 3)).toBe("dev");
  });
});

describe("appFileSize", () => {
  it("shows megabytes with one decimal and kilobytes whole, in the admin's language", () => {
    expect(appFileSize(7_409_908, "ru")).toBe("7,4 МБ");
    expect(appFileSize(747_383, "ru")).toBe("747 КБ");
    expect(appFileSize(7_409_908, "en")).toBe("7.4 MB");
    expect(appFileSize(312, "ru")).toBe("< 1 КБ");
  });
});
