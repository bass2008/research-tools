import { describe, expect, it } from "vitest";
import { DEFAULT_TABLE, EMPTY_CART, cartQuery, defaultYearFor, localQuote, pairKey, personalKey, quote, workdaysFrom, type PriceTable } from "./individualPricing";

// The rules live in api/app/pricing.py; the site only looks its table up (docs/pricing.md).
describe("цены индивидуальных разборов", () => {
  const late: PriceTable = { ...DEFAULT_TABLE, after_three: true,
    rows: DEFAULT_TABLE.rows.map((r) => ({ ...r, mine: r.after_three, per_reading: Math.round(r.after_three / r.n) })) };

  it("сумма набора — строка таблицы сервера по числу разборов", () => {
    const q = quote({ ...EMPTY_CART, personal: 2, pair: 1 }, DEFAULT_TABLE);
    expect(q).toEqual({ total: 3590, regular: 3590, separately: 3 * 1990, perReading: Math.round(3590 / 3), count: 3 });
    expect([1, 2, 3, 4, 5].map((n) => quote({ ...EMPTY_CART, personal: n }, DEFAULT_TABLE).total)).toEqual([1990, 2990, 3590, 4780, 5970]);
    expect(quote(EMPTY_CART, DEFAULT_TABLE).total).toBe(0);
  });

  it("после трёх оплаченных — цена из таблицы для этого покупателя, обычная зачёркнута", () => {
    const q = quote({ ...EMPTY_CART, personal: 2, pair: 1 }, late);
    expect([q.total, q.regular]).toEqual([3 * 1190, 3590]);
  });

  // the same cases as test_one_bought_automatic_reading_takes_its_price_off_once in api/tests/test_pricing.py
  it("цена формы сразу: один купленный автоматический — одна скидка, как считает сервер", () => {
    const me = { birth: "1992-08-12", sex: "f" as const }, other = { birth: "1990-01-01", sex: "m" as const };
    const owned = { personal: [personalKey(me.birth, me.sex), personalKey(other.birth, other.sex)], pair: [pairKey(me.birth, other.birth)] };
    const selfYear = [{ kind: "personal" as const, who: [0] }, { kind: "year" as const, who: [0] }];
    expect(localQuote({ persons: [me], readings: selfYear }, owned, DEFAULT_TABLE))
      .toEqual({ count: 2, full: 2990, discount: 390, total: 2600, separately: 3980, owned_count: 1 });
    const twoDates = [{ kind: "personal" as const, who: [0] }, { kind: "personal" as const, who: [1] }];
    expect(localQuote({ persons: [me, other], readings: twoDates }, owned, DEFAULT_TABLE)).toMatchObject({ discount: 780, total: 2210, owned_count: 2 });
    const couple = [...twoDates, { kind: "pair" as const, who: [1, 0] }];
    expect(localQuote({ persons: [me, other], readings: couple }, owned, DEFAULT_TABLE)).toMatchObject({ discount: 1170, total: 2420, owned_count: 3 });
    expect(localQuote({ persons: [{ sex: "f" }], readings: selfYear }, owned, DEFAULT_TABLE)).toMatchObject({ discount: 0, total: 2990 });
    // the price after three takes the discount too (docs/pricing.md «Условия»)
    expect(localQuote({ persons: [me], readings: selfYear }, owned, late)).toMatchObject({ discount: 390, total: 1990, owned_count: 1 });
    expect(localQuote({ persons: [me], readings: selfYear.slice(0, 1) }, owned, late)).toMatchObject({ full: 1190, total: 800 });
  });

  it("ключи купленных разборов совпадают с серверными", () => {
    expect(personalKey("1992-08-12", "f")).toBe("1992-08-12|f");
    expect(pairKey("1992-08-12", "1990-09-05")).toBe("1990-09-05|1992-08-12");
  });

  it("год по умолчанию: до июля текущий, с июля следующий", () => {
    expect(defaultYearFor({ month: 6, year: 2027 })).toBe(2027);
    expect(defaultYearFor({ month: 7, year: 2027 })).toBe(2028);
  });

  it("сроки считаются в рабочих днях: из пятницы — понедельник и среда", () => {
    const friday = { day: 6, month: 11, year: 2026 };
    expect(workdaysFrom(friday, 1)).toBe("2026-11-09");
    expect(workdaysFrom(friday, 3)).toBe("2026-11-11");
  });

  it("ссылка на форму несёт состав и год", () => {
    expect(cartQuery({ ...EMPTY_CART, personal: 1, year: 1 }, 2031)).toBe("personal=1&year=1&y=2031");
    expect(cartQuery({ ...EMPTY_CART, personal: 2 }, 2031)).toBe("personal=2");
  });
});

