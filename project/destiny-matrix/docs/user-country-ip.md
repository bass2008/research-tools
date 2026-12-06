# Страна посетителя по IP

Сервер определяет страну посетителя по IP-адресу запроса. Это нужно для трёх вещей:

- **вход через Google** — закон запрещает его пользователям, находящимся в России;
- **страна последнего визита** вошедшего пользователя — видна в админке рядом с «Последним
  появлением»;
- **визиты** вошедшего пользователя — браузер (ClientID Метрики) и страна, в админке
  «Посмотреть визиты».

Решения владельца 23.11.2026. Правовая часть — [mobile-russia.md](mobile-russia.md), «Вход: 406-ФЗ»;
Google-вход — [google-sign-in.md](google-sign-in.md).

## Требования

1. **Страна — по IP запроса, по локальной геобазе.** Внешних сервисов и Яндекс Метрики нет:
   Метрика знает страну только в отчётах, а не в момент запроса. Её «Не определено» — не наш
   `unknown`: Метрика не называет страну VPN, прокси и хостингов, DB-IP называет страну любого
   выданного блока адресов.
2. **Google выключен только для России.** Неизвестная страна (`unknown`) Россией не считается —
   кнопка показывается. В логах nginx прода за две недели (13 193 адреса) неизвестных не было:
   `unknown` значит поломку у нас (нет базы, не дошёл IP), а не посетителя.
3. **Решение принимает сервер**, клиенту не доверяем. Проверка стоит в трёх местах Google-входа:
   конфигурация, начало входа, сам вход.
4. **Заголовок `X-Arcana-Country`** — только в ответах, которые зависят от страны: адреса входа
   и привязки Google (`/auth/google/config`, `/challenge`, `/auth/google`, `/auth/google/link/challenge`,
   `/auth/google/link`), пульс, запись визита и `/tariffs` (порядок способов оплаты). В остальных
   ответах его нет.
5. **Страна визита** — страна первого пульса визита сайта (`site_visits.country`); страна последнего визита
   вошедшего — страна его последнего визита. Сам IP не храним.
6. **Визит сайта пишет сервер по пульсу**, с Метрикой или без неё. ClientID Метрики — необязательное поле визита и
   связка «аккаунт ↔ ClientID» в `metrika_clients`.
7. **База лежит в git** (`api/geoip/`) и уходит на сервер с образом API. Обновление — раз в
   квартал скриптом; дата последнего обновления записана ниже.
8. **Лицензия CC BY 4.0:** ссылка «IP Geolocation by DB-IP» стоит в политике конфиденциальности,
   в пункте «Страна визита».

## База

**DB-IP «IP to Country Lite»** (db-ip.com): только страны, формат MMDB (как у MaxMind), около
8 МБ, новый выпуск каждый месяц, бесплатно по CC BY 4.0. Читает библиотека `maxminddb`.

Текущая база: <!-- geoip -->Выпуск **2026-11** (собран DB-IP 2026-11-01), обновлена 23.11.2026: `api/geoip/dbip-country-lite-2026-11.mmdb`.<!-- /geoip -->

Почему она: бесплатная, без регистрации и ключа (MaxMind GeoLite2 требует аккаунт и ключ).

## Как определяется страна

`api/app/geo.py`, функция `country(request)`:

1. IP берётся так же, как для журнала безопасности и ограничения частоты, — `audit.client_ip`:
   nginx пишет `X-Real-IP` из `$remote_addr`, BFF передаёт его в API.
2. Частный или локальный адрес (`127.0.0.1`, `10.x`, `192.168.x`, контейнеры) — страна из
   `GEO_LOCAL_COUNTRY`, по умолчанию `unknown`. На проде такого адреса не бывает.
3. Адрес не найден в базе, базы нет, адрес не разобрался — `unknown`.
4. Иначе — код ISO из базы: `RU`, `KZ`, `DE`…

Файл открывается один раз на процесс при первом запросе и проецируется в память (`mmap`): поиск
идёт по памяти за микросекунды, диск не читается, процессы API делят одну копию файла. Если файла
нет, API работает, в логе ошибка «геобазы нет», страна любого адреса — `unknown`, и Google доступен
всем. Без папки `api/geoip` образ API не собирается (`COPY` в `compose/api.Dockerfile`), а тест
`test_the_base_in_the_repository_answers_countries` проверяет, что база в репозитории есть.

## Где вызывается

| Когда | Адрес сайта / приложения | Адрес API | Что делает страна |
|---|---|---|---|
| открылась форма входа или регистрации | `GET /api/auth/google/config`, `GET /api/mobile/auth/google/config` | `GET /auth/google/config` | `enabled: false` для России |
| нажали Google | `POST /api/auth/google/challenge`, `POST /api/mobile/auth/google/challenge` | `POST /auth/google/challenge` | 403 для России |
| ответ Google пришёл на сервер | `POST /api/auth/google`, `POST /api/mobile/auth/google` | `POST /auth/google` | 403 для России |
| пульс страницы, раз в 45 с | `POST /api/pulse` | `POST /pulse` | пишется как страна последнего визита |
| страница у вошедшего: Метрика дала ClientID или не ответила | `POST /api/auth/metrika-client` | `POST /auth/metrika-client` | ключ визита вместе с ClientID |
| приложение, с входом и без | `POST /api/mobile/visit` | `POST /mobile/visit` | визит приложения (`app_visits`: устройство, установка, версия, AppMetrica ID, магазин, страна, язык, время) |
| привязка Google в «Способах входа» | `POST /api/auth/google/link/challenge`, `POST /api/auth/google/link` | те же без `/api` | в России 403 |

Больше нигде. Страна не уходит в `/auth/me`: она свойство запроса, а не аккаунта, а форма входа
показывается тому, кто ещё не вошёл.

## Ответы

Заголовок ставит общий обработчик API (`localize_request` в `api/app/main.py`), если запрос
определил страну; BFF копирует его в ответ браузеру (`forward` в `web/app/api/_lib/upstream.ts`).
В Network: запрос → Headers → `X-Arcana-Country`.

Россия, конфигурация:
```
X-Arcana-Country: RU
{"enabled": false, "client_id": null}
```

Германия, Google настроен:
```
X-Arcana-Country: DE
{"enabled": true, "client_id": "1234567890-abc.apps.googleusercontent.com"}
```

Страна не определилась, Google настроен:
```
X-Arcana-Country: unknown
{"enabled": true, "client_id": "1234567890-abc.apps.googleusercontent.com"}
```

Россия, начало входа или вход в обход кнопки (HTTP 403):
```
X-Arcana-Country: RU
{"detail": "Вход через Google в России недоступен. Войдите по почте или через VK ID.",
 "messages": {"ru": "Вход через Google в России недоступен. Войдите по почте или через VK ID.",
              "en": "Google sign-in is not available in Russia. Use email or VK ID."},
 "code": "google_region_unavailable"}
```

Если Google не настроен (`GOOGLE_SIGN_IN_CLIENT_ID` пуст), конфигурация отвечает `enabled: false`
в любой стране, начало входа — 503, как и раньше; заголовок страны есть и тогда.

Пульс:
```
X-Arcana-Country: KZ
{"ok": true}
```

Визит (HTTP 200):
```
POST /api/auth/metrika-client {"counter_id": 111856670, "client_id": "1791351251663069918"}
POST /api/auth/metrika-client {"counter_id": 111856670, "client_id": null}
X-Arcana-Country: KZ
{"ok": true}
```

## Страна последнего визита

- Пульс (`POST /pulse`) определяет страну каждого запроса и отдаёт её в заголовке. Визит сайта
  (`site_visits`, `api/app/site_visits.py`) берёт страну своего первого пульса.
- «Страна последнего визита» в карточке пользователя — страна его последнего визита сайта; «последний раз на сайте»
  — конец этого визита. Считаются запросом, отдельных колонок у `users` нет (до миграции 041 были
  `users.last_seen_at` и `last_seen_country`). Визиты уходят в базу пакетом раз в полчаса (решение 3), поэтому
  оба поля отстают до получаса.
- Хранится код страны или `unknown`. Визиты, перенесённые миграцией 041 из старых ключей, могут быть без страны.
- Окно приложения, роботы и админ под чужой сессией визитом сайта не считаются (`api/app/client.py`).

## Визиты

Визиты сайта — `site_visits`, строка на визит; поля и правила — [schema.md](schema.md), «Визиты сайта и приложения».
Визиты приложения — `app_visits`.

`metrika_clients` — связка «аккаунт ↔ ClientID» (`user_id`, `counter_id`, `client_id`, `first_seen_at`), чтобы найти
покупателя в Метрике. Пишется так (`web/lib/metrikaClient.ts` из `web/components/ui/Metrika.tsx` у вошедшего, кроме
окна приложения):

1. Метрика вернула ClientID — `{"counter_id": …, "client_id": "…"}`: связка и ClientID текущему визиту сайта.
2. Не вернула за 10 секунд (`METRIKA_WAIT_MS`) или у сайта нет счётчика — `client_id: null`: ответ `ok`, ничего не
   пишется, визит ведёт пульс.
3. Окно приложения и админ под чужой сессией — ответ `ok`, ничего не пишется.

Админка: «Визиты» — одна таблица визитов сайта и приложения с колонкой «Где»; «Сведения» — число разных ClientID,
сайты и страны визитов сайта и приложения.

## Код и тесты

| Что | Где |
|---|---|
| страна, база, заголовок | `api/app/geo.py`, `localize_request` в `api/app/main.py` |
| Google: конфигурация, начало входа, вход | `api/app/google_sign_in.py` (`configuration`, `_client_id`, `RegionUnavailable`) |
| пульс, онлайн, визиты сайта | `pulse` в `api/app/main.py`, `api/app/presence.py`, `api/app/site_visits.py`; пакет раз в полчаса — `api/app/visit_batch.py`; кто клиент — `api/app/client.py` |
| таблицы и миграция | `SiteVisit`, `MetrikaClient`, `041_site_visits` в `api/app/schema.py` |
| связка ClientID | `metrika_client` в `api/app/routers/auth.py`, `web/lib/metrikaClient.ts` |
| админка | `_row`, `user_details`, `user_visits` в `api/app/routers/admin.py`, мобильные визиты — `api/app/app_visits.py`; `AdminUserView.tsx`, `UserVisits.tsx`, `UserDetails.tsx` |
| BFF: заголовок и адрес пульса | `web/app/api/_lib/upstream.ts`, `web/app/api/pulse/route.ts` |
| приложение прячет блок Google | `mobile/src/native/useGoogleAvailable.ts`, `mobile/src/components/AuthForm.tsx` |
| обновление базы | `compose/scripts/update-geoip.py` |
| тесты API | `api/tests/test_geo.py` |
| тесты BFF и визитов | `web/app/api/_lib/upstream.test.ts` («страна посетителя»), `web/lib/metrikaClient.test.ts` |
| тест приложения | `mobile/src/components/__tests__/google-sign-in-region.test.tsx` |
| политика конфиденциальности | `web/lib/legal/privacy.ts`, пункт «Страна визита» / «Visit country» |
