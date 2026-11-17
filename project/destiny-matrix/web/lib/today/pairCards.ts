import type { Lang } from "../i18n/lang";
import { DP } from "../i18n/dict/pair";
import type { PointKey } from "../pair/engine";
import type { RoleId } from "../pair/spheres";
import { forLocale as arcanaForLocale } from "../arcana";
import type { Link, Target } from "./cards";
import { dayMonth, todayCards } from "./cards";
import type { TodayData } from "./data";
import { addDays, chartPoints, coincidences, dayContext, dayOf, dmy, energyWords, pairLit } from "./model";
import { todayPhrases } from "./phrases";
import { lastOrderDay } from "../individualPricing";
import { cap } from "./text";

const SPHERE_SHORT: Record<string, [string, string]> = {
  meet: ["Встреча", "Meeting"], atmosphere: ["Атмосфера", "Atmosphere"], characters: ["Характеры", "Characters"], image: ["Образ", "Image"],
  fills: ["Силы", "Strength"], material: ["Быт", "Home"], money: ["Деньги", "Money"], relations: ["Язык", "Language"],
  parents: ["Родители", "Parents"], tasks: ["Задачи", "Tasks"], spoils: ["Искры", "Sparks"], values: ["Ценности", "Values"],
};
const COUPLE_POINT: Record<string, [string, string]> = {
  A: ["Образ пары", "The couple’s image"], B: ["Что создаёте", "What you create"], C: ["Материальное", "The material"], D: ["Главная задача", "The main task"],
  E: ["Атмосфера", "Atmosphere"], F: ["Что наполняет", "What fills you"], G: ["Где искрит", "Where it sparks"], H: ["Мужская линия рода", "The male line"],
  I: ["Женская линия рода", "The female line"], J: ["Пара как родители", "The couple as parents"], K: ["Таланты пары", "The couple’s talents"],
  L: ["Вход в деньги", "The way into money"], M: ["Общий язык", "A common language"], N: ["Середина задачи", "The middle of the task"],
  O: ["Чему учите", "What you teach"], P: ["Духовное", "The spiritual"], Q: ["Отношение к материальному", "Attitude to the material"],
  R: ["Скрещение линий", "The crossing of the lines"], R1: ["Что соединяет", "What joins you"], R2: ["Путь денег", "The path of money"],
  S: ["Сердце пары · физика", "The couple’s heart · physics"], T: ["Сердце пары · энергия", "The couple’s heart · energy"], spiritual: ["Ценности", "Values"],
};

export function pairCards(lang: Lang, data: TodayData | null) {
  const ru = lang === "ru";
  const t = (r: string, e: string) => (ru ? r : e);
  const ph = todayPhrases(lang);
  const catalog = arcanaForLocale(lang);
  const { label, title, nt, ui } = todayCards(lang, data);

  return {
    sphereShort: (id: string) => SPHERE_SHORT[id]?.[ru ? 0 : 1] ?? id,
    couplePoint: (k: string) => COUPLE_POINT[k]?.[ru ? 0 : 1] ?? k,
    me: t("Я", "Me"),
    you: t("Вы", "You"),
    add: { label: t("Добавить", "Add"), sub: t("близкого", "a person"), aria: t("Добавить близкого", "Add someone close") },
    dateKick: (evening: boolean, hour: number) => (evening ? t(`Вечер · ${hour}:00`, `Evening · ${hour}:00`) : t("Сегодня", "Today")),
    dateActs: { change: t("Это не ваша дата? Сменить", "Not your date? Change it"), forget: t("Забыть", "Forget") },

    closeDay(o: { name: string; birth: string; date: Date; evening: boolean }) {
      const points = chartPoints(o.birth), day = dayOf(o.birth, points, o.date, pairLit), next = o.evening ? dayOf(o.birth, points, addDays(o.date, 1), pairLit) : null;
      const n = day.n, lit = day.where;
      const a = data?.arcana[n];
      const keys = coincidences(n, dayContext(o.birth, points, o.date));
      return {
        name: o.name, date: dmy(o.birth), points, kick: t(`День · ${o.name}`, `The day · ${o.name}`),
        n: n, title: title(n), roman: `${catalog.roman(n)} · ${t("энергия", "energy")} ${n}`,
        short: a ? cap(a.short) : cap(catalog.arcanumShort(n)),
        tomorrow: next ? {
          kick: t("Завтра", "Tomorrow"), n: next.n, title: nt(next.n), lit: next.where,
          where: next.where.length ? ph.tomorrowWhere(label(next.where[0]), next.where.length - 1, false) : null,
        } : null,
        coincidence: ph.coincidence(keys, { kind: "today" }, false),
        point: {
          kick: t("Точка дня", "Point of the day"),
          head: lit.length ? t(`Сегодня горит точка «${label(lit[0])}»`, `Today the point “${label(lit[0])}” lights up`) : t("Сегодняшней энергии в этой матрице нет", "Today’s energy is not in this matrix"),
          more: lit.length > 1 ? `${t("и ещё: ", "and also: ")}${lit.slice(1).map((k) => ph.quote(label(k))).join(", ")}` : null,
          lit: lit,
        },
        link: { label: t(`Об энергии ${n} →`, `About energy ${n} →`), to: { kind: "arcanum", n: n } as Target },
        both: a ? {
          summary: t(`Энергия ${n} в плюсе и в минусе`, `Energy ${n} at its best and at its worst`),
          words: energyWords(a.keywords, a.title),
          plus: { head: t(`Энергия ${n} в плюсе`, `Energy ${n} at its best`), items: a.plus },
          minus: { head: t(`Энергия ${n} в минусе`, `Energy ${n} at its worst`), items: a.minus },
        } : null,
        edit: t("Изменить", "Edit"), remove: t("Убрать", "Remove"),
      };
    },

    emptyDial: {
      kick: t("Циферблат пары", "The couple dial"),
      title: t("Ваша матрица + матрица близкого", "Your matrix + the matrix of someone close"),
      text: t("Каждая точка пары — сумма ваших точек. Добавьте дату партнёра, мамы или друга — циферблат соберётся из двух матриц, а по кругу откроются 12 сфер разбора пары.",
        "Each point of a couple is the sum of your points. Add the date of a partner, your mother or a friend — the dial is built from two matrices, and the 12 spheres of the couple reading open around it."),
      add: t("+ Добавить близкого", "+ Add someone close"),
      sample: t("Посмотреть на примере →", "See an example →"),
    },

    // first: the pair's first person when it is not me; without it the pair reads «Я и …»
    dial(o: { first?: string | null; name: string; myN: number; theirN: number; index: number; total: number; sphere: { id: string; free: boolean }; cards: { key: PointKey; role: RoleId; n: number; a: number; b: number }[];
      unit: { t?: string | null; m?: string | null; x?: string[] | null } | null; paid: boolean; saved: boolean }) {
      const them = /\d$/.test(o.name) ? `${o.name} ·` : o.name;
      const one = o.first ? (/\d$/.test(o.first) ? `${o.first} ·` : o.first) : t("я", "me");
      const s = DP.sphere[o.sphere.id as keyof typeof DP.sphere];
      const couple: Link = { label: o.saved ? t("Открыть пару →", "Open the couple →") : t("Посчитать пару →", "Calculate the couple →"), to: { kind: "page", path: "/compatibility" } };
      const free = o.sphere.free && !!o.unit;
      return {
        kick: t("Циферблат пары", "The couple dial"),
        title: `${o.first ?? t("Я", "Me")} ${t("и", "and")} ${o.name}`,
        today: t(`Сегодня: ${o.first ?? "я"} — ${nt(o.myN)}, ${o.name} — ${nt(o.theirN)}`, `Today: ${o.first ?? "me"} — ${nt(o.myN)}, ${o.name} — ${nt(o.theirN)}`),
        hint: t("Каждая точка — сумма ваших точек. По кругу — 12 сфер разбора пары: нажмите на сферу или точку.",
          "Each point is the sum of your points. Around the circle are the 12 spheres of the couple reading: tap a sphere or a point."),
        nav: t(`Сфера ${o.index + 1} из ${o.total}`, `Sphere ${o.index + 1} of ${o.total}`),
        back: t("← Назад", "← Back"), next: t("Далее →", "Next →"),
        sphere: { title: s ? s.title[lang] : o.sphere.id, lead: s ? s.lead[lang] : "" },
        cards: o.cards.map((c) => {
          const raw = c.a + c.b;
          return { role: DP.role[c.role][lang], n: c.n, name: title(c.n),
            sum: c.key === "spiritual" ? DP.merged[lang] : `${one} ${c.a} + ${them} ${c.b} = ${raw}${raw > 22 ? ` → ${c.n}` : ""}` };
        }),
        unit: free ? {
          free: true as const, badge: o.paid ? null : t("Открыто бесплатно", "Open for free"),
          title: o.unit?.t ? ph.quote(o.unit.t) : null, meaning: o.unit?.m ?? null, text: o.unit?.x ?? null,
          more: t("Читать полностью ↓", "Read in full ↓"),
          link: { label: t("Весь разбор пары →", "The whole couple reading →"), to: { kind: "page", path: "/compatibility" } } as Link,
        } : {
          free: false as const, title: o.unit?.t ? ph.quote(o.unit.t) : null, lock: t("в полном разборе пары", "in the full couple reading"), open: o.paid,
          text: o.unit?.t ? t("Что значит это сочетание у вас двоих — текст сферы в разборе пары.", "What this combination means for the two of you is in the sphere text of the couple reading.")
            : o.sphere.id === "characters" ? t("Сфера сравнивает ваши личные матрицы между собой: узнаёт ли каждый свои карты в карте другого. Она читается в полном разборе пары.",
              "The sphere compares your personal matrices with each other: whether each of you recognises their own cards in the other’s chart. It is read in the full couple reading.")
              : t("Эта сфера читается в полном разборе пары.", "This sphere is read in the full couple reading."),
          links: o.paid ? [{ label: t("Открыть разбор пары →", "Open the couple reading →"), to: { kind: "page", path: "/compatibility" } } as Link]
            : [couple, { label: t("Входит в подписку →", "Included in the subscription →"), to: { kind: "page", path: "/pay/month" } } as Link],
        },
        how: t("Как считается: матрица пары по Лисовской — каждая точка складывается из одноимённых точек двух личных матриц; тексты сфер — редакционные.",
          "How it is calculated: the couple’s matrix follows Lisovskaya — each point adds up the points of the same name in two personal matrices; the sphere texts are editorial."),
      };
    },

    offer(o: { first?: string | null; name: string; paid: boolean; saved: boolean; sameToday: number | null; same30: number }) {
      return {
        kick: t(`Совместимость · ${o.first ?? "я"} и ${o.name}`, `Compatibility · ${o.first ?? "me"} and ${o.name}`),
        title: t("Полный разбор пары", "The full couple reading"),
        fact: o.sameToday === null ? null : t(`✧ Сегодня у вас одна энергия — ${nt(o.sameToday)}.${o.same30 >= 20 ? ` В ближайшие 30 дней она совпадёт ${o.same30} раз.` : ""}`,
          `✧ Today you share one energy — ${nt(o.sameToday)}.${o.same30 >= 20 ? ` In the next 30 days it will match ${o.same30} times.` : ""}`),
        read: o.paid ? { label: t("Читать разбор пары →", "Read the couple reading →"), to: { kind: "page", path: "/compatibility" } } as Link : null,
        free: { label: t("Бесплатно", "Free"),
          text: t("Карта пары, главные числа и две сферы целиком — «Ради чего встретились» и «Атмосфера внутри пары».", "The couple’s chart, the main numbers and two spheres in full — “Why you met” and “The atmosphere inside the couple”."),
          link: { label: o.saved ? t("Открыть пару →", "Open the couple →") : t("Посчитать пару →", "Calculate the couple →"), to: { kind: "page", path: "/compatibility" } } as Link },
        full: { label: t("Полный разбор пары · входит в подписку", "The full couple reading · in the subscription"),
          text: t("Все сферы, кармический хвост пары, толкование чакр пары, совместимость в работе и PDF.", "All spheres, the couple’s karmic tail, the couple’s chakras, compatibility at work and a PDF."),
          link: { label: t("Что входит в подписку ↓", "What the subscription includes ↓"), to: { kind: "jump", to: "sub" } } as Link },
      };
    },

    subscription(o: { total: number; price: string | null; perDay: string | null; renews: boolean | null }) {
      return {
        kick: t("Подписка", "Subscription"),
        big: t(`Вы смотрите ${ph.countPeople(o.total)}. Все их разборы — в одной подписке`, `You are looking at ${ph.countPeople(o.total)}. All their readings — in one subscription`),
        text: t("Полные разборы любых дат и любых пар на 3 месяца: ваш, каждого близкого здесь и каждой вашей пары. Точка дня ведёт в открытый раздел вашего разбора.",
          "Full readings of any dates and any couples for 3 months: yours, everyone close to you here and each of your couples. The point of the day leads to an open section of your reading."),
        facts: [o.price && t(`${o.price} за 3 месяца`, `${o.price} for 3 months`), o.perDay && t(`около ${o.perDay} в день`, `about ${o.perDay} a day`),
          o.renews === false ? t("без автопродления", "no automatic renewal") : null].filter((x): x is string => !!x),
        link: { label: t("Подписка на 3 месяца →", "The 3-month subscription →"), to: { kind: "page", path: "/pay/month" } } as Link,
      };
    },

    week: {
      head: ph.weekHead,
      today: t("сег.", "today"),
      back: ui.back, next: ui.next,
      range: ph.range,
      hint: t("Нажмите на число — покажем, где оно стоит в матрице.", "Tap a number to see where it stands in the matrix."),
      legendLit: t("число стоит в матрице этого человека", "the number stands in this person’s matrix"),
      legendShared: t("✧ у двоих одна энергия", "✧ two people share one energy"),
      steady: (pairs: string[]) => (pairs.length ? t(`✧ ${pairs.join(", ")} — одна энергия все 7 дней`, `✧ ${pairs.join(", ")} — one energy all 7 days`) : null),
      pairName: (a: string, b: string) => t(`${a} и ${b}`, `${a} and ${b}`),
      detail(o: { me: boolean; name: string; date: Date; n: number; lit: string[] }) {
        const where = o.lit.map((k) => ph.quote(label(k))).join(", ");
        return {
          who: `${o.me ? t("Вы", "You") : o.name} · ${t("личный день", "personal day")}`,
          head: `${cap(ph.weekday(o.date.getDay()))}, ${dayMonth(o.date, lang)} · ${nt(o.n)}`,
          where: o.lit.length ? `${o.me ? t("В вашей матрице", "In your matrix") : t("В матрице", "In the matrix")} — ${where}`
            : o.me ? t("В вашей матрице этого числа нет", "This number is not in your matrix") : t("В этой матрице этого числа нет", "This number is not in this matrix"),
          short: data?.arcana[o.n] ? cap(data.arcana[o.n].short) : cap(catalog.arcanumShort(o.n)),
        };
      },
    },

    birthdays: {
      kick: t("Дни рождения", "Birthdays"),
      title: t("Ближайшие дни рождения", "Upcoming birthdays"),
      item(o: { date: Date; days: number; age: number }) {
        return {
          meta: t(`${dayMonth(o.date, lang)} · ${o.days === 0 ? "исполняется" : "исполнится"} ${o.age}`, `${dayMonth(o.date, lang)} · turns ${o.age}`),
          word: o.days === 0 ? t("сегодня", "today") : o.days === 1 ? t("завтра", "tomorrow") : null,
          days: o.days > 1 ? { n: o.days, unit: ph.days(o.days) } : null,
        };
      },
      gift(o: { date: Date; days: number; ready: number; price: string | null }) {
        // the order page promises working days: the last day to order is counted the same way
        const last = lastOrderDay({ day: o.date.getDate(), month: o.date.getMonth() + 1, year: o.date.getFullYear() }, o.ready);
        const by = new Date(last.year, last.month - 1, last.day);
        const today = new Date(o.date.getFullYear(), o.date.getMonth(), o.date.getDate() - o.days);
        const ready = t(`Готов за ${o.ready} ${o.ready % 10 === 1 && o.ready % 100 !== 11 ? "рабочий" : "рабочих"} ${ph.days(o.ready)}`,
          `Ready in ${o.ready} working ${ph.days(o.ready)}`);
        return {
          title: t(`✦ Подарок к ${dayMonth(o.date, lang)}`, `✦ A gift for ${dayMonth(o.date, lang)}`),
          text: t(" — разбор, написанный для одного человека. ", " — a reading written for one person. ")
            + (today <= by ? t(`${ready} — успеваем, если заказать до ${dayMonth(by, lang)} включительно.`, `${ready} — in time if ordered by ${dayMonth(by, lang)}.`)
              : t(`${ready} — подарок можно вручить чуть позже.`, `${ready} — the gift can be handed over a little later.`))
            + (o.price ? t(` От ${o.price}.`, ` From ${o.price}.`) : ""),
          link: { label: t("Пример разбора →", "A sample reading →"), to: { kind: "page", path: "/individual" } } as Link,
        };
      },
    },
  };
}

export type PairCards = ReturnType<typeof pairCards>;
