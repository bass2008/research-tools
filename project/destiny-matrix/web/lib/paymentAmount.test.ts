import { expect, it } from "vitest";
import { paymentAmount } from "./paymentAmount";
import { forLocale } from "./tariffs";

it("a store purchase reads in its own currency, roubles as before", () => {
  const roubles = forLocale("ru").money;
  expect(paymentAmount(300, "EUR", roubles, "ru")).toBe("3,00 €");
  expect(paymentAmount(300, "EUR", roubles, "en")).toBe("€3.00");
  expect(paymentAmount(39000, "RUB", roubles, "ru")).toBe("390 ₽");
  expect(paymentAmount(39000, undefined, roubles, "ru")).toBe("390 ₽");
});
