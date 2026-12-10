import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import { expect, it } from "vitest";

// docs/error-handling.md: a catch that drops the failure says why, or it reports it
const WEB = join(__dirname, "..");
const SWALLOW = /\.catch\(\s*\(?[\w\s,:]*\)?\s*=>\s*(\{\s*(\/\*.*?\*\/\s*)?\}|undefined|null|\[\]|false|true|void 0|''|""|0)\s*\)|catch\s*(\(\s*\w*\s*\))?\s*\{\s*(\/\*.*?\*\/\s*)?\}/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

it("no catch drops a failure without a report or a «quiet:» reason", () => {
  const found = ["app", "components", "lib"].flatMap((dir) => files(join(WEB, dir))).flatMap((path) =>
    readFileSync(path, "utf8").split("\n")
      .map((line, i) => (SWALLOW.test(line) && !line.includes("quiet:") ? `${relative(WEB, path)}:${i + 1}: ${line.trim()}` : null))
      .filter((line): line is string => line !== null));
  expect(found).toEqual([]);
});
