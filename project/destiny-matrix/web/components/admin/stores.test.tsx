import { describe, expect, it } from "vitest";
import { ADMIN_EN } from "@/lib/i18n/dict/admin";

const EN: Record<string, string> = ADMIN_EN;
import { STORE_NAMES, buildLabel, storeName } from "./stores";

describe("магазины и сборки в админке", () => {
  it("у каждой сборки магазина — своя подпись, App Store тоже", () => {
    expect(buildLabel("rustore-release")).toBe("RuStore релиз");
    expect(buildLabel("google-prerelease")).toBe("Google Play пре-релиз");
    expect(buildLabel("apple-release")).toBe("App Store релиз");
    expect(buildLabel("apple-prerelease")).toBe("App Store пре-релиз");
    expect(buildLabel("dev")).toBe("дев");
  });

  it("незнакомая сборка — без подписи", () => {
    for (const build of ["", "<script>", "huawei-release", "apple-beta", "google-release-x", "constructor-release"]) {
      expect(buildLabel(build), build).toBeNull();
    }
    expect(storeName("local")).toBeUndefined();
    expect(storeName("toString")).toBeUndefined();
  });

  it("у каждой подписи есть английский перевод", () => {
    for (const store of Object.keys(STORE_NAMES)) {
      for (const kind of ["prerelease", "release"]) {
        const label = buildLabel(`${store}-${kind}`)!;
        expect(EN[label], label).toBeTruthy();
      }
    }
    expect(EN["дев"]).toBe("dev");
  });
});
