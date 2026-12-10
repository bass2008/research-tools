import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DEFAULT_TABLE, onePrice, type IndividualTerms } from "@/lib/individualPricing";

vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));
vi.mock("@/components/account/useSession", () => ({ useSession: () => ({ status: "loading", email: null }) }));

const { IndividualTermsSeed, useIndividualTerms } = await import("./individualTerms");

function Price() {
  return <b>{onePrice(useIndividualTerms().table)}</b>;
}

const sale = { ...DEFAULT_TABLE, rows: DEFAULT_TABLE.rows.map((row) => ({ ...row, mine: 129000 })) };
const terms = { bought: 0, default_year: 2027, prices: { first: 1290 }, typical_days: 1, max_days: 3, payable: true,
  table: sale } as unknown as IndividualTerms;

it("the page's markup prints the server's price, not the generated default", () => {
  expect(renderToStaticMarkup(<IndividualTermsSeed terms={terms}><Price /></IndividualTermsSeed>)).toBe("<b>129000</b>");
});

it("without the server's terms the defaults stay, as before", () => {
  expect(renderToStaticMarkup(<IndividualTermsSeed terms={null}><Price /></IndividualTermsSeed>)).toBe(`<b>${onePrice(DEFAULT_TABLE)}</b>`);
});
