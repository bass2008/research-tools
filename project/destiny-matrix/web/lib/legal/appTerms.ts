import type { LegalDocs } from "./types";

// Покупки в приложении через магазин — Google Play с аккаунтом не из России и App Store в любой стране: продавец
// один — не ИП, а физлицо (tools/mobile/task-14.md, docs/mobile-apple.md «Аккаунт разработчика»). Цены Google —
// таблица «Цены в Google Play» в docs/pricing.md, тест appTerms.test.ts держит числа равными ей.
const APPLE_EULA = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
const GOOGLE_REFUNDS = "https://support.google.com/googleplay/answer/15574908";
const APPLE_REFUNDS = "https://reportaproblem.apple.com";

export const APP_TERMS: LegalDocs = {
  ru: {
    h1: "Условия покупок в магазинах приложений",
    lead: ["Редакция от ", { legal: "updated" }, ". Для покупок в мобильном приложении Arcana Sense через Google Play "
      + "с аккаунтом страны, отличной от России, и через App Store."],
    blocks: [
      { h2: "Коротко" },
      {
        ul: [
          ["Эти условия действуют, когда вы платите в приложении через магазин приложений: в Google Play — с аккаунтом "
            + "не из России, в App Store — из любой страны. Оплата Т-Банком — на сайте, в приложении из RuStore и с "
            + "российским аккаунтом Google Play — идёт по ", { link: "/terms", text: "публичной оферте" },
            ", у неё другой продавец."],
          ["Цену каждой покупки магазин показывает в окне оплаты до того, как вы платите, в вашей валюте."],
          ["Платёж принимает магазин: данные вашей карты продавец не получает."],
        ],
      },
      { h2: "1. Продавец" },
      {
        p: [{ b: "Продавец" }, " — ", { legal: "playSeller" }, ", физическое лицо, ", { legal: "playAddress" },
          ". Почта для связи: ", { mail: true }, ". Продавец назван и в карточке приложения в Google Play и в App Store."],
      },
      {
        p: [{ b: "Покупатель" }, " — дееспособное физическое лицо старше 18 лет с аккаунтом Arcana Sense, "
          + "которое оплачивает покупку в приложении через Google Play или App Store."],
      },
      { h2: "2. Что продаётся" },
      {
        p: ["Цифровое содержимое приложения: персональные тексты по матрице судьбы, которые программа "
          + "продавца собирает по введённым датам рождения. ", { disclaimer: true }],
      },
      {
        ul: [
          [{ b: "Разбор одной даты" }, " — полный автоматический разбор по одной дате рождения, навсегда."],
          [{ b: "Совместимость пары" }, " — полный автоматический разбор двух дат рождения, навсегда."],
          [{ b: "Подписка на 3 месяца" }, " — все автоматические разборы, пока подписка действует; продлевается "
            + "автоматически."],
          [{ b: "Индивидуальный разбор" }, " — текст под ваши даты и ваш вопрос: его готовит программа по "
            + "методике продавца, а человек проверяет и одобряет. В заказе до 5 разборов, цена — по составу заказа; "
            + "обычно готов за 1 рабочий день, самое позднее — за 3."],
        ],
      },
      { h2: "3. Цены" },
      {
        p: [{ b: "Google Play." }, " Базовые цены в евро: разбор одной даты и совместимость — €5, подписка — €8 за "
          + "3 месяца, индивидуальный — от €10 до €77 по составу заказа. В новогоднюю акцию до 31 декабря 2026 года: "
          + "разбор и совместимость — €3, подписка — первые 3 месяца €5, дальше €8 за 3 месяца, индивидуальный — от €5 "
          + "до €50. В другой стране Google Play показывает цену в местной валюте по своему пересчёту."],
      },
      {
        p: [{ b: "App Store." }, " Цены — по сетке цен Apple в валюте вашей страны; App Store показывает их перед "
          + "оплатой."],
      },
      {
        p: ["Налог, если он положен в вашей стране, магазин рассчитывает сам. Окончательная цена — та, что в окне "
          + "магазина перед оплатой."],
      },
      { h2: "4. Когда покупка открывается" },
      {
        p: ["Автоматический разбор и подписка открываются, как только магазин подтвердит оплату. Индивидуальный "
          + "разбор появляется в приложении и на сайте, когда он готов; до этого заказ виден как «в работе». "
          + "Автоматический разбор тех же дат открывается сразу после оплаты, в подарок."],
      },
      { h2: "5. Подписка" },
      {
        p: ["Подписка продлевается каждые 3 месяца, пока вы её не отмените. Отменить: в Google Play — «Платежи и "
          + "подписки» → «Подписки»; на iPhone — «Настройки» → ваше имя → «Подписки». После отмены доступ остаётся до "
          + "конца оплаченного срока. Подписка открывает автоматические разборы; индивидуальный разбор в неё не входит."],
      },
      { h2: "6. Возвраты" },
      {
        p: ["Возврат запрашивают у магазина, и решает его магазин по своим правилам: Google Play — в первые 48 часов "
          + "после покупки (", { out: GOOGLE_REFUNDS, text: "справка Google Play" }, "), App Store — на ",
          { out: APPLE_REFUNDS, text: "reportaproblem.apple.com" }, ". С вопросом о покупке можно написать и "
          + "продавцу: ", { mail: true }, ". Если возврат одобрен, покупка закрывается."],
      },
      { h2: "7. Аккаунт" },
      {
        p: ["Покупки привязаны к аккаунту Arcana Sense, общему для приложения и сайта. Если удалить аккаунт, данные "
          + "стираются через 30 дней, оплаченный период не возвращается. Автопродление подписки Google Play "
          + "отключается само; подписку App Store отключите на iPhone, как в разделе 5."],
      },
      { h2: "8. Лицензия App Store" },
      {
        p: ["К покупкам через App Store применяется и ",
          { out: APPLE_EULA, text: "стандартное лицензионное соглашение Apple" }, "."],
      },
      { h2: "9. Персональные данные" },
      {
        p: ["Данные обрабатываются по ", { link: "/privacy", text: "политике конфиденциальности" },
          ", раздел «Приложение в Google Play и App Store»."],
      },
      { h2: "10. Применимое право и споры" },
      {
        p: ["К этим условиям применяется право Объединённых Арабских Эмиратов (эмират Дубай). Это не лишает покупателя "
          + "защиты, которую ему даёт обязательное право страны, где он живёт. Спор сначала решаем перепиской: напишите на ",
          { mail: true }, ", ответим в течение 14 дней. Если договориться не удалось, спор рассматривает суд Дубая или суд, "
          + "который назначают обязательные нормы страны покупателя."],
      },
    ],
  },
  en: {
    h1: "App store purchase terms",
    lead: ["Edition of ", { legal: "updated" }, ". For purchases in the Arcana Sense mobile app through Google Play "
      + "with an account of a country other than Russia and through the App Store."],
    blocks: [
      { h2: "In short" },
      {
        ul: [
          ["These terms apply when you pay in the app through an app store: on Google Play with an account outside "
            + "Russia, on the App Store from any country. Payment by T-Bank — on the website, in the app from RuStore and "
            + "with a Russian Google Play account — follows the ", { link: "/terms", text: "public offer" },
            ", which has another seller."],
          ["The store shows the price of every purchase in the payment window before you pay, in your currency."],
          ["The store takes the payment: the seller never receives your card details."],
        ],
      },
      { h2: "1. Seller" },
      {
        p: [{ b: "Seller" }, ": ", { legal: "playSeller" }, ", a natural person, ", { legal: "playAddress" },
          ". Contact email: ", { mail: true }, ". The seller is also named on the app's page on Google Play and on the "
          + "App Store."],
      },
      {
        p: [{ b: "Buyer" }, ": a legally capable natural person over 18 with an Arcana Sense account who pays for a "
          + "purchase in the app through Google Play or the App Store."],
      },
      { h2: "2. What is sold" },
      {
        p: ["Digital content of the app: personal texts on the Destiny Matrix that the seller's software builds "
          + "from the birth dates entered. ", { disclaimer: true }],
      },
      {
        ul: [
          [{ b: "Reading of one date" }, ": the full automatic reading of one birth date, yours to keep."],
          [{ b: "Couple compatibility" }, ": the full automatic reading of two birth dates, yours to keep."],
          [{ b: "3-month subscription" }, ": all automatic readings while the subscription lasts; renewed automatically."],
          [{ b: "Individual reading" }, ": a text for your dates and your question, prepared by software following "
            + "the seller's method and checked and approved by a person. Up to 5 readings in an order, the price "
            + "follows the order; usually ready in 1 working day, at the latest in 3."],
        ],
      },
      { h2: "3. Prices" },
      {
        p: [{ b: "Google Play." }, " Base prices in euros: a reading of one date and couple compatibility €5, the "
          + "subscription €8 for 3 months, individual readings from €10 to €77 depending on the order. During the New "
          + "Year sale until 31 December 2026: a reading and compatibility €3, the subscription €5 for the first "
          + "3 months, then €8 for 3 months, individual readings from €5 to €50. In another country Google Play shows "
          + "the price in the local currency by its own conversion."],
      },
      {
        p: [{ b: "App Store." }, " Prices follow Apple's price points in the currency of your country; the App Store "
          + "shows them before you pay."],
      },
      {
        p: ["Tax, where your country levies one, is calculated by the store. The final price is the one in the store's "
          + "window before you pay."],
      },
      { h2: "4. When a purchase opens" },
      {
        p: ["An automatic reading and the subscription open as soon as the store confirms the payment. An individual "
          + "reading appears in the app and on the website when it is ready; until then the order shows as in "
          + "progress. The automatic reading of the same dates opens right after the payment, as a gift."],
      },
      { h2: "5. Subscription" },
      {
        p: ["The subscription renews every 3 months until you cancel it. To cancel: on Google Play — Payments & "
          + "subscriptions → Subscriptions; on an iPhone — Settings → your name → Subscriptions. After cancelling, access "
          + "stays until the end of the paid period. The subscription opens automatic readings; individual readings are "
          + "not part of it."],
      },
      { h2: "6. Refunds" },
      {
        p: ["A refund is requested from the store, and the store decides by its own rules: Google Play within 48 hours "
          + "of a purchase (", { out: GOOGLE_REFUNDS, text: "Google Play Help" }, "), the App Store at ",
          { out: APPLE_REFUNDS, text: "reportaproblem.apple.com" }, ". You can also write to the seller about a "
          + "purchase: ", { mail: true }, ". If a refund is approved, the purchase is closed."],
      },
      { h2: "7. Account" },
      {
        p: ["Purchases belong to the Arcana Sense account, shared by the app and the website. If you delete the "
          + "account, its data is erased after 30 days and the paid period is not refunded. A Google Play subscription "
          + "stops renewing by itself; turn an App Store subscription off on the iPhone as in section 5."],
      },
      { h2: "8. App Store licence" },
      {
        p: ["Purchases through the App Store are also governed by ",
          { out: APPLE_EULA, text: "Apple's standard licence agreement" }, "."],
      },
      { h2: "9. Personal data" },
      {
        p: ["Data is processed under the ", { link: "/privacy", text: "privacy policy" },
          ", section «The app on Google Play and the App Store»."],
      },
      { h2: "10. Governing law and disputes" },
      {
        p: ["These terms are governed by the law of the United Arab Emirates (Emirate of Dubai). This does not take away "
          + "the protection that the mandatory law of the buyer's country of residence gives the buyer. A dispute is first "
          + "settled by correspondence: write to ", { mail: true }, ", we reply within 14 days. If no agreement is reached, "
          + "the dispute goes to the courts of Dubai or to the court set by the mandatory rules of the buyer's country."],
      },
    ],
  },
};
