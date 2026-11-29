import { DR } from "./i18n";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "./i18n/lang";
import { localized } from "./i18n/localized";
import type { Matrix } from "./matrix";
import { distinctCubes, type ReadingConclusion, type ReadingRole } from "./readingTypes";
import { forLocale as localizedText } from "./text";

export type ComfortPositionKey = "center" | "comfort_south" | "comfort_north";

/** A locale-bound view; safe to use alongside other languages. */
export const forLocale = localized((L: Locale) => {
  const { cubeClause, withRepeat } = localizedText(L);

  /** Метаданные бесплатного раздела: их безопасно отдавать браузеру вместе с расчётом. */
  const COMFORT_ROLE_META: Record<
    ComfortPositionKey,
    { key: string; label: string; question: string }
  > = {
    center: {
      key: "E",
      label: DR.comfort.centerLabel[L],
      question: DR.comfort.centerQuestion[L],
    },
    comfort_south: {
      key: "M",
      label: DR.comfort.reactionLabel[L],
      question: DR.comfort.reactionQuestion[L],
    },
    comfort_north: {
      key: "K",
      label: DR.comfort.talentLabel[L],
      question: DR.comfort.talentQuestion[L],
    },
  };

  function comfortRoleMeta(position: string) {
    return COMFORT_ROLE_META[position as ComfortPositionKey] ?? null;
  }

  function comfortHref(matrix: Matrix): string {
    return `/encyclopedia/comfort/${matrix.center}-${matrix.comfort_south}-${matrix.comfort_north}`;
  }

  function repeatedSummary(items: ReadingRole[]): string | null {
    const unique = new Set(items.map((role) => role.arcanum));
    const slug = items.map((role) => role.arcanum).join("–");
    if (unique.size === 1) {
      return DR.comfort.sameAll[L](slug);
    }
    if (unique.size < items.length) {
      const counts = new Map<number, number>();
      for (const item of items) counts.set(item.arcanum, (counts.get(item.arcanum) ?? 0) + 1);
      const [[number, count], second] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      const repeated = items.find((role) => role.arcanum === number)!;
      if (second && second[1] > 1) {
        return DR.comfort.repeatedTwo[L](slug, repeated.title, items.find((role) => role.arcanum === second[0])!.title);
      }
      const contrast = items.find((role) => counts.get(role.arcanum) === 1);
      return DR.comfort.repeated[L](
        slug,
        repeated.title,
        count,
        contrast ? DR.comfort.contrastWith[L](contrast.title) : DR.comfort.contrastNone[L],
      );
    }
    return null;
  }

  function buildComfortConclusion(items: ReadingRole[]): ReadingConclusion {
    const [first, middle, last] = items;
    if (!first || !middle || !last) throw new Error("[comfort-reading] нужны три роли");
    const [cf, cm, cl] = distinctCubes([first, middle, last]);
    return {
      summary: withRepeat(
        DR.comfort.summary[L](
          first.arcanum, middle.arcanum, last.arcanum, first.title, middle.title, last.title,
        ),
        repeatedSummary(items),
      ),
      strength:
        DR.comfort.strength[L](cubeClause(cf.strength), cm.strength, cl.strength),
      tension:
        DR.comfort.tension[L](cubeClause(cf.risk), cm.risk, cl.risk),
      practice:
        DR.comfort.practice[L](last.action),
    };
  }
  return { COMFORT_ROLE_META, comfortRoleMeta, comfortHref, repeatedSummary, buildComfortConclusion };
});

// Compatibility for callers that explicitly use the deployment default.
export const { COMFORT_ROLE_META, comfortRoleMeta, comfortHref, repeatedSummary, buildComfortConclusion } = forLocale(defaultLocale);
