import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The app reaches the API only through the site, one route of web/app/api per address. An address the app calls
// without its route answers 404 in production: on 09.12.2026 the app's letter about a failed Google Play never left it
// this way, the API's own tests passing (docs/release-process.md «Что затронуто»)
const ROOT = path.resolve(process.cwd(), "..");
const APP = path.join(ROOT, "mobile/src");
const API = path.join(ROOT, "web/app/api");
// a template naming one of several routes
const EXPAND: Record<string, string[]> = { "/mobile/auth/${mode}": ["/mobile/auth/login", "/mobile/auth/register"] };
// not addresses: the saved report's cache key, which its own loader fills from /readings and /sections
const KEYS = ["/mobile/report/"];

const MOBILE = /(['"`])(\/mobile\/(?:\$\{[^}]*\}|(?!\1)[^\\])*?)\1/g;
const CALL = /(?:\bapi|\.api|\buseRemote)\(\s*(?:[^,()]*\?\s*)?(['"`])(\/(?:\$\{[^}]*\}|(?!\1)[^\\])*?)\1/g;

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function addresses(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of sources(APP)) {
    const text = fs.readFileSync(file, "utf8");
    for (const pattern of [MOBILE, CALL]) {
      for (const match of text.matchAll(pattern)) {
        const where = path.relative(APP, file);
        found.set(match[2], [...new Set([...(found.get(match[2]) ?? []), where])]);
      }
    }
  }
  return found;
}

// `${…}` as a whole segment is a [param] folder; glued to a segment's end it is the query (`status${storeQuery}`)
function routeOf(address: string, api = API): string | null {
  let dir = api;
  for (const segment of address.split("?")[0].split("/").filter(Boolean)) {
    if (/^\$\{[^}]*\}$/.test(segment)) {
      const param = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).find(e => e.isDirectory() && e.name.startsWith("[")) : undefined;
      if (!param) return null;
      dir = path.join(dir, param.name);
    } else {
      dir = path.join(dir, segment.replace(/\$\{.*$/, ""));
      if (!fs.existsSync(dir)) return null;
    }
  }
  const route = path.join(dir, "route.ts");
  return fs.existsSync(route) ? route : null;
}

describe("every address the app calls has its route on the site", () => {
  const found = addresses();

  it("finds the app's addresses, the store failure's letter among them", () => {
    expect(found.size).toBeGreaterThan(50);
    expect(found.has("/mobile/billing/unavailable")).toBe(true);
    expect(found.has("/mobile/visit/${id}/time")).toBe(true);
    expect(found.has("/tariffs?product=pair")).toBe(true);
  });

  it("routes each of them", () => {
    const missing = [...found].filter(([address]) => !KEYS.some(key => address.startsWith(key)))
      .flatMap(([address, where]) => (EXPAND[address] ?? [address]).filter(one => !routeOf(one)).map(one => `${one} ← ${where.join(", ")}`));
    expect(missing).toEqual([]);
  });

  it("reads a route the way Next serves it: a param folder, the query and a missing route", () => {
    expect(routeOf("/mobile/visit/${id}/time")).toMatch(/mobile\/visit\/\[id\]\/time\/route\.ts$/);
    expect(routeOf("/mobile/billing/status${storeQuery}")).toMatch(/mobile\/billing\/status\/route\.ts$/);
    expect(routeOf("/mobile/version?store=${config.store}")).toMatch(/mobile\/version\/route\.ts$/);
    expect(routeOf("/mobile/billing/nowhere")).toBeNull();
  });
});
