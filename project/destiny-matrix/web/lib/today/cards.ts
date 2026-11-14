import type { Lang } from "../i18n/lang";
import { forLocale as arcanaForLocale } from "../arcana";
import { forLocale as mapForLocale } from "../matrixMap";
import dayTextsEn from "./day-texts.en.json";
import dayTextsRu from "./day-texts.ru.json";
import type { TodayData } from "./data";
import { addDays, coincidences, dayContext, dayOf, energyWords, ruPlural, type Coincidence } from "./model";
import { CHAPTER_TITLES, FREE_CHAPTERS, POINT_HINTS, opening, pointSections } from "./points";
import { todayPhrases } from "./phrases";
import { todayUi } from "./ui";
import { dailyContent } from "./themes";
import { cap } from "./text";

export type Target =
  | { kind: "section"; key: string }
  | { kind: "report" }
  | { kind: "arcanum"; n: number }
  | { kind: "page"; path: string }
  | { kind: "jump"; to: "month" | "year" | "sub" }
  | { kind: "pairMode" };
export interface Link { label: string; to: Target }

type DayText = { title: string; text: string; step: string };
const DAY_TEXTS = { ru: dayTextsRu, en: dayTextsEn } as Record<Lang, Record<string, DayText>>;

export const dayMonth = (date: Date, lang: Lang) => todayPhrases(lang).dayMonth(date);
export const monthName = (date: Date, lang: Lang) => todayPhrases(lang).month(date.getMonth());
const weekday = (date: Date, lang: Lang) => todayPhrases(lang).weekday(date.getDay());

export function todayCards(lang: Lang, data: TodayData | null) {
  const ru = lang === "ru";
  const t = (r: string, e: string) => (ru ? r : e);
  const ph = todayPhrases(lang);
  const catalog = arcanaForLocale(lang);
  const labels = Object.fromEntries(mapForLocale(lang).MAP_POINTS.map((p) => [p.symbol, p.label]));
  const label = (k: string) => labels[k] ?? k;
  const title = (n: number) => data?.arcana[n]?.title ?? catalog.arcanumTitle(n);
  const short = (n: number) => cap(data?.arcana[n]?.short ?? catalog.arcanumShort(n));
  const nt = (n: number) => `${n} · ${title(n)}`;
  // a heading «Ваш ноябрь · 7 · Колесница» on a narrow card: the dot stays with the word before it
  const ntHead = (n: number) => `\u00a0· ${n}\u00a0· ${title(n)}`;
  const section = (key: string) => CHAPTER_TITLES[key]?.[lang] ?? key;
  const dayWord = (i: number, date: Date) => (i === 0 ? t("Сегодня", "Today") : i === 1 ? t("Завтра", "Tomorrow") : dayMonth(date, lang));
  const failText = t("Не удалось загрузить текст.", "Could not load the text.");

  // a point's section link: open for free, open in the reading, or locked
  function sectionLink(k: string, paid: boolean): Link & { locked: boolean } {
    const { section: key } = pointSections(k);
    if (FREE_CHAPTERS.has(key)) return { label: t(`Раздел «${section(key)}» открыт →`, `Section “${section(key)}” is open →`), to: { kind: "section", key }, locked: false };
    if (paid) return { label: t(`Читать раздел «${section(key)}» →`, `Read the section “${section(key)}” →`), to: { kind: "section", key }, locked: false };
    return { label: t(`Раздел «${section(key)}» →`, `Section “${section(key)}” →`), to: { kind: "section", key }, locked: true };
  }

  // the individual year reading is offered for the coming year from November on
  function individual(today: Date) {
    const y = today.getMonth() >= 10 ? today.getFullYear() + 1 : today.getFullYear();
    return {
      text: t(`Ваш ${y} по месяцам: 12 глав, три периода и план. Пишется для вас`, `Your ${y} month by month: 12 chapters, three periods and a plan. Written for you`),
      link: { label: t("Пример разбора года", "A sample year reading"), to: { kind: "page", path: "/individual" } as Target },
      note: t("Пишет AI-автор по методике редакции, проверяет независимый проверяющий, одобряет редакция.",
        "Written by an AI author following the editors’ method, checked by an independent reviewer, approved by the editors."),
    };
  }

  return {
    nt, title, short, label, dayWord, failText,
    lockNote: t("в полном разборе", "in the full reading"),
    ui: todayUi(lang),
    honest: t("Символическое чтение для самопознания, а не прогноз.", "A symbolic reading for self-knowledge, not a forecast."),

    // signed in on a new device: the personal matrices of the account offer their dates instead of an empty form
    mine(list: { birth: string; title?: string | null; renamed?: boolean }[], what: "day" | "matrix" = "day") {
      const seen = new Set<string>();
      const items = list.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.birth) && !seen.has(r.birth) && !!seen.add(r.birth)).map((r) => {
        const date = `${dayMonth(new Date(`${r.birth}T12:00:00`), lang)} ${r.birth.slice(0, 4)}`;
        const shown = `${r.renamed && r.title ? `${r.title}, ` : ""}${date}`;
        return { birth: r.birth, label: what === "day" ? t(`Показать мой день · ${shown}`, `Show my day · ${shown}`) : t(`Показать мою матрицу · ${shown}`, `Show my chart · ${shown}`) };
      });
      return items.length ? {
        kick: t("Из вашего кабинета", "From your account"),
        title: items.length === 1 ? t("Это вы?", "Is this you?") : t("Какая дата ваша?", "Which date is yours?"),
        items,
      } : null;
    },

    start(o: { n: number }) {
      return {
        lead: t("Введите дату — схема станет вашей и покажет сегодняшний день.", "Enter your date — the chart becomes yours and shows today."),
        theme: { head: t("Для всех сегодня · ", "For everyone today · "), n: o.n, name: title(o.n), title: data?.themes[o.n] ? ph.quote(data.themes[o.n].title) : null },
        about: { label: t("Об энергии дня", "About the energy of the day"), to: { kind: "page", path: "/encyclopedia/day" } as Target },
        seeKick: t("Что вы увидите", "What you will see"),
        see: [t("В какой точке вашей матрицы сегодня свет — и что эта точка значит у вас.", "Which point of your matrix is lit today — and what this point means for you."),
          t("Кольца-календарь: семь дней вперёд, ваш месяц и ваш год с тремя периодами.", "Calendar rings: seven days ahead, your month and your year with three periods."),
          t("Завтрашнюю точку — ещё сегодня вечером.", "Tomorrow’s point — already this evening.")],
        sample: { label: t("Пример полного разбора →", "A sample full reading →"), to: { kind: "page", path: "/matrix/example" } as Target },
      };
    },

    caption(o: { i: number; date: Date; birth: string; points: Record<string, number>; focus: string | null; paid: boolean }) {
      const day = dayOf(o.birth, o.points, o.date), n = day.n, lit = day.where;
      const lead = o.i === 0 ? t("Мой день", "My day") : o.i === 1 ? t("Завтра", "Tomorrow") : dayMonth(o.date, lang);
      const k = o.focus && lit.includes(o.focus) ? o.focus : lit[0];
      const when = o.i === 0 ? { kind: "today" as const } : o.i === 1 ? { kind: "tomorrow" as const } : { kind: "date" as const, label: dayMonth(o.date, lang) };
      const keys: Coincidence[] = coincidences(n, dayContext(o.birth, o.points, o.date));
      return {
        lead, n, name: title(n), lit,
        dayTitle: DAY_TEXTS[lang][String(n)] ? cap(DAY_TEXTS[lang][String(n)].title) : null,
        short: short(n),
        where: k ? { text: ph.where(label(k), lit.length - 1), point: k } : null,
        none: k ? null : ph.none(n, o.i === 0),
        chapter: k ? sectionLink(k, o.paid) : null,
        coincidence: ph.coincidence(keys, when, true),
      };
    },

    tomorrow(o: { birth: string; points: Record<string, number>; date: Date }) {
      const next = addDays(o.date, 1), day = dayOf(o.birth, o.points, next), lit = day.where;
      return {
        n: day.n, date: next, lit, where: lit.length ? cap(ph.tomorrowWhere(label(lit[0]), lit.length - 1, true)) : null,
        title: t(`Завтра · ${nt(day.n)}`, `Tomorrow · ${nt(day.n)}`),
        light: ph.tomorrowLight(lit.length ? label(lit[0]) : null, lit.length - 1)
          + (day.n === dayContext(o.birth, o.points, next).month ? t(" · ✧ совпадёт с арканом месяца", " · ✧ matches the arcanum of the month") : ""),
        go: t("Показать →", "Show →"),
      };
    },

    point(o: { i: number; date: Date; lit: string[]; focus: string; points: Record<string, number>; paid: boolean }) {
      const fk = o.focus, n = o.points[fk], isLit = o.lit.includes(fk), dw = dayWord(o.i, o.date);
      const { section: sec, position, second } = pointSections(fk);
      const raw = data?.arcana[n]?.positions?.[position];
      const clip = raw ? opening(raw.replace(/^(Аркан «[^»]+»|Arcanum “[^”]+”) · [A-Z0-9]+ · /, "")) : null;
      const kick = isLit
        ? (o.lit.length > 1 ? t(`${dw} свет в ${o.lit.length} точках`, `${dw}: the light is in ${o.lit.length} points`) : t(`${dw} здесь свет`, `${dw}: the light is here`))
        : (o.lit.length || o.i > 0 ? t("Точка вашей матрицы · сейчас не светится", "A point of your matrix · not lit now") : t("Точка вашей матрицы", "A point of your matrix"));
      const state = FREE_CHAPTERS.has(sec) ? "free" : o.paid ? "paid" : "locked";
      const names = second ? t(`разделы «${section(sec)}» и «${section(second)}»`, `the sections “${section(sec)}” and “${section(second)}”`) : t(`раздел «${section(sec)}»`, `the section “${section(sec)}”`);
      return {
        kick, n, name: title(n), symbol: fk,
        tabs: o.lit.length > 1 ? o.lit.map((k) => ({ key: k, label: label(k) })) : [],
        title: t(`В вашей матрице — «${label(fk)}»`, `In your matrix — “${label(fk)}”`),
        hint: POINT_HINTS[fk]?.[lang] ?? "",
        here: t("У вас здесь", "Here you have"),
        text: clip ? { text: cap(clip.text), cut: clip.cut } : null,
        failed: !data,
        section: {
          state,
          lede: state === "paid" ? t(`Раздел «${section(sec)}» открыт в вашем разборе.`, `Section “${section(sec)}” is open in your reading.`)
            : state === "free" ? t(`Раздел «${section(sec)}» открыт бесплатно.`, `Section “${section(sec)}” is open for free.`)
              : t(`${clip?.cut ? "Продолжение и что" : "Что"} эта точка значит у вас — ${names} вашего разбора.`, `${clip?.cut ? "The rest and what" : "What"} this point means for you is in ${names} of your reading.`),
          link: { label: state === "locked" ? t(`Раздел «${section(sec)}» →`, `Section “${section(sec)}” →`) : t("Читать раздел →", "Read the section →"), to: { kind: "section", key: sec } as Target },
          locked: state === "locked",
        },
        centre: fk === "E" ? {
          text: t(`Центр циферблата — ваш разбор целиком: ${o.paid ? "открыты все 22 раздела" : "открыто 2 раздела из 22"}.`,
            `The centre of the dial is your whole reading: ${o.paid ? "all 22 sections are open" : "2 of 22 sections are open"}.`),
          link: { label: t("Мой разбор →", "My reading →"), to: { kind: "report" } as Target },
        } : null,
        back: !isLit && o.lit.length ? t(`← К свету дня: «${label(o.lit[0])}»`, `← Back to the light of the day: “${label(o.lit[0])}”`) : null,
      };
    },

    noPoint(o: { i: number; date: Date; birth: string }) {
      const { month, year } = dayContext(o.birth, {}, o.date), n = dayOf(o.birth, {}, o.date).n;
      return {
        n, kick: t("Точка дня", "Point of the day"),
        title: o.i === 0 ? t("Сегодняшней энергии в вашей матрице нет", "Today’s energy is not in your matrix")
          : t(`Энергии ${nt(n)} в вашей матрице нет`, `Energy ${nt(n)} is not in your matrix`),
        lede: t(`На циферблате вместо точки светятся кольца: ваш ${monthName(o.date, lang)} · ${nt(month)} и ваш ${o.date.getFullYear()} · ${nt(year)}.`,
          `Instead of a point, the rings of the dial light up: your ${monthName(o.date, lang)} · ${nt(month)} and your ${o.date.getFullYear()} · ${nt(year)}.`),
        link: { label: t(`Об энергии ${n} →`, `About energy ${n} →`), to: { kind: "arcanum", n } as Target },
        hint: t("Нажмите на любую точку схемы — покажем, что в ней стоит у вас.", "Tap any point of the chart to see what stands in it for you."),
      };
    },

    energy(o: { i: number; date: Date; n: number }) {
      const a = data?.arcana[o.n], dt = DAY_TEXTS[lang][String(o.n)];
      return {
        n: o.n, name: title(o.n),
        day: dt ? { text: dt.text, step: dt.step, stepLabel: t("Шаг дня:", "Step for the day:") } : null,
        words: a ? energyWords(a.keywords, a.title) : [],
        plus: a ? { head: t(`Энергия ${o.n} в плюсе`, `Energy ${o.n} at its best`), items: a.plus.slice(0, 2) } : null,
        minus: a ? { head: t(`Энергия ${o.n} в минусе`, `Energy ${o.n} at its worst`), items: a.minus.slice(0, 2) } : null,
        failed: !a,
        link: { label: t(`Об энергии ${o.n} →`, `About energy ${o.n} →`), to: { kind: "arcanum", n: o.n } as Target },
        howCalc: t("Как считается: число дня — по «Прогностике» Лисовской из вашей даты рождения и даты дня; тексты — редакционные.",
          "How it is calculated: the number of the day follows Lisovskaya’s “Prognostics”, from your date of birth and the date of the day; the texts are editorial."),
        howLink: { label: t("Матрица дня", "The day matrix"), to: { kind: "page", path: "/encyclopedia/day" } as Target },
      };
    },

    month(o: { date: Date; n: number }) {
      const m = data?.months[o.n];
      return {
        kick: t("Среднее кольцо · месяц", "Middle ring · month"),
        title: t(`Ваш ${monthName(o.date, lang)}${ntHead(o.n)}`, `Your ${monthName(o.date, lang)}${ntHead(o.n)}`),
        sub: m ? ph.quote(m.title) : short(o.n), n: o.n,
        text: m ? m.text : short(o.n), step: m ? { label: t("Шаг месяца:", "Step for the month:"), text: m.step } : null,
        links: [{ label: t("О месяце →", "About the month →"), to: { kind: "page", path: "/encyclopedia/month" } },
          { label: t("Месяц клетками ↓", "The month in cells ↓"), to: { kind: "jump", to: "month" } }] as Link[],
      };
    },

    year(o: { date: Date; today: Date; year: { n: number; periods: number[]; current: number }; next?: { n: number; periods: number[] } }) {
      const y = o.date.getFullYear(), order = ru ? ["первый", "второй", "третий"] : ["first", "second", "third"];
      const ranges = ru ? ["Январь–апрель", "Май–август", "Сентябрь–декабрь"] : ["January–April", "May–August", "September–December"];
      const p = o.year.periods[o.year.current];
      return {
        kick: t("Внешнее кольцо · год", "Outer ring · year"),
        title: t(`Ваш ${y}${ntHead(o.year.n)}`, `Your ${y}${ntHead(o.year.n)}`), n: o.year.n,
        sub: t(`Сейчас ${order[o.year.current]} период: ${nt(p)}`, `Now the ${order[o.year.current]} period: ${nt(p)}`),
        next: o.next ? t(`С 1 января — ваш ${y + 1} · ${nt(o.next.n)}, периоды ${o.next.periods.join(" · ")}`,
          `From 1 January — your ${y + 1} · ${nt(o.next.n)}, periods ${o.next.periods.join(" · ")}`) : null,
        text: data?.years[o.year.n]?.short ?? short(o.year.n),
        periods: o.year.periods.map((n, k) => ({ range: ranges[k], n, name: title(n), now: k === o.year.current, short: short(n),
          link: { label: t(`«${n} на год» →`, `“${n} for the year” →`), to: { kind: "page", path: `/encyclopedia/year/${n}` } as Target } })),
        nowLabel: t("сейчас", "now"),
        individual: individual(o.today),
        links: [{ label: t("О годе →", "About the year →"), to: { kind: "page", path: `/encyclopedia/year/${o.year.n}` } },
          { label: t("Год клетками ↓", "The year in cells ↓"), to: { kind: "jump", to: "year" } }] as Link[],
      };
    },

    individual,

    theme(o: { i: number; date: Date; n: number; points: Record<string, number>; lit: string[] }) {
      const th = dailyContent(lang, o.n);
      return {
        kick: t("Тема дня · одна на всех", "Theme of the day · one for everyone"),
        head: o.i === 0 ? t(`Для всех сегодня · ${nt(o.n)}`, `For everyone today · ${nt(o.n)}`) : t(`Для всех · ${dayWord(o.i, o.date).toLowerCase()} · ${nt(o.n)}`, `For everyone · ${dayWord(o.i, o.date).toLowerCase()} · ${nt(o.n)}`),
        n: o.n, title: ph.quote(th.title), question: th.question, step: { label: t("Шаг:", "Step:"), text: th.action },
        more: { label: t("Читать тему", "Read the theme"), paragraphs: th.paragraphs },
        mine: o.lit.length ? { lead: t("В вашей матрице эта карта — ", "In your matrix this card is "), label: ph.quote(label(o.lit[0])), point: o.lit[0], more: ph.moreIn(o.lit.length - 1) } : null,
        forAll: t("Это не ваш личный день: тема одна для всех и не зависит от даты рождения.", "This is not your personal day: the theme is the same for everyone and does not depend on the date of birth."),
        shareNote: t("Тема без вашей даты — её можно переслать", "The theme has no date of yours in it — it can be passed on"),
        share: t("Поделиться темой", "Share the theme"),
      };
    },

    closeToday(o: { people: { name: string; n: number }[]; mine: number }) {
      const same = o.people.filter((p) => p.n === o.mine).map((p) => p.name);
      return {
        kick: t("Близкие сегодня", "People close to you today"),
        empty: o.people.length ? null : {
          title: t("У каждого свой день", "Everyone has their own day"),
          lede: t("Добавьте партнёра, маму или друга — их энергия дня встанет рядом с вашей, а матрица пары соберётся на «Циферблате пары».",
            "Add a partner, your mother or a friend — their energy of the day will stand next to yours, and the couple’s matrix will come together on “The couple dial”."),
        },
        chips: o.people.map((p) => ({ name: p.name, n: p.n, same: p.n === o.mine })),
        same: same.length ? `✧ ${ph.sameAsYou(same)}` : null,
        link: { label: t("Совместимость →", "Compatibility →"), to: { kind: "pairMode" } as Target },
      };
    },

    cellDay(o: { date: Date; today: Date; n: number; lit: string[]; theme: number }) {
      const shift = Math.round((new Date(o.date.getFullYear(), o.date.getMonth(), o.date.getDate()).getTime() - new Date(o.today.getFullYear(), o.today.getMonth(), o.today.getDate()).getTime()) / 864e5);
      const rel = shift === 0 ? t("сегодня", "today") : shift === 1 ? t("завтра", "tomorrow") : shift === -1 ? t("вчера", "yesterday") : "";
      return {
        date: `${cap(weekday(o.date, lang))}, ${dayMonth(o.date, lang)}${rel ? ` · ${rel}` : ""}`,
        n: o.n, name: title(o.n), short: data ? short(o.n) : null,
        link: { label: t(`Об энергии ${o.n} →`, `About energy ${o.n} →`), to: { kind: "arcanum", n: o.n } as Target },
        where: o.lit.length ? { text: ph.where(label(o.lit[0]), o.lit.length - 1), point: o.lit[0] } : null,
        none: t("Этой энергии в вашей матрице нет", "This energy is not in your matrix"),
        forAll: `${t("Для всех", "For everyone")}: ${nt(o.theme)} — ${dailyContent(lang, o.theme).title}`,
      };
    },

    monthCells(o: { date: Date; n: number }) {
      const m = data?.months[o.n];
      return {
        kick: t("Месяц клетками", "The month in cells"),
        title: t(`Ваш ${monthName(o.date, lang)}${ntHead(o.n)}`, `Your ${monthName(o.date, lang)}${ntHead(o.n)}`),
        desc: m ? `${m.title} · ${t("Шаг месяца:", "Step for the month:")} ${m.step}` : short(o.n),
        link: { label: t("О месяце →", "About the month →"), to: { kind: "page", path: "/encyclopedia/month" } as Target },
      };
    },

    yearCells(o: { year: number; n: number; periods: number[]; current: number | null }) {
      const months = (k: number) => `${monthName(new Date(o.year, k * 4, 1), lang)} – ${monthName(new Date(o.year, k * 4 + 3, 1), lang)}`;
      return {
        kick: t("Год клетками", "The year in cells"),
        title: t(`Ваш ${o.year}${ntHead(o.n)}`, `Your ${o.year}${ntHead(o.n)}`),
        sub: o.current !== null ? t(`Сейчас ${nt(o.periods[o.current])}, ${months(o.current)}`, `Now ${nt(o.periods[o.current])}, ${months(o.current)}`)
          : t(`Периоды: ${o.periods.map(nt).join(", ")}`, `Periods: ${o.periods.map(nt).join(", ")}`),
        legend: { light: t("светлее", "lighter"), dark: t("темнее — энергия дня", "darker — the energy of the day") },
      };
    },

    weekHead: ph.weekHead,
    relative: (i: number) => (i === 0 ? t("Сегодня", "Today") : i === 1 ? t("Завтра", "Tomorrow") : t(`Через ${i} ${ruPlural(i, "день", "дня", "дней")}`, `In ${i} days`)),
  };
}
export type TodayCards = ReturnType<typeof todayCards>;
