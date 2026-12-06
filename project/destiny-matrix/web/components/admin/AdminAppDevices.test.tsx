import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));

import type { AdminAppDevice, AdminAppDeviceGroup } from "@/lib/api";
import { DeviceRow, buildText } from "./AdminAppDevices";

const install = (client_id: string, fields: Partial<AdminAppDevice> = {}): AdminAppDevice => ({
  client_id, device_id: "0a1b2c3d4e5f60718293a4b5", account: null, model: "iPhone15,2", runtime_version: "1.0.0",
  channel: "production", build: "apple-release", update: 2, last_seen_at: "2026-12-05T10:00:00Z", installed_at: null, ...fields,
});

const row = (group: AdminAppDeviceGroup) => renderToStaticMarkup(<table><tbody><DeviceRow group={group} /></tbody></table>);
const t = (text: string) => text;

describe("«Установки приложения»", () => {
  it("сборка подписана со слов приложения, у старой — по каналу", () => {
    expect(buildText("apple-release", "production", t)).toBe("App Store релиз");
    expect(buildText("google-prerelease", "production", t)).toBe("Google Play пре-релиз");
    expect(buildText("", "test", t)).toBe("дев");
    expect(buildText("", "production", t)).toBe("—");
  });

  it("строка — телефон: короткий ID, модель, версия свежей установки и число установок", () => {
    const html = row({ device_id: "0a1b2c3d4e5f60718293a4b5", installs: [install("new"), install("old", { build: "" })] });
    expect(html).toContain('data-testid="app-device-new"');
    expect(html).toContain("0a1b2c3d…");
    expect(html).toContain("iPhone15,2");
    expect(html).toContain("App Store релиз");
    expect(html).toContain("без входа");
    expect(html).toMatch(/data-testid="app-device-installs"[\s\S]*?2<\/span>/);
  });

  it("аккаунт — номер и почта", () => {
    const html = row({ device_id: null, installs: [install("one", { device_id: null, account: { id: 33, email: "me@example.ru" } })] });
    expect(html).toContain('#33<br/><span class="short-email" title="me@example.ru">me@example.ru</span>');
  });
});
