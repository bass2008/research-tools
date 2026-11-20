import { beforeEach, expect, it, vi } from "vitest";
import { allOffers, getBilling } from "@/lib/tariffs.server";
import { requestLocale } from "@/lib/i18n/request";
import PayChoicePage from "./page";

vi.mock("@/lib/access", () => ({ ALL_FREE: false }));
vi.mock("@/lib/tariffs.server", () => ({ allOffers: vi.fn(), getBilling: vi.fn() }));
vi.mock("@/lib/i18n/request", () => ({ requestLocale: vi.fn() }));
vi.mock("@/lib/siteProfile.server", () => ({ requestSite: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));

const offers = [
  { id: "single", name: "One date", price: 25000, scope: ["single"], period_days: null, products: ["personal"], per_reading: true },
  { id: "pair", name: "Couple", price: 25000, scope: ["single"], period_days: null, products: ["pair"], per_reading: true },
  { id: "month", name: "Subscription", price: 39000, scope: ["single", "matrix", "all"], period_days: 90, products: ["*"], per_reading: false },
];

beforeEach(() => {
  vi.mocked(requestLocale).mockResolvedValue("ru");
  vi.mocked(allOffers).mockResolvedValue(offers);
  vi.mocked(getBilling).mockResolvedValue({ items: [], providers: [{ id: "mock", provider: "mock" }], test: true, products: ["personal", "pair"], product: "personal" });
});

const page = (search: Record<string, string> = {}) => PayChoicePage({ searchParams: Promise.resolve(search) });

type Props = { server?: unknown; carry?: unknown; pair?: boolean; children?: unknown };
type Node = { props?: Props } | Node[] | null | undefined;
function find(node: Node, key: keyof Props): unknown {
  if (!node) return undefined;
  if (Array.isArray(node)) return node.map((n) => find(n, key)).find((v) => v !== undefined);
  if (node.props && key in node.props) return node.props[key];
  return find(node.props?.children as Node, key);
}
const ids = (node: unknown) => (find(node as Node, "server") as typeof offers).map((t) => t.id);

it("«Купить» without a product offers all three purchases", async () => {
  expect(ids(await page())).toEqual(["single", "pair", "month"]);
});

// The page "Buy" was pressed on narrows the offers to its product and the subscription (docs/payments.md).
it("a personal reading offers its date and the subscription, carrying the saved matrix", async () => {
  for (const search of [{ m: "12" }, { for: "personal", m: "12" }] as Record<string, string>[]) {
    const node = await page(search);
    expect(ids(node)).toEqual(["single", "month"]);
    expect(find(node as Node, "carry")).toEqual({ m: "12" });
    expect(find(node as Node, "pair")).toBe(false);
  }
});

it("a couple offers the pair and the subscription, carrying the saved reading", async () => {
  for (const search of [{ r: "7" }, { for: "pair", r: "7" }] as Record<string, string>[]) {
    const node = await page(search);
    expect(ids(node)).toEqual(["pair", "month"]);
    expect(find(node as Node, "carry")).toEqual({ r: "7" });
    expect(find(node as Node, "pair")).toBe(true);
  }
});

it("a product page without a saved record narrows the offers all the same", async () => {
  expect(ids(await page({ for: "personal" }))).toEqual(["single", "month"]);
  expect(ids(await page({ for: "pair" }))).toEqual(["pair", "month"]);
});

it("a broken record number is not carried into the form", async () => {
  const node = await page({ m: "12abc" });
  expect(ids(node)).toEqual(["single", "pair", "month"]);
  expect(find(node as Node, "carry")).toEqual({});
});

it("an individual set in the address goes to the landing's order form", async () => {
  await expect(page({ personal: "1" })).rejects.toThrow("REDIRECT /ru/individual?personal=1");
  await expect(page({ year: "1", y: "2027" })).rejects.toThrow("REDIRECT /ru/individual?year=1&y=2027");
  await expect(page({ personal: "1", for: "child" })).rejects.toThrow("REDIRECT /ru/individual?personal=1&for=child");
});
