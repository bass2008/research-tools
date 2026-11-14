import type { Lang } from "@/lib/i18n/lang";

// A point of the chart -> its chapter of the reading, its key in the position corpus and the
// other chapters it shows up in (spec/sections.json selectors). Shared by the site's «Сегодня»,
// /api/today and the app.
export const POINT_CHAPTERS: Record<string, [string, string, string[]]> = {
  A: ["character", "day", ["parent_child_line"]], B: ["character", "month", ["profession", "soul_tasks"]],
  C: ["character", "year", ["material_karma", "body_resource"]], D: ["realisation", "mission", ["past_lives", "loops"]],
  E: ["comfort", "center", ["loops", "rest"]], F: ["parents_children", "father_line", ["family_gifts"]],
  G: ["parents_children", "mother_line", ["family_gifts"]], H: ["parents_children", "descendants", []],
  I: ["ancestry", "inheritance", ["karma40"]], J: ["parent_child_line", "comfort_west", ["karma40"]],
  K: ["comfort", "comfort_north", ["profession", "relations"]], L: ["money", "comfort_east", ["resources", "material_karma"]],
  M: ["comfort", "comfort_south", ["relations", "past_lives"]], N: ["past_lives", "past_lives", []],
  O: ["parent_child_line", "parent_child_line", []], P: ["profession", "profession", []],
  Q: ["material_karma", "material_karma", []], S: ["chakras", "chakras", []], T: ["chakras", "chakras", []],
  R: ["money", "money", ["relations"]], R1: ["relations", "love_middle", []], R2: ["money", "money", ["resources"]],
};

export const FREE_CHAPTERS = new Set(["character", "comfort"]);

// a point's section and the second one named with it while closed: only a paid one is worth naming
export function pointSections(k: string) {
  const [section, position, others] = POINT_CHAPTERS[k];
  return { section, position, second: others.length && !FREE_CHAPTERS.has(others[0]) ? others[0] : null };
}

type Phrase = Record<Lang, string>;

// one-line meanings: leads of web/content/<lang>/positions.json
export const POINT_HINTS: Record<string, Phrase> = {
  A: { ru: "Первое впечатление, заметные качества и привычная манера входить в контакт.", en: "First impression, visible qualities and the usual way of making contact." },
  B: { ru: "Внутренний вопрос, который месяц рождения ставит перед человеком.", en: "The inner question that the month of birth puts to a person." },
  C: { ru: "Где замысел встречается с реальностью и должен стать делом.", en: "Where an idea meets reality and has to become a deed." },
  D: { ru: "Корневая задача карты: тема, от которой не получается отмахнуться.", en: "The root task of the chart: a theme you cannot brush aside." },
  E: { ru: "Главное состояние человека и его зона комфорта.", en: "A person’s main state and comfort zone." },
  F: { ru: "Отцовская ветвь изнутри: принципы, сила и способ держать слово.", en: "The father’s branch from the inside: principles, strength and the way of keeping one’s word." },
  G: { ru: "Материнская ветвь изнутри: близость, ценности и негласные правила дома.", en: "The mother’s branch from the inside: closeness, values and the unspoken rules of the home." },
  H: { ru: "Как принципы мужской ветви становятся поступками, трудом и опорой.", en: "How the principles of the male branch turn into actions, work and support." },
  I: { ru: "Как ценности женской ветви проявляются в быту, заботе и выборе опоры.", en: "How the values of the female branch show in everyday life, care and the choice of support." },
  J: { ru: "Как внешняя манера A соединяется с внутренним состоянием E.", en: "How the outer manner A connects with the inner state E." },
  K: { ru: "Во что превращается врождённый дар, когда находит свою форму.", en: "What an inborn gift becomes when it finds its form." },
  L: { ru: "Первый денежный импульс: из какого действия начинается ваш канал.", en: "The first money impulse: the action your channel starts from." },
  M: { ru: "Первая внутренняя реакция, из которой начинаются близость и старый сценарий.", en: "The first inner reaction that closeness and an old script start from." },
  N: { ru: "Кармический хвост: то, что пришло с вами.", en: "The karmic tail: what came here together with you." },
  O: { ru: "Какую атмосферу детства вы унесли с собой и как она звучит в отношении к детям.", en: "What atmosphere of childhood you carried with you and how it sounds in your attitude to children." },
  P: { ru: "Через какое дело ваша энергия превращается в результат.", en: "Which kind of work turns your energy into a result." },
  Q: { ru: "Как вы обращаетесь с материальным и где деньги застревают на входе.", en: "How you handle the material and where money gets stuck at the entry." },
  R: { ru: "Точка, где встречаются линии денег и отношений.", en: "The point where the money and relationship lines meet." },
  R1: { ru: "Середина линии отношений: что всплывает в паре, когда первое притяжение уже прошло.", en: "The middle of the relationship line: what comes up in a couple once the first attraction has passed." },
  R2: { ru: "Где деньги приходят легко, а где перекрыт канал.", en: "Where money comes easily and where the channel is blocked." },
  S: { ru: "Анахата — любовь и отношения.", en: "Anahata — love and relationships." },
  T: { ru: "Анахата — любовь и отношения.", en: "Anahata — love and relationships." },
};

export const CHAPTER_TITLES: Record<string, Phrase> = {
  character: { ru: "Характер", en: "Character" }, comfort: { ru: "Центр и внутренние точки", en: "The centre and the inner points" },
  profession: { ru: "Профессия", en: "Profession" }, realisation: { ru: "Путь самореализации", en: "The path of self-realisation" },
  resources: { ru: "Блага и ресурс", en: "Wealth and resource" }, material_karma: { ru: "Материальная карма", en: "Material karma" },
  money: { ru: "Деньги", en: "Money" }, relations: { ru: "Отношения", en: "Relationships" },
  parent_child_line: { ru: "Детско-родительская линия", en: "Parent-child line" }, parents_children: { ru: "Родители и дети", en: "Parents and children" },
  family_gifts: { ru: "Дары рода", en: "Gifts of the family line" }, ancestry: { ru: "Родовые задачи", en: "Family tasks" },
  karma40: { ru: "Задача до 40 лет", en: "Task before 40" }, past_lives: { ru: "Кармический хвост", en: "Karmic tail" },
  soul_tasks: { ru: "Уроки души", en: "Lessons of the soul" }, loops: { ru: "Программы", en: "Programs" },
  body_resource: { ru: "Ресурс тела", en: "Body resource" }, chakras: { ru: "Чакры", en: "Chakras" }, rest: { ru: "Отдых", en: "Rest" },
};

export function pointsFor(locale: Lang) {
  const pick = (table: Record<string, Phrase>) => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v[locale]]));
  return { chapters: POINT_CHAPTERS, free: FREE_CHAPTERS, hints: pick(POINT_HINTS), titles: pick(CHAPTER_TITLES) };
}

// The point card shows two sentences and needs to know whether more follows: three are enough.
const SENTENCE = /[^.!?…]+[.!?…]+[»"”]?\s*/g;
export function firstSentences(text: string, count: number): string {
  const parts = text.match(SENTENCE);
  return parts && parts.length > count ? parts.slice(0, count).join("").trimEnd() : text;
}

// The opening of a position text for the point card, and whether more of it follows.
export function opening(text: string, count = 2): { text: string; cut: boolean } {
  const parts = text.match(SENTENCE);
  if (!parts || parts.length <= count) return { text: text.trim(), cut: false };
  return { text: parts.slice(0, count).join("").trim(), cut: true };
}
