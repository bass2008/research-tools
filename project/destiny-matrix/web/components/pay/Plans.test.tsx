import { Children, isValidElement, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import Plans from "./Plans";

vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "ru" }));
vi.mock("./useOfferMode", () => ({ useOfferMode: () => "sell" }));
let appGuest = false;
vi.mock("./AppSignIn", async (actual) => ({ ...(await actual<object>()), useAppGuest: () => appGuest }));
vi.mock("./TariffsProvider", () => ({
  usePaymentProviders: () => [{ id: "mock", provider: "mock" }],
  // the order /api/tariffs answers with (Offer.sort): the subscription in the middle
  useTariffs: () => [
    { id: "single", name: "Личная", price: 39000, scope: ["single"], products: ["personal"], period_days: null },
    { id: "month", name: "Подписка", price: 59000, scope: ["all"], products: ["*"], period_days: 90, per_reading: false },
    { id: "pair", name: "Пара", price: 39000, scope: ["single"], products: ["pair"], period_days: null },
  ],
}));

afterEach(() => { vi.unstubAllGlobals(); appGuest = false; });

function find(node: ReactNode, testId: string): { href: string; onClick: () => void } | undefined {
  let found: ReturnType<typeof find>;
  Children.forEach(node, (child) => {
    if (!isValidElement<{ children?: ReactNode; "data-testid"?: string; href: string; onClick: () => void }>(child)) return;
    found ??= child.props["data-testid"] === testId ? child.props : find(child.props.children, testId);
  });
  return found;
}

it.each(["single", "pair", "month"])("selecting the %s card tracks its tariff once", (tariff) => {
  const ym = vi.fn();
  vi.stubGlobal("window", { ym });
  vi.stubGlobal("document", { documentElement: { getAttribute: () => "111856670" } });
  const link = find(Plans({ locale: "ru", place: "pay" }), `plan-${tariff}`)!;
  expect(link.href).toBe(`/pay/${tariff}`);
  expect(ym).not.toHaveBeenCalled();
  link.onClick();
  expect(ym.mock.calls).toEqual([
    [111856670, "reachGoal", "buy_click", { tariff, place: "pay" }],
    [111856670, "reachGoal", "tariff_select", { tariff, place: "pay" }],
  ]);
});

function testIds(node: ReactNode, out: string[] = []): string[] {
  Children.forEach(node, (child) => {
    if (!isValidElement<{ children?: ReactNode; "data-testid"?: string }>(child)) return;
    const id = child.props["data-testid"];
    if (id?.startsWith("plan-")) out.push(id);
    testIds(child.props.children, out);
  });
  return out;
}

// After a client navigation between /pay variants the list comes from the API, not the server page.
it("one-off purchases come first and the subscription last, whatever order the list arrives in", () => {
  expect(testIds(Plans({ locale: "ru", place: "buy" }))).toEqual(["plan-single", "plan-pair", "plan-month"]);
});

it.each(["single", "pair", "month"])("a guest in the app's window goes from the %s card to the app's sign-in, then to its form", (tariff) => {
  appGuest = true;
  const link = find(Plans({ locale: "ru", place: "pay", carry: { m: "7", r: "8" } }), `plan-${tariff}`)!;
  expect(link.href).toBe(`/ru/login?returnTo=${encodeURIComponent(`/purchase?product=${tariff}`)}`);
});
