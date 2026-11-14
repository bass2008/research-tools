import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// notes of the people who build the site, never words for its readers
const SERVICE = /в этой реализации|автоматическ\p{L}* контракт|машинн\p{L}* ключ|\bSEO\b|\bTODO\b|\bFIXME\b|lorem ipsum|автотест|частотн\p{L}* запрос|\breduce\(|in this implementation|automated contract|machine key|automated test/iu;
// keys that hold addresses and search data, never shown as text
const HIDDEN = new Set(["slug", "key", "href", "path", "id", "queries", "keywords"]);

function texts(value: unknown, at: string, out: Array<[string, string]>) {
  if (typeof value === "string") out.push([at, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => texts(v, `${at}[${i}]`, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) if (!HIDDEN.has(k)) texts(v, `${at}.${k}`, out);
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".json") ? [p] : [];
  });
}

describe("articles speak to readers", () => {
  it("carry no notes of the people who build the site", () => {
    const found: string[] = [];
    for (const file of files(join(__dirname, "../content"))) {
      const out: Array<[string, string]> = [];
      texts(JSON.parse(readFileSync(file, "utf8")), file.split("/content/")[1], out);
      for (const [at, text] of out) if (SERVICE.test(text)) found.push(`${at}: ${text.match(SERVICE)![0]}`);
    }
    expect(found).toEqual([]);
  });
});
