import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { APP_TERMS } from "./appTerms";
import type { Chunk } from "./types";

// the euros of docs/pricing.md «Цены в Google Play» — the same table the console script and the API test follow
const doc = readFileSync(path.join(__dirname, "..", "..", "..", "docs", "pricing.md"), "utf8");
const section = doc.slice(doc.indexOf("## Цены в Google Play"));
const euro = (sku: string) => Number(new RegExp("`" + sku + "`\\s*\\|?\\s*€(\\d+)").exec(section)![1]);
const table = (title: string) => {
  const part = section.slice(section.indexOf(title));
  const rows = part.slice(0, part.indexOf("\n\n", part.indexOf("| Товар")));
  return [...rows.matchAll(/`individual_\d+` \| €(\d+)/g)].map((m) => Number(m[1]));
};
const text = (chunks: Chunk[]): string => chunks.map((c) => typeof c === "string" ? c : "b" in c ? c.b : "text" in c ? c.text : "").join("");

describe("условия покупок в магазинах приложений", () => {
  for (const L of ["ru", "en"] as const) {
    const body = APP_TERMS[L].blocks.map((b) => "p" in b ? text(b.p) : "ul" in b ? b.ul.map(text).join("\n") : "").join("\n");
    it(`${L}: цены — из утверждённой таблицы`, () => {
      const regular = table("**Индивидуальный, обычные цены**"), sale = table("**Индивидуальный, новогодние цены**");
      expect(regular).toHaveLength(33);
      expect(sale).toHaveLength(38);
      expect(body).toContain(`€${euro("single")}`);
      expect(body).toContain(`€${euro("month")}`);
      expect(body).toContain(`€${euro("single_ny")}`);
      expect(body).toContain(`€${Math.min(...regular)}`);
      expect(body).toContain(`€${Math.max(...regular)}`);
      expect(body).toContain(`€${Math.min(...sale)}`);
      expect(body).toContain(`€${Math.max(...sale)}`);
    });
    it(`${L}: ведёт к оферте ИП и к политике`, () => {
      const links = JSON.stringify(APP_TERMS[L]);
      expect(links).toContain('"link":"/terms"');
      expect(links).toContain('"link":"/privacy"');
      expect(links).toContain('"legal":"playSeller"');
    });
  }
});
