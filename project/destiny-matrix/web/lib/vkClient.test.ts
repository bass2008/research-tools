import { afterEach, expect, it, vi } from "vitest";
import { forLocale } from "./api";

afterEach(() => { vi.unstubAllGlobals(); });

// regression 22.11: the API sent the VK page and name, me() dropped the field and the cabinet showed nothing
it("me() passes the VK link the cabinet shows", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: 1, email: "a@b.ru" }, access: {},
    vk: { name: "Сергей Бородаенко", avatar: "https://sun9.userapi.com/a.jpg", linked_at: "2026-11-22T16:00:00+00:00",
      url: "https://vk.com/id18343649", birth: "1993-03-31", sex: "f" } })));
  const me = await forLocale("ru").api.me();
  expect(me?.vk).toEqual({ name: "Сергей Бородаенко", avatar: "https://sun9.userapi.com/a.jpg",
    linked_at: "2026-11-22T16:00:00+00:00", url: "https://vk.com/id18343649", birth: "1993-03-31", sex: "f" });
});

it("me() keeps only safe VK addresses and a missing link stays null", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: 1 }, access: {},
    vk: { name: "x", avatar: "http://insecure.example/a.jpg", url: "https://evil.example/id1", birth: "31.03", sex: "x" } })));
  const me = await forLocale("ru").api.me();
  expect(me?.vk).toEqual({ name: "x", avatar: null, linked_at: null, url: null, birth: null, sex: null });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: 1 }, access: {}, vk: null })));
  expect((await forLocale("ru").api.me())?.vk).toBeNull();
});
