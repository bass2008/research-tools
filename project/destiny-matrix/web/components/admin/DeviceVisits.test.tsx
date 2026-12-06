import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));

import type { AdminAppLaunchRow } from "@/lib/api";
import { DeviceLaunches, SIZE } from "./DeviceVisits";

const launch = (id: number, user: AdminAppLaunchRow["user"]): AdminAppLaunchRow => ({
  id, user, seen_at: "2026-12-01T10:00:00Z", install_id: "a1b2c3d4e5f6a7b8", appmetrica_id: null, device_id: "0a1b2c3d4e5f6071",
  model: "Pixel 7", app_version: "1.0.2", country: "RU", locale: "ru", source: "rustore", duration_seconds: 40,
});

const render = (items: AdminAppLaunchRow[], total = items.length) =>
  renderToStaticMarkup(<DeviceLaunches data={{ items, total }} page={1} loading={false} onPage={() => {}} />);

describe("«Все визиты» устройства", () => {
  it("строка — запуск со своим логином, запуск без входа так и подписан", () => {
    const html = render([launch(1, { id: 7, email: "who@example.ru" }), launch(2, null)]);
    expect(html).toContain('#7<br/><span class="short-email" title="who@example.ru">who@example.ru</span>');
    expect(html).toContain("без входа");
    expect(html.match(/<tr>/g)).toHaveLength(3);
  });

  it("устройство одно на всё окно: столбца «Устройство» нет", () => {
    expect(render([launch(1, null)])).not.toContain("Устройство");
  });

  it("листание — только когда запусков больше страницы", () => {
    expect(render([launch(1, null)], SIZE)).not.toContain("cabinet-pagination");
    expect(render([launch(1, null)], SIZE + 1)).toContain(`1 / 2 · всего ${SIZE + 1}`);
  });
});
