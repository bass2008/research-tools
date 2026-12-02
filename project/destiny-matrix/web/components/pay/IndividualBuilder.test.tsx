import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_PRICES, DEFAULT_TABLE } from "@/lib/individualPricing";

let store: "google_play" | undefined;
vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "en" }));
vi.mock("@/components/pay/individualTerms", () => ({
  useIndividualTerms: () => ({ bought: 0, ladder: DEFAULT_PRICES, table: DEFAULT_TABLE, payable: true, store, maxOrder: 5 }),
}));
const { Ladder } = await import("./IndividualBuilder");

afterEach(() => { vi.unstubAllGlobals(); store = undefined; });

it("the ladder shows roubles on the site and the store's own prices inside a store build", () => {
  const site = renderToStaticMarkup(<Ladder count={1} late={false} prices={DEFAULT_PRICES} />);
  expect(site).toContain("1,990");
  store = "google_play";
  const euro = (price: number) => ({ price, currency: "EUR", display: `€${price}.00` });
  vi.stubGlobal("window", { __arcanaStorePrices: { individual_1990: euro(26), individual_2990: euro(38), individual_3590: euro(46),
    individual_4780: euro(61) } });
  const app = renderToStaticMarkup(<Ladder count={1} late={false} prices={DEFAULT_PRICES} />).replace(/ /g, " ");
  expect(app).toContain("€26.00");
  expect(app).toContain("€46.00");
  expect(app).toContain("+€15.00");
  expect(app).not.toMatch(/₽|RUB|1,990/);
});
