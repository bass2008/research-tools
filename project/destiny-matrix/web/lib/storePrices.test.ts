import { describe, expect, it } from "vitest";

import { DEFAULT_TABLE } from "./individualPricing";
import { storeAmount, storeSkus, storeStep } from "./storePrices";

describe("цены магазина на лендинге", () => {
  it("спрашивает товар на каждую сумму заказа до пяти разборов, со скидками и без", () => {
    const skus = storeSkus(DEFAULT_TABLE, 5);
    expect(skus).toContain("individual_1990");
    expect(skus).toContain("individual_1600");
    expect(skus).toContain("individual_4020");
    expect(skus).not.toContain("individual_7160");
    expect(new Set(skus).size).toBe(skus.length);
  });

  it("разница двух цен — только в одной валюте", () => {
    const prices = { individual_3590: { price: 46, currency: "EUR", display: "€46.00" },
      individual_4780: { price: 61, currency: "EUR", display: "€61.00" }, individual_2990: { price: 38, currency: "USD", display: "$38.00" } };
    expect(storeStep(prices, 4780, 3590, "en")).toBe(storeAmount(15, "EUR", "en"));
    expect(storeStep(prices, 3590, 2990, "en")).toBeNull();
    expect(storeStep(prices, 5970, 4780, "en")).toBeNull();
  });
});
