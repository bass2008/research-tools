import { forLocale as localizedContent, type ArcanumContent } from "./content";
import { D } from "./i18n";
import type { Phrase } from "./i18n/dict";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "./i18n/lang";
import { localized } from "./i18n/localized";
import { distinctCubes } from "./readingTypes";
import { forLocale as localizedRoleContent } from "./roleContent";
import { forLocale as localizedText } from "./text";

export type CombinationContextKey =
  | "A-B"
  | "B-C"
  | "A-C"
  | "E-M"
  | "E-K"
  | "M-K"
  | "B-P"
  | "P-K"
  | "B-K";

interface ContextDefinition {
  key: CombinationContextKey;
  /** Подписи связи берутся из словаря: у каждого языка своя формулировка вопроса и ролей. */
  dict: { title: Phrase; question: Phrase; left: Phrase; right: Phrase };
  title: string;
  question: string;
  leftRole: "A" | "B" | "C" | "E" | "M" | "K" | "P";
  rightRole: "A" | "B" | "C" | "E" | "M" | "K" | "P";
  leftLabel: string;
  rightLabel: string;
  leftPosition: string;
  rightPosition: string;
}

export interface CombinationContextReading {
  key: CombinationContextKey;
  title: string;
  question: string;
  order: string;
  heading: string;
  paragraphs: string[];
}

/** A locale-bound view; safe to use alongside other languages. */
export const forLocale = localized((L: Locale) => {
  const { arcanumContent } = localizedContent(L);
  const { positionRoleTemplate } = localizedRoleContent(L);
  const { cubeClause } = localizedText(L);

  const CONTEXTS: ContextDefinition[] = ([
    {
      key: "A-B", dict: D.combination.ab, leftRole: "A", rightRole: "B",
      leftPosition: "day", rightPosition: "month"
    },
    {
      key: "B-C", dict: D.combination.bc, leftRole: "B", rightRole: "C",
      leftPosition: "month", rightPosition: "year"
    },
    {
      key: "A-C", dict: D.combination.ac, leftRole: "A", rightRole: "C",
      leftPosition: "day", rightPosition: "year"
    },
    {
      key: "E-M", dict: D.combination.em, leftRole: "E", rightRole: "M",
      leftPosition: "center", rightPosition: "comfort_south"
    },
    {
      key: "E-K", dict: D.combination.ek, leftRole: "E", rightRole: "K",
      leftPosition: "center", rightPosition: "comfort_north"
    },
    {
      key: "M-K", dict: D.combination.mk, leftRole: "M", rightRole: "K",
      leftPosition: "comfort_south", rightPosition: "comfort_north"
    },
    {
      key: "B-P", dict: D.combination.bp, leftRole: "B", rightRole: "P",
      leftPosition: "month", rightPosition: "profession"
    },
    {
      key: "P-K", dict: D.combination.pk, leftRole: "P", rightRole: "K",
      leftPosition: "profession", rightPosition: "comfort_north"
    },
    {
      key: "B-K", dict: D.combination.bk, leftRole: "B", rightRole: "K",
      leftPosition: "month", rightPosition: "comfort_north"
    },
  ] as const).map((item) => ({
    ...item,
    title: item.dict.title[L],
    question: item.dict.question[L],
    leftLabel: item.dict.left[L],
    rightLabel: item.dict.right[L],
  }));

  const ARCANA = new Map<number, ArcanumContent>();

  function arcanum(number: number): ArcanumContent {
    const cached = ARCANA.get(number);
    if (cached) return cached;
    const value = arcanumContent(number);
    if (!value) throw new Error(`[combination] нет аркана ${number}`);
    ARCANA.set(number, value);
    return value;
  }

  function definition(key: CombinationContextKey): ContextDefinition {
    const value = CONTEXTS.find((item) => item.key === key);
    if (!value) throw new Error(`[combination] неизвестный контекст ${key}`);
    return value;
  }

  /** Один позиционный вариант пары внутри личного разбора: связка двух позиций. */
  function buildCombinationContext(
    leftNumber: number,
    rightNumber: number,
    key: CombinationContextKey,
  ): CombinationContextReading {
    if (leftNumber === rightNumber) {
      throw new Error(`[combination] одинаковые арканы ${leftNumber}-${rightNumber} читаются как повтор`);
    }
    const context = definition(key);
    const left = arcanum(leftNumber);
    const right = arcanum(rightNumber);
    const leftRole = positionRoleTemplate(leftNumber, context.leftPosition);
    const rightRole = positionRoleTemplate(rightNumber, context.rightPosition);
    const [leftCubes, rightCubes] = distinctCubes([leftRole, rightRole]);

    return {
      key,
      title: context.title,
      question: context.question,
      order: `${leftNumber}-${rightNumber}`,
      heading: D.combination.heading[L](
        leftNumber, left.title, context.leftRole, rightNumber, right.title, context.rightRole,
      ),
      paragraphs: [
        D.combination.intro[L](
          context.question, left.title, context.leftRole, context.leftLabel, leftRole.essence,
          right.title, context.rightRole, context.rightLabel, rightRole.essence,
        ),
        D.combination.strong[L](
          context.leftRole, cubeClause(leftCubes.strength),
          context.rightRole, cubeClause(rightCubes.strength),
        ),
        D.combination.tension[L](
          context.leftRole, cubeClause(leftCubes.risk),
          context.rightRole, cubeClause(rightCubes.risk),
        ),
      ],
    };
  }

  return { buildCombinationContext };
});

// Compatibility for callers that explicitly use the deployment default.
export const { buildCombinationContext } = forLocale(defaultLocale);
