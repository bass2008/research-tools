import type { Phrase } from "./index";

export const nav = {
  skip: { ru: "Перейти к содержимому", en: "Skip to content" } satisfies Phrase,
  home: { ru: "Главная", en: "Home" } satisfies Phrase,
  homeAria: { ru: "Arcana Sense — на главную", en: "Arcana Sense — home" } satisfies Phrase,
  today: { ru: "Сегодня", en: "Today" } satisfies Phrase,
  todayDescription: { ru: "Ваш день по матрице судьбы: энергия дня, неделя, месяц и год, совместимость с близкими.", en: "Your day in the destiny matrix: the energy of the day, the week, the month and the year, and your close ones." } satisfies Phrase,
  myReading: { ru: "Мой разбор", en: "My reading" } satisfies Phrase,
  encyclopedia: { ru: "Энциклопедия", en: "Encyclopedia" } satisfies Phrase,
  individual: { ru: "Индивидуальный", en: "Individual" } satisfies Phrase,
  account: { ru: "Кабинет", en: "Account" } satisfies Phrase,
  tabReading: { ru: "Разбор", en: "Reading" } satisfies Phrase,
  tabPair: { ru: "Пара", en: "Pair" } satisfies Phrase,
  tabLibrary: { ru: "Знания", en: "Library" } satisfies Phrase,
  tabIndividual: { ru: "Для вас", en: "For you" } satisfies Phrase,
  sections: { ru: "Разделы сайта", en: "Site sections" } satisfies Phrase,
  /** Подпись переключателя: читается на языке той версии, куда ведёт. */
  otherLanguage: { ru: "Русская версия", en: "English version" } satisfies Phrase,
  buy: { ru: "Купить", en: "Buy" } satisfies Phrase,
  newCalculation: { ru: "Новый расчёт", en: "New calculation" } satisfies Phrase,
  // подвал
  about: { ru: "О методе", en: "About the method" } satisfies Phrase,
  author: { ru: "Об авторе", en: "About the author" } satisfies Phrase,
  contacts: { ru: "Контакты и реквизиты", en: "Contacts and legal details" } satisfies Phrase,
  support: { ru: "Поддержка", en: "Support" } satisfies Phrase,
  terms: { ru: "Публичная оферта", en: "Public offer" } satisfies Phrase,
  privacy: {
    ru: "Политика обработки персональных данных",
    en: "Privacy policy",
  } satisfies Phrase,
  refund: { ru: "Условия возврата", en: "Refund policy" } satisfies Phrase,
  appTerms: { ru: "Условия покупок в магазинах приложений", en: "App store purchase terms" } satisfies Phrase,
  // 404
  notFoundTitle: { ru: "Такой страницы нет", en: "This page does not exist" } satisfies Phrase,
  notFoundText: {
    ru: "Возможно, ссылка устарела. Отсюда можно вернуться к расчёту или в справочник — тупиков на сайте быть не должно.",
    en: "The link may be out of date. From here you can go back to the calculator or to the encyclopedia — the site should have no dead ends.",
  } satisfies Phrase,
  notFoundHome: { ru: "Главная и расчёт", en: "Home and calculator" } satisfies Phrase,
};
