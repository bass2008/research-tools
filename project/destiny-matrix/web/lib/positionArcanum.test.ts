import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { forLocale as localizedContent, indexedKarmicTailKeys, positionContent } from "./content";
import { paragraphText, type Paragraph } from "./contentReader";
import { POSITIONS } from "./encyclopedia";
import { DR } from "./i18n";
import {
  buildPositionArcanum,
  forLocale as localizedPositionArcanum,
  indexedRegistryItems,
  positionArcanumHref,
  positionArcanumLabel,
  positionArcanumSiblings,
  registryItem,
  registryItems,
} from "./positionArcanum";

const REGISTRY = JSON.parse(
  readFileSync(path.join(__dirname, "..", "content", process.env.NEXT_PUBLIC_SITE_LANG ?? "ru", "position-arcanum.json"), "utf8"),
) as { threshold: number; show_threshold: number; count: number; items: unknown[] };

const readings = registryItems().map((item) => ({
  item,
  reading: buildPositionArcanum(item.position, item.arcanum),
}));
// the corpus assembly is still the fallback for a page without a hand-written article: its gluing rules are checked on it
const assembled = registryItems().map((item) => ({
  item,
  reading: buildPositionArcanum(item.position, item.arcanum, { generated: true }),
}));

// a list or a table of a hand-written article counts by its text
const plain = (p: Paragraph): string => (typeof p === "string" ? p : paragraphText(p));
const prose = (r: (typeof readings)[number]["reading"]) => r.sections.flatMap((s) => s.paragraphs.filter((p): p is string => typeof p === "string"));
const body = (r: (typeof readings)[number]["reading"]) =>
  [r.short, ...r.sections.flatMap((s) => s.paragraphs.map(plain)), ...r.faq.map((f) => f.a)].join(" ");

describe.each(["ru", "en"] as const)("смысл позиционного текста (%s)", (locale) => {
  const content = localizedContent(locale);
  const pages = localizedPositionArcanum(locale);

  it("сохраняет действие позиции без утверждения о повторении аркана", () => {
    for (const item of pages.registryItems()) {
      const arcanum = content.arcanumContent(item.arcanum)!;
      const reading = pages.buildPositionArcanum(item.position, item.arcanum, { generated: true });
      const action = reading.sections.find((s) => s.h2 === DR.crossing.actionH2[locale])!;
      const sourceAction = arcanum.inPositions[item.position]!.split(/(?<=[.!?…])\s+/).at(-1)!;
      expect(action.paragraphs).toEqual([sourceAction]);
      expect(body(reading)).not.toContain(arcanum.repeat);
    }
  });

  // Эти 13 средних предложений описывают риски, а не преимущества. Они должны остаться
  // в объяснении позиции, но не попадать под положительную подводку общего шаблона.
  it.each([
    ["money", 9], ["money", 19], ["money", 20], ["money", 21], ["money", 22],
    ["relations", 3], ["relations", 4], ["relations", 6], ["relations", 11],
    ["relations", 18], ["relations", 19], ["relations", 20], ["relations", 21],
  ] as const)("не называет риск преимуществом в %s/%i", (position, number) => {
    const raw = content.arcanumContent(number)!.inPositions[position]!;
    const warning = raw.split(/(?<=[.!?…])\s+/)[1]!;
    const reading = pages.buildPositionArcanum(position, number, { generated: true });
    const works = reading.sections.find((s) => s.h2 === DR.crossing.worksH2[locale])!;
    expect(reading.sections[0]!.paragraphs.map(plain).join(" ")).toContain(warning);
    expect(plain(works.paragraphs[0]!).toLowerCase()).not.toContain(warning.toLowerCase());
  });

  // Остальные шесть одиночных середин не являются ошибочными рисками. Сохраняем их
  // содержание без автоматического переноса под отрицательную подводку.
  it.each([
    ["relations", 9], ["relations", 15], ["relations", 17], ["relations", 22], ["money", 8], ["money", 18],
  ] as const)("сохраняет нейтральное или положительное пояснение в %s/%i", (position, number) => {
    const raw = content.arcanumContent(number)!.inPositions[position]!;
    const detail = raw.split(/(?<=[.!?…])\s+/)[1]!;
    const reading = pages.buildPositionArcanum(position, number, { generated: true });
    const works = reading.sections.find((s) => s.h2 === DR.crossing.worksH2[locale])!;
    expect(reading.sections[0]!.paragraphs.map(plain).join(" ")).toContain(detail);
    expect(plain(works.paragraphs[1]!).toLowerCase()).not.toContain(detail.toLowerCase().replace(/[.!?…]+$/, ""));
  });

  it("сохраняет раздельные ресурс и риск четырёхфразного текста", () => {
    const raw = content.arcanumContent(6)!.inPositions.profession!;
    const parts = raw.split(/(?<=[.!?…])\s+/);
    const reading = pages.buildPositionArcanum("profession", 6, { generated: true });
    const works = reading.sections.find((s) => s.h2 === DR.crossing.worksH2[locale])!;
    expect(plain(works.paragraphs[0]!).toLowerCase()).toContain(parts[1]!.toLowerCase());
    expect(plain(works.paragraphs[1]!).toLowerCase()).toContain(parts[2]!.toLowerCase().replace(/[.!?…]+$/, ""));
  });
});

describe("реестр пересечений", () => {
  it("не пуст и держит порог числом, а не на глаз", () => {
    expect(REGISTRY.threshold).toBeGreaterThanOrEqual(500);
    expect(registryItems().length).toBeGreaterThan(50);
  });

  // Порогов два, и они отвечают на разные вопросы. `threshold` — стоит ли писать текст руками;
  // `show_threshold` — показывать ли уже написанное. Довод «страница стоит дороже, чем приносит»
  // относится только к первому: у готовой страницы показ не стоит ничего. Плоские 22 × 38
  // адресов в выдаче по-прежнему запрещены, но не порогом спроса, а методом — существование
  // записи решает `reachable_arcana`.
  // Порог показа снят: страница написана, показ не стоит ничего, а закрывать её по частоте,
  // которую Вордстат для редкой формы просто не отдаёт, значит доверять отсутствию данных
  // больше, чем самому тексту. Порог заведения остался — он про то, писать ли текст вообще.
  it("показывает все заведённые страницы", () => {
    expect(REGISTRY.show_threshold).toBe(0);
    expect(REGISTRY.threshold).toBeGreaterThan(0);
    expect(indexedRegistryItems().length).toBe(registryItems().length);
    expect(registryItems().filter((i) => !i.publication.index)).toEqual([]);
  });

  // Головной запрос — обещание «эта страница отвечает на эту фразу». У страницы вне индекса его
  // нет: заявить его значило бы увести выдачу у той страницы, которая по нему и стоит.
  it("головной запрос есть ровно у индексируемых записей", () => {
    expect(registryItems().filter((i) => i.publication.index && !i.primaryQuery)).toEqual([]);
    expect(registryItems().filter((i) => !i.publication.index && i.primaryQuery)).toEqual([]);
    expect(registryItems().filter((i) => !i.publication.follow)).toEqual([]);
  });

  it("ссылается только на существующие позиции корпуса", () => {
    const known = new Set(POSITIONS.map((p) => p.key));
    expect(registryItems().filter((i) => !known.has(i.position))).toEqual([]);
    expect(registryItems().filter((i) => positionContent(i.position) === null)).toEqual([]);
  });

  it("держит арканы в диапазоне свёртки", () => {
    const bad = registryItems().filter((i) => !Number.isInteger(i.arcanum) || i.arcanum < 1 || i.arcanum > 22);
    expect(bad).toEqual([]);
  });

  it("не повторяет пару позиция-аркан", () => {
    const seen = registryItems().map((i) => `${i.position}/${i.arcanum}`);
    expect(seen.length).toBe(new Set(seen).size);
  });

  it("обслуживает хвост целой тройкой, сохраняя родительский раздел", () => {
    expect(registryItems().filter((i) => i.position === "past_lives")).toEqual([]);
    expect(positionContent("past_lives")).not.toBeNull();
    expect(indexedKarmicTailKeys()).toHaveLength(26);
  });
});

describe("собранная страница", () => {
  it("собирается для каждой записи реестра", () => {
    expect(readings).toHaveLength(registryItems().length);
  });

  it("не оставляет пустых заголовков и абзацев", () => {
    const broken = readings.flatMap(({ reading }) => {
      const problems: string[] = [];
      if (!reading.title.trim()) problems.push("нет h1");
      if (reading.short.length < 40) problems.push(`short ${reading.short.length}`);
      if (!reading.sections.length) problems.push("нет разделов");
      for (const section of reading.sections) {
        if (!section.h2.trim()) problems.push("раздел без h2");
        if (!section.paragraphs.length) problems.push(`${section.h2}: нет абзацев`);
        for (const paragraph of section.paragraphs.map(plain)) {
          if (!paragraph.trim()) problems.push(`${section.h2}: пустой абзац`);
        }
      }
      return problems.map((p) => `${reading.position}/${reading.arcanum}: ${p}`);
    });
    expect(broken).toEqual([]);
  });

  it("собирает из корпуса абзацы не короче 40 знаков", () => {
    const short = assembled.flatMap(({ reading }) => reading.sections.flatMap((section) => section.paragraphs.map(plain)
      .filter((p) => p.trim().length < 40).map((p) => `${reading.position}/${reading.arcanum}: ${section.h2}: ${p.length}`)));
    expect(short).toEqual([]);
  });

  // Тонкая страница — это та же ошибка, что 5 544 матрицы: адрес есть, отвечать нечем.
  it("нигде не тоньше 1 500 знаков", () => {
    const thin = readings
      .filter(({ reading }) => body(reading).length < 1500)
      .map(({ reading }) => `${reading.position}/${reading.arcanum}: ${body(reading).length}`);
    expect(thin).toEqual([]);
  });

  // Дословный повтор — крайний случай; опаснее шаблон, который совпадает почти целиком.
  // Замер: шестисловные шинглы, доля общего от меньшей страницы. Порог взят по принятому на
  // сайте: сочетания держатся на 33,6% и стоят на медиане 5, «на год» — 3,6% и позиции 2–6.
  // Первая версия этой сборки давала 58–74% — почти-дубли, и это выяснилось только замером.
  it("не собирается по одному шаблону внутри позиции", () => {
    const shingles = (text: string, size = 6) => {
      const words = text.toLowerCase().match(/[а-яёa-z0-9]+/g) ?? [];
      const out = new Set<string>();
      for (let i = 0; i + size <= words.length; i++) out.add(words.slice(i, i + size).join(" "));
      return out;
    };
    const byPosition = new Map<string, string[]>();
    for (const { reading } of readings) {
      const text = [
        reading.title,
        reading.short,
        ...reading.sections.flatMap((s) => [s.h2, ...s.paragraphs.map(plain)]),
        ...reading.faq.flatMap((f) => [f.q, f.a]),
      ].join(" ");
      byPosition.set(reading.position, [...(byPosition.get(reading.position) ?? []), text]);
    }
    const overshoot: string[] = [];
    for (const [position, texts] of byPosition) {
      for (let a = 0; a < texts.length; a++) {
        for (let b = a + 1; b < texts.length; b++) {
          const left = shingles(texts[a]!);
          const right = shingles(texts[b]!);
          const shared = [...left].filter((s) => right.has(s)).length;
          const ratio = shared / Math.min(left.size, right.size);
          if (ratio > 0.4) overshoot.push(`${position}: ${(ratio * 100).toFixed(1)}%`);
        }
      }
    }
    expect(overshoot).toEqual([]);
  });

  it("не повторяет текст между страницами дословно", () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const { reading } of readings) {
      const key = body(reading);
      const who = `${reading.position}/${reading.arcanum}`;
      if (seen.has(key)) dupes.push(`${who} == ${seen.get(key)}`);
      seen.set(key, who);
    }
    expect(dupes).toEqual([]);
  });

  // Ровно та ошибка, которую нашло ручное ревью: суть из корпуса уже содержала короткое описание
  // аркана, и абзац повторял его дословно во второй фразе.
  it("не повторяет одну фразу дважды в одном абзаце", () => {
    const guilty = assembled.flatMap(({ reading }) =>
      reading.sections.flatMap((section) =>
        section.paragraphs.filter((p): p is string => typeof p === "string")
          .filter((paragraph) => {
            const parts = paragraph.split(/(?<=[.!?…])\s+/).map((x) => x.trim()).filter(Boolean);
            return new Set(parts).size !== parts.length;
          })
          .map(() => `${reading.position}/${reading.arcanum}: ${section.h2}`),
      ),
    );
    expect(guilty).toEqual([]);
  });

  // Первый абзац не должен повторять короткое описание аркана: у части арканов суть из корпуса
  // уже кончается им, и приписка «Это X: <то же самое>» появлялась через страницу — порог
  // сторожа отбрасывал слишком короткие описания.
  it("не повторяет короткое описание аркана в первом абзаце", () => {
    const guilty = assembled
      .filter(({ reading }) => {
        const first = prose(reading)[0] ?? "";
        const parts = first.split(/(?<=[.!?…])\s+/).map((x) => x.trim().toLowerCase());
        return parts.some((a, i) => parts.some((b, j) => i !== j && b.length > 25 && a.includes(b.slice(0, 25))));
      })
      .map(({ reading }) => `${reading.position}/${reading.arcanum}`);
    expect(guilty).toEqual([]);
  });

  // Служебный префикс корпуса «Аркан «Имя» · E ·» на странице читается как мусор.
  it("не пропускает служебный префикс корпуса", () => {
    const leaked = readings
      .filter(({ reading }) => /Аркан «[^»]+» ·/.test(body(reading)) || /·/.test(reading.short))
      .map(({ reading }) => `${reading.position}/${reading.arcanum}`);
    expect(leaked).toEqual([]);
  });

  it("склеивает фразы без строчных начал и потерянных точек", () => {
    const broken = assembled.flatMap(({ reading }) =>
      reading.sections.flatMap((section) =>
        section.paragraphs.filter((p): p is string => typeof p === "string")
          .filter((p) => /[а-яё][.!?…]\s+[а-яё]/.test(p) || !/[.!?…»)"”']$/.test(p.trim()))
          .map((p) => `${reading.position}/${reading.arcanum}: ${p.slice(0, 60)}`),
      ),
    );
    expect(broken).toEqual([]);
  });

  // Границы обеих сторон: обрезка выдачи сверху и приёмка сборки снизу — она требует описание
  // не короче 40 знаков, и на аркане с сутью в три слова это правило уже сработало.
  it("даёт заголовок и описание в пределах выдачи", () => {
    const bad = readings
      .filter(
        ({ reading }) =>
          reading.seo.title.length > 70 ||
          reading.seo.title.length < 10 ||
          reading.seo.description.length > 165 ||
          reading.seo.description.length < 60,
      )
      .map(({ reading }) => `${reading.position}/${reading.arcanum}: ${reading.seo.title.length}/${reading.seo.description.length}`);
    expect(bad).toEqual([]);
  });

  it("не удваивает «матрица судьбы» в запросах", () => {
    const doubled = readings.flatMap(({ reading }) =>
      reading.seo.queries
        .filter((q) => (q.toLowerCase().match(/матриц/g) ?? []).length > 1)
        .map((q) => `${reading.position}/${reading.arcanum}: ${q}`),
    );
    expect(doubled).toEqual([]);
  });

  it("берёт главный запрос из реестра", () => {
    const wrong = readings
      .filter(({ item }) => item.publication.index)
      .filter(({ item, reading }) => reading.seo.queries[0] !== item.primaryQuery)
      .map(({ reading }) => `${reading.position}/${reading.arcanum}`);
    expect(wrong).toEqual([]);
  });

  // Страница вне индекса запросов не заявляет: у неё нет головного, а придуманные «вторые
  // формулировки» целились бы в чужую выдачу. Сейчас таких страниц в реестре нет — после
  // разделения порогов показываются все девяносто, — но механизм остаётся: запись со спросом
  // ниже `show_threshold` закроется, и тогда запросов у неё быть не должно.
  it("страница вне индекса не заявляет чужих запросов", () => {
    const claimed = readings
      .filter(({ item }) => !item.publication.index)
      .filter(({ reading }) => reading.seo.queries.length > 0)
      .map(({ reading }) => `${reading.position}/${reading.arcanum}`);
    expect(claimed).toEqual([]);
  });

  it("даёт каждой странице свой адрес и подпись", () => {
    const hrefs = registryItems().map((i) => positionArcanumHref(i.position, i.arcanum));
    expect(hrefs.length).toBe(new Set(hrefs).size);
    expect(registryItems().filter((i) => !positionArcanumLabel(i).trim())).toEqual([]);
  });

  it("не считает страницу своим же соседом", () => {
    const self = registryItems().flatMap((i) =>
      positionArcanumSiblings(i.position, i.arcanum)
        .filter((s) => s.position === i.position)
        .map(() => `${i.position}/${i.arcanum}`),
    );
    expect(self).toEqual([]);
  });

  it("не строит страницу вне реестра", () => {
    expect(registryItem("center", 99)).toBeNull();
    expect(() => buildPositionArcanum("center", 99)).toThrow();
    expect(() => buildPositionArcanum("nonsense", 6)).toThrow();
  });

  // Своё двоеточие стоит внутри короткого описания у девятнадцати арканов из двадцати двух,
  // и подводка «— это Отшельник: глубина и поиск смысла: доходит до сути» читалась с двумя
  // подряд. Замер длины и похожести такое не видит — видно только глазами, поэтому сторож.
  it("не склеивает подводку из двух двоеточий", () => {
    const broken = registryItems()
      .map((i) => buildPositionArcanum(i.position, i.arcanum, { generated: true }).short)
      .filter((short) => (short.match(/:/g) ?? []).length > 1);
    expect(broken).toEqual([]);
  });
});
