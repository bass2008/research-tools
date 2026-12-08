// Серверная половина спецификации отчёта. Платные подписи и ключи позиций не попадают
// в клиентский чанк; сам корпус трактовок читается строго из web/content/arcana.json.
import sectionSpec from "./__fixtures__/sections.json";
import { lockChakraReading, lockReadingRow } from "./lockedText";
import { isLineSection, type LineSection } from "./lineReadingRow";
import { lineReadingRow } from "./lineReadings";
import { forLocale as localizedCharacter } from "./character";
import { forLocale as localizedCharacterTypes, type CharacterPositionKey } from "./characterTypes";
import { forLocale as localizedContent } from "./content";
import { D } from "./i18n";
import { SITE_LANG as defaultLocale, type Lang as Locale } from "./i18n/lang";
import { localized } from "./i18n/localized";
import { forLocale as localizedMethodLabels } from "./i18n/methodLabels";
import type { Matrix } from "./matrix";
import { forLocale as localizedPositionArcanum } from "./positionArcanum";
import { forLocale as localizedMatrixMap } from "./matrixMap";
import { pointLinksOf, type PointLinks } from "./pointLinks";
import {
  arcanumHref,
  forLocale as localizedPublicSpec,
  type Access,
  type PositionArticle,
  type PositionArticles,
  type PositionOut,
  type PositionTextValue,
  type PositionTexts,
  type SectionOut
} from "./publicSpec";
import {
  forLocale as localizedSectionReadings,
  type PersonalSectionKey
} from "./sectionReadings";
import { forLocale as localizedSectionReadingShared } from "./sectionReadingShared";
import {
  forLocale as localizedSectionResolver,
  type SectionPositionDefinition
} from "./sectionResolver";

export type { Access, PositionArticle, PositionArticles, PositionOut, PositionTexts, SectionOut };

export { arcanumHref };

export interface SectionSpec {
  key: string;
  title: string;
  lead: string;
  access: Access;
  positions: (matrix: Matrix) => Array<[string, number, string]>;
}

interface PrivateSectionRow {
  key: string;
  title: string;
  lead: string;
  access: Access;
  positions: SectionPositionDefinition[];
}

/** A locale-bound view; safe to use alongside other languages. */
export const forLocale = localized((L: Locale) => {
  const { sectionLabels } = localizedMethodLabels(L);
  const { buildCharacterReading, characterRoleTemplate } = localizedCharacter(L);
  const { characterHref } = localizedCharacterTypes(L);
  const { arcanumInPosition, hasArcanumInPosition, karmicTail } = localizedContent(L);
  const { buildSectionReading, sectionReadingHref, sectionRoleTemplate } = localizedSectionReadings(L);
  const { PERSONAL_SECTION_KEYS } = localizedSectionReadingShared(L);
  const { CATALOG, FREE_POSITION_KEYS, arcanumHref } = localizedPublicSpec(L);
  const { positionArcanumHref, positionArcanumLabel, registryItem, registryItems } = localizedPositionArcanum(L);
  const { mapPointsBySymbol } = localizedMatrixMap(L);
  let lineLinks: PointLinks | undefined;
  const { positionKeys, resolveSectionPositions } = localizedSectionResolver(L);

  // Схема (селекторы и ключи точек) — контракт, слова — словарь выбранного языка. Подпись позиции
  // ключуется её местом в разделе: в одном разделе бывает несколько позиций одной точки.
  const PRIVATE_ROWS: PrivateSectionRow[] = (sectionSpec.sections as PrivateSectionRow[]).map(
    (row) => {
      const text = sectionLabels(row.key);
      return {
        ...row,
        title: text.title,
        lead: text.lead,
        positions: row.positions.map((position, index) =>
          position.label ? { ...position, label: text.positions[index] } : position,
        ),
      };
    },
  );

  const PRIVATE_BY_KEY = new Map(PRIVATE_ROWS.map((row) => [row.key, row]));

  if (PRIVATE_ROWS.length !== 22 || PRIVATE_BY_KEY.size !== 22) {
    throw new Error(`sections.json: ожидалось 22 уникальных раздела, получено ${PRIVATE_ROWS.length}`);
  }

  /** Разделы: публичные метаданные и серверная схема сверяются при импорте. */
  const SPEC: SectionSpec[] = CATALOG.map((meta) => {
    const row = PRIVATE_BY_KEY.get(meta.key);
    if (!row || row.title !== meta.title || row.access !== meta.access || !row.positions.length) {
      throw new Error(`публичная и серверная спецификации раздела ${meta.key} не совпадают`);
    }
    return {
      key: row.key,
      title: row.title,
      lead: row.lead,
      access: row.access,
      positions: (matrix) => resolveSectionPositions(row.positions, matrix),
    };
  });

  const FREE_KEYS: string[] = SPEC.filter((section) => section.access === "free").map((section) => section.key);

  const PAID_KEYS: string[] = SPEC.filter((section) => section.access === "paid").map((section) => section.key);

  const SECTION_KEYS: string[] = SPEC.map((section) => section.key);

  /** Собрать разделы. При unlocked=false платные приходят без позиций — только анонс. */
  function build(matrix: Matrix, unlocked = false): SectionOut[] {
    return SPEC.map((spec) => {
      const seen = new Map<string, string>();
      const positions = spec.positions(matrix).map(([label, arcanum, positionKey]) => {
        const mark = `${positionKey}:${arcanum}`;
        const first = seen.get(mark);
        if (!first) seen.set(mark, label);
        return {
          label,
          arcanum,
          href: arcanumHref(arcanum),
          text: spec.key === "chakras" ? "" : first
            ? D.report.sameArcanum[L](first)
            : positionText(spec.key, arcanum, positionKey),
        };
      });
      const personalSection = (PERSONAL_SECTION_KEYS as readonly string[]).includes(spec.key)
        ? spec.key as PersonalSectionKey
        : null;
      const hasLongform = spec.access === "free" || unlocked;
      const out: SectionOut = {
        key: spec.key,
        title: spec.title,
        lead: spec.lead,
        access: spec.access,
        positions,
        ...(spec.key === "character"
          ? {
            personalHref: characterHref(matrix),
            longform: buildCharacterReading(matrix),
          }
          : isLineSection(spec.key)
            ? (() => {
              const row = hasLongform ? lineReading(spec.key, spec, matrix) : null;
              return row ? { tripleReading: row } : {};
            })()
          : spec.key === "past_lives" && hasLongform
            ? (() => {
              const key = matrix.karmic_tail.join("-");
              const article = karmicTail(key);
              if (!article) throw new Error(`[sections] нет ordered-хвоста ${key}`);
              return {
                personalHref: `/encyclopedia/karmic-tail/${key}`,
                tailReading: { paragraphs: article.report.length ? article.report : [article.short] },
              };
            })()
            : personalSection && hasLongform
              ? {
                // The report prints the full chakra reading itself; its personal page was retired.
                ...(personalSection === "chakras" ? {} : { personalHref: sectionReadingHref(personalSection, matrix) }),
                longform: buildSectionReading(personalSection, matrix),
              }
              : {}),
      };
      if (spec.access === "paid" && !unlocked) {
        out.teaser = D.report.positionsInFull[L](positions.length);
        out.positions = [];
        out.locked = true;
      }
      return out;
    });
  }

  /** Толкование позиции раздела. У раздела-тройки язык может ещё не иметь перевода средней точки:
   *  тогда карта остаётся без текста, а не роняет весь разбор. */
  function positionText(sectionKey: string, arcanum: number, positionKey: string): string {
    if (isLineSection(sectionKey) && !hasArcanumInPosition(arcanum, positionKey)) return "";
    return arcanumInPosition(arcanum, positionKey);
  }

  /** Связное толкование тройки раздела: заголовок, три карты с подписями ролей, три абзаца. */
  function lineReading(key: LineSection, spec: SectionSpec, matrix: Matrix) {
    const labels = spec.positions(matrix).map(([label]) => label);
    return lineReadingRow(key, matrix, L, labels);
  }

  /** Ссылки «карточка → статья» для готового разбора.
   *
   *  Отдельным проходом, а не внутри `build`: её результат сверяется с Python-движком дословно
   *  (`spec/golden.json`), а реестр пересечений — артефакт сайта, движку метода он неизвестен.
   *  Повтор аркана внутри раздела уже отослан к первой карточке, второй ссылки на ту же статью
   *  там быть не должно. */
  function withPositionArticles(matrix: Matrix, sections: SectionOut[]): SectionOut[] {
    return sections.map((section) => {
      const spec = SPEC.find((row) => row.key === section.key);
      if (!spec || section.locked || !section.positions.length) return section;
      const resolved = spec.positions(matrix);
      const definition = PRIVATE_BY_KEY.get(section.key)?.positions;
      const symbols = definition?.length === resolved.length ? definition.map((row) => row.selector) : [];
      const seen = new Set<string>();
      return {
        ...section,
        positions: section.positions.map((position, index) => {
          const key = resolved[index]?.[2];
          if (!key) return position;
          const mark = `${key}:${position.arcanum}`;
          if (seen.has(mark)) return position;
          seen.add(mark);
          const article = positionArticle(key, position.arcanum, symbols[index]);
          return article ? { ...position, article } : position;
        }),
      };
    });
  }

  /** Что внутри закрытого раздела: карты его позиций (номер и подпись, без толкования), у чакр —
   *  их раскладка с заглушкой вместо текста. Отдельным проходом по той же причине, что и ссылки:
   *  `build` сверяется с Python-движком, а у него закрытый раздел пуст. */
  function withLockedPreview(matrix: Matrix, sections: SectionOut[]): SectionOut[] {
    return sections.map((section) => {
      const spec = section.locked ? SPEC.find((row) => row.key === section.key) : undefined;
      if (!spec) return section;
      // До покупки у раздела-тройки — только карты и заглушка связного толкования той же формы,
      // как у чакр: тексты его точек платные и в соседних разделах.
      const reading = isLineSection(section.key) ? lineReading(section.key, spec, matrix) : null;
      return {
        ...section,
        positions: spec.positions(matrix).map(([label, arcanum]) => ({ label, arcanum, href: arcanumHref(arcanum) })),
        ...(section.key === "chakras"
          ? { longform: lockChakraReading(buildSectionReading("chakras", matrix), L) }
          : {}),
        ...(reading ? { tripleReading: lockReadingRow(reading, L) } : {}),
      };
    });
  }

  /** Статья про аркан именно в этой точке — только если она есть в реестре пересечений.
   *
   *  Реестр держит не все пары: часть точек метода вообще не разобрана отдельными страницами, и
   *  придумывать адрес под карточку нельзя — он приведёт в 404. */
  function positionArticle(positionKey: string, arcanum: number, symbol?: string): PositionArticle | undefined {
    const item = registryItem(positionKey, arcanum);
    if (item) return { href: positionArcanumHref(positionKey, arcanum), label: positionArcanumLabel(item) };
    // Decision 46: a point without a page of its own leads to the page of its only line, as its circle on the chart;
    // a section may name the point by its own key (R2 is «resources» there), the chart letter finds it then
    lineLinks ??= pointLinksOf(registryItems());
    const point = symbol ? mapPointsBySymbol([symbol])[0]?.key : undefined;
    const href = lineLinks[`${positionKey}/${arcanum}`] ?? (point ? lineLinks[`${point}/${arcanum}`] : undefined);
    const line = href ? registryItem(href.split("/").at(-2)!, arcanum) : null;
    return href && line ? { href, label: positionArcanumLabel(line) } : undefined;
  }

  /** Ссылки «позиция → статья» бесплатных разделов для браузера: реестр читает корпус с диска. */
  function freePositionArticles(): PositionArticles {
    const out: PositionArticles = {};
    for (const key of FREE_POSITION_KEYS) {
      const byArcanum: Record<number, PositionArticle> = {};
      for (let n = 1; n <= 22; n++) {
        const article = positionArticle(key, n);
        if (article) byArcanum[n] = article;
      }
      if (Object.keys(byArcanum).length) out[key] = byArcanum;
    }
    return out;
  }

  /** Толкования бесплатных разделов для браузера: платные сюда не попадают намеренно. */
  function freePositionTexts(): PositionTexts {
    const out: PositionTexts = {};
    const isCharacterPosition = (key: string): key is CharacterPositionKey =>
      key === "day" || key === "month" || key === "year";
    for (const spec of SPEC) {
      if (spec.access !== "free") continue;
      const definition = PRIVATE_BY_KEY.get(spec.key)!;
      for (const key of positionKeys(definition.positions)) {
        const byArcanum: Record<number, PositionTextValue> = {};
        for (let n = 1; n <= 22; n++) {
          const text = arcanumInPosition(n, key);
          byArcanum[n] = isCharacterPosition(key)
            ? { role: characterRoleTemplate(n, key) }
            : spec.key === "comfort"
              ? { role: sectionRoleTemplate("comfort", n, key) }
              : text;
        }
        out[key] = byArcanum;
      }
    }
    return out;
  }

  /** Все арканы, на которые ссылается отчёт — для перелинковки с энциклопедией. */
  function referencedArcana(matrix: Matrix): number[] {
    const seen = new Set<number>();
    for (const spec of SPEC) {
      for (const [, arcanum] of spec.positions(matrix)) seen.add(arcanum);
    }
    return [...seen].sort((a, b) => a - b);
  }

  function sectionByKey(key: string): SectionSpec | undefined {
    return SPEC.find((section) => section.key === key);
  }
  return { arcanumHref, SPEC, FREE_KEYS, PAID_KEYS, SECTION_KEYS, build, withPositionArticles, withLockedPreview, freePositionArticles, freePositionTexts, referencedArcana, sectionByKey };
});

// Compatibility for callers that explicitly use the deployment default.
export const { SPEC, FREE_KEYS, PAID_KEYS, SECTION_KEYS, build, withPositionArticles, withLockedPreview, freePositionArticles, freePositionTexts, referencedArcana, sectionByKey } = forLocale(defaultLocale);
