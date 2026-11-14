import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// every word on the screen comes from web/lib/today (models and ui.ts), in both languages; the code is type-checked
describe("«Сегодня» markup holds no text of its own", () => {
  for (const file of ["widget.ts", "pairWidget.ts", "skeleton.ts"]) {
    it(file, () => {
      const raw = fs.readFileSync(path.join(__dirname, file), "utf8");
      expect(raw).not.toContain("@ts-nocheck");
      const code = raw.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
      expect(code.match(/[А-Яа-яЁё][^'"`<>\n]{0,30}/g) ?? []).toEqual([]);
      expect(code.match(/[«»][^'"`<>\n]{0,30}/g) ?? []).toEqual([]);
    });
  }
});
