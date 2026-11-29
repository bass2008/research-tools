import { arcanumTitle } from "./arcana";
import { describe, expect, it } from "vitest";

import { warnPolicy } from "./warnPolicy";
import { buildCombinationContext, type CombinationContextKey } from "./combinationReading";
import { summaryCubes } from "./readingTypes";
import { positionRoleTemplate } from "./roleContent";
import { cubeClause } from "./text";

const CONTEXTS: CombinationContextKey[] = [
  "A-B", "B-C", "A-C", "E-M", "E-K", "M-K", "B-P", "P-K", "B-K",
];

describe("связка двух позиций в личном разборе", () => {
  it("называет арканы и роли связки", () => {
    expect(buildCombinationContext(4, 3, "A-B").heading).toContain(arcanumTitle(4));
    expect(buildCombinationContext(4, 3, "A-B").heading).toMatch(/\bA\b/);
    expect(buildCombinationContext(4, 3, "E-M").heading).toMatch(/\bE\b/);
    expect(buildCombinationContext(3, 10, "B-P").heading).toContain(arcanumTitle(10));
  });

  it("берёт в силу и риск каноническую фразу аркана, а не сцену карточки позиции", () => {
    const context = buildCombinationContext(3, 10, "B-P");
    const role = positionRoleTemplate(10, "profession");
    expect(context.paragraphs[1]).toContain(cubeClause(summaryCubes(role).strength));
    expect(context.paragraphs[2]).toContain(cubeClause(summaryCubes(role).risk));
    expect(context.paragraphs[1]).not.toContain(cubeClause(role.strength));
  });

  it("собирает каждую связку для любой пары разных арканов без нарушений политики текстов", () => {
    for (let a = 1; a <= 22; a++) {
      for (let b = 1; b <= 22; b++) {
        if (a === b) continue;
        for (const key of CONTEXTS) {
          const context = buildCombinationContext(a, b, key);
          expect(context.paragraphs).toHaveLength(3);
          warnPolicy([context.heading, ...context.paragraphs].join(" "), `combination ${key} ${a}-${b}`);
        }
      }
    }
  });
});
