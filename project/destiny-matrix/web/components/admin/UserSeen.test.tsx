import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));

import type { AdminUser } from "@/lib/api";
import { ADMIN_EN } from "@/lib/i18n/dict/admin";

const EN: Record<string, string> = ADMIN_EN;
import { USER_SEEN_HEADS, UserSeenCells } from "./UserSeen";

const user = (fields: Partial<AdminUser>): AdminUser => ({
  id: 1, email: "a@example.ru", created_at: "2026-12-01T10:00:00Z", last_seen_at: null, app_seen_at: null, is_admin: false,
  matrices: 0, payments: 0, spent: 0, scopes: [], owned: 0, granted: 0, until: null, rights: 0, ...fields,
});

const cells = (u: AdminUser) => renderToStaticMarkup(<table><tbody><tr><UserSeenCells user={u} /></tr></tbody></table>);

describe("появление на сайте и в приложении", () => {
  it("две колонки, обе сортируются и переведены", () => {
    expect(USER_SEEN_HEADS.map(([key]) => key)).toEqual(["last_seen_at", "app_seen_at"]);
    for (const [, label] of USER_SEEN_HEADS) expect(EN[label], label).toBeTruthy();
  });

  it("кто был только в приложении — прочерк на сайте и время запуска в приложении", () => {
    const html = cells(user({ app_seen_at: "2026-12-05T09:30:00Z" }));
    expect(html).toMatch(/data-testid="user-seen-site">—</);
    expect(html).toMatch(/data-testid="user-seen-app">05\.12\.2026/);
  });

  it("кто был только на сайте — наоборот", () => {
    const html = cells(user({ last_seen_at: "2026-12-04T18:00:00Z" }));
    expect(html).toMatch(/data-testid="user-seen-site">04\.12\.2026/);
    expect(html).toMatch(/data-testid="user-seen-app">—</);
  });
});
