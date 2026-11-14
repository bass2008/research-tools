import { monthInDate, monthName } from "../i18n/format";
import type { Lang } from "../i18n/lang";
import { BIRTHDAY_SOON } from "./close";
import { ruPlural, type Coincidence } from "./model";
import { cap } from "./text";

const CAL = {
  ru: {
    monthShort: ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
    weekday: ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"],
    weekdayShort: ["вс", "пн", "вт", "ср", "чт", "пт", "сб"],
  },
  en: {
    monthShort: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    weekdayShort: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  },
};

const COUNT_RU: Record<number, string> = { 2: "двоих", 3: "троих", 4: "четверых", 5: "пятерых", 6: "шестерых" };
const COUNT_EN: Record<number, string> = { 2: "two people", 3: "three people", 4: "four people", 5: "five people", 6: "six people" };

const WITH: Record<Coincidence, { ru: string; en: string; enOther?: string }> = {
  centre: { ru: "центром матрицы", en: "the centre of your matrix", enOther: "the centre of the matrix" },
  month: { ru: "арканом месяца", en: "the arcanum of the month" },
  year: { ru: "арканом года", en: "the arcanum of the year" },
  theme: { ru: "темой дня для всех", en: "the theme of the day for everyone" },
};

export type When = { kind: "today" } | { kind: "tomorrow" } | { kind: "date"; label: string };

export function todayPhrases(lang: Lang) {
  const ru = lang === "ru";
  const q = (s: string) => (ru ? `«${s}»` : `“${s}”`);
  const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")}${ru ? " и " : " and "}${items[items.length - 1]}` : items[0] ?? "");
  const moreIn = (more: number) => (more > 0 ? (ru ? ` и ещё в ${more} ${ruPlural(more, "точке", "точках", "точках")}` : ` and in ${more} more ${more === 1 ? "point" : "points"}`) : "");
  return {
    quote: q,
    list,
    moreIn,
    where: (label: string, more: number) => `${ru ? "В вашей матрице — " : "In your matrix — "}${q(label)}${moreIn(more)}`,
    none: (n: number, today: boolean) => (ru
      ? `${today ? "Сегодняшней энергии" : `Энергии ${n}`} в вашей матрице нет — светятся месяц и год`
      : `${today ? "Today’s energy" : `Energy ${n}`} is not in your matrix — the month and the year light up`),
    coincidence: (keys: Coincidence[], when: When, mine: boolean) => {
      if (!keys.length) return "";
      const names = keys.map((k) => (ru ? WITH[k].ru : !mine && WITH[k].enOther ? WITH[k].enOther : WITH[k].en));
      if (ru) {
        const who = mine ? "ваш день" : "день";
        const lead = when.kind === "today" ? `Сегодня ${who} совпал` : when.kind === "tomorrow" ? `Завтра ${who} совпадёт` : `${when.label} ${who} совпадёт`;
        return `${lead} с ${list(names)}`;
      }
      const who = mine ? "your day" : "the day";
      const lead = when.kind === "today" ? `Today ${who} matches` : when.kind === "tomorrow" ? `Tomorrow ${who} will match` : `${when.label}: ${who} will match`;
      return `${lead} ${list(names)}`;
    },
    tomorrowLight: (label: string | null, more: number) => (label
      ? (ru ? `свет перейдёт в ${q(label)}${more > 0 ? ` и ещё ${more}` : ""}` : `the light moves to ${q(label)}${more > 0 ? ` and ${more} more` : ""}`)
      : (ru ? "этой энергии в вашей матрице нет" : "this energy is not in your matrix")),
    tomorrowWhere: (label: string, more: number, mine: boolean) => `${ru ? (mine ? "в вашей матрице — " : "в матрице — ") : (mine ? "in your matrix — " : "in the matrix — ")}${q(label)}${more > 0 ? (ru ? ` и ещё ${more}` : ` and ${more} more`) : ""}`,
    sameAsYou: (names: string[]) => (ru ? `Сегодня одна энергия с вами: ${names.join(", ")}.` : `The same energy as yours today: ${names.join(", ")}.`),
    sameEnergy: (groups: { names: string[]; label: string }[]) => {
      const who = (names: string[]) => list(names);
      if (groups.length === 1) return `${cap(who(groups[0].names))}${ru ? ": сегодня одна энергия — " : ": the same energy today — "}${groups[0].label}`;
      return `${ru ? "Сегодня одна энергия: " : "The same energy today: "}${groups.map((g) => `${who(g.names)} — ${g.label}`).join("; ")}`;
    },
    you: ru ? "вы" : "you",
    countPeople: (n: number) => (ru ? COUNT_RU[n] ?? `${n} человек` : COUNT_EN[n] ?? `${n} people`),
    personSub: (o: { evening: boolean; tomorrow: number; birthdayIn: number | null; title: string }) => {
      if (o.evening) return { text: ru ? `завтра ${o.tomorrow}` : `tomorrow ${o.tomorrow}`, birthday: false };
      if (o.birthdayIn === 0) return { text: ru ? "день рождения" : "birthday", birthday: true };
      if (o.birthdayIn !== null && o.birthdayIn <= BIRTHDAY_SOON) return { text: ru ? `ДР · ${o.birthdayIn} ${ruPlural(o.birthdayIn, "день", "дня", "дней")}` : `Birthday · ${o.birthdayIn} ${o.birthdayIn === 1 ? "day" : "days"}`, birthday: true };
      return { text: o.title, birthday: false };
    },
    month: (i: number) => monthName(i + 1, lang),
    monthOf: (i: number) => monthInDate(i + 1, lang),
    monthShort: (i: number) => CAL[lang].monthShort[i],
    weekday: (i: number) => CAL[lang].weekday[i],
    weekdayShort: (i: number) => CAL[lang].weekdayShort[i],
    dayMonth: (date: Date) => `${date.getDate()} ${monthInDate(date.getMonth() + 1, lang)}`,
    dateLong: (date: Date) => `${CAL[lang].weekday[date.getDay()]}, ${date.getDate()} ${monthInDate(date.getMonth() + 1, lang)}`,
    range: (a: Date, b: Date) => (a.getMonth() === b.getMonth()
      ? `${a.getDate()}–${b.getDate()} ${monthInDate(b.getMonth() + 1, lang)}`
      : `${a.getDate()} ${monthInDate(a.getMonth() + 1, lang)} – ${b.getDate()} ${monthInDate(b.getMonth() + 1, lang)}`),
    weekHead: (offset: number) => (offset === 0 ? (ru ? "Ближайшие 7 дней" : "The next 7 days")
      : offset < 0 ? (ru ? "Прошедшие 7 дней" : "The past 7 days") : (ru ? "Следующие 7 дней" : "The following 7 days")),
    days: (n: number) => (ru ? ruPlural(n, "день", "дня", "дней") : n === 1 ? "day" : "days"),
    onToday: (hidden: boolean) => (hidden
      ? { state: ru ? "Скрыта в «Сегодня»" : "Hidden on “Today”", act: ru ? "Показывать" : "Show" }
      : { state: ru ? "Показывается в «Сегодня»" : "Shown on “Today”", act: ru ? "Скрыть" : "Hide" }),
  };
}
export type TodayPhrases = ReturnType<typeof todayPhrases>;
