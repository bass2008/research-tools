import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const web = path.join(__dirname, "..");
const sources = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) return sources(p);
  return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
});

// docs/pricing.md: a price a buyer sees comes from the server table; the ladder only describes the steps in texts,
// and the public starting price is for the landing's search markup — reading either as a buyer's price showed
// «от 1 990 ₽» to people who pay 1 190
it("a price a buyer sees is read from the server table", () => {
  const offenders = [...sources(path.join(web, "app")), ...sources(path.join(web, "components"))].flatMap((file) => {
    const code = fs.readFileSync(file, "utf8"), at = path.relative(web, file);
    return [
      ...(/individualPrices\(/.test(code) && at !== path.join("app", "(live)", "individual", "page.tsx") ? [`${at}: individualPrices()`] : []),
      ...(/\bladder\.(first|second|third|next|after_three)\b/.test(code) ? [`${at}: ladder.<step>`] : []),
    ];
  });
  expect(offenders).toEqual([]);
});
