import { expect, it, vi } from "vitest";

const asked = vi.hoisted(() => [] as string[]);
vi.mock("@/app/api/_lib/upstream", () => ({ forward: async (path: string) => { asked.push(path); return new Response("{}"); } }));
import { APP_PAYS_APPLE, APP_PAYS_GOOGLE, APP_PAYS_TBANK, APP_UA } from "@/lib/inApp";
import { GET } from "./route";

it("asks the terms for the store the app window pays through, the site's own otherwise", async () => {
  for (const ua of [`Mozilla/5.0 ${APP_UA}/1 ${APP_PAYS_APPLE}`, `Mozilla/5.0 ${APP_UA}/1 ${APP_PAYS_GOOGLE}`,
    `Mozilla/5.0 ${APP_UA}/1 ${APP_PAYS_TBANK}`, "Mozilla/5.0 Chrome"]) {
    await GET(new Request("https://arcana-sense.com/api/individual-orders/terms", { headers: { "user-agent": ua } }));
  }
  expect(asked).toEqual(["/individual-orders/terms?store=app_store", "/individual-orders/terms?store=google_play",
    "/individual-orders/terms", "/individual-orders/terms"]);
});
