import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DEFAULT_PRICES, DEFAULT_TABLE, NO_OWNED, type Owned } from "@/lib/individualPricing";

let owned: Owned = NO_OWNED;
let bought = 0;
vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));
vi.mock("@/components/ui/LocalizedLink", () => ({
  default: ({ children, href }: { children: unknown; href: string }) => <a href={href}>{children as never}</a>,
}));
vi.mock("@/components/pay/individualTerms", async (load) => ({
  ...(await load<typeof import("@/components/pay/individualTerms")>()),
  useIndividualTerms: () => ({ bought, prices: DEFAULT_PRICES, defaultYear: 2027, payable: true, owned,
    table: bought >= 3 ? { after_three: true, rows: DEFAULT_TABLE.rows.map((r) => ({ ...r, mine: r.after_three })), discount: { personal: 390, pair: 390 } }
      : DEFAULT_TABLE }),
}));

const { default: OwnedReadingOffer } = await import("./OwnedReadingOffer");
const her = { birth: "1992-08-12", sex: "f" as const };
const html = (node: React.ReactElement) => renderToStaticMarkup(node).replace(/[\u00a0\u202f]/g, " ");

it("is shown only at the end of a bought reading, with a discount for it", () => {
  owned = NO_OWNED;
  expect(html(<OwnedReadingOffer matrix={her} />)).toBe("");
  owned = { personal: ["1992-08-12|f"], pair: [] };
  const page = html(<OwnedReadingOffer matrix={her} />);
  expect(page).toContain("Вы прочитали разделы по отдельности");
  expect(page).toContain("уже куплен — скидка 390 ₽");
  expect(page).toContain('Заказать · 1 600 ₽<s class="was">1 990 ₽</s>');
  expect(page).toContain('href="/individual?personal=1#order"');
  expect(page).toContain('<a href="/individual">Подробнее →</a>');
});

it("gives a discount on the pair reading of a bought couple, after three readings too", () => {
  owned = { personal: [], pair: ["1990-09-05|1992-08-12"] };
  expect(html(<OwnedReadingOffer pair={{ a: "1992-08-12", b: "1990-09-05" }} />)).toContain("Заказать · 1 600 ₽");
  bought = 3;
  const page = html(<OwnedReadingOffer pair={{ a: "1992-08-12", b: "1990-09-05" }} />);
  expect(page).toContain("Заказать · 800 ₽");
  expect(page).toContain("скидка 390 ₽");
  bought = 0;
});
