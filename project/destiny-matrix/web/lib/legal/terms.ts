import type { LegalDocs } from "./types";

export const TERMS: LegalDocs = {
  ru: {
    h1: "Публичная оферта на выполнение работ по адаптации web-страниц",
    lead: ["Редакция от ", { legal: "updated" }, ". Адреса сайта: ", { legal: "site" }, "."],
    blocks: [
      { h2: "1. Стороны и термины" },
      {
        p: [{ b: "Исполнитель" }, " — ", { legal: "entity" }, ", ИНН ", { legal: "inn" },
          ", ОГРНИП ", { legal: "ogrnip" }, ", почта: ", { legal: "email" }, "."],
      },
      {
        p: [{ b: "Заказчик" }, " — дееспособное физическое лицо старше 18 лет, принявшее условия "
          + "настоящей оферты. ", { b: "Задание" }, " — параметры, которые заказчик передаёт "
          + "исполнителю через форму на сайте: дата рождения и пол, а для разбора совместимости "
          + "пары — даты рождения двух человек и, по желанию, их имена. ", { b: "Работы" },
          " — адаптация и модификация web-страницы под переданное задание. ",
          { b: "Результат работ" }, " — персональный экземпляр web-страницы (HTML-документ) и "
          + "его версия в формате PDF."],
      },
      { h2: "2. Предмет" },
      {
        p: ["Исполнитель по заданию заказчика выполняет работы по адаптации и модификации "
          + "web-страницы: программное обеспечение исполнителя рассчитывает по дате рождения "
          + "матрицу судьбы — октаграмму 22 арканов, позиции карты и карту энергий по чакрам "
          + "(для разбора совместимости — по двум датам рождения матрицу пары) — и "
          + "формирует персональный экземпляр web-страницы с разметкой, оформлением и текстовыми "
          + "блоками к этому расчёту, а также его версию в формате PDF. В фискальном чеке эти "
          + "работы поименованы «Адаптация web-страницы: персональный расчёт матрицы судьбы по "
          + "дате рождения»."],
      },
      {
        p: ["Работы выполняются дистанционно, без выезда специалиста и без личных консультаций. "
          + "Программное обеспечение исполнителя выполняет расчёт автоматически и подбирает "
          + "готовые текстовые блоки по его числам, включая толкования чакр пары. "
          + "Результат работ передаётся заказчику в "
          + "электронной форме в личном кабинете."],
      },
      { h2: "3. Состав и стоимость" },
      {
        p: ["Расчёт карты (октаграмма, все позиции, карта энергий по чакрам) и два раздела "
          + "страницы — «Характер и личные качества» и «Центр и внутренние точки» — исполнитель "
          + "выполняет бесплатно и без регистрации, в демонстрационных целях. Остальные "
          + "двадцать разделов входят в оплачиваемый объём работ."],
      },
      { tariffs: "table" },
      {
        p: ["Цены указаны в рублях, НДС не облагается в связи с применением исполнителем "
          + "специального налогового режима — патентной системы налогообложения по виду "
          + "деятельности «разработка компьютерного программного обеспечения, включая адаптацию и "
          + "модификацию» (пп. 62 п. 2 ст. 346.43 НК РФ). Цены на сайте, в настоящей оферте и в "
          + "рекламных объявлениях совпадают; изменение цены не затрагивает уже оплаченные и "
          + "выполненные работы."],
      },
      { h2: "4. Заключение договора" },
      {
        p: ["Заказчик формирует задание в форме на сайте и оплачивает выбранный объём работ. "
          + "Договор считается заключённым с момента оплаты: оплата является полным и "
          + "безоговорочным акцептом оферты (статья 438 ГК РФ). Отдельный документ на бумаге не "
          + "оформляется."],
      },
      { h2: "5. Порядок оплаты и чек" },
      {
        p: ["Оплата производится банковской картой или иным способом, доступным на странице "
          + "оплаты, через платёжного провайдера ", { legal: "bank" }, ". Данные карты вводятся "
          + "на стороне провайдера, исполнителю они не передаются и не хранятся. Фискальный чек "
          + "направляется на указанную заказчиком почту в соответствии с Федеральным законом от "
          + "22.05.2003 № 54-ФЗ; наименование позиции в чеке — «Адаптация web-страницы: "
          + "персональный расчёт матрицы судьбы по дате рождения»."],
      },
      {
        p: ["Дата рождения не передаётся платёжному провайдеру и не попадает в платёжную ссылку: "
          + "провайдер получает только сумму и адрес почты. Работы выполняются по заданию, "
          + "выбранному заказчиком на странице оплаты: задание сохраняется в его личном кабинете, "
          + "и результат передаётся именно по нему. Без задания работы не оплачиваются."],
      },
      { h2: "6. Срок выполнения и передача результата" },
      {
        p: ["Сразу после успешной оплаты, обычно в течение нескольких секунд, автоматически "
          + "выполняются: расчёт и все разделы персонального разбора матрицы судьбы; расчёт и "
          + "все разделы разбора совместимости пары, включая толкования карты энергий по чакрам; "
          + "версия результата в формате PDF."],
      },
      {
        p: ["Результат передаётся заказчику в личном кабинете: персональная web-страница и её "
          + "версия в формате PDF, доступная для скачивания. Работы считаются выполненными, а "
          + "результат — принятым в момент его передачи заказчику; толкование чакр пары — в "
          + "момент его появления в разборе."],
      },
      {
        p: ["Срок доступа к переданному результату указан в объёме работ: «навсегда» означает "
          + "бессрочное хранение результата на стороне исполнителя при условии работы сервиса, но "
          + "не менее 12 месяцев с момента оплаты. Скачанный экземпляр остаётся у заказчика без "
          + "ограничения срока."],
      },
      {
        p: ["При технической невозможности выполнить работы исполнитель возвращает оплату "
          + "полностью — см. ", { link: "/refund", text: "условия возврата" }, "."],
      },
      { h2: "7. Права и обязанности" },
      {
        ul: [
          ["Заказчик обязуется указывать достоверную почту и достоверные параметры задания и не "
            + "передавать доступ к личному кабинету третьим лицам."],
          ["Исполнитель обязуется обеспечивать работоспособность сервиса, сохранность переданного "
            + "результата работ и обработку персональных данных согласно ",
            { link: "/privacy", text: "политике обработки персональных данных" }, "."],
          ["Исполнитель вправе изменять состав бесплатных разделов, оформление сайта и "
            + "программное обеспечение, не уменьшая объём уже оплаченных и выполненных работ."],
        ],
      },
      { h2: "8. Содержание материалов и ограничение ответственности" },
      {
        p: ["Текстовые блоки, которыми программное обеспечение исполнителя наполняет страницу, "
          + "носят информационно-развлекательный характер. Исполнитель не гарантирует наступления "
          + "каких-либо событий, не даёт медицинских, психологических, юридических и финансовых "
          + "рекомендаций и не несёт ответственности за решения, принятые заказчиком на основании "
          + "этих материалов. Ответственность исполнителя ограничена стоимостью оплаченных работ."],
      },
      { p: [{ disclaimer: true }] },
      { h2: "9. Интеллектуальная собственность" },
      {
        p: ["Исключительные права на программное обеспечение, алгоритм расчёта, шаблоны страниц, "
          + "тексты и изображения остаются у исполнителя. Заказчику передаётся экземпляр "
          + "результата работ для личного использования; копирование, публикация и перепродажа "
          + "результата и материалов без письменного согласия исполнителя не допускаются."],
      },
      { h2: "10. Споры" },
      {
        p: ["Стороны решают спор перепиской: претензия направляется на ", { legal: "email" },
          ", срок ответа — 10 рабочих дней; по заявлению о возврате оплаты — 3 рабочих дня (см. ",
          { link: "/refund", text: "условия возврата" }, "). При неурегулировании спор "
          + "рассматривается судом по месту жительства заказчика в соответствии с "
          + "законодательством Российской Федерации."],
      },
      { h2: "11. Реквизиты" },
      {
        p: [{ legal: "entity" }, " · ИНН ", { legal: "inn" }, " · ОГРНИП ", { legal: "ogrnip" },
          " · почта: ", { legal: "email" }, "."],
      },
    ],
  },
  // Перевод российской оферты: продавец и подключение оплаты одни на оба домена и все языки.
  en: {
    h1: "Public offer for web page adaptation works",
    lead: ["Edition of ", { legal: "updated" }, ". Website addresses: ", { legal: "site" },
      ". This is a translation of the Russian offer; if the versions differ, the Russian one prevails."],
    blocks: [
      { h2: "1. Parties and terms" },
      {
        p: [{ b: "Contractor" }, " — ", { legal: "entity" }, ", Tax ID (INN) ", { legal: "inn" },
          ", registration number (OGRNIP) ", { legal: "ogrnip" }, ", email: ", { legal: "email" }, "."],
      },
      {
        p: [{ b: "Customer" }, " — a legally capable individual over 18 years of age who has accepted "
          + "the terms of this offer. ", { b: "Task" }, " — the parameters the customer passes to the "
          + "contractor through the form on the website: the date of birth and sex, and for a couple "
          + "compatibility reading the dates of birth of two people and, optionally, their names. ",
          { b: "Works" }, " — adaptation and modification of a web page to the task given. ",
          { b: "Result of the works" }, " — a personal copy of the web page (an HTML document) and its "
          + "PDF version."],
      },
      { h2: "2. Subject" },
      {
        p: ["On the customer's task the contractor performs works on the adaptation and modification "
          + "of a web page: the contractor's software calculates the destiny matrix from the date of "
          + "birth — the octagram of the 22 arcana, the positions of the chart and the map of energies "
          + "by chakras (for a compatibility reading, the couple's matrix from two dates of birth) — and "
          + "creates a personal copy of the web page with the layout, design and text blocks for this "
          + "calculation, as well as its PDF version. In the fiscal receipt these works are named "
          + "“Web page adaptation: personal destiny matrix calculation by date of birth”."],
      },
      {
        p: ["The works are performed remotely, without a specialist's visit and without personal "
          + "consultations. The contractor's software makes the calculation automatically and selects "
          + "ready text blocks by its numbers, including the interpretations of the couple's chakras. "
          + "The result of the works is delivered to the customer electronically in the personal "
          + "account."],
      },
      { h2: "3. Scope and price" },
      {
        p: ["The calculation of the chart (the octagram, all positions, the map of energies by chakras) "
          + "and two sections of the page — “Character and personal qualities” and “The centre and the "
          + "inner points” — are performed by the contractor free of charge and without registration, "
          + "for demonstration purposes. The other twenty sections are part of the paid scope of works."],
      },
      { tariffs: "table" },
      {
        p: ["Prices are in roubles. VAT is not charged because the contractor applies a special tax "
          + "regime — the patent taxation system for the activity “development of computer software, "
          + "including adaptation and modification” (subparagraph 62 of paragraph 2 of Article 346.43 "
          + "of the Tax Code of the Russian Federation). The prices on the website, in this offer and in "
          + "advertisements are the same; a price change does not affect works already paid for and "
          + "performed."],
      },
      { h2: "4. Conclusion of the contract" },
      {
        p: ["The customer creates the task in the form on the website and pays for the chosen scope of "
          + "works. The contract is concluded at the moment of payment: the payment is full and "
          + "unconditional acceptance of the offer (Article 438 of the Civil Code of the Russian "
          + "Federation). No separate paper document is drawn up."],
      },
      { h2: "5. Payment and receipt" },
      {
        p: ["Payment is made by bank card or another method available on the payment page, through the "
          + "payment provider ", { legal: "bank" }, ". Card details are entered on the provider's side; "
          + "they are not passed to the contractor and are not stored by it. The fiscal receipt is sent "
          + "to the email given by the customer in accordance with Federal Law No. 54-FZ of 22 May 2003; "
          + "the item in the receipt is named “Web page adaptation: personal destiny matrix calculation "
          + "by date of birth”."],
      },
      {
        p: ["The date of birth is not passed to the payment provider and does not appear in the payment "
          + "link: the provider receives only the amount and the email address. The works are performed "
          + "on the task chosen by the customer on the payment page: the task is saved in the customer's "
          + "personal account, and the result is delivered for exactly that task. Works without a task "
          + "are not paid for."],
      },
      { h2: "6. Time of performance and delivery of the result" },
      {
        p: ["Immediately after a successful payment, usually within a few seconds, the following are "
          + "performed automatically: the calculation and all sections of the personal destiny matrix "
          + "reading; the calculation and all sections of the couple compatibility reading, including "
          + "the interpretations of the map of energies by chakras; the PDF version of the result."],
      },
      {
        p: ["The result is delivered to the customer in the personal account: the personal web page and "
          + "its PDF version, available for download. The works are considered performed, and the result "
          + "accepted, at the moment it is delivered to the customer; the interpretation of the couple's "
          + "chakras — at the moment it appears in the reading."],
      },
      {
        p: ["The period of access to the delivered result is stated in the scope of works: “forever” "
          + "means indefinite storage of the result on the contractor's side as long as the service "
          + "operates, but not less than 12 months from the payment. A downloaded copy remains with the "
          + "customer without time limit."],
      },
      {
        p: ["If it is technically impossible to perform the works, the contractor returns the payment in "
          + "full — see the ", { link: "/refund", text: "refund policy" }, "."],
      },
      { h2: "7. Rights and obligations" },
      {
        ul: [
          ["The customer undertakes to give a valid email and valid parameters of the task and not to "
            + "give access to the personal account to third parties."],
          ["The contractor undertakes to keep the service working, to keep the delivered result of the "
            + "works safe and to process personal data in accordance with the ",
            { link: "/privacy", text: "personal data processing policy" }, "."],
          ["The contractor may change the set of free sections, the design of the website and the "
            + "software without reducing the scope of works already paid for and performed."],
        ],
      },
      { h2: "8. Nature of the materials and limitation of liability" },
      {
        p: ["The text blocks with which the contractor's software fills the page are for information "
          + "and entertainment. The contractor does not guarantee that any events will happen, does not "
          + "give medical, psychological, legal or financial advice and is not liable for decisions made "
          + "by the customer on the basis of these materials. The contractor's liability is limited to "
          + "the price of the works paid for."],
      },
      { p: [{ disclaimer: true }] },
      { h2: "9. Intellectual property" },
      {
        p: ["The exclusive rights to the software, the calculation algorithm, the page templates, the "
          + "texts and the images remain with the contractor. The customer receives a copy of the result "
          + "of the works for personal use; copying, publishing and reselling the result and the "
          + "materials without the contractor's written consent are not allowed."],
      },
      { h2: "10. Disputes" },
      {
        p: ["The parties settle a dispute by correspondence: a claim is sent to ", { legal: "email" },
          "; the time to answer is 10 business days, and 3 business days for a refund request (see the ",
          { link: "/refund", text: "refund policy" }, "). If the dispute is not settled, it is heard by "
          + "the court at the customer's place of residence in accordance with the laws of the Russian "
          + "Federation."],
      },
      { h2: "11. Contractor details" },
      {
        p: [{ legal: "entity" }, " · Tax ID (INN) ", { legal: "inn" }, " · registration number (OGRNIP) ",
          { legal: "ogrnip" }, " · email: ", { legal: "email" }, "."],
      },
    ],
  },
};
