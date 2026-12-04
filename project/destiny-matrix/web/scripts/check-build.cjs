// Приёмка собранного фронта: метаданные, прайс, заглушки, мёртвые ссылки, запретные слова.
//
// Статика лежит в .next/server/app. Локализованные страницы формируются на запрос, поэтому
// проверяем их через HTTP с доменом нужной версии, включая sitemap и внутренние ссылки.
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const http = require("node:http");

const ROOT = ".next/server/app";
const PORT = Number(process.env.CHECK_PORT ?? 3131);
// Витрина без оплаты: кассы нет, страницы оплаты отвечают 404 — забирать и проверять нечего.
const ALL_FREE = process.env.NEXT_PUBLIC_ALL_FREE_WITHOUT_PAYMENT === "1";
const LOCALE = process.env.CHECK_LOCALE ?? process.env.NEXT_PUBLIC_SITE_LANG ?? "ru";
const logicalPath = (route) => route.replace(/^\/(ru|en)(?=\/|$)/, "") || "/";
const localizedPath = (route) => route === "/" ? (LOCALE === "ru" ? "/" : "/en/") : `/${LOCALE}${route}`;
const routeKey = (route) => route.replace(/\/$/, "") || "/";
const HOST = LOCALE === "en" ? "arcana-sense.com" : "arcana-sense.ru";
const requestHeaders = { Host: HOST, "Accept-Language": LOCALE, "User-Agent": "ArcanaBuildCheckBot" };
let sitemapXml = "";

// Node fetch may discard a custom Host. Connect to loopback explicitly while
// sending the actual domain to the one shared frontend.
function fetchPage(route) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: "127.0.0.1", port: PORT, path: route === `/${LOCALE}` ? `/${LOCALE}/` : route, headers: requestHeaders }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => resolve(new Response(Buffer.concat(chunks), {
        status: res.statusCode, headers: res.headers,
      })));
    });
    req.on("error", reject);
    req.setTimeout(30000, () => req.destroy(new Error(`Timeout: ${route}`)));
  });
}
// pages live under app/[site]/[lang] (the site and language middleware rewrites into the path): drop that prefix
const appRoutes = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(".next/app-path-routes-manifest.json", "utf8")))
  .map(([file, route]) => [file, route.replace(/^\/\[site\]\/\[lang\](?=\/|$)/, "") || "/"]));
const publicRoutes = Object.entries(appRoutes)
  .filter(([file, route]) => file.endsWith("/page") && !route.includes("[")
    && !route.startsWith("/_")
    && !/^\/(?:api|admin|print|version|report|account|login|register|forgot|reset)(?:\/|$)/.test(route)
    && !/^\/pay\/(?:done|fail)$/.test(route)
    && !(ALL_FREE && route.startsWith("/pay")))
  .map(([, route]) => route);
const ON_DEMAND = [...new Set([...publicRoutes,
  "/encyclopedia/arcanum/4", "/encyclopedia/karmic-tail/18-9-9",
  ...(ALL_FREE ? [] : ["/pay/single"]),
].map(localizedPath))];

const diskFiles = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".html")) diskFiles.push(p);
  }
})(ROOT);

const route = (f) => {
  let r = f.slice(ROOT.length).replace(/\.html$/, "");
  return r === "/index" ? "/" : r || "/";
};

const pages = new Map(diskFiles.map((f) => [route(f), fs.readFileSync(f, "utf8")]));

const known = new Set([...pages.keys(), ...ON_DEMAND.map(routeKey)]);
const dynamicOk = [/^\/report$/, /^\/account$/, /^\/login$/, /^\/register$/,
  /^\/forgot$/, /^\/reset$/,
  /^\/matrices(\/\d+)?$/, /^\/admin(\/users\/\d+)?$/,
  /^\/encyclopedia\/character\/\d+-\d+-\d+$/,
  /^\/encyclopedia\/(?:realisation|karma40|resources|family_gifts|soul_tasks|purpose|money|money40|relations|parents_children|ancestry|body_resource|chakras|rest|loops|years)\/\d+(?:-\d+)+$/];

let fails = [];
const fail = (msg) => fails.push(msg);
const warns = [];
const warn = (msg) => warns.push(msg);

function stop(proc) {
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {
    proc.kill("SIGTERM");
  }
}

async function serve() {
  // next напрямую, без npx: обёртка не передаёт сигнал дальше, и сервер оставался жить
  // после проверки, держа порт и стандартный вывод открытыми. detached — чтобы гасить группу.
  const proc = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-p", String(PORT)], {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, NODE_ENV: "production" },
    detached: true,
  });
  let stderr = "";
  proc.stderr.on("data", (d) => (stderr += d.toString()));
  for (let i = 0; i < 120; i++) {
    if (proc.exitCode !== null) throw new Error(`next start упал: ${stderr.slice(0, 400)}`);
    try {
      const res = await fetchPage(localizedPath("/"));
      if (res.ok) return proc;
    } catch {
      /* сервер ещё поднимается */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  stop(proc);
  throw new Error(`сервер не поднялся за 30 c: ${stderr.slice(0, 400)}`);
}

// в разметке разряды разделены неразрывным пробелом — сравнивать по нему нельзя
// React разделяет соседние текстовые узлы пустым HTML-комментарием (`250<!-- --> ₽`). Для
// человека это одна строка, поэтому и приёмка должна сравнивать её как одну строку.
const norm = (html) => html.replace(/\u00a0/g, " ").replace(/&nbsp;/g, " ").replace(/<!--\s*-->/g, "");
const money = (kopecks) => Math.round(kopecks / 100).toLocaleString("ru-RU").replace(/\u00a0/g, " ");

/** Прайс, который сервер получил из API через BFF. При недоступном API цены нет. */
async function priceList() {
  try {
    const res = await fetchPage("/api/tariffs");
    if (res.ok) {
      const body = await res.json();
      const items = body.items;
      if (Array.isArray(items) && items.length) {
        const single = items.find((t) => t.id === "single") ?? items[0];
        if (!Array.isArray(body.payment_providers)) return null;
        return { lead: single.price, all: items.map((t) => t.price), providers: body.payment_providers };
      }
    }
  } catch {
    /* api не поднят — цена неизвестна, и страница не должна её показывать */
  }
  return null;
}

async function loadOnDemand() {
  const proc = await serve();
  let price = null;
  try {
    // Check the old URLs as redirects, not as final pages or silently followed requests.
    for (const old of ["/encyclopedia", "/encyclopedia/arcanum/4"]) {
      const response = await fetchPage(old);
      if (response.status !== 301 || response.headers.get("location") !== `https://${HOST}${localizedPath(old)}`) {
        fail(`${old}: expected 301 to the localized page`);
      }
    }
    const sitemap = await fetchPage("/sitemap.xml");
    if (!sitemap.ok) fail(`sitemap.xml: сервер ответил ${sitemap.status}`);
    sitemapXml = await sitemap.text();
    for (const match of sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const route = new URL(match[1]).pathname.replace(/(.)\/$/, "$1");
      if (!known.has(route)) { known.add(route); ON_DEMAND.push(route); }
    }
    if (!ALL_FREE) price = await priceList();
    for (const r of ON_DEMAND) {
      const res = await fetchPage(r);
      if (!res.ok) {
        fail(`${r}: сервер ответил ${res.status} — страница по запросу не открывается`);
        continue;
      }
      pages.set(routeKey(r), await res.text());
    }
    const missing = await fetchPage("/__localization-check-missing__");
    if (missing.status !== 404) fail(`404: сервер ответил ${missing.status}`);
    pages.set("/_not-found", await missing.text());
    // Динамический маршрут ещё не гарантирует существование статьи. Проверяем конечные
    // адреса ссылок, которых не было в статике/sitemap, вместо разрешения любого slug.
    const linked = new Set();
    for (const html of pages.values()) {
      for (const m of html.matchAll(/href="(\/[^"#?]*)"/g)) {
        const target = m[1].replace(/\/$/, "") || "/";
        if (!known.has(target) && !target.startsWith("/_next")
          && !/\.[a-z0-9]{2,5}$/.test(target) && !dynamicOk.some((re) => re.test(logicalPath(target)))) linked.add(target);
      }
    }
    for (const target of linked) {
      const res = await fetchPage(target);
      await res.arrayBuffer();
      if (res.ok) known.add(target);
    }
  } finally {
    stop(proc);
  }
  return price;
}

// Единственный список запретных выражений собирается из content/data/text-policy.json в
// web/content/text-policy.json. Здесь остаётся только JS-адаптер для проверки готового HTML.
// Корпус языка развёртки: приёмка проверяет ту же сборку, что поедет на домен.
const CORPUS_DIR = `content/${LOCALE}`;
const textPolicy = JSON.parse(fs.readFileSync(`${CORPUS_DIR}/text-policy.json`, "utf8"));
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TEXT_RULES = textPolicy.blocked.filter((group) => group.scopes.includes("html")).flatMap((group) => [
  ...group.prefixes.map((prefix) => ({
    category: group.id,
    rule: prefix,
    pattern: new RegExp(`(^|[^а-яёa-z0-9])${escapeRegExp(prefix)}[а-яёa-z]*`, "iu"),
  })),
  ...group.phrases.map((phrase) => ({
    category: group.id,
    rule: phrase,
    pattern: new RegExp(escapeRegExp(phrase), "iu"),
  })),
]);

let linkChecks = 0;
let imgChecks = 0;
let sitemapChecks = 0;

/** Файл на сайте бывает и в public, и маршрутом в app (icon.svg, og-картинка). */
function hasAsset(url) {
  const rel = decodeURIComponent(url).replace(/^\//, "");
  return fs.existsSync(path.join("public", rel)) || fs.existsSync(path.join("app", rel));
}

// Колода — часть содержания этих страниц: 22 аркана, сочетания, характер и вход в энциклопедию.
// Без этой проверки картинки могут пропасть из разметки, и приёмка останется зелёной.
const NEEDS_CARD = [
  /^\/encyclopedia$/,
  /^\/encyclopedia\/arcanum\/\d+$/,
  /^\/encyclopedia\/combination\/\d+-\d+$/,
  /^\/encyclopedia\/character\/\d+-\d+-\d+$/,
];
function checkPages() {
for (const [r, html] of pages) {
  // Next 16 предрендеривает свою границу ошибок как `/_global-error`. Это не адрес сайта: на него
  // не ведёт ни одна ссылка, он не в sitemap и открыть его нельзя. Требовать от него description,
  // canonical, og:image и favicon незачем — проверяем только то, что он не пустой.
  if (r === "/_global-error") {
    if (!/<title>[^<]{10,}<\/title>/.test(html)) fail(`${r}: нет содержательного <title>`);
    continue;
  }
  for (const rule of TEXT_RULES) {
    // Политика конфиденциальности обязана назвать специальные категории ПДн. Это юридическое
    // перечисление, а не рекламное обещание или толкование матрицы.
    if (logicalPath(r) === "/privacy" && rule.category === "medical") continue;
    if (rule.pattern.test(html)) warn(`${r}: слово из text-policy (${rule.category}) «${rule.rule}»`);
  }

  if (!/<title>[^<]{10,}<\/title>/.test(html)) fail(`${r}: нет содержательного <title>`);
  if (!/<meta name="description" content="[^"]{40,}"/.test(html)) fail(`${r}: нет description`);
  // у страницы «не найдено» canonical быть не должно: с ним она объявляла себя копией главной
  const notFound = r === "/_not-found";
  if (!notFound && !/rel="canonical"/.test(html)) fail(`${r}: нет canonical`);
  if (notFound && /rel="canonical"/.test(html)) fail(`${r}: у 404 не должно быть canonical`);
  if (!/property="og:image"/.test(html)) fail(`${r}: нет og:image`);
  if (!/rel="icon"/.test(html)) fail(`${r}: нет favicon`);
  if (/href="#"/.test(html)) fail(`${r}: ссылка в никуда href="#"`);

  // картинки: путь обязан существовать на диске, иначе на странице пустое место
  const imgs = [...html.matchAll(/<img[^>]*\ssrc="(\/[^"]+)"/g)].map((m) => m[1]);
  for (const src of new Set(imgs)) {
    imgChecks++;
    if (src.startsWith("/_next/")) continue;
    if (!hasAsset(src)) fail(`${r}: картинка ${src} — файла нет ни в public, ни в app`);
  }
  // страницы, где карта аркана — часть содержания, а не украшение
  if (NEEDS_CARD.some((re) => re.test(logicalPath(r))) && !imgs.some((s) => s.startsWith("/img/arcana/"))) {
    fail(`${r}: нет карты аркана — колода в public есть, а на странице её не видно`);
  }

  // внутренние ссылки
  for (const m of html.matchAll(/href="(\/[^"#?]*)"/g)) {
    const target = m[1].replace(/\/$/, "") || "/";
    linkChecks++;
    if (target.startsWith("/_next")) continue;
    // ссылка на файл (в том числе preload картинки, который дописывает next) — это не маршрут:
    // проверяем не список страниц, а наличие файла в public
    if (/\.[a-z0-9]{2,5}$/.test(target)) {
      if (/\.(xml|txt)$/.test(target)) continue;                 // sitemap и robots рисует маршрут
      if (!hasAsset(target)) fail(`${r}: ссылка на файл ${target} — его нет ни в public, ни в app`);
      continue;
    }
    if (known.has(target) || dynamicOk.some((re) => re.test(logicalPath(target)))) continue;
    fail(`${r}: битая внутренняя ссылка ${target}`);
  }
}
}

function checkSitemap() {
  const xml = sitemapXml;
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  if (!locs.length) {
    fail("боевой sitemap пуст");
    return;
  }
  if (locs.some((url) => new URL(url).host !== HOST)) fail("sitemap содержит адреса другого домена");
  if (new Set(locs).size !== locs.length) fail("sitemap содержит дубли URL");
  // Decision 8: каждый адрес получает общую дату сборки. Проверяем каждую запись отдельно,
  // чтобы два lastmod у одного адреса не скрыли отсутствие даты у другого.
  const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)];
  const modified = [...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((match) => match[1]);
  if (entries.length !== locs.length || entries.some((entry) =>
    [...entry[1].matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].length !== 1)) {
    fail("sitemap: каждый адрес должен содержать ровно один lastmod");
  }
  if (new Set(modified).size !== 1) fail("sitemap: адреса должны иметь общую дату сборки");
  if (modified.some((value) => !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)
    || !Number.isFinite(Date.parse(value)))) fail("sitemap: некорректная дата lastmod");
  for (const raw of locs) {
    const target = new URL(raw);
    const pathname = target.pathname.replace(/\/$/, "") || "/";
    sitemapChecks++;
    if (!known.has(pathname)) {
      fail(`sitemap: ${pathname} отсутствует среди собранных маршрутов`);
      continue;
    }
    const html = pages.get(pathname);
    if (!html) {
      fail(`sitemap: ${pathname} не имеет собранного HTML`);
      continue;
    }
    const robots = html.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? "index, follow";
    if (/noindex/i.test(robots)) fail(`sitemap: ${pathname} закрыт noindex`);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    if (!canonical || new URL(canonical).pathname.replace(/\/$/, "") !== pathname.replace(/\/$/, "")) {
      fail(`sitemap: ${pathname} не имеет self-canonical`);
    }
  }
}

// прайс
function checkPrice(prices) {
const home = norm(pages.get(routeKey(localizedPath("/"))) ?? "");
if (!home) {
  fail("главная не получена — прайс проверять нечем");
  return;
}
if (prices === null) {
  fail("не удалось узнать прайс из API");
  return;
}
const leadPrice = prices.lead;
// Числа тут не зашиты намеренно: цену меняют в базе, и приёмка сверяет страницу с тем же
// источником, из которого её берёт сервер.
const label = `${money(leadPrice)} ₽`;
if (!home.includes(label)) fail(`главная: нет цены рекламируемого тарифа (${label})`);
if (!home.includes(`"price":"${(leadPrice / 100).toFixed(2)}"`))
  fail(`главная: цены ${label} нет в машиночитаемом виде (JSON-LD Offer)`);

const priceIdx = home.indexOf(label);
const resultIdx = home.indexOf('id="result"');
if (priceIdx >= 0 && resultIdx > 0 && priceIdx > resultIdx)
  fail("главная: цена стоит ниже результата, а не в первом экране");

const headEnd = home.indexOf("</head>");
const firstScreen = home.slice(headEnd, headEnd + 12000);
if (!firstScreen.includes(label)) fail("главная: цена не попала в первый экран");

// дата рождения не должна попадать в разметку ссылок оплаты
for (const m of home.matchAll(/href="\/(?:ru|en)\/pay\/[^"]*"/g)) {
  if (/\d{4}-\d{2}-\d{2}|birth|date=/.test(m[0])) fail(`главная: дата в ссылке оплаты ${m[0]}`);
}

// Пустой список провайдеров — регион без кассы; тарифы и права остаются общими.
if (!prices.providers.length) {
  const message = LOCALE === "en"
    ? "There are currently no payment methods available for your region"
    : "На данный момент нет доступной оплаты для вашего региона";
  for (const route of ["/pay", "/pay/single"]) {
    const html = norm(pages.get(routeKey(localizedPath(route))) ?? "");
    if (!html.includes(message)) fail(`${route}: нет сообщения о недоступной оплате региона`);
    if (html.includes('data-testid="pay-modal"')) fail(`${route}: касса открыта без провайдера`);
  }
  return;
}

// страница оплаты обязана показывать ту же цену, что спишет касса
const pay = norm(pages.get(localizedPath("/pay/single")) ?? "");
if (pay && !pay.includes(label)) fail(`/pay/single: цена не совпадает с прайсом (${label})`);

// выбор тарифа на /pay должен быть настоящим: видны все цены прайса, а не только ведущая
const choice = norm(pages.get(localizedPath("/pay")) ?? "");
for (const p of prices.all) {
  const one = `${money(p)} ₽`;
  if (choice && !choice.includes(one)) fail(`/pay: в выборе тарифа нет цены ${one}`);
}
}

// Реквизиты: критерий один на весь сайт — реквизит либо настоящий, либо
// заглушка, помеченная как заглушка. Требовать наличия заглушек нельзя: тогда заполненный
// сайт красит приёмку, а браузерный набор красит незаполненный, и одновременно зелёными
// гейты не бывают. Правила: ⟨…⟩ = заглушка, внутри обязательно словесное описание (цифры в
// скобках читались бы как настоящий ИНН); без скобок — форма реквизита; полузаполненное
// состояние запрещено; явные подделки запрещены всегда.
const REQUISITES_BY_LANG = {
  ru: {
    // метка без значения (проза «укажите ИНН») реквизитом не считается — иначе гейт падал бы на формулировках
    ИНН: { find: /ИНН[\s:]*(⟨[^⟩]*⟩|\d[\d\s-]*)/, digits: [10, 12], human: "10 или 12 цифр" },
    ОГРНИП: { find: /ОГРНИП[\s:]*(⟨[^⟩]*⟩|\d[\d\s-]*)/, digits: [15], human: "15 цифр" },
    // наименование ищется по форме, а не по метке: «ИП» встречается и в прозе
    наименование: {
      find: /(⟨ИП[^⟩]*⟩|ИП\s+[А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.\s?[А-ЯЁ]\.)/,
      real: /^ИП\s+[А-ЯЁ][а-яё-]+\s+[А-ЯЁ]\.\s?[А-ЯЁ]\.$/,
      human: "ИП Фамилия И. О.",
    },
  },
  // У английского домена продавец ещё не выбран (docs/foreign-acquiring.md): обязателен не
  // реквизит, а честная заглушка — «⟨…⟩» со словесным описанием того, что сюда встанет.
  en: {
    "company name": { find: /(⟨company name[^⟩]*⟩|Registered as [^.\n]{4,80})/, human: "⟨company name …⟩" },
    "registration number": {
      find: /[Rr]egistration number[\s:]*(⟨[^⟩]*⟩|[A-Z0-9][A-Z0-9 -]{4,})/,
      human: "⟨registration number …⟩",
    },
  },
};
const REQUISITES = REQUISITES_BY_LANG[LOCALE];
const FAKES = ["example.com", "example.ru", "example.org", "lorem ipsum"];
const legalState = {};

function checkLegal() {
for (const legal of ["/terms", "/privacy", "/refund"]) {
  const html = pages.get(localizedPath(legal)) ?? "";
  if (!html) {
    fail(`${legal}: страница не получена — реквизиты проверять нечем`);
    continue;
  }
  if (html.length < 6000) fail(`${legal}: текст подозрительно короткий (${html.length} байт)`);
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");

  // One seller on both domains: the English documents translate the Russian ones, with the same details
  if (LOCALE === "en") {
    const inn = /Tax ID \(INN\)\s*(\d+)/.exec(text), ogrnip = /\(OGRNIP\)\s*(\d+)/.exec(text);
    if (!text.includes("Individual Entrepreneur") || inn?.[1].length !== 12 || ogrnip?.[1].length !== 15
        || !/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) {
      fail(`${legal}: seller details missing`);
    }
    if (text.includes("⟨") || FAKES.some((fake) => text.toLowerCase().includes(fake))) {
      fail(`${legal}: legal placeholder`);
    }
    legalState[legal] = "реквизит";
    continue;
  }

  const kinds = new Set();
  let seen = 0;
  for (const [name, rule] of Object.entries(REQUISITES)) {
    const m = rule.find.exec(text);
    if (!m || !m[1].trim()) continue;
    seen++;
    const value = m[1].trim();
    if (value.startsWith("⟨")) {
      kinds.add("заглушка");
      if (!/[A-Za-zА-Яа-яЁё]/.test(value.replace(/[⟨⟩]/g, "")))
        fail(`${legal}: заглушка ${name} без описания — «${value}»: цифры в скобках читаются как реквизит`);
      continue;
    }
    kinds.add("реквизит");
    if (rule.real) {
      if (!rule.real.test(value))
        fail(`${legal}: ${name} = «${value}» — это ни заглушка ⟨…⟩, ни реквизит (${rule.human})`);
      continue;
    }
    const digits = value.replace(/\D/g, "");
    if (!rule.digits.includes(digits.length))
      fail(`${legal}: ${name} = «${value}» — это ни заглушка ⟨…⟩, ни реквизит (${rule.human})`);
    else if (/^0+$/.test(digits))
      fail(`${legal}: ${name} из одних нулей («${value}») выдан за настоящий реквизит`);
  }
  if (!seen) fail(`${legal}: реквизитов нет вовсе — ни ИНН, ни ОГРНИП, ни наименования ИП`);
  if (kinds.size > 1) fail(`${legal}: реквизиты заполнены наполовину — либо все заглушки, либо все настоящие`);
  const low = text.toLowerCase();
  for (const fake of FAKES) if (low.includes(fake)) fail(`${legal}: подделка под настоящие данные — «${fake}»`);
  if (low.includes("фамилия и. о.") && !text.includes("⟨"))
    fail(`${legal}: «ИП Фамилия И. О.» напечатано как настоящее наименование`);
  legalState[legal] = [...kinds].join("+") || "нет";
}
}

function finish() {
const states = new Set(Object.values(legalState));
if (states.size > 1) fail(`юридические страницы в разном состоянии по реквизитам: ${JSON.stringify(legalState)}`);
console.log(`реквизиты: ${[...states].join(", ")} (заглушки допустимы до передачи реквизитов владельцем; с ними не запускать)`);

// ── пейволл: платные тексты не должны уезжать в браузер ────────────────────────────────
// Вводки и подписи 18 платных разделов лежат в полном снимке канонической спецификации,
// который импортирует только серверный код. Один импорт из компонента с "use client" — и всё
// это окажется в видимом чанке. Здесь это ловится по собранным файлам.
const privateSections = JSON.parse(fs.readFileSync("lib/__fixtures__/sections.json", "utf8")).sections ?? [];
const paidRows = privateSections.filter((section) => section.access === "paid");
// Снимок спецификации — контракт, и подписи в нём русские. Сторожу нужны слова того языка,
// которым собран сайт: иначе на английской сборке он сравнивает русские подписи с английским
// каталогом точек, не находит совпадений и объявляет секретом каждую из них.
const LABELS = JSON.parse(fs.readFileSync(
  `lib/__fixtures__/labels/${LOCALE}.json`, "utf8"));
const paidTexts = paidRows.flatMap((section) => {
  const words = LABELS.sections?.[section.key] ?? {};
  return [
    words.lead ?? section.lead,
    ...(words.positions ?? section.positions.map((position) => position.label)).filter(Boolean),
  ];
});
// подписи, которые есть и в публичной части (например «Денежный канал» в главных точках),
// секретом не являются — сторож смотрит только на то, что бывает лишь в платном разборе
// подписи точек схемы видит каждый, кто посчитал карту: Q «Отношение к материальному» — имя точки
// словарь отчёта уходит в браузер целиком: роли тройки (материальная карма, детско-родительская
// линия) гость видит подписями карт в закрытом превью раздела
// the point hints of «Сегодня» are the leads of the public encyclopedia pages of those points
const publicSrc = ["lib/publicSpec.ts", "components/matrix/MatrixResult.tsx", "lib/i18n/dict/map.ts", "lib/i18n/dict/report.ts", "lib/today/points.ts"]
  .map((f) => fs.readFileSync(f, "utf8"))
  .join("\n");
const publicPointLabels = (JSON.parse(fs.readFileSync(`${CORPUS_DIR}/points-catalog.json`, "utf8")).items ?? [])
  .map((point) => point.report_label)
  .filter((label) => typeof label === "string");
// Подписи двух бесплатных разделов публичны по определению: их видит каждый, кто посчитал карту.
// Совпадение с подписью позиции платного раздела секретом не делает её — «Центр карты» стоит
// и там, и там.
const freeLabels = Object.values(
  JSON.parse(fs.readFileSync(
    `lib/__fixtures__/labels-public/${LOCALE}.json`, "utf8"),
  ).sections ?? {},
).flatMap((section) => [section.title, section.lead, ...(section.positions ?? [])]);
const paidOnly = [...new Set(paidTexts)].filter((t) =>
  !publicSrc.includes(t) && !freeLabels.includes(t)
  && !publicPointLabels.some((label) => label.includes(t)));
if (paidOnly.length < 30) {
  fail(`сторож пейволла ослеп: платных текстов для проверки всего ${paidOnly.length} (ждём ≥30)`);
}
const chunks = [];
(function walkChunks(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkChunks(p);
    else if (e.name.endsWith(".js")) chunks.push(p);
  }
})(".next/static/chunks");
if (!chunks.length) fail("не найдено ни одного клиентского чанка — проверять пейволл нечем");
for (const f of chunks) {
  const js = fs.readFileSync(f, "utf8");
  for (const t of paidOnly) {
    if (js.includes(t)) fail(`платный текст «${t}» в клиентском чанке ${path.basename(f)}`);
  }
}
// Толкования платных разделов («аркан N в этом блоке») — это и есть товар. В клиентский
// бандл они попасть не должны: браузер получает только тексты двух бесплатных разделов.
// Каталог генерируется из канонического engine/sections.py. Парсить формат TypeScript здесь
// нельзя: после перехода publicSpec на JSON сторож молча увидел ноль разделов.
const paidKeys = (JSON.parse(fs.readFileSync(`${CORPUS_DIR}/sections.json`, "utf8")).items ?? [])
  .filter((s) => s.access === "paid")
  .map((s) => s.key);
if (paidKeys.length < 15) fail(`сторож толкований ослеп: платных разделов найдено ${paidKeys.length}`);
const corpus = JSON.parse(fs.readFileSync(`${CORPUS_DIR}/arcana.json`, "utf8")).items ?? [];
const paidReadings = [];
for (const a of corpus) {
  for (const key of paidKeys) {
    const t = a.in_positions?.[key];
    if (typeof t === "string" && t.length > 60) paidReadings.push(t.slice(0, 60));
  }
}
if (paidReadings.length < 100) fail(`сторож толкований: текстов для проверки всего ${paidReadings.length}`);
for (const f of chunks) {
  const js = fs.readFileSync(f, "utf8");
  for (const t of paidReadings) {
    if (js.includes(t)) fail(`платное толкование «${t}…» в клиентском чанке ${path.basename(f)}`);
  }
}

// Корпус пары читается только на сервере (lib/pair/corpus.ts): браузер получает тексты по числам
// через BFF и только открытые. Текст юнита в клиентском чанке — это пейволл, открытый всем.
const pairFile = `${CORPUS_DIR}/pair-units.json`;
if (fs.existsSync(pairFile)) {
  const pairTexts = (JSON.parse(fs.readFileSync(pairFile, "utf8")).items ?? [])
    .flatMap((u) => (Array.isArray(u.text) ? u.text : u.text ? [u.text] : []))
    .filter((t) => typeof t === "string" && t.length > 60)
    .map((t) => t.slice(0, 60));
  if (!pairTexts.length) fail("сторож корпуса пары ослеп: текстов для проверки нет");
  for (const f of chunks) {
    const js = fs.readFileSync(f, "utf8");
    for (const t of pairTexts) {
      if (js.includes(t)) fail(`текст разбора пары «${t}…» в клиентском чанке ${path.basename(f)}`);
    }
  }
}

if (fs.existsSync(path.join(ROOT, "report.html"))) {
  fail("/report предрендерен: платные разделы попали бы в готовый HTML (нужен force-dynamic)");
}

// счётчик и цели
const layoutJs = fs.readFileSync("components/ui/Metrika.tsx", "utf8");
for (const need of ["notBounce", "NEXT_PUBLIC_METRIKA_ID"]) {
  if (!layoutJs.includes(need) && !fs.readFileSync("lib/analytics.ts", "utf8").includes(need))
    fail(`Метрика: нет ${need}`);
}

console.log(`страниц: ${pages.size} (по запросу: ${ON_DEMAND.length}), sitemap: ${sitemapChecks}, ссылок: ${linkChecks}, картинок: ${imgChecks}`);
if (warns.length) {
  console.log(`ПРЕДУПРЕЖДЕНИЙ: ${warns.length} — страницы выводят слова из text-policy, проверьте смысл`);
  for (const w of warns.slice(0, 40)) console.log(" !", w);
  if (warns.length > 40) console.log(` … ещё ${warns.length - 40}`);
}
if (fails.length) {
  console.log(`ПРОВАЛОВ: ${fails.length}`);
  const seen = new Set();
  for (const f of fails) {
    const key = f.replace(/^[^:]+:/, "");
    if (seen.has(key) && seen.size > 40) continue;
    seen.add(key);
    console.log(" -", f);
  }
  process.exit(1);
}
console.log("ВСЁ ЧИСТО");
}

// Всё, что попало в чанк страницы корпуса и меняется само по себе, двигает разметку каждой
// страницы, которая этот чанк грузит, и обесценивает `ETag`. Так уже ломалось дважды: меткой
// коммита и датой правки корпуса (замер 11.09: 439 страниц из 442 от одного сдвига даты).
// Список адресов берётся из карты сайта, а не из рукописных префиксов: так он не отстанет.
const VOLATILE = ["CONTENT_MODIFIED", "NEXT_PUBLIC_BUILD_COMMIT", "NEXT_PUBLIC_BUILD_ISO",
                  "NEXT_PUBLIC_BUILD_TIME", "NEXT_PUBLIC_BUILD_BRANCH"];

function checkCorpusChunks() {
  // The sitemap is now generated per Host, so there is no static sitemap.xml.body.
  const sitemapRoutes = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1]).pathname);
  const routes = sitemapRoutes.length ? sitemapRoutes : ON_DEMAND;
  const referenced = new Set();
  for (const route of routes) {
    const html = pages.get(routeKey(route));
    if (!html) continue;
    for (const m of html.matchAll(/\/_next\/static\/chunks\/([A-Za-z0-9_.-]+\.js)/g)) referenced.add(m[1]);
  }
  if (!referenced.size) return fail("чанки: ни одна страница карты сайта не ссылается на чанки");
  for (const name of [...referenced].sort()) {
    const chunk = path.join(".next", "static", "chunks", name);
    if (!fs.existsSync(chunk)) {
      fail(`чанки: страницы ссылаются на ${name}, а файла в сборке нет`);
      continue;
    }
    const text = fs.readFileSync(chunk, "utf8");
    for (const marker of VOLATILE) {
      if (text.includes(marker)) {
        fail(`чанки: ${name} несёт ${marker} — разметка поедет от правки, которой на странице не видно`);
      }
    }
  }
}

(async () => {
  const price = await loadOnDemand();
  checkPages();
  checkSitemap();
  checkCorpusChunks();
  if (!ALL_FREE) checkPrice(price);
  checkLegal();
  finish();
})().catch((err) => {
  console.error(`приёмка не смогла проверить страницы по запросу: ${err.message}`);
  process.exit(1);
});
