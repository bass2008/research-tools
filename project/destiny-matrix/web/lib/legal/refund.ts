import type { LegalDocs } from "./types";

export const REFUND: LegalDocs = {
  ru: {
    h1: "Условия возврата",
    lead: [
      "Редакция от ",
      { legal: "updated" },
      ". Документ дополняет ",
      { link: "/terms", text: "публичную оферту" },
      ".",
    ],
    blocks: [
      // Правила нужны и при выключенной кассе: вернуть деньги можно по платежу, который прошёл
      // раньше, — сайт мог стать бесплатным уже после оплат.
      {
        only: "free",
        p: ["Сейчас оплата на сайте не принимается: разбор открыт целиком и бесплатно. Правила "
          + "ниже действуют для платежей, которые прошли раньше, — по ним деньги возвращаются на "
          + "тех же условиях."],
      },
      { h2: "1. Право на отказ" },
      {
        p: ["Вы вправе отказаться от работ в любой момент до того, как они выполнены, — статья 32 "
          + "Закона РФ от 07.02.1992 № 2300-1 «О защите прав потребителей». Работы считаются "
          + "выполненными с момента передачи результата — когда разбор открылся в вашем аккаунте; "
          + "обычно это несколько секунд после оплаты (см. ",
          { link: "/terms", text: "оферту" },
          ", раздел 6)."],
      },
      { h2: "2. Когда возвращаем полностью" },
      {
        ul: [
          ["разбор не открылся из-за технической ошибки на нашей стороне;"],
          ["оплата прошла дважды за одну и ту же дату;"],
          ["вы оплатили и не открывали ни один платный раздел разбора, и с момента оплаты прошло "
            + "не более 7 дней;"],
          ["состав разбора не соответствует описанию на сайте."],
        ],
      },
      {
        only: "paid",
        p: ["В этих случаях возвращается вся сумма платежа — например, ", { price: true },
          " за разбор одной даты, без объяснения причин с вашей стороны."],
      },
      {
        only: "free",
        p: ["В этих случаях возвращается вся сумма платежа, без объяснения причин с вашей стороны."],
      },
      { h2: "3. Когда возврат частичный" },
      {
        p: ["Для объёмов работ со сроком действия при отказе после начала пользования возвращается "
          + "стоимость неиспользованного периода за вычетом фактически понесённых расходов: "
          + "открытые за это время разборы считаются по цене разбора одной даты, остаток "
          + "возвращается пропорционально оставшимся дням."],
      },
      { h2: "4. Когда возврат не производится" },
      {
        ul: [
          ["весь оплаченный разбор открыт и просмотрен, а претензий к соответствию описанию нет;"],
          ["разбор передан третьим лицам или опубликован в нарушение оферты;"],
          ["оплата произведена с чужой карты без согласия её владельца (разбирается отдельно, с "
            + "банком)."],
        ],
      },
      {
        p: ["Несогласие с содержанием текстовых блоков не является недостатком работ: материалы "
          + "носят информационно-развлекательный характер и не обещают наступления событий."],
      },
      { h2: "5. Как запросить возврат" },
      {
        p: ["Напишите на ", { legal: "email" }, " с почты, указанной при оплате, и укажите: дату и "
          + "сумму платежа, номер платежа (он показан на странице после оплаты и есть в чеке), "
          + "причину отказа и реквизиты для возврата, если платёж был не картой."],
      },
      {
        p: ["Мы отвечаем в течение 3 рабочих дней и переводим деньги в течение 10 календарных дней "
          + "с момента получения заявления — срок по статье 22 Закона «О защите прав "
          + "потребителей». Возврат идёт тем же способом, которым была оплата: на карту деньги "
          + "приходят за 3–10 рабочих дней, срок зависит от банка-эмитента."],
      },
      { h2: "6. Если что-то пошло не так" },
      {
        p: ["Сначала напишите нам: большая часть обращений закрывается в тот же день. Если ответ "
          + "вас не устроил, вы вправе обратиться в Роспотребнадзор или в суд по месту жительства."],
      },
      {
        p: ["Реквизиты для претензий: ", { legal: "entity" }, ", ИНН ", { legal: "inn" },
          ", ОГРНИП ", { legal: "ogrnip" }, ". Почта: ", { legal: "email" }, "."],
      },
    ],
  },
  // Перевод российских условий: продавец и подключение оплаты одни на оба домена и все языки.
  en: {
    h1: "Refund policy",
    lead: [
      "Edition of ",
      { legal: "updated" },
      ". This document supplements the ",
      { link: "/terms", text: "public offer" },
      ". It is a translation of the Russian document; if the versions differ, the Russian one prevails.",
    ],
    blocks: [
      {
        only: "free",
        p: ["No payment is being taken on the website at the moment: the whole reading is open for "
          + "free. The rules below apply to payments made earlier — the money is returned on the same "
          + "terms."],
      },
      { h2: "1. The right to cancel" },
      {
        p: ["You may cancel the works at any time before they are performed — Article 32 of the Law of "
          + "the Russian Federation No. 2300-1 of 7 February 1992 “On Protection of Consumer Rights”. The "
          + "works are considered performed when the result is delivered — when the reading opens in "
          + "your account; this is usually a few seconds after the payment (see the ",
          { link: "/terms", text: "offer" },
          ", section 6)."],
      },
      { h2: "2. When the full amount is returned" },
      {
        ul: [
          ["the reading did not open because of a technical fault on our side;"],
          ["the same date was paid for twice;"],
          ["you paid and did not open any paid section of the reading, and no more than 7 days have "
            + "passed since the payment;"],
          ["the content of the reading does not match the description on the website."],
        ],
      },
      {
        only: "paid",
        p: ["In these cases the whole amount of the payment is returned — for example, ", { price: true },
          " for the reading of one date, with no need to explain the reason."],
      },
      {
        only: "free",
        p: ["In these cases the whole amount of the payment is returned, with no need to explain the "
          + "reason."],
      },
      { h2: "3. When a refund is partial" },
      {
        p: ["For scopes of works with a period, if you cancel after you have started using them, the "
          + "price of the unused period is returned minus the costs actually incurred: readings opened "
          + "during this time are counted at the price of the reading of one date, and the rest is "
          + "returned in proportion to the remaining days."],
      },
      { h2: "4. When a refund is not made" },
      {
        ul: [
          ["the whole paid reading has been opened and viewed, and there are no claims that it does "
            + "not match the description;"],
          ["the reading has been passed to third parties or published in breach of the offer;"],
          ["the payment was made from someone else's card without its owner's consent (this is dealt "
            + "with separately, with the bank)."],
        ],
      },
      {
        p: ["Disagreement with the content of the text blocks is not a defect of the works: the "
          + "materials are for information and entertainment and do not promise that events will "
          + "happen."],
      },
      { h2: "5. How to ask for a refund" },
      {
        p: ["Write to ", { legal: "email" }, " from the email given at payment and state: the date and "
          + "amount of the payment, the payment number (it is shown on the page after payment and in "
          + "the receipt), the reason for cancelling and the details for the refund if the payment was "
          + "not made by card."],
      },
      {
        p: ["We answer within 3 business days and transfer the money within 10 calendar days of "
          + "receiving the request — the period set by Article 22 of the Law “On Protection of Consumer "
          + "Rights”. The refund is made the same way the payment was made: money returns to a card in "
          + "3–10 business days, depending on the issuing bank."],
      },
      { h2: "6. If something went wrong" },
      {
        p: ["Write to us first: most requests are settled the same day. If the answer does not suit "
          + "you, you may apply to Rospotrebnadzor or to the court at your place of residence."],
      },
      {
        p: ["Details for claims: ", { legal: "entity" }, ", Tax ID (INN) ", { legal: "inn" },
          ", registration number (OGRNIP) ", { legal: "ogrnip" }, ". Email: ", { legal: "email" }, "."],
      },
    ],
  },
};
