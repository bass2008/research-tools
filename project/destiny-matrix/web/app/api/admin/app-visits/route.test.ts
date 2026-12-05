import { afterEach, describe, expect, it, vi } from "vitest";

const { forward } = vi.hoisted(() => ({ forward: vi.fn(async (_path: string, _options?: unknown) => new Response("{}")) }));
vi.mock("@/app/api/_lib/upstream", () => ({ forward }));

import { GET } from "./route";

afterEach(() => forward.mockClear());

const path = async (query: string) => {
  await GET(new Request(`https://arcana-sense.ru/api/admin/app-visits?${query}`));
  return forward.mock.calls[0][0];
};

describe("мобильные визиты в админке через BFF", () => {
  it("«Все визиты» доходят до API с ключом устройства", async () => {
    expect(await path("grouped=false&page_size=200&device=0a1b2c3d4e5f6071"))
      .toBe("/admin/app-visits?page=1&page_size=200&grouped=false&device=0a1b2c3d4e5f6071");
  });

  it("группы — без ключа устройства", async () => {
    expect(await path("page=2&page_size=50")).toBe("/admin/app-visits?page=2&page_size=50&grouped=true");
  });

  it("сортировка по последнему визиту доходит до API, по умолчанию — по первому", async () => {
    expect(await path("page=1&page_size=50&sort=last")).toBe("/admin/app-visits?page=1&page_size=50&grouped=true&sort=last");
    forward.mockClear();
    expect(await path("page=1&page_size=50&sort=evil")).toBe("/admin/app-visits?page=1&page_size=50&grouped=true");
  });

  it("чужие символы в ключе в API не идут", async () => {
    expect(await path("grouped=false&device=a%26grouped%3Dtrue")).toBe("/admin/app-visits");
  });
});
