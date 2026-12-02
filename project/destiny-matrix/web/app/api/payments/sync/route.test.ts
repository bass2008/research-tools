import { expect, it, vi } from "vitest";

const forwarded = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/i18n/request", () => ({ requestLocale: async () => "ru" }));
vi.mock("../../_lib/upstream", async (load) => ({
  ...(await load<typeof import("../../_lib/upstream")>()),
  forward: async (_path: string, opts: { body: { order_id: string } }) => { forwarded.push(opts.body.order_id); return new Response("{}"); },
}));
import { POST } from "./route";

const sync = (order_id: string) => POST(new Request("https://arcana-sense.com/api/payments/sync", { method: "POST", body: JSON.stringify({ order_id }) }));

it("checks a bank order and a Google Play order, nothing else", async () => {
  const play = "0123456789abcdef".repeat(3);
  for (const id of ["arcana-17", "arcana-17-0a1b2c3d", play]) expect((await sync(id)).status).toBe(200);
  for (const id of ["../admin", play.slice(1), `${play}0`, "ARCANA-17"]) expect((await sync(id)).status).toBe(400);
  expect(forwarded).toEqual(["arcana-17", "arcana-17-0a1b2c3d", play]);
});
