import { describe, expect, it } from "vitest";
import { DEFAULT_TABLE, EMPTY_CART, cartQuery, defaultYearFor, pairKey, personalKey, quote, workdaysFrom, type PriceTable } from "./individualPricing";

// The rules live in api/app/pricing.py; the site only looks its table up (docs/pricing.md).
describe("цены индивидуальных разборов", () => {
  const late: PriceTable = { ...DEFAULT_TABLE, after_three: true,
    rows: DEFAULT_TABLE.rows.map((r) => ({ ...r, mine: r.after_three, per_reading: Math.round(r.after_three / r.n) })),
    discount: { personal: 0, pair: 0 } };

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

