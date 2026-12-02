import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));

import type { AdminAppVisit } from "@/lib/api";
import { AppVisitCells, AppVisitHead, appVisitKey } from "./UserVisits";

const visit = (locale: string | null): AdminAppVisit => ({
  install_id: "a1b2c3d4e5f6", app_version: "1.0.0", appmetrica_id: null, firebase_id: null, country: "DE", locale,
  source: "google", duration_seconds: 70, first_seen_at: "2026-12-01T10:00:00Z", last_seen_at: "2026-12-01T11:00:00Z",
});

const cells = (html: string) => [...html.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(match => match[1]);

describe("язык мобильного визита в админке", () => {
  it("стоит сразу за страной", () => {
    const head = cells(renderToStaticMarkup(<table><thead><tr><AppVisitHead grouped /></tr></thead></table>));
    const row = cells(renderToStaticMarkup(<table><tbody><tr><AppVisitCells item={visit("en")} /></tr></tbody></table>));
    expect(head.indexOf("Язык")).toBe(head.indexOf("Страна") + 1);
    expect(row[head.indexOf("Страна")]).toBe("DE");
    expect(row[head.indexOf("Язык")]).toBe("en");
    expect(row).toHaveLength(head.length);
  });

  it("у старого визита без языка — прочерк", () => {
    const html = renderToStaticMarkup(<table><tbody><tr><AppVisitCells item={visit(null)} /></tr></tbody></table>);
    expect(html).toContain('data-testid="app-visit-locale">—<');
  });

  it("разные языки — разные группы", () => {
    expect(appVisitKey(visit("ru"))).not.toBe(appVisitKey(visit("en")));
  });
});
