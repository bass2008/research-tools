import type { LegalDocs } from "./types";

export const PRIVACY: LegalDocs = {
  ru: {
    h1: "Политика обработки персональных данных",
    lead: [
      "Редакция от ", { legal: "updated" }, ". Действует для сайта по адресам ", { legal: "site" },
      " и мобильного приложения Arcana Sense.",
    ],
    blocks: [
      { h2: "1. Оператор" },
      {
        p: ["Оператором персональных данных является ", { legal: "entity" }, ", ИНН ",
          { legal: "inn" }, ", ОГРНИП ", { legal: "ogrnip" },
          ". Ответственный за организацию обработки персональных данных — оператор; адрес для "
          + "обращений по вопросам обработки данных: ", { legal: "email" }, "."],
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
          [{ b: "Идентификатор VK ID, почта, имя, фото, дата рождения и пол из VK ID" }, " — если вы входите "
            + "через VK ID: по идентификатору сервис узнаёт ваш аккаунт, имя и фото показывает в кабинете. "
            + "Дату рождения и пол сервис сразу после входа предлагает сохранить как вашу дату и создать по ним "
            + "матрицу. Обе отметки стоят заранее; если снять обе, дата из VK в расчёты не попадает. Пароль от VK "
            + "сервис не получает."],
          [{ b: "Идентификатор Google и почта из Google" }, " — если вы входите через Google или привязали его "
            + "в кабинете (вход доступен за пределами России): по идентификатору сервис узнаёт ваш аккаунт, почту "
            + "показывает в разделе «Способы входа». Пароль от Google сервис не получает. Отвязать Google можно там же."],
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
          [{ b: "Данные установки приложения" }, " — случайный номер установки, версия приложения, магазин, "
            + "из которого оно установлено, идентификатор устройства в AppMetrica (в версии из Google Play — "
            + "также в Firebase) и страна по IP-адресу. Нужны, чтобы считать установки и визиты; у вошедших "
            + "привязываются к аккаунту и удаляются вместе с ним."],
          [{ b: "Статистика использования приложения" }, " — какие экраны открыты (без номеров разборов), "
            + "вход, выбор языка, открытие оплаты и её итог с суммой покупки. Собирается средствами AppMetrica, "
            + "в версии из Google Play — также Firebase. Рекламный идентификатор и местоположение не собираются."],
          [{ b: "Отчёты о сбоях" }, " — при ошибке сайт и приложение отправляют тип и версию браузера или "
            + "модель устройства, версию операционной системы и приложения, адрес страницы без параметров и "
            + "стек ошибки. Почта, даты рождения и параметры адресов удаляются до отправки."],
          [{ b: "Напоминание и виджет" }, " — тема дня для уведомления и виджета приложения считается на "
            + "устройстве, расписание хранится там же: для них на сервер ничего не передаётся. Разрешение на "
            + "уведомления запрашивается только при включении напоминания."],
          [{ b: "Страна визита" }, " — страна, определённая по IP-адресу базой ",
            { out: "https://db-ip.com", text: "IP Geolocation by DB-IP" }, " (лицензия CC BY 4.0). У вошедших "
            + "в аккаунт хранится страна последнего визита и список визитов: страна, идентификатор "
            + "браузера Яндекс Метрики, если она доступна, сайт и время. Сам IP-адрес в аккаунте не "
            + "хранится. По стране сервер также решает, доступен ли вход через иностранные сервисы. "
            + "Удаляется вместе с аккаунтом."],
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
          ["обезличенная статистика посещаемости и качества страниц, статистика использования приложения;"],
          ["поиск и исправление ошибок в работе сайта и приложения."],
        ],
      },
      { h2: "4. Правовые основания" },
      {
        p: ["Данные, без которых нельзя открыть аккаунт, войти, выполнить заказ и выдать чек, "
          + "обрабатываются для заключения и исполнения договора, заключаемого акцептом ",
          { link: "/terms", text: "публичной оферты" },
          " (пункт 5 части 1 статьи 6 152-ФЗ), и по требованиям закона (54-ФЗ, Налоговый кодекс). "
          + "Отдельное согласие для этого не требуется. Согласие нужно только на рассылку писем о новых "
          + "разделах: его дают отдельно, в форме подписки."],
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
            + "достижения цели, удаления аккаунта или отзыва согласия на рассылку."],
        ],
      },
      { h2: "6. Кому передаются данные" },
      {
        p: ["Оператор привлекает обработчиков и передаёт им только необходимый минимум: ",
          { legal: "hosting" }, " — размещение сайта и базы; ", { legal: "bank" },
          " — приём платежа и фискальный чек; ", { legal: "mailer" },
          " — доставка писем о доступе и восстановлении пароля; ООО «Яндекс» (Яндекс Метрика) — "
          + "обезличенная статистика посещений; сервис AppMetrica — статистика использования приложения; "
          + "Google LLC (Firebase) — то же в версии приложения из Google Play; сервис сбора отчётов об ошибках — "
          + "отчёты о сбоях сайта и приложения; ООО «ВК» (VK ID) — вход через VK ID и Mail: по нажатию "
          + "кнопки вход продолжается на сайте VK; Google LLC — вход через Google за пределами "
          + "России: кнопка загружается с серверов Google, сервис получает от Google идентификатор и почту и не "
          + "передаёт Google ваших данных. Третьим лицам для собственных целей данные не передаются и не продаются."],
      },
      { h2: "7. Ваши права" },
      {
        ul: [
          ["получить сведения об обработке своих данных и их копию;"],
          ["требовать уточнения, блокирования или уничтожения данных;"],
          ["отозвать согласие на рассылку в любой момент;"],
          ["обжаловать действия оператора в Роскомнадзор или суд."],
        ],
      },
      {
        p: ["Для этого напишите на ", { legal: "email" }, " с адреса, указанного при регистрации. "
          + "Ответ направляется в течение 10 рабочих дней. Уничтожение данных аккаунта прекращает "
          + "доступ к платным разделам, привязанным к нему."],
      },
      {
        p: ["Удалить аккаунт можно и самостоятельно — кнопкой «Удалить аккаунт» в настройках приложения или "
          + "в кабинете на сайте. Все входы сразу завершаются; 30 дней аккаунт можно восстановить, затем его "
          + "данные удаляются или обезличиваются, кроме документов по расчётам, которые хранятся по закону."],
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
      { h2: "12. Приложение в Google Play и App Store" },
      {
        p: ["Разработчик приложения Arcana Sense в Google Play и App Store и продавец покупок в нём через Google Play с "
          + "аккаунтом не из России и через App Store — ", { legal: "playSeller" }, ", физическое лицо, ",
          { legal: "playAddress" }, ". Связь: ", { mail: true }, ". Условия таких покупок — ",
          { link: "/app-purchase-terms", text: "условия покупок в магазинах приложений" }, "."],
      },
      {
        ul: [
          ["Платёж принимает магазин: данные карты и платёжный адрес получают Google или Apple и обрабатывают их по "
            + "своим политикам (", { out: "https://policies.google.com/privacy", text: "Google" }, ", ",
            { out: "https://www.apple.com/legal/privacy/", text: "Apple" }, "); нам они не передаются."],
          ["От магазина мы получаем сведения о покупке: какой товар куплен, её состояние (оплачена, отменена, "
            + "возвращена), срок подписки, сумму и валюту платежа и налог в ней. С аккаунтом Arcana Sense покупку "
            + "связывает обезличенный идентификатор, который приложение передаёт магазину при оплате."],
          ["Страну аккаунта Google Play приложение узнаёт у Google Play, чтобы выбрать способ оплаты; "
            + "она не сохраняется."],
          ["Магазин рассчитывает налог, положенный в стране покупателя, и рассматривает запросы о возврате по "
            + "своим правилам."],
        ],
      },
    ],
  },
  // Перевод российской политики: оператор один на оба домена и все языки.
  en: {
    h1: "Personal data processing policy",
    lead: [
      "Edition of ", { legal: "updated" }, ". It applies to the website at ", { legal: "site" },
      " and the Arcana Sense mobile app. This is a translation of the Russian policy; if the versions differ, the Russian one prevails.",
    ],
    blocks: [
      { h2: "1. Operator" },
      {
        p: ["The operator of personal data is ", { legal: "entity" }, ", Tax ID (INN) ",
          { legal: "inn" }, ", registration number (OGRNIP) ", { legal: "ogrnip" },
          ". The person responsible for organising the processing of personal data is the operator; address "
          + "for questions about data processing: ", { legal: "email" }, "."],
      },
      {
        p: ["The policy is drawn up in accordance with Federal Law No. 152-FZ of 27 July 2006 "
          + "“On Personal Data” and sets out how data is processed and how it is kept secure."],
      },
      { h2: "2. What data is processed" },
      {
        ul: [
          [{ b: "Email address" }, " — when you get access to paid sections, register an account, "
            + "subscribe to emails about new sections of the reading or write to us."],
          [{ b: "Password" }, " as an irreversible hash — if you created an account. The password "
            + "itself is not stored."],
          [{ b: "VK ID identifier, email, name, photo, birth date and sex from VK ID" }, " — if you sign in with "
            + "VK ID: the identifier lets the service recognise your account, the name and photo are shown in the "
            + "account. Right after sign-in the service offers to save the birth date and sex as your date and to "
            + "create a chart from them. Both boxes are ticked in advance; if you untick both, the VK date does not "
            + "reach the calculations. The service never receives your VK password."],
          [{ b: "Google identifier and email from Google" }, " — if you sign in with Google or link it in your "
            + "account (available outside Russia): the identifier lets the service recognise your account, the email "
            + "is shown under “Sign-in methods”. The service never receives your Google password. Google can be "
            + "unlinked there as well."],
          [{ b: "Date of birth and sex" }, " — in two cases, both on your action: if you pressed "
            + "“Save the matrix to your account” and if you paid for a reading — the payment is tied "
            + "to a specific date, otherwise there would be nothing to open. A free calculation runs "
            + "in your browser: the date of birth is not sent to the server, does not appear in the "
            + "address of the payment page and is not passed to the payment provider or to analytics "
            + "systems."],
          [{ b: "Dates of birth of two people and their names" }, " — for a couple compatibility "
            + "reading, also only on your action: when you save the couple to your account and when "
            + "you pay for its reading. Names are optional and only label the reading. By entering "
            + "another person's date of birth you confirm that you have the right to use it. A "
            + "calculation without saving runs in the browser; only the numbers of the couple's "
            + "matrix are sent to the server."],
          [{ b: "Dates of birth and names of close people in the “Today” tab" }, " — if you are "
            + "signed in: they are stored in the account so that the list is the same on the website "
            + "and in the app. Without signing in the dates stay on your device. Names are optional. "
            + "By entering another person's date of birth you confirm that you have the right to use "
            + "it. The dates are deleted with the “Remove” button and together with the account."],
          [{ b: "Technical data" }, " — IP address, type of device and browser, pages viewed, "
            + "referral source. They are collected without identifying you, by Yandex Metrica and "
            + "the server logs."],
          [{ b: "App installation data" }, " — a random installation number, the app version, the store it was "
            + "installed from, the device identifier in AppMetrica (in the Google Play version — also in Firebase) "
            + "and the country from the IP address. They are used to count installations and visits; for "
            + "signed-in users they are linked to the account and deleted together with it."],
          [{ b: "App usage statistics" }, " — which screens are opened (without reading numbers), sign-in, the "
            + "chosen language, opening a payment and its outcome with the purchase amount. Collected by "
            + "AppMetrica, in the Google Play version — also by Firebase. The advertising identifier and location "
            + "are not collected."],
          [{ b: "Crash reports" }, " — on an error the website and the app send the browser type and version "
            + "or the device model, the operating system and app versions, the page address without parameters "
            + "and the error stack. Email addresses, dates of birth and address parameters are removed before "
            + "sending."],
          [{ b: "Reminder and widget" }, " — the theme of the day for the app's notification and widget is "
            + "worked out on the device, and the schedule is kept there too: nothing is sent to the server for "
            + "them. Permission for notifications is asked only when you turn the reminder on."],
          [{ b: "Visit country" }, " — the country determined from the IP address with ",
            { out: "https://db-ip.com", text: "IP Geolocation by DB-IP" }, " (CC BY 4.0 license). For signed-in "
            + "users the account keeps the country of the last visit and a list of visits: country, the "
            + "Yandex Metrica browser identifier when Metrica is available, site and time. The IP address "
            + "itself is not stored in the account. The server also uses the country to decide whether "
            + "sign-in with foreign services is available. It is deleted together with the account."],
        ],
      },
      {
        p: ["The operator does not process special categories of personal data (about health, race, "
          + "nationality, political views, religious beliefs) or biometric data. The service does not "
          + "provide medical, psychological or financial services."],
      },
      { h2: "3. Purposes of processing" },
      {
        ul: [
          ["giving access to the paid sections of the reading and keeping it in the account;"],
          ["identifying the user at sign-in;"],
          ["sending the email with access, the receipt and answers to requests;"],
          ["sending emails about new sections of the reading — only to those who left their email "
            + "in the subscription form; you can unsubscribe with the link in any email or by writing "
            + "to the address in the ", { link: "/contacts", text: "contacts" }, ";"],
          ["meeting the requirements of the law on accounting and taxes;"],
          ["statistics of visits and page quality that do not identify you, app usage statistics;"],
          ["finding and fixing errors in the website and the app."],
        ],
      },
      { h2: "4. Legal grounds" },
      {
        p: ["The data without which an account cannot be opened, a sign-in made, an order carried out "
          + "and a receipt issued is processed to conclude and perform the contract concluded by "
          + "accepting the ", { link: "/terms", text: "public offer" },
          " (item 5 of part 1 of Article 6 of 152-FZ), and under the requirements of the law (54-FZ, "
          + "the Tax Code). No separate consent is needed for this. Consent is needed only for emails "
          + "about new sections: it is given separately, in the subscription form."],
      },
      { h2: "5. Conditions and periods" },
      {
        ul: [
          ["The data is stored on servers located in the Russian Federation, as required by part 5 "
            + "of Article 18 of 152-FZ. No cross-border transfer takes place."],
          ["The email and account data are kept while the account exists and for three years after "
            + "the last sign-in; payment documents — for five years, as the accounting law requires."],
          ["Data whose processing has stopped is destroyed within 30 days after the purpose is "
            + "reached, the account is deleted or the consent to emails is withdrawn."],
        ],
      },
      { h2: "6. Who receives the data" },
      {
        p: ["The operator engages processors and passes them only the minimum needed: ",
          { legal: "hosting" }, " — hosting of the website and the database; ", { legal: "bank" },
          " — receiving the payment and the fiscal receipt; ", { legal: "mailer" },
          " — delivering emails about access and password recovery; Yandex LLC (Yandex Metrica) — "
          + "statistics of visits that do not identify you; the AppMetrica service — app usage statistics; "
          + "Google LLC (Firebase) — the same in the Google Play version of the app; an error reporting service — "
          + "crash reports of the website and the app; VK LLC (VK ID) — sign-in with VK ID and Mail: "
          + "after the button is pressed, the sign-in continues on the VK website; Google LLC — sign-in with Google "
          + "outside Russia: the button loads from Google servers, the service receives your identifier and email "
          + "from Google and passes none of your data to Google. The data is not passed or sold to third parties "
          + "for their own purposes."],
      },
      { h2: "7. Your rights" },
      {
        ul: [
          ["to receive information about the processing of your data and a copy of it;"],
          ["to demand that the data be corrected, blocked or destroyed;"],
          ["to withdraw your consent to emails at any time;"],
          ["to appeal against the operator's actions to Roskomnadzor or a court."],
        ],
      },
      {
        p: ["To do so, write to ", { legal: "email" }, " from the address given at registration. The "
          + "answer is sent within 10 business days. Destroying the account data ends access to the "
          + "paid sections tied to it."],
      },
      {
        p: ["You can also delete the account yourself with the “Delete account” button in the app settings or "
          + "in your account on the website. All sign-ins end at once; for 30 days the account can be restored, "
          + "then its data is deleted or anonymised, except payment documents that the law requires to keep."],
      },
      { h2: "8. Cookies and analytics" },
      {
        p: ["The website uses technical cookies (keeping you signed in and the chosen language) and "
          + "Yandex Metrica cookies. You can refuse them in the browser settings; with cookies "
          + "disabled the calculation keeps working, but signing in does not. A free calculation and "
          + "the chosen date are kept in your browser's local storage; the date reaches the server "
          + "only in the two cases of section 2 — when you save the matrix to your account and when "
          + "you pay for a reading."],
      },
      {
        p: ["For a live visitor count that does not identify you, the website keeps a random browser "
          + "identifier in local storage and a separate random identifier of each tab in the tab's "
          + "storage. They contain no email or date of birth and are not linked to the account. On "
          + "the server the mark is kept only in memory and deleted no later than 90 seconds after "
          + "the tab's last request."],
      },
      { h2: "9. Minors" },
      {
        p: ["The service is intended for people over 18. If a minor's data was passed without the "
          + "consent of a legal representative, write to us and we will delete it."],
      },
      { h2: "10. Security measures" },
      {
        p: ["Access to the data is limited to the people who need it; data is transferred over HTTPS; "
          + "passwords are stored as hashes; backups are encrypted. The operator notifies about "
          + "incidents affecting your data in the manner set by 152-FZ."],
      },
      { h2: "11. Changes" },
      {
        p: ["A new edition comes into force when it is published on this page. Significant changes are "
          + "also sent to the email of users with an account."],
      },
      { h2: "12. The app on Google Play and the App Store" },
      {
        p: ["The developer of the Arcana Sense app on Google Play and the App Store and the seller of purchases in it "
          + "through Google Play with an account outside Russia and through the App Store is ", { legal: "playSeller" },
          ", a natural person, ", { legal: "playAddress" }, ". Contact: ", { mail: true }, ". Such purchases follow the ",
          { link: "/app-purchase-terms", text: "app store purchase terms" }, "."],
      },
      {
        ul: [
          ["The store takes the payment: Google or Apple receives the card details and the billing address and "
            + "processes them under its own policy (", { out: "https://policies.google.com/privacy", text: "Google" },
            ", ", { out: "https://www.apple.com/legal/privacy/", text: "Apple" }, "); they are not passed to us."],
          ["From the store we receive the facts of the purchase: which product was bought, its state (paid, cancelled, "
            + "refunded), the subscription period, the amount and currency paid and the tax in it. The purchase is "
            + "linked to the Arcana Sense account by an anonymised identifier the app passes to the store at payment."],
          ["The app asks Google Play for the country of the Google Play account to choose the way of payment; the "
            + "country is not stored."],
          ["The store calculates the tax due in the buyer's country and handles refund requests by its own rules."],
        ],
      },
    ],
  },
};
