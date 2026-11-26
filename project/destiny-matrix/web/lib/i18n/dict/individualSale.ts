import type { PriceWords } from "@/lib/individualPricing";
import type { Phrase, PhraseFn } from "./index";

const readingsRu = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "разбор" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "разбора" : "разборов"}`;
const readingsEn = (n: number) => `${n} ${n === 1 ? "reading" : "readings"}`;

// Deepening is planned but not sold yet: its row in the comparison and its FAQ sentence stay here, hidden.
// Set to true when deepening launches.
const DEEPENING = false;
const deepening = <T,>(...items: T[]): T[] => (DEEPENING ? items : []);
const deepeningText = (text: string) => (DEEPENING ? text : "");

/** Selling individual readings: the order form, the landing and the line under the offers of /pay. */
export const individualSale = {
  autoDivider: { ru: "✦ Автоматические разборы · открываются мгновенно ✦", en: "✦ Automatic readings · open instantly ✦" } satisfies Phrase,
  lead: {
    ru: "Автоматические разборы открываются мгновенно после оплаты. Индивидуальный пишется для вас — он ниже, в Золотом разделе.",
    en: "Automatic readings open instantly after payment. An individual reading is written for you — it is below, in the Golden section.",
  } satisfies Phrase,
  leadSubscribed: {
    ru: "У вас подписка: автоматические разборы открыты. Здесь — то, что в неё не входит.",
    en: "You have a subscription: automatic readings are open. Here is what it does not include.",
  } satisfies Phrase,
  subscribedLine: {
    ru: (until: string) => `Подписка активна${until ? ` до ${until}` : ""}. Все автоматические разборы уже открыты — покупать их не нужно. Индивидуальный разбор в подписку не входит: его пишут отдельно для каждого.`,
    en: (until: string) => `Your subscription is active${until ? ` until ${until}` : ""}. All automatic readings are already open — there is nothing to buy. An individual reading is not part of the subscription: it is written separately for each person.`,
  } satisfies PhraseFn<[string]>,
  payStrip: { ru: "Нужен разбор, написанный для вас?", en: "Need a reading written for you?" } satisfies Phrase,
  payStripLink: { ru: "Индивидуальный разбор", en: "Individual reading" } satisfies Phrase,
  payStripDiscount: {
    ru: (sum: string) => `Разбор, купленный сейчас, даст скидку ${sum} на индивидуальный по тем же датам`,
    en: (sum: string) => `A reading bought now takes ${sum} off an individual reading of the same dates`,
  } satisfies PhraseFn<[string]>,
  discountNote: {
    ru: (sum: string, bought = 1) => bought > 1 ? `Скидка ${sum}: автоматические разборы этих дат у вас уже куплены`
      : `Скидка ${sum}: автоматический разбор этих дат у вас уже куплен`,
    en: (sum: string, bought = 1) => `${sum} off: you already bought the automatic ${bought > 1 ? "readings" : "reading"} of these dates`,
  } satisfies PhraseFn<[string, number?]>,
  ownedKicker: { ru: "Индивидуальный разбор", en: "Individual reading" } satisfies Phrase,
  ownedTitle: {
    personal: { ru: "Вы прочитали разделы по отдельности", en: "You have read the sections one by one" } satisfies Phrase,
    pair: { ru: "Вы прочитали сферы пары по отдельности", en: "You have read the couple's areas one by one" } satisfies Phrase,
  },
  ownedText: {
    personal: {
      ru: "Индивидуальный разбор соберёт их в одну историю: как точки вашей матрицы связаны между собой и что с этим делать. Около 15 тысяч слов по вашей дате.",
      en: "An individual reading puts them together into one story: how the points of your matrix are linked and what to do about it. About 15,000 words for your date.",
    } satisfies Phrase,
    pair: {
      ru: "Индивидуальный разбор соберёт их в одну историю: как связаны ваши матрицы, где пара сильна и где ломается, и что с этим делать.",
      en: "An individual reading puts them together into one story: how your matrices are linked, where the couple is strong and where it breaks, and what to do about it.",
    } satisfies Phrase,
  },
  ownedDiscount: {
    ru: (sum: string) => `Этот разбор у вас уже куплен — скидка ${sum}`,
    en: (sum: string) => `You already bought this reading — ${sum} off`,
  } satisfies PhraseFn<[string]>,
  goldDivider: { ru: "✦ Золотой раздел · пишутся индивидуально для вас ✦", en: "✦ Golden section · written individually for you ✦" } satisfies Phrase,
  goldCapLeft: { ru: "Индивидуальный разбор", en: "Individual reading" } satisfies Phrase,
  goldCapRight: { ru: "пишется для вас · в подписку не входит", en: "written for you · not part of the subscription" } satisfies Phrase,
  heading: { ru: "Выберите разбор", en: "Choose a reading" } satisfies Phrase,
  sub: {
    ru: "Каждый пишется по вашим датам, около 15 тысяч слов. Вечер, а то и неделя чтения.",
    en: "Each one is written for your dates, about 15,000 words. An evening, or even a week, of reading.",
  } satisfies Phrase,
  perkThreeStrong: {
    ru: (bought: number) => `У вас уже ${readingsRu(bought)}.`,
    en: (bought: number) => `You already have ${readingsEn(bought)}.`,
  } satisfies PhraseFn<[number]>,
  perkThree: {
    ru: (P: PriceWords) => `Теперь любой разбор для вас — ${P.after}: личный, пара или год.`,
    en: (P: PriceWords) => `Any reading now costs you ${P.after}: personal, couple or year.`,
  } satisfies PhraseFn<[PriceWords]>,
  setOne: { ru: "Один разбор", en: "One reading" } satisfies Phrase,
  setOneSub: { ru: "+ автоматический разбор этих дат в подарок", en: "+ the automatic reading of these dates as a gift" } satisfies Phrase,
  setSelfYear: { ru: (y: number) => `Я и мой ${y}`, en: (y: number) => `Me and my ${y}` } satisfies PhraseFn<[number]>,
  setCouple: { ru: "Двое и пара", en: "Two and the couple" } satisfies Phrase,
  separately: { ru: (sum: string) => `по отдельности ${sum}`, en: (sum: string) => `separately ${sum}` } satisfies PhraseFn<[string]>,
  coupleExtra: { ru: (P: PriceWords) => `совместимость — за ${P.thirdStep} к двум личным`, en: (P: PriceWords) => `compatibility for ${P.thirdStep} on top of two personal readings` } satisfies PhraseFn<[PriceWords]>,
  afterThreeSub: { ru: (P: PriceWords) => `по ${P.after} за разбор — ваша цена после трёх`, en: (P: PriceWords) => `${P.after} per reading — your price after three` } satisfies PhraseFn<[PriceWords]>,
  yearLabel: { ru: "Год разбора", en: "Year of the reading" } satisfies Phrase,
  choose: { ru: "Выбрать", en: "Choose" } satisfies Phrase,
  kindPersonal: { ru: "Личный", en: "Personal" } satisfies Phrase,
  kindPair: { ru: "Пара", en: "Couple" } satisfies Phrase,
  kindYear: { ru: (y: number) => `Год ${y}`, en: (y: number) => `Year ${y}` } satisfies PhraseFn<[number]>,
  kindAnyYear: { ru: "На год", en: "Year" } satisfies Phrase,
  childTag: { ru: "Детская матрица", en: "Child’s matrix" } satisfies Phrase,
  childTagNote: {
    ru: "Отчёт для вас как для родителя, главы под возраст ребёнка. Укажите дату ребёнка.",
    en: "A report for you as a parent, chapters suited to the child’s age. Enter the child’s date.",
  } satisfies Phrase,
  childHint: {
    ru: "Похоже, это дата ребёнка. Если отчёт для вас как для родителя, выберите «Детская матрица».",
    en: "This looks like a child’s date. If the report is for you as a parent, choose “Child’s matrix”.",
  } satisfies Phrase,
  errChildAdult: {
    ru: "Детская матрица — для дат моложе 18 лет: проверьте дату или выберите обычный личный разбор.",
    en: "A child’s matrix is for dates under 18: check the date or choose a regular personal reading.",
  } satisfies Phrase,
  builderText: {
    ru: (P: PriceWords) => `Для себя, близких, пары и на любой год — в одном заказе. Чем больше разборов, тем дешевле каждый: третий стоит ${P.thirdStep}, с четвёртого — по ${P.next}. Купили три — дальше любой разбор для вас стоит ${P.after}, и в следующих заказах.`,
    en: (P: PriceWords) => `For yourself, your family, a couple and any year — in one order. The more readings, the cheaper each one: the third costs ${P.thirdStep}, from the fourth on ${P.next} each. Once you have bought three, any further reading costs you ${P.after}, in later orders too.`,
  } satisfies PhraseFn<[PriceWords]>,
  stepOne: { ru: "один", en: "one" } satisfies Phrase,
  stepTwo: { ru: "два", en: "two" } satisfies Phrase,
  stepThree: { ru: "три", en: "three" } satisfies Phrase,
  stepNext: { ru: "каждый следующий", en: "each next" } satisfies Phrase,
  stepYours: { ru: "ваша цена на любой", en: "your price for any" } satisfies Phrase,
  less: { ru: "Меньше", en: "Fewer" } satisfies Phrase,
  more: { ru: "Больше", en: "More" } satisfies Phrase,
  readings: { ru: readingsRu, en: readingsEn } satisfies PhraseFn<[number]>,
  checkout: { ru: "Оформить набор", en: "Order the set" } satisfies Phrase,
  terms: {
    ru: "**Обычно готов за 1 рабочий день**, самое долгое — 3 рабочих. Автоматический разбор тех же дат откроется мгновенно. Подписка его не включает: индивидуальный пишут отдельно для каждого.",
    en: "**Usually ready in 1 working day**, at the longest in 3 working days. The automatic reading of the same dates opens instantly. The subscription does not include it: an individual reading is written separately for each person.",
  } satisfies Phrase,
  yourYear: { ru: (y: number) => `Ваш ${y}`, en: (y: number) => `Your ${y}` } satisfies PhraseFn<[number]>,
  pairOfferKicker: { ru: "✦ Индивидуальный разбор пары", en: "✦ Individual couple reading" } satisfies Phrase,
  reportOfferMore: { ru: "Подробнее →", en: "Learn more →" } satisfies Phrase,
  reportOfferOrder: { ru: (price: string) => `Заказать · ${price}`, en: (price: string) => `Order · ${price}` } satisfies PhraseFn<[string]>,
  yearBannerKicker: { ru: "✦ Индивидуальный разбор года", en: "✦ Individual year reading" } satisfies Phrase,
  yearBannerYear: { ru: "Год разбора", en: "Reading year" } satisfies Phrase,
  yearBannerShow: { ru: (y: number) => `Показать мой ${y}`, en: (y: number) => `Show my ${y}` } satisfies PhraseFn<[number]>,
  yearBannerOrder: { ru: (y: number, price: string) => `Заказать разбор ${y} · ${price}`, en: (y: number, price: string) => `Order the ${y} reading · ${price}` } satisfies PhraseFn<[number, string]>,
  yearOfDate: { ru: (y: number, date: string) => `${y} для даты ${date}`, en: (y: number, date: string) => `${y} for ${date}` } satisfies PhraseFn<[number, string]>,
  yearFor: {
    ru: (label: string, centre: string, p: [string, string, string]) => `**${label}:** центр года — ${centre}. Январь–апрель — ${p[0]}, май–август — ${p[1]}, сентябрь–декабрь — ${p[2]}.`,
    en: (label: string, centre: string, p: [string, string, string]) => `**${label}:** the centre of the year is ${centre}. January–April — ${p[0]}, May–August — ${p[1]}, September–December — ${p[2]}.`,
  } satisfies PhraseFn<[string, string, [string, string, string]]>,
  slotTitle: {
    ru: { personal: "Личный разбор", year: "Разбор года", pair: "Совместимость пары" },
    en: { personal: "Personal reading", year: "Year reading", pair: "Couple compatibility" },
  } satisfies Record<"ru" | "en", Record<"personal" | "year" | "pair", string>>,
  whoFor: { ru: "Для кого", en: "For whom" } satisfies Phrase,
  otherPerson: { ru: "Другой человек", en: "Someone else" } satisfies Phrase,
  /** where a person already in the order comes from; `n` is " 2" when there are several such readings */
  personSource: {
    ru: { p: (n: string) => `личный${n}`, y: (n: string) => `год${n}`, a: (n: string) => `пара${n}, первый`, b: (n: string) => `пара${n}, второй` },
    en: { p: (n: string) => `personal${n}`, y: (n: string) => `year${n}`, a: (n: string) => `couple${n}, first`, b: (n: string) => `couple${n}, second` },
  } satisfies Record<"ru" | "en", Record<"p" | "y" | "a" | "b", (n: string) => string>>,
  firstPerson: { ru: "Первый человек", en: "First person" } satisfies Phrase,
  secondPerson: { ru: "Второй человек", en: "Second person" } satisfies Phrase,
  relationLabel: { ru: "Кто вы друг другу", en: "Who you are to each other" } satisfies Phrase,
  relations: {
    ru: ["Пара", "Супруги", "Деловые партнёры", "Родитель и ребёнок", "Друзья"],
    en: ["Couple", "Spouses", "Business partners", "Parent and child", "Friends"],
  } satisfies Record<"ru" | "en", string[]>,
  questionLabel: { ru: "Ваш вопрос — необязательно", en: "Your question — optional" } satisfies Phrase,
  questionHint: {
    ru: "На него ответят главы и раздел «Вопросы и ответы». Без вопроса разбор будет таким же полным.",
    en: "The chapters and the “Questions and answers” section will answer it. Without a question the reading is just as complete.",
  } satisfies Phrase,
  emailLabel: { ru: "Ваша почта", en: "Your email" } satisfies Phrase,
  emailHint: {
    ru: "На неё придёт разбор и ссылка на кабинет. Аккаунт создадим до оплаты, разбор будет в кабинете.",
    en: "The reading and a link to your account will come here. We create the account before payment; the reading will be in it.",
  } satisfies Phrase,
  passwordLabel: { ru: "Пароль для кабинета", en: "Password for your account" } satisfies Phrase,
  payFor: { ru: (sum: string) => `Оплатить ${sum}`, en: (sum: string) => `Pay ${sum}` } satisfies PhraseFn<[string]>,
  repriced: {
    ru: { lower: "Для вас цена ниже. Проверьте сумму и нажмите «Оплатить» ещё раз.", higher: "Цена изменилась. Проверьте сумму и нажмите «Оплатить» ещё раз." },
    en: { lower: "Your price is lower. Check the amount and press Pay again.", higher: "The price has changed. Check the amount and press Pay again." },
  },
  sending: { ru: "Оформляем…", en: "Placing the order…" } satisfies Phrase,
  doneTitle: { ru: "Заказ принят", en: "Order placed" } satisfies Phrase,
  doneText: {
    ru: (typical: string, latest: string) => `Разбор появится в кабинете, во вкладке «Индивидуальные»: обычно к ${typical}, не позже ${latest}. Письмо придёт, как только он будет готов. Автоматический разбор тех же дат уже открыт.`,
    en: (typical: string, latest: string) => `The reading will appear in your account, under “Individual”: usually by ${typical}, no later than ${latest}. We will email you as soon as it is ready. The automatic reading of the same dates is already open.`,
  } satisfies PhraseFn<[string, string]>,
  toGolden: { ru: "Открыть кабинет", en: "Open my account" } satisfies Phrase,
  errDate: { ru: "Проверьте даты рождения.", en: "Check the birth dates." } satisfies Phrase,
  errSamePerson: { ru: "В совместимости должны быть два разных человека.", en: "A compatibility reading needs two different people." } satisfies Phrase,
  errDuplicate: {
    ru: "В заказе два одинаковых разбора: выберите другого человека или другой год.",
    en: "The order has the same reading twice: choose another person or another year.",
  } satisfies Phrase,
  forDates: { ru: "Разбор будет написан по датам", en: "The reading will be written for" } satisfies Phrase,
  errEmpty: { ru: "Добавьте хотя бы один разбор.", en: "Add at least one reading." } satisfies Phrase,
  landingTitle: { ru: "Индивидуальный разбор матрицы судьбы по дате рождения", en: "Individual destiny matrix reading by date of birth" } satisfies Phrase,
  landingDescription: {
    ru: (from: string) => `Персональный разбор матрицы судьбы: около 15 тысяч слов о вашей матрице целиком — связи точек, главный узел и план. Пишется по вашей дате и вопросу, каждый разбор проверяет человек. От ${from}, обычно за 1 рабочий день.`,
    en: (from: string) => `A personal destiny matrix reading: about 15,000 words on your whole matrix — links between points, the main knot and a plan. Written for your date and question; a person checks every reading. From ${from}, usually in 1 working day.`,
  } satisfies PhraseFn<[string]>,
  landingH1: { ru: "Индивидуальный разбор матрицы судьбы", en: "Individual destiny matrix reading" } satisfies Phrase,
  exampleBrand: { ru: "✦ Пример разбора", en: "✦ Sample reading" } satisfies Phrase,
  exampleTabs: { ru: "Примеры: личный, пара, год", en: "Examples: personal, couple, year" } satisfies Phrase,
  exampleTitle: {
    ru: (label: string) => `Пример индивидуального разбора матрицы судьбы — ${label.toLowerCase()}`,
    en: (label: string) => `Example of an individual destiny matrix reading — ${label.toLowerCase()}`,
  } satisfies PhraseFn<[string]>,
  // each example aims at its own search phrase; the year keeps the generic title it is already found by
  exampleSeo: {
    personal: {
      title: { ru: "Пример матрицы судьбы с индивидуальным разбором", en: "Destiny matrix example with an individual reading" },
      about: { ru: "матрицы судьбы с индивидуальным разбором", en: "a destiny matrix with an individual reading" },
    },
    pair: {
      title: { ru: "Пример разбора совместимости пары по матрице судьбы", en: "Example of a couple compatibility reading by the destiny matrix" },
      about: { ru: "разбора совместимости пары по матрице судьбы", en: "a couple compatibility reading by the destiny matrix" },
    },
    year: {
      title: null,
      about: { ru: "индивидуального разбора матрицы судьбы на год", en: "an individual destiny matrix reading for the year" },
    },
    child: {
      title: { ru: "Пример детской матрицы судьбы с разбором для родителей", en: "Example of a child’s destiny matrix with a reading for parents" },
      about: { ru: "детской матрицы судьбы с разбором для родителей", en: "a child’s destiny matrix with a reading for parents" },
    },
  } satisfies Record<string, { title: Phrase | null; about: Phrase }>,
  exampleSampleDate: { ru: " на условную дату", en: ", made for a sample date" } satisfies Phrase,
  exampleDescription: {
    ru: (label: string, lead: string) => `Пример индивидуального разбора матрицы судьбы — ${label.toLowerCase()} на условную дату. ${lead}`,
    en: (label: string, lead: string) => `Example of an individual destiny matrix reading — ${label.toLowerCase()} for a sample date. ${lead}`,
  } satisfies PhraseFn<[string, string]>,
  faq: {
    ru: [
      ["Это пишет нейросеть?", "Пишем вдвоём: AI и человек. AI прочитывает вашу матрицу целиком и сверяет её с корпусом книг. Человек проверяет каждый вывод, схему и страницу — и только тогда разбор уходит к вам. Скорость машины, внимательность специалиста."],
      ["Если с AI, почему не мгновенно?", "Потому что последнее слово за человеком. Мгновенно открывается автоматический разбор, а индивидуальный кто-то читает от первой строки до последней и под необычный вопрос подбирает книги. Обычно это 1 рабочий день, самое позднее — 3."],
      ["Чем он отличается от автоматического за 390 ₽?", "Автоматический собран из готовых текстов: у всех с такими же числами он одинаковый. Индивидуальный написан только для вас: около 15 тысяч слов о матрице целиком, со связями далёких точек, главным узлом и планом."],
      ["А если я себя не узнаю?", "Юлиана Лисовская отдельно разбирает, почему человек может не узнать себя в матрице. Главная причина, по её словам, — чтение по отдельным точкам, а не целиком; индивидуальный разбор как раз читает матрицу целиком. Бывает и другое: дату в документах записали не тем днём или в описании узнаётся сторона, которую не хочется принимать. В разборе есть глава самопроверки: по ней видно, где энергия у вас в плюсе, а где в минусе. Плюс не всегда хорош, минус не всегда плох."],
      ["У меня подписка — разве не входит?", "Нет. Подписка открывает все автоматические разборы на 3 месяца. Индивидуальный пишется отдельно для каждого и в неё не входит."],
      ["Когда он будет готов?", "Обычно через 1 рабочий день, самое позднее — через 3 рабочих дня. Обе даты видны при заказе. Когда разбор готов, придёт письмо, а сам он появится в кабинете, во вкладке «Индивидуальные»."],
      ["Что если у меня свой вопрос?", "Напишите его в заказе: на него ответят главы и раздел «Вопросы и ответы». Без вопроса разбор будет таким же полным." + deepeningText(" Новые вопросы потом можно задать в углублении.")],
      ["Кто увидит мои данные и разбор?", "Только те, кому вы дадите ссылку. Страница разбора закрыта от поиска, а её адрес — длинный случайный код, который не подобрать."],
      ["Будут ли там предсказания?", "Нет. Это символическое чтение для самопознания, а не прогноз и не диагноз: без приговоров, с вопросами к себе и шагами, которые можно сделать."],
    ],
    en: [
      ["Is it written by AI?", "By two: AI and a person. AI reads your whole matrix and checks it against a corpus of books. A person checks every conclusion, scheme and page — and only then does the reading go to you. The speed of a machine, the care of a specialist."],
      ["If it is made with AI, why not instantly?", "Because the last word is a person’s. The automatic reading opens instantly; the individual one is read by someone from the first line to the last, with books picked for an unusual question. Usually 1 working day, at the latest 3."],
      ["How is it different from the 390 ₽ automatic reading?", "The automatic one is assembled from ready texts: it is the same for everyone with the same numbers. The individual one is written only for you: about 15,000 words on the whole matrix, with links between distant points, the main knot and a plan."],
      ["What if I do not recognise myself?", "Yuliana Lisovskaya discusses separately why a person may not recognise themselves in the matrix. The main reason, she says, is reading it point by point instead of as a whole — and an individual reading reads it as a whole. There are other reasons too: the date in the documents was recorded on the wrong day, or the description shows a side one would rather not accept. The reading has a self-check chapter: it shows where an energy works for you and where against you. A plus is not always good, a minus not always bad."],
      ["I have a subscription — is it not included?", "No. The subscription opens all automatic readings for 3 months. An individual reading is written separately for each person and is not included."],
      ["When will it be ready?", "Usually in 1 working day, at the latest in 3 working days. Both dates are shown when you order. When it is ready, you get an email, and the reading appears in your account, under “Individual”."],
      ["What if I have my own question?", "Write it in the order: the chapters and the “Questions and answers” section will answer it. Without a question the reading is just as complete." + deepeningText(" New questions can later go into a deep dive.")],
      ["Who will see my data and the reading?", "Only those you give the link to. The reading page is closed to search engines, and its address is a long random code that cannot be guessed."],
      ["Will there be predictions?", "No. It is a symbolic reading for self-knowledge, not a forecast or a diagnosis: no verdicts, with questions to yourself and steps you can take."],
    ],
  } satisfies Record<"ru" | "en", [string, string][]>,
  compareEyebrow: { ru: "✦ Сравнение ✦", en: "✦ Comparison ✦" } satisfies Phrase,
  compareTitle: { ru: "Чем отличаются автоматический и индивидуальный", en: "Automatic and individual: the difference" } satisfies Phrase,
  compareAuto: { ru: "Автоматический", en: "Automatic" } satisfies Phrase,
  compareAutoSub: { ru: "390 ₽ · мгновенно", en: "390 ₽ · instantly" } satisfies Phrase,
  compareInd: { ru: "Индивидуальный", en: "Individual" } satisfies Phrase,
  compareIndSub: {
    ru: (price: string, flat: boolean) => `${flat ? "" : "от "}${price} · пишется для вас`,
    en: (price: string, flat: boolean) => `${flat ? "" : "from "}${price} · written for you`,
  } satisfies PhraseFn<[string, boolean]>,
  /** [row label, automatic, individual]; an empty automatic cell is a dash; `mine` — the buyer's price after three */
  compareRows: {
    ru: (P: PriceWords, mine: string | null): [string, string, string][] => [
      ["Содержимое", "собран **автоматически** из готовых текстов: у всех с такими же числами он одинаковый", "написан **только для вас**: около 15 тысяч слов о вашей матрице целиком, таких выводов нет ни в одном другом разборе"],
      ["Цена", "**390 ₽** навсегда · всё сразу — **590 ₽** за 3 месяца", mine ? `**${mine}** за любой разбор — ваша цена после трёх` : `от **${P.first}**; три — ${P.third}, дальше по **${P.next}**`],
      ["Когда", "**мгновенно** после оплаты", "обычно за **1 рабочий день**, максимум 3 рабочих"],
      ["В подарок", "", "**автоматический разбор** тех же дат — открывается мгновенно после оплаты"],
      ["Ваш вопрос", "", "**можно задать** свой вопрос при заказе — ответ войдёт в разбор"],
      ...deepening<[string, string, string]>(["Углубить", "", "**можно продолжить**: допишем углубление к готовому разбору — по вашим новым вопросам или ситуации"]),
      ["Разбор года", "", "**можно заказать** отдельный разбор на любой год: три периода и двенадцать месяцев"],
      ["Подписка", "**входит**", "не входит"],
    ],
    en: (P: PriceWords, mine: string | null): [string, string, string][] => [
      ["Content", "assembled **automatically** from ready texts: it is the same for everyone with the same numbers", "written **only for you**: about 15,000 words on your whole matrix, conclusions no other reading has"],
      ["Price", "**390 ₽** forever · everything — **590 ₽** for 3 months", mine ? `**${mine}** per reading — your price after three` : `from **${P.first}**; three for ${P.third}, then **${P.next}** each`],
      ["When", "**instantly** after payment", "usually in **1 working day**, at most 3"],
      ["Gift", "", "**the automatic reading** of the same dates — opens instantly after payment"],
      ["Your question", "", "**you can ask** your question when ordering — the answer goes into the reading"],
      ...deepening<[string, string, string]>(["Go deeper", "", "**you can continue**: we add a deep dive to the finished reading — on your new questions or situation"]),
      ["Year reading", "", "**you can order** a separate reading of any year: three periods and twelve months"],
      ["Subscription", "**included**", "not included"],
    ],
  },
};
