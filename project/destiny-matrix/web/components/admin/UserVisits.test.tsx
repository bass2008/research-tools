import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));

import type { AdminAppLaunch, AdminAppVisit, AdminVisit } from "@/lib/api";
import { AppVisitCells, AppVisitHead, Logins, appVisitKey, mergeVisits } from "./UserVisits";
import { visitDetailRows } from "./VisitDetails";

const visit = (locale: string | null): AdminAppVisit => ({
  device: "0a1b2c3d4e5f6071", device_id: "0a1b2c3d4e5f6071", model: "SM-S928B", install_ids: ["a1b2c3d4e5f6", "f6e5d4c3b2a1"], app_version: "1.0.0",
  appmetrica_ids: ["1234567890", "9876543210"], country: "DE", locale,
  source: "google", duration_seconds: 70, first_seen_at: "2026-12-01T10:00:00Z", last_seen_at: "2026-12-01T11:00:00Z",
});

const cells = (html: string) => [...html.matchAll(/<t[hd](?:\s[^>]*)?>(.*?)<\/t[hd]>/g)].map(match => match[1]);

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

describe("сведения мобильного визита", () => {
  it("таблица не показывает AppMetrica ID и Firebase ID, в строке — меню «Действия»", () => {
    const head = cells(renderToStaticMarkup(<table><thead><tr><AppVisitHead grouped={false} /></tr></thead></table>));
    const html = renderToStaticMarkup(<table><tbody><tr><AppVisitCells item={visit("ru")} /></tr></tbody></table>);
    expect(head).not.toContain("AppMetrica ID");
    expect(head).not.toContain("Firebase ID");
    expect(head.at(-1)).toBe("Действия");
    expect(html).not.toContain("1234567890");
    expect(html).toContain('data-testid="visit-actions"');
  });

  it("«Сведения» несут все поля визита, AppMetrica ID и полную установку тоже", () => {
    const t = (text: string, ...values: (string | number)[]) => values.reduce<string>((s, v, i) => s.replace(`{${i}}`, String(v)), text);
    const rows = visitDetailRows(visit("en"), { id: 7, email: "a@example.ru" }, t, (iso) => iso);
    const labels = rows.map(([label]) => label);
    expect(labels).toEqual(["Логин", "Устройство", "Модель", "Установки", "Версия", "AppMetrica ID", "Страна", "Язык", "Откуда", "Впервые замечен", "Последний раз", "Длительность"]);
    const html = renderToStaticMarkup(<table><tbody>{rows.map(([l, v]) => <tr key={l}><td>{l}</td><td>{v}</td></tr>)}</tbody></table>);
    for (const id of ["0a1b2c3d4e5f6071", "a1b2c3d4e5f6", "f6e5d4c3b2a1", "1234567890", "9876543210"]) expect(html).toContain(id);
    expect(html).toContain("#7 a@example.ru");
    expect(html).toContain("Google Play");
  });
});

describe("устройство мобильного визита", () => {
  it("в группе устройство и его установки — одна колонка, ID спрятаны за значками", () => {
    const head = cells(renderToStaticMarkup(<table><thead><tr><AppVisitHead grouped /></tr></thead></table>));
    const html = renderToStaticMarkup(<table><tbody><tr><AppVisitCells item={visit("ru")} /></tr></tbody></table>);
    const row = cells(html);
    expect(head.slice(0, 2)).toEqual(["Устройство", "Версия"]);
    expect(row[0]).toContain('data-testid="visit-device"');
    expect(row[0]).toContain("SM-S928B");
    expect(row[0]).toContain('data-testid="visit-installs"');
    expect(row[0]).toMatch(/>2<\/span><\/button>/);
    expect(html).not.toContain("0a1b2c3d4e5f6071");
    expect(html).not.toContain("f6e5d4c3");
  });

  it("у запуска — его установка, у старого запуска без ID устройства — пусто", () => {
    const launch: AdminAppLaunch = { id: 1, seen_at: "2026-12-01T10:00:00Z", device_id: null, model: null, install_id: "a1b2c3d4e5f6",
      appmetrica_id: null, app_version: "1.0.0", country: null, locale: "ru", source: "google", duration_seconds: 10 };
    const row = cells(renderToStaticMarkup(<table><tbody><tr><AppVisitCells item={launch} /></tr></tbody></table>));
    expect(row[0]).not.toContain('data-testid="visit-device"');
    expect(row[0]).toContain("a1b2c3d4");
  });

  it("установки одного телефона — одна группа", () => {
    expect(appVisitKey(visit("ru"))).toBe(appVisitKey({ ...visit("ru"), install_ids: ["another"] }));
  });
});

describe("логины группы мобильных визитов", () => {
  const users = [{ id: 1, email: "long@example.ru" }, { id: 2, email: "short@example.ru" }, { id: 3, email: "third@example.ru" }];
  const html = (list: typeof users) => renderToStaticMarkup(<Logins users={list} />);

  it("без логинов — «без входа»", () => {
    expect(html([])).toContain("без входа");
  });

  it("один или два — все, без «без входа»", () => {
    expect(html(users.slice(0, 2))).toContain("long@example.ru");
    expect(html(users.slice(0, 2))).toContain("short@example.ru");
    expect(html(users.slice(0, 2))).not.toContain("без входа");
    expect(html(users.slice(0, 2))).not.toContain('data-testid="visit-logins"');
  });

  it("больше двух — первый, многоточие и глазик", () => {
    const three = html(users);
    expect(three).toContain("long@example.ru");
    expect(three).toContain("…");
    expect(three).not.toContain("short@example.ru");
    expect(three).toContain('data-testid="visit-logins"');
  });

  it("«Сведения» группы перечисляют все логины", () => {
    const t = (text: string) => text;
    const rows = visitDetailRows(visit("ru"), users, t, (iso) => iso);
    const login = renderToStaticMarkup(<>{rows[0][1]}</>);
    for (const user of users) expect(login).toContain(user.email);
  });
});

describe("сортировка мобильных визитов", () => {
  it("по умолчанию — «Впервые замечен», можно выбрать «Последний раз»", () => {
    const html = renderToStaticMarkup(<table><thead><tr><AppVisitHead grouped sort="first" onSort={() => {}} /></tr></thead></table>);
    expect(html).toContain('data-testid="visit-sort-first" aria-pressed="true"');
    expect(html).toContain('data-testid="visit-sort-last" aria-pressed="false"');
    expect(html).toContain("Впервые замечен ▼");
  });
});

describe("визиты человека — одна таблица сайта и приложения", () => {
  it("свежие сверху, у каждой строки — где она была", () => {
    const site = (id: number, started_at: string): AdminVisit => ({ id, started_at, duration_seconds: 90, country: "RU", locale: "ru",
      site_origin: "https://arcana-sense.ru", entry_path: "/ru/pay", metrika_client_id: null });
    const launch = { ...visit("ru"), id: 3, seen_at: "2026-12-06T09:00:00Z", install_id: null, appmetrica_id: null } as unknown as AdminAppLaunch;
    const merged = mergeVisits([site(1, "2026-12-06T10:00:00Z"), site(2, "2026-12-05T10:00:00Z")], [launch]);
    expect(merged.map((v) => [v.where, v.item.id])).toEqual([["site", 1], ["app", 3], ["site", 2]]);
  });
});
