import { describe, expect, it } from "vitest";

import { APP_UA } from "@/lib/inApp";
import { metrikaSnippet } from "./Metrika";

// The gate and test stands run without a counter, so the e2e on this requirement is skipped there: the inline
// snippet itself is checked here (docs/mobile-requirements.md «Сайт или приложение»).
function run(agent: string) {
  const inserted: { src?: string }[] = [];
  const window: Record<string, unknown> = {};
  const document = {
    scripts: [] as { src: string }[],
    createElement: () => ({}),
    getElementsByTagName: () => [{ parentNode: { insertBefore: (node: { src?: string }) => inserted.push(node) } }],
  };
  // the snippet calls `ym` as a global, as it is in the page
  new Function("window", "document", "navigator", `with (window) { ${metrikaSnippet(111856670)} }`)(window, document, { userAgent: agent });
  return { ym: window.ym, tags: inserted.filter((node) => node.src?.includes("mc.yandex.ru")).length };
}

describe("счётчик Метрики", () => {
  it("загружается в браузере", () => {
    const { ym, tags } = run("Mozilla/5.0 (Linux; Android 14) Chrome/131");
    expect(typeof ym).toBe("function");
    expect(tags).toBe(1);
  });

  it("не загружается в окне приложения", () => {
    const { ym, tags } = run(`Mozilla/5.0 (Linux; Android 14) Chrome/131 ${APP_UA}/1.0.0`);
    expect(ym).toBeUndefined();
    expect(tags).toBe(0);
  });
});
