import type { Phrase, PhraseFn } from "./index";

export const pay = {
  regionUnavailable: {
    ru: "На данный момент нет доступной оплаты для вашего региона",
    en: "There are currently no payment methods available for your region",
  } satisfies Phrase,
  paymentMethod: { ru: "Способ оплаты", en: "Payment method" } satisfies Phrase,
  tbank: { ru: "Т-Банк", en: "T-Bank" } satisfies Phrase,
  tbankSub: { ru: "карты российских банков", en: "cards issued in Russia" } satisfies Phrase,
  robokassa: { ru: "Робокасса", en: "Robokassa" } satisfies Phrase,
  robokassaSub: { ru: "карты зарубежных банков", en: "cards issued outside Russia" } satisfies Phrase,
  recommended: { ru: "рекомендуем", en: "recommended" } satisfies Phrase,
  methodFor: {
    ru: (country: string) => `Ваша страна определена как ${country}. Для вас рекомендуемый способ оплаты:`,
    en: (country: string) => `Your country is detected as ${country}. Recommended payment method for you:`,
  } satisfies PhraseFn<[string]>,
  methodRecommended: { ru: "Рекомендуемый способ оплаты:", en: "Recommended payment method:" } satisfies Phrase,
  mock: { ru: "Тестовая оплата", en: "Test payment" } satisfies Phrase,
  /** Общий API сейчас считает цены в копейках. Переключение языка не меняет валюту. */
  currency: { ru: "₽", en: "₽" } satisfies Phrase,
  priceFormat: {
    ru: (amount: string) => `${amount} ₽`,
    en: (amount: string) => `${amount} ₽`,
  } satisfies PhraseFn<[string]>,
  forever: { ru: "навсегда", en: "forever" } satisfies Phrase,
  forMonth: { ru: "на месяц", en: "for a month" } satisfies Phrase,
  forMonths: {
    ru: (n: number) => `на ${n} ${n < 5 ? "месяца" : "месяцев"}`,
    en: (n: number) => `for ${n} months`,
  } satisfies PhraseFn<[number]>,
  forDays: {
    ru: (n: number) => `на ${n} дней`,
    en: (n: number) => `for ${n} days`,
  } satisfies PhraseFn<[number]>,
  betterValue: { ru: "выгоднее", en: "better value" } satisfies Phrase,
  subscription: { ru: "Подписка", en: "Subscription" } satisfies Phrase,
  pageTitle: { ru: "Оплата разбора", en: "Paying for the reading" } satisfies Phrase,
  pageDescription: {
    ru: "Оплата полного разбора матрицы судьбы: 22 раздела по вашей дате рождения.",
    en: "Paying for the full destiny matrix reading: 22 sections for your date of birth.",
  } satisfies Phrase,
  tariffTitle: {
    ru: (name: string, price: string) => `Оплата тарифа «${name}» — ${price}`,
    en: (name: string, price: string) => `Paying for the “${name}” plan — ${price}`,
  } satisfies PhraseFn<[string, string]>,
  tariffDescription: {
    ru: (name: string, price: string, period: string) => `${name}: ${price}, ${period}.`,
    en: (name: string, price: string, period: string) => `${name}: ${price}, ${period}.`,
  } satisfies PhraseFn<[string, string, string]>,
  checkFailed: {
    ru: "Не удалось проверить доступ.",
    en: "The access could not be checked.",
  } satisfies Phrase,
  anyDates: { ru: "Любое число дат", en: "Any number of dates" } satisfies Phrase,
  oneDate: { ru: "Одна дата", en: "One date" } satisfies Phrase,
  onePairCap: { ru: "Одна пара", en: "One couple" } satisfies Phrase,
  singleTitle: { ru: "Полный разбор одной даты", en: "Full reading for one date" } satisfies Phrase,
  pairTitle: { ru: "Совместимость пары", en: "Couple compatibility" } satisfies Phrase,
  onePayment: { ru: "один платёж", en: "one payment" } satisfies Phrase,
  // тарифная карточка
  allSections: { ru: "Все 22 раздела автоматического разбора", en: "All 22 sections of the automatic reading" } satisfies Phrase,
  unlimitedDates: { ru: "Любое число дат рождения", en: "Any number of birth dates" } satisfies Phrase,
  singleDate: { ru: "Одна дата рождения", en: "One date of birth" } satisfies Phrase,
  storedInAccount: { ru: "Матрицы хранятся в кабинете", en: "Matrices are kept in your account" } satisfies Phrase,
  noSubscription: { ru: "Один платёж, без подписки", en: "One payment, no subscription" } satisfies Phrase,
  opensAtOnce: { ru: "Открывается мгновенно после оплаты", en: "Opens instantly after payment" } satisfies Phrase,
  downloadsAsPdf: { ru: "Скачивается в PDF и остаётся у вас", en: "Downloads as a PDF and stays with you" } satisfies Phrase,
  allReadings: { ru: "Все разделы автоматических разборов: личных и пары", en: "Every section of automatic readings: personal and couple" } satisfies Phrase,
  unlimitedReadings: { ru: "Любые даты рождения и пары", en: "Any dates of birth and couples" } satisfies Phrase,
  pairSections: { ru: "Все сферы автоматического разбора совместимости", en: "Every sphere of the automatic compatibility reading" } satisfies Phrase,
  pairDates: { ru: "Одна пара — две даты рождения", en: "One couple — two dates of birth" } satisfies Phrase,
  chooseTitle: { ru: "Что покупаем", en: "What would you like to buy" } satisfies Phrase,
  openedFor: {
    ru: (period: string) => `Открыто ${period}, дальше закрывается`,
    en: (period: string) => `Open ${period}, then it closes`,
  } satisfies PhraseFn<[string]>,
  noAutomaticCharges: {
    ru: "Без автосписаний",
    en: "No automatic charges",
  } satisfies Phrase,
  buyFor: {
    ru: (price: string) => `Купить за ${price}`,
    en: (price: string) => `Buy for ${price}`,
  } satisfies PhraseFn<[string]>,
  priceBeingUpdated: { ru: "уточняется", en: "being updated" } satisfies Phrase,
  freeWord: { ru: "бесплатно", en: "free" } satisfies Phrase,
  openBySubscription: { ru: "открыт по вашей подписке", en: "open with your subscription" } satisfies Phrase,
};

export const payForm = {
  appSignIn: {
    ru: "Один аккаунт для сайта и приложения. Войдите, чтобы купить: разбор сохранится в кабинете.",
    en: "One account for the website and app. Sign in to buy: the reading is kept in your account.",
  } satisfies Phrase,
  appSignInAction: { ru: "Войти", en: "Sign in" } satisfies Phrase,
  anyDates: { ru: "любое число дат", en: "any number of dates" } satisfies Phrase,
  oneDate: { ru: "одна дата", en: "one date" } satisfies Phrase,
  onePair: { ru: "одна пара", en: "one couple" } satisfies Phrase,
  manyPlansPair: {
    ru: "Разбор пары открывает все сферы совместимости этой пары, подписка — все разборы сайта на срок.",
    en: "The couple reading opens every sphere for this couple; the subscription opens every reading on the site for its term.",
  } satisfies Phrase,
  subscribedTitle: { ru: "Подписка действует", en: "Your subscription is active" } satisfies Phrase,
  subscribedUntil: {
    ru: (date: string) => `До ${date} все разборы открыты — покупать ничего не нужно.`,
    en: (date: string) => `Until ${date} every reading is open — there is nothing to buy.`,
  } satisfies PhraseFn<[string]>,
  openMyReading: { ru: "Открыть мой разбор", en: "Open my reading" } satisfies Phrase,
  openCompatibility: { ru: "Посчитать совместимость", en: "Calculate compatibility" } satisfies Phrase,
  anyReadings: { ru: "все разборы: даты и пары", en: "all readings: dates and couples" } satisfies Phrase,
  noPairChosen: { ru: "Пара не выбрана", en: "No couple chosen" } satisfies Phrase,
  noPairHint: {
    ru: "Сначала посчитайте совместимость — платёж откроет эту пару.",
    en: "Calculate the compatibility first — the payment will unlock that couple.",
  } satisfies Phrase,
  storedInAccount: { ru: "матрицы хранятся в кабинете", en: "matrices are kept in your account" } satisfies Phrase,
  noSubscription: {
    ru: "без подписки: открыт в аккаунте и скачивается в PDF",
    en: "no subscription: open in your account and downloadable as a PDF",
  } satisfies Phrase,
  openedUntil: {
    ru: (period: string) => `открыто ${period}, потом закрывается`,
    en: (period: string) => `open ${period}, then it closes`,
  } satisfies PhraseFn<[string]>,
  whatWeBuy: { ru: "Что покупаем", en: "What you are buying" } satisfies Phrase,
  manyPlans: {
    ru: "Все 22 раздела разбора открывает любой из тарифов — разница в числе дат и сроке.",
    en: "Every plan opens all 22 sections — they differ in the number of dates and in the term.",
  } satisfies Phrase,
  onePlan: {
    ru: (price: string) => `Все 22 раздела разбора по одной дате рождения. Стоимость — ${price}, `
      + "один платёж без подписки; разбор скачивается в PDF.",
    en: (price: string) => `All 22 sections of the reading for one date of birth. The price is ${price}, `
      + "one payment with no subscription; the reading downloads as a PDF.",
  } satisfies PhraseFn<[string]>,
  onePlanPair: {
    ru: (price: string) => `Все сферы разбора совместимости для одной пары. Стоимость — ${price}, `
      + "один платёж без подписки; разбор скачивается в PDF.",
    en: (price: string) => `Every sphere of the compatibility reading for one couple. The price is ${price}, `
      + "one payment with no subscription; the reading downloads as a PDF.",
  } satisfies PhraseFn<[string]>,
  onePlanAll: {
    ru: (price: string, period: string, everything: boolean) => (everything
      ? `Все разделы личных разборов и разборов пары — для любых дат и пар ${period}. `
      : `Все 22 раздела разбора — для любых дат ${period}. `)
      + `Стоимость — ${price}, без автосписаний.`,
    en: (price: string, period: string, everything: boolean) => (everything
      ? `All sections of personal and couple readings, for any dates and couples, ${period}. `
      : `All 22 sections of the reading, for any dates, ${period}. `)
      + `The price is ${price}, with no automatic charges.`,
  } satisfies PhraseFn<[string, string, boolean]>,
  planGroup: { ru: "Тариф", en: "Plan" } satisfies Phrase,
  paymentOpens: { ru: "Платёж откроет", en: "The payment opens" } satisfies Phrase,
  checkingDate: { ru: "Проверяем дату…", en: "Checking the date…" } satisfies Phrase,
  checkingLink: {
    ru: "Проверяем дату из ссылки в вашем кабинете…",
    en: "Checking the date from the link in your account…",
  } satisfies Phrase,
  loginForDate: {
    ru: "Эта дата сохранена в аккаунте —",
    en: "This date is saved in an account —",
  } satisfies Phrase,
  loginForDateTail: {
    ru: ", чтобы открыть именно её. Другую дату можно",
    en: " to open that one. Another date can be",
  } satisfies Phrase,
  pickWithoutLogin: { ru: "выбрать без входа", en: "chosen without signing in" } satisfies Phrase,
  loginForPair: {
    ru: "Эта пара сохранена в аккаунте —",
    en: "This couple is saved in an account —",
  } satisfies Phrase,
  loginForPairTail: {
    ru: ", чтобы открыть именно её. Другую пару можно",
    en: " to open that one. Another couple can be",
  } satisfies Phrase,
  calcOnHome: { ru: "посчитать на главной", en: "calculated on the home page" } satisfies Phrase,
  alreadyOpen: {
    ru: (label: string) => `Разбор «${label}» уже открыт — второй раз платить не нужно.`,
    en: (label: string) => `The “${label}” reading is already open — no need to pay again.`,
  } satisfies PhraseFn<[string]>,
  openReading: { ru: "Открыть разбор", en: "Open the reading" } satisfies Phrase,
  willOpen: {
    ru: (label: string) => `Откроется «${label}».`,
    en: (label: string) => `“${label}” will open.`,
  } satisfies PhraseFn<[string]>,
  emailLabel: { ru: "Почта для доступа", en: "Email for access" } satisfies Phrase,
  signedInAs: {
    ru: (email: string) => `Вы вошли как ${email}: покупка будет в этом аккаунте.`,
    en: (email: string) => `You are signed in as ${email}: the purchase goes to this account.`,
  } satisfies PhraseFn<[string]>,
  passwordKnown: { ru: "Пароль этого аккаунта", en: "Password of this account" } satisfies Phrase,
  passwordNew: { ru: "Пароль для входа", en: "Password to sign in" } satisfies Phrase,
  passwordPlaceholderKnown: { ru: "ваш пароль", en: "your password" } satisfies Phrase,
  passwordPlaceholderNew: {
    ru: (min: number) => `не короче ${min} знаков`,
    en: (min: number) => `at least ${min} characters`,
  } satisfies PhraseFn<[number]>,
  accountExists: {
    ru: "На эту почту уже есть аккаунт — нужен его пароль. Забыли?",
    en: "There is already an account for this email — its password is needed. Forgotten it?",
  } satisfies Phrase,
  restorePassword: { ru: "Восстановить пароль", en: "Reset the password" } satisfies Phrase,
  newPairHint: {
    ru: "С этой почтой и паролем вход работает с любого устройства. На эту почту придёт письмо о покупке.",
    en: "This email and password sign you in from any device. A receipt will be sent to this address.",
  } satisfies Phrase,
  termsByPaying: { ru: "Нажимая «Оплатить», вы принимаете", en: "By paying, you accept the" } satisfies Phrase,
  consentTerms: { ru: "оферту", en: "offer" } satisfies Phrase,
  consentAnd: { ru: "и", en: "and the" } satisfies Phrase,
  consentRefund: { ru: "условия возврата", en: "refund policy" } satisfies Phrase,
  policyAcc: { ru: "политику обработки персональных данных", en: "privacy policy" } satisfies Phrase,
  preparing: { ru: "Готовим форму…", en: "Preparing the form…" } satisfies Phrase,
  processing: { ru: "Проводим платёж…", en: "Processing the payment…" } satisfies Phrase,
  payButton: {
    ru: (price: string, target: string) => `Оплатить ${price}${target}`,
    en: (price: string, target: string) => `Pay ${price}${target}`,
  } satisfies PhraseFn<[string, string]>,
  signedIntoExisting: {
    ru: (email: string) => `Аккаунт на ${email} уже был — мы вошли в него, новый не создавали. `
      + "Тариф начислен ему, поэтому в кабинете видны прежние матрицы и платежи.",
    en: (email: string) => `An account for ${email} already existed — we signed into it instead of `
      + "creating a new one. The plan went to that account, so your earlier matrices and payments are there.",
  } satisfies PhraseFn<[string]>,
  errors: {
    refunded: {
      ru: "Этот платёж возвращён: доступ по нему закрыт.",
      en: "This payment was refunded: the access it opened is closed.",
    } satisfies Phrase,
    otherAccount: {
      ru: (email: string) => `Вы вошли как ${email}: покупка будет в этом аккаунте. Чтобы `
        + "оплатить на другую почту, сначала выйдите из аккаунта.",
      en: (email: string) => `You are signed in as ${email}: the purchase goes to this account. To `
        + "pay with another address, sign out first.",
    } satisfies PhraseFn<[string]>,
    shortPassword: {
      ru: (min: number) => `Пароль для входа — не короче ${min} знаков.`,
      en: (min: number) => `The password has to be at least ${min} characters long.`,
    } satisfies PhraseFn<[number]>,
    noDate: {
      ru: "Сначала введите дату рождения — платёж открывает конкретную дату.",
      en: "Enter a date of birth first — a payment opens one specific date.",
    } satisfies Phrase,
    wrongPassword: {
      ru: "На эту почту уже есть аккаунт, и этот пароль к нему не подошёл. Введите пароль "
        + "аккаунта или восстановите его — ссылка «Восстановить пароль» под формой. "
        + "Тариф начислится этому аккаунту.",
      en: "There is already an account for this email and the password did not match. Enter the "
        + "account password or reset it — the “Reset the password” link is under the form. "
        + "The plan will go to that account.",
    } satisfies Phrase,
    notCharged: {
      ru: " Платёж не прошёл — деньги не списаны.",
      en: " The payment did not go through — nothing was charged.",
    } satisfies Phrase,
    sessionExpired: {
      ru: "Сессия истекла — введите пароль аккаунта ещё раз.",
      en: "The session has expired — enter the account password again.",
    } satisfies Phrase,
    noAnswer: {
      ru: "Ответ от сервера не дошёл. Если платёж всё же прошёл, разбор уже открыт — "
        + "обновите страницу; второй раз за ту же дату списать не получится.",
      en: "No answer came back from the server. If the payment did go through, the reading is "
        + "already open — refresh the page; the same date cannot be charged twice.",
    } satisfies Phrase,
    generic: {
      ru: "Что-то пошло не так. Попробуйте ещё раз.",
      en: "Something went wrong. Please try again.",
    } satisfies Phrase,
  },
};

export const payResult = {
  invoiceGone: {
    ru: "Счёт больше не действует — оплату можно начать заново.",
    en: "The invoice is no longer valid — the payment can be started again.",
  } satisfies Phrase,
  guestHint: {
    ru: "Чтобы открыть покупку в этом окне, войдите в аккаунт, на который её оформляли. "
      + "В окне браузера, где вы оформляли заказ, вход уже выполнен.",
    en: "To open the purchase in this window, sign in to the account you paid from. "
      + "In the browser window where you placed the order, you are already signed in.",
  } satisfies Phrase,
  signInToOpen: { ru: "Войти и открыть", en: "Sign in and open" } satisfies Phrase,
  noServer: { ru: "Сервер не ответил.", en: "The server did not answer." } satisfies Phrase,
  accessOpen: { ru: "Доступ открыт", en: "Access is open" } satisfies Phrase,
  paidSaved: {
    ru: "Платёж прошёл, разбор сохранён в кабинете.",
    en: "The payment went through and the reading is saved in your account.",
  } satisfies Phrase,
  openFull: { ru: "Открыть полный разбор", en: "Open the full reading" } satisfies Phrase,
  subscriptionPaid: {
    ru: (until: string) => `Платёж прошёл: подписка действует${until ? ` до ${until}` : ""}, все разборы открыты.`,
    en: (until: string) => `The payment went through: the subscription is active${until ? ` until ${until}` : ""}, every reading is open.`,
  } satisfies PhraseFn<[string]>,
  calculate: { ru: "Рассчитать разбор", en: "Calculate a reading" } satisfies Phrase,
  calculatePair: { ru: "Рассчитать совместимость", en: "Calculate compatibility" } satisfies Phrase,
  moneyBack: {
    ru: "Деньги вернулись тем же способом, которым платили.",
    en: "The money has been returned the way you paid.",
  } satisfies Phrase,
  refundedTitle: { ru: "Платёж возвращён", en: "The payment was refunded" } satisfies Phrase,
  refundedText: {
    ru: "Деньги вернулись тем же способом, которым платили. Разбор закрыт, сохранённая дата "
      + "осталась в кабинете — при желании можно оплатить снова.",
    en: "The money went back the same way it came. The reading is closed and the saved date stays "
      + "in your account — you can pay again if you want.",
  } satisfies Phrase,
  payAgain: { ru: "Оплатить снова", en: "Pay again" } satisfies Phrase,
  failedTitle: { ru: "Платёж не прошёл", en: "The payment did not go through" } satisfies Phrase,
  failedText: {
    ru: "Деньги не списаны. Можно попробовать ещё раз — другой картой или позже.",
    en: "Nothing was charged. You can try again — with another card or later.",
  } satisfies Phrase,
  backToPay: { ru: "Вернуться к оплате", en: "Back to payment" } satisfies Phrase,
  checkingTitle: { ru: "Проверяем платёж", en: "Checking the payment" } satisfies Phrase,
  checkingText: {
    ru: "Спрашиваем банк о результате — это занимает пару секунд.",
    en: "We are asking the bank for the result — it takes a couple of seconds.",
  } satisfies Phrase,
  unknownTitle: { ru: "Не удалось проверить платёж", en: "The payment could not be checked" } satisfies Phrase,
  pendingTitle: { ru: "Платёж ещё обрабатывается", en: "The payment is still being processed" } satisfies Phrase,
  pendingText: {
    ru: "Банк пока не подтвердил оплату. Как только подтвердит, доступ откроется сам — "
      + "обновите кабинет через минуту.",
    en: "The bank has not confirmed the payment yet. Once it does, access opens by itself — "
      + "refresh your account in a minute.",
  } satisfies Phrase,
  toAccount: { ru: "В кабинет", en: "To your account" } satisfies Phrase,
  // состояния платежа в списке
  stagePaid: { ru: "Оплата прошла", en: "Payment completed" } satisfies Phrase,
  stageRefunded: { ru: "Платёж возвращён", en: "Payment refunded" } satisfies Phrase,
  stageFailed: { ru: "Платёж не прошёл", en: "Payment failed" } satisfies Phrase,
  stagePending: { ru: "Платёж ещё в обработке", en: "Payment still processing" } satisfies Phrase,
  stageUnknown: { ru: "Не удалось проверить платёж", en: "Payment could not be checked" } satisfies Phrase,
  stageChecking: { ru: "Проверяем платёж", en: "Checking the payment" } satisfies Phrase,
  // чек
  receiptTitle: { ru: "Доступ открыт", en: "Access is open" } satisfies Phrase,
  receiptLine: {
    ru: (id: string, plan: string) => `Платёж ${id} · тариф «${plan}»`,
    en: (id: string, plan: string) => `Payment ${id} · plan “${plan}”`,
  } satisfies PhraseFn<[string, string]>,
  testNote: {
    ru: "Это тестовый приём оплаты: списаний не происходит. ",
    en: "This is a test payment endpoint: nothing is charged. ",
  } satisfies Phrase,
  receiptAccountHead: { ru: "Разделы открыты в аккаунте", en: "The sections are open in the account" } satisfies Phrase,
  receiptAccountTail: {
    ru: ", а не в этом браузере, — поэтому доступ работает и с телефона.",
    en: ", not in this browser — so access works from a phone too.",
  } satisfies Phrase,
  receiptSignIn: { ru: "Вход с другого устройства —", en: "To sign in from another device —" } satisfies Phrase,
  receiptSignInPage: { ru: "на странице входа", en: "use the sign-in page" } satisfies Phrase,
  receiptCredentials: {
    ru: (email: string) => `: почта ${email} и пароль, который вы задали.`,
    en: (email: string) => `: the address ${email} and the password you set.`,
  } satisfies PhraseFn<[string]>,
  receiptExisting: {
    ru: (email: string) => `Аккаунт на ${email} уже существовал — мы вошли в него, а не создали `
      + "новый. Поэтому в кабинете есть прежние матрицы и платежи.",
    en: (email: string) => `An account for ${email} already existed — we signed into it instead of `
      + "creating a new one. That is why your earlier matrices and payments are in the account.",
  } satisfies PhraseFn<[string]>,
  receiptOpened: { ru: "Этим платежом открыта:", en: "This payment opened:" } satisfies Phrase,
  receiptSavedTail: {
    ru: (label: string) => `${label} сохранена в кабинете — платные разделы печатает сервер, `
      + "поэтому разбор открывается с любого устройства.",
    en: (label: string) => `${label} is saved in your account — the server prints the paid sections, `
      + "so the reading opens from any device.",
  } satisfies PhraseFn<[string]>,
  uncheckedTitle: { ru: "Не удалось проверить платёж", en: "The payment could not be checked" } satisfies Phrase,
  uncheckedLead: {
    ru: (id: string) => `Сервер не ответил, поэтому мы не знаем, прошёл ли платёж ${id}. `
      + "Обновите страницу через минуту — если деньги списались, разбор уже открыт в",
    en: (id: string) => `The server did not answer, so we do not know whether payment ${id} went `
      + "through. Refresh the page in a minute — if the money was taken, the reading is already open in",
  } satisfies PhraseFn<[string]>,
  uncheckedAccount: { ru: "кабинете", en: "your account" } satisfies Phrase,
  uncheckedRetry: { ru: "Проверить ещё раз", en: "Check again" } satisfies Phrase,
  // страницы возврата с формы банка
  donePageTitle: { ru: "Результат оплаты", en: "Payment result" } satisfies Phrase,
  donePageDescription: {
    ru: "Возврат с платёжной формы: проверяем платёж и открываем разбор.",
    en: "Back from the payment form: we check the payment and open the reading.",
  } satisfies Phrase,
  failPageTitle: { ru: "Платёж не прошёл", en: "The payment did not go through" } satisfies Phrase,
  failPageDescription: {
    ru: "Возврат с платёжной формы: платёж не состоялся.",
    en: "Back from the payment form: the payment did not happen.",
  } satisfies Phrase,
};
