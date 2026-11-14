import type { LegalDocs } from "./types";

export const PRIVACY: LegalDocs = {
  ru: {
    h1: "Политика обработки персональных данных",
    lead: [
      "Редакция от ", { legal: "updated" }, ". Действует для сайта ", { legal: "site" }, ".",
    ],
    blocks: [
      { h2: "1. Оператор" },
      {
        p: ["Оператором персональных данных является ", { legal: "entity" }, ", ИНН ",
          { legal: "inn" }, ", ОГРНИП ", { legal: "ogrnip" },
          ". Адрес для обращений по вопросам обработки данных: ", { legal: "email" }, "."],
      },
      {
        p: ["Политика составлена в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О "
          + "персональных данных» и определяет порядок обработки данных и меры по обеспечению их "
          + "безопасности."],
      },
      { h2: "2. Какие данные обрабатываются" },
      {
        ul: [
          [{ b: "Адрес электронной почты" }, " — когда вы оформляете доступ к платным разделам, "
            + "регистрируете аккаунт, подписываетесь на письма о новых разделах разбора или "
            + "пишете нам."],
          [{ b: "Пароль" }, " в виде необратимой хеш-суммы — если вы создали аккаунт. Пароль в "
            + "открытом виде не хранится."],
          [{ b: "Дата рождения и пол" }, " — в двух случаях, и оба по вашему действию: если вы "
            + "нажали «сохранить матрицу» в кабинете и если оплатили разбор — платёж "
            + "привязывается к конкретной дате, иначе открывать было бы нечего. Свободный расчёт "
            + "выполняется в вашем браузере: дата рождения не передаётся на сервер, не попадает в "
            + "адрес страницы оплаты, не передаётся платёжному провайдеру и в системы аналитики."],
          [{ b: "Даты рождения двух человек и их имена" }, " — для разбора совместимости пары, тоже "
            + "только по вашему действию: при сохранении пары в кабинете и при оплате её разбора. "
            + "Имена необязательны и нужны только для подписи разбора. Указывая дату рождения "
            + "другого человека, вы подтверждаете, что вправе ею распоряжаться. Расчёт без "
            + "сохранения выполняется в браузере, на сервер уходят только числа матрицы пары."],
          [{ b: "Даты рождения и имена близких во вкладке «Сегодня»" }, " — если вы вошли в "
            + "аккаунт: они хранятся в аккаунте, чтобы список был одинаковым на сайте и в "
            + "приложении. Без входа даты остаются на вашем устройстве. Имена необязательны. "
            + "Указывая дату рождения другого человека, вы подтверждаете, что вправе ею "
            + "распоряжаться. Даты удаляются кнопкой «Убрать» и вместе с аккаунтом."],
          [{ b: "Технические данные" }, " — IP-адрес, тип устройства и браузера, страницы "
            + "просмотра, источник перехода. Собираются обезличенно средствами Яндекс Метрики и "
            + "журналами сервера."],
        ],
      },
      {
        p: ["Специальные категории персональных данных (о состоянии здоровья, расовой, "
          + "национальной принадлежности, политических взглядах, религиозных убеждениях) и "
          + "биометрические данные оператор не обрабатывает. Сервис не оказывает медицинских, "
          + "психологических и финансовых услуг."],
      },
      { h2: "3. Цели обработки" },
      {
        ul: [
          ["предоставление доступа к оплаченным разделам разбора и его хранение в кабинете;"],
          ["идентификация пользователя при входе;"],
          ["направление письма с доступом, чеком и ответами на обращения;"],
          ["рассылка писем о новых разделах разбора — только тем, кто оставил почту в форме "
            + "подписки; отписаться можно ссылкой в любом письме или обращением на почту из ",
            { link: "/contacts", text: "контактов" }, ";"],
          ["исполнение требований законодательства о бухгалтерском и налоговом учёте;"],
          ["обезличенная статистика посещаемости и качества страниц."],
        ],
      },
      { h2: "4. Правовые основания" },
      {
        p: ["Обработка ведётся на основании вашего согласия, которое вы даёте, отмечая "
          + "соответствующее поле при регистрации, оплате или подписке на письма, а также на "
          + "основании договора, заключаемого акцептом ",
          { link: "/terms", text: "публичной оферты" },
          ", и требований закона (54-ФЗ, Налоговый кодекс)."],
      },
      { h2: "5. Условия и сроки" },
      {
        ul: [
          ["Данные хранятся на серверах, расположенных на территории Российской Федерации, что "
            + "соответствует части 5 статьи 18 152-ФЗ. Трансграничная передача не производится."],
          ["Почта и данные аккаунта хранятся, пока действует аккаунт, и три года после последнего "
            + "входа; документы по расчётам — пять лет, как требует бухгалтерское "
            + "законодательство."],
          ["Данные, обработка которых прекращена, уничтожаются в срок до 30 дней с момента "
            + "достижения цели или отзыва согласия."],
        ],
      },
      { h2: "6. Кому передаются данные" },
      {
        p: ["Оператор привлекает обработчиков и передаёт им только необходимый минимум: ",
          { legal: "hosting" }, " — размещение сайта и базы; ", { legal: "bank" },
          " — приём платежа и фискальный чек; ", { legal: "mailer" },
          " — доставка писем о доступе и восстановлении пароля; ООО «Яндекс» (Яндекс Метрика) — "
          + "обезличенная статистика посещений. Третьим лицам для собственных целей данные не "
          + "передаются и не продаются."],
      },
      { h2: "7. Ваши права" },
      {
        ul: [
          ["получить сведения об обработке своих данных и их копию;"],
          ["требовать уточнения, блокирования или уничтожения данных;"],
          ["отозвать согласие в любой момент;"],
          ["обжаловать действия оператора в Роскомнадзор или суд."],
        ],
      },
      {
        p: ["Для этого напишите на ", { legal: "email" }, " с адреса, указанного при регистрации. "
          + "Ответ направляется в течение 10 рабочих дней. Отзыв согласия прекращает доступ к "
          + "платным разделам, привязанным к аккаунту."],
      },
      { h2: "8. Файлы cookie и аналитика" },
      {
        p: ["Сайт использует технические cookie (сохранение входа и выбранного языка) и cookie Яндекс Метрики. "
          + "Отказаться можно настройками браузера; при отключении cookie расчёт продолжает "
          + "работать, а вход в кабинет — нет. Свободный расчёт и выбранная дата хранятся в "
          + "локальном хранилище вашего браузера; на сервер дата попадает только в двух случаях "
          + "из раздела 2 — при сохранении матрицы в кабинете и при оплате разбора."],
      },
      {
        p: ["Для оперативного обезличенного счётчика посетителей сайт хранит случайный "
          + "идентификатор браузера в локальном хранилище и отдельный случайный идентификатор "
          + "каждой вкладки — в хранилище вкладки. Они не содержат почту или дату рождения и не "
          + "связываются с аккаунтом. На сервере отметка хранится только в оперативной памяти и "
          + "удаляется не позднее чем через 90 секунд после последнего обращения вкладки."],
      },
      { h2: "9. Несовершеннолетние" },
      {
        p: ["Сервис предназначен для лиц старше 18 лет. Если данные несовершеннолетнего были "
          + "переданы без согласия законного представителя, напишите нам — мы удалим их."],
      },
      { h2: "10. Меры защиты" },
      {
        p: ["Доступ к данным ограничен кругом лиц, которым он необходим; передача идёт по HTTPS; "
          + "пароли хранятся в виде хеш-сумм; резервные копии шифруются. Об инцидентах, "
          + "затрагивающих ваши данные, оператор уведомляет в порядке, установленном 152-ФЗ."],
      },
      { h2: "11. Изменения" },
      {
        p: ["Новая редакция вступает в силу с момента публикации на этой странице. Существенные "
          + "изменения дополнительно направляются на почту пользователей с аккаунтом."],
      },
    ],
  },
  // Английская политика: тот же набор фактов, но без ссылок на 152-ФЗ — у рынка другое право.
  // Абзац о платёжных данных появляется вместе с кассой: до неё он описывал бы обработку,
  // которой нет.
  en: {
    h1: "Privacy policy",
    lead: ["Edition of ", { legal: "updated" }, ". Website: ", { legal: "site" }, "."],
    blocks: [
      { h2: "1. Who processes the data" },
      {
        p: ["The controller is ", { legal: "entity" }, ". Write to ", { mail: true },
          " with any question about your data."],
      },
      { h2: "2. Which data is processed" },
      {
        p: [{ b: "Email address and password" }, " — to create an account and to open your saved "
          + "readings from any device."],
      },
      {
        p: [{ b: "Date of birth and sex" }, " — only when you save a chart to your account. A "
          + "calculation that is not saved runs in the browser, and the date never leaves the "
          + "device."],
      },
      {
        p: [{ b: "Two dates of birth and names" }, " — for a couple compatibility reading, only "
          + "when you save the couple to your account or pay for its reading. Names are optional "
          + "and only title the reading. By entering another person's date of birth you confirm "
          + "you are entitled to share it."],
      },
      {
        p: [{ b: "Dates of birth and names of people close to you" }, " — on the “Today” tab, when you "
          + "are signed in: they are kept in your account so that the list is the same on the website "
          + "and in the app. Without an account they stay on your device. Names are optional. By "
          + "entering another person's date of birth you confirm you are entitled to share it. The "
          + "dates are deleted with “Remove” and together with the account."],
      },
      {
        only: "paid",
        p: [{ b: "Payment data" }, " — the amount, the status and the identifier of the payment. "
          + "Card details are entered on the payment provider's page and never reach this website."],
      },
      {
        p: [{ b: "Technical data" }, " — IP address, browser and pages visited, in server logs."],
      },
      { h2: "3. Why the data is processed" },
      {
        p: ["To open your saved readings, to send service emails about your account and password "
          + "recovery, and to keep the service secure."],
      },
      { h2: "4. Legal basis" },
      {
        p: ["Performance of what you asked the service to do, the legitimate interest in keeping "
          + "the service running and secure, and consent where it is asked for explicitly."],
      },
      { h2: "5. How long the data is kept" },
      {
        p: ["Account data is kept while the account exists. Server logs are kept for up to 12 "
          + "months."],
      },
      { h2: "6. Who else receives the data" },
      {
        only: "free",
        p: ["The email delivery service (to send service emails) and the hosting provider. They "
          + "receive only what their task requires."],
      },
      {
        only: "paid",
        p: ["The payment provider (to process a payment), the email delivery service (to send "
          + "service emails) and the hosting provider. They receive only what their task requires."],
      },
      { h2: "7. Your rights" },
      {
        p: ["You may ask for a copy of your data, for a correction or for deletion of the "
          + "account, and you may withdraw consent. Requests are sent to ", { mail: true },
          " and are answered within 30 days."],
      },
      { h2: "8. Cookies and analytics" },
      {
        p: ["The website sets technical cookies for the session and your selected language. Analytics, if enabled, "
          + "receives no date of birth: the fields that could carry it are filtered out before an "
          + "event is sent."],
      },
      { h2: "9. Children" },
      {
        p: ["The service is not intended for children under 16. If such an account is found, it "
          + "is deleted at the request of a parent or guardian."],
      },
      { h2: "10. Security" },
      {
        p: ["Passwords are stored as hashes, the connection is encrypted, and access to the "
          + "database is limited to the service itself."],
      },
      { h2: "11. Changes" },
      {
        p: ["A new edition of this policy is published on this page. What the service is and how "
          + "it may be used is set out in the ", { link: "/terms", text: "terms of service" }, "."],
      },
    ],
  },
};
