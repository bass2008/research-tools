# Окружение iOS

Mac нет: на ноутбуке (Linux, i9-13900HX) в QEMU/KVM крутится macOS, в ней Xcode и симулятор iPhone. Управление — по
SSH и через сокет QMP. План работ по iOS со статусами — `project/destiny-matrix/docs/mobile-ios-plan.md`; правила App Store, аккаунт и
оплата — `docs/mobile-apple.md`.

Цепочка: Linux → QEMU 10.2 + OpenCore (OSX-KVM) → macOS 26.7.3 → Xcode 26.6 → симулятор iOS 26.5.

## Где что лежит

| Что | Где |
|---|---|
| виртуалка | `~/VMs/macos/`: диск `mac.qcow2` (200 ГБ, растёт по мере заполнения), `OVMF_VARS.fd` (NVRAM), `osx-kvm/` (OpenCore, установщик `BaseSystem.img`) |
| запуск и остановка | `~/VMs/macos/start.sh` — поднимает в фоне, сам выбирает диск в загрузчике, ждёт SSH; `start.sh stop` — штатное выключение |
| параметры запуска | `~/VMs/macos/run.sh`: `RAM_MB` (12288), `CPUS` (16 — все потоки P-ядер, больше не дать), `PIN` (`0-15` — P-ядра), `run.sh install` — с установщиком |
| файлы гостя (копия) | `~/VMs/macos/guest/`: `zshenv` (пути), `bench.sh`, `bench-full.sh`, `d0.yaml`, `d4.yaml` — замер отклика; в новую виртуалку — `scp` в домашний каталог гостя |
| экран без окна | `~/VMs/macos/qmp.py`: `shot f.png`, `click X Y`, `move X Y`, `key meta_l-q` (Cmd — `meta_l`), `type текст`, `status`. Ещё VNC `127.0.0.1:5901` |
| загрузка в 16 потоков | `~/VMs/macos/pdl.sh URL РАЗМЕР ФАЙЛ [N]` — куски по Range, докачка, склейка |
| Xcode (архив) | `~/Documents/Soft/Xcode_26.6_Universal.xip`, md5 `5924f5b0e8a3c2b432cf4d8aace3bebb` |
| вход | `ssh mac` (`~/.ssh/config`: `127.0.0.1:2222`, пользователь `arcana`, ключ `~/.ssh/id_rsa`). Пароль — `~/.config/arcana/mac-vm.env`; sudo в госте без пароля |
| скриншоты | `~/VMs/macos/shots/` |

## Что стоит в госте

| Что | Версия | Где |
|---|---|---|
| macOS | 26.7.3 (25G342) — последняя версия для Intel | — |
| Xcode | 26.6 (17F113) | `/Applications/Xcode.app` |
| симулятор | iOS 26.5 (23F77) | копия образа `~/ios-rt` (9,9 ГБ, можно удалить: качается заново без Apple ID) |
| Node | 26.4.0 (как на ноутбуке) | `~/opt/node` (архив nodejs.org) |
| Ruby, Java, ccache | Ruby 3.3.14, OpenJDK 17.0.21, ccache 4.14.4 | Miniforge, окружение `~/miniforge3/envs/ios` |
| CocoaPods | 1.17.0 | гем в `envs/ios/share/rubygems` |
| Maestro | 2.10.0 (как на ноутбуке) | `~/.maestro` |

Пути — в `~/.zshenv` гостя (`PATH`, `GEM_HOME`, `JAVA_HOME`, `LANG`): `ssh mac 'команда'` читает только его, не
`.zprofile`. Homebrew нет и не будет (см. «Грабли»).

## Симуляторы

| Устройство | UDID | Для чего |
|---|---|---|
| iPhone 11 | `4F36FFC6-2E0E-4B72-9749-BB4A1BDA6498` | экран с вырезом, как у покупателей |
| iPhone SE (3rd gen) | `F153F247-6E5D-4686-AE90-6FE7462D9DE1` | маленький экран |
| iPhone 17 Pro | `89DCB31D-5109-4880-A16A-3FB4EEA1FE17` | Dynamic Island |
| iPhone 17 Pro Max | `36601A36-04A9-4081-B8CC-9286BD69D087` | большой экран |

```bash
ssh mac 'xcrun simctl bootstatus <UDID> -b'                    # загрузить и дождаться готовности
ssh mac 'xcrun simctl io booted screenshot /tmp/s.png' && scp mac:/tmp/s.png .
ssh mac 'xcrun simctl openurl booted https://arcana-sense.ru/ru' # Safari или схема arcanasense://
ssh mac 'cd ~ && maestro test flow.yaml'                         # appId: com.apple.mobilesafari или наше приложение
ssh mac 'xcrun simctl shutdown all'
```

Сайт в настоящем Safari для iOS проверяется уже сейчас: `openurl` + скриншот.

## Скорость (01.12.2026, замер `~/bench-full.sh`)

| Что | 4 ядра | 16 ядер |
|---|---|---|
| загрузка macOS до SSH | ~50 с | ~50 с |
| загрузка симулятора | первая — ~6 мин (нагрузка до 37) | 10–16 с |
| снимок экрана симулятора | ~11 с | — |
| шаг Maestro «нажал → текст новой страницы» | 3,7 с медиана, худший 8,7 | **3,7 с** медиана (нажатие 2,0 + появление 1,7), худший 4,0 |
| запуск Maestro (пустой сценарий) | 54 с (впервые ставит драйвер XCTest) | 19–23 с |
| 10 переходов целиком | 62 с | 49 с |

Шаг Maestro от числа ядер не зависит: упирается в однопоточное — чтение дерева элементов через XCTest и
отрисовку `backboardd`. Ядра ускоряют загрузку, запуск и, главное, нативную сборку `xcodebuild`.
Эталон шага — **3,7 с**; заметно хуже — сначала искать фоновый процесс (`ps -Ao %cpu,command -r | head`).

Видеокарты нет: всё, что рисует iPhone, считает процессор (`backboardd` — целое ядро). Плавность и отклик здесь не
мерить — только «работает ли и как выглядит». Плавность iOS — только на айфоне.

## Правила

- **Память: виртуалка 12 ГБ, эмулятор Android ~4 ГБ, Docker (стенд) 9 ГБ — вместе не влезают в 31 ГБ.** Перед
  запуском виртуалки: `free -m`, свободно ≥ 13 ГБ; эмулятор Android на это время не запускать.
- **Только P-ядра** (`PIN=0-15`, `run.sh` делает сам). Без закрепления виртуалка зависала (см. «Грабли»).
- **В каждом новом симуляторе — отключить анализ фото** (чеклист, шаг 14): иначе после загрузки он ест до 8 ядер.
- **Перед рискованным — снимок.** Снимки внутренние, только на выключенной машине:
  `qemu-img snapshot -c <имя> mac.qcow2`, откат `-a <имя>`, список `-l`. Есть `macos-26.7.3-clean` (чистая macOS).
- **Выключать штатно** (`start.sh stop`), не `quit` в QMP: на ходу APFS может не дописать. **Не перезагружать**
  (`reboot`, «Restart»): на тёплой перезагрузке гость зависает. Нужна перезагрузка — `start.sh stop && start.sh`.
- **Отправка в App Store — только из облака Expo** (`eas build -p ios`, `eas submit`). Xcode 27 работает только на
  чипах Apple; по обычному графику Apple с апреля 2027 примет только сборки на Xcode 27. Виртуалка — для
  симулятора и проверок.
- **Лицензия macOS разрешает её только на технике Apple.** Виртуалка — временное решение владельца.
- Долгое в госте (распаковка, загрузки) — `nohup … &` в госте и проверка раз в минуту: команда SSH дольше 5 минут
  обрывается по таймауту, и с ней может умереть то, что запущено без `nohup`.

## Чеклист: новая виртуалка с нуля

Порядок, в котором всё уже один раз поднято (30.11–01.12.2026). Перед каждым шагом с риском — снимок диска.

| № | Шаг | Как | Проверка |
|---|---|---|---|
| 1 | ноутбук | свободно ≥ 13 ГБ памяти (`free -m`), диск ≥ 150 ГБ, `/dev/kvm`, пакеты `qemu-system-x86`, `qemu-utils`, `ovmf` | `qemu-system-x86_64 --version` |
| 2 | OSX-KVM | `git clone --depth 1 https://github.com/kholia/OSX-KVM ~/VMs/macos/osx-kvm` | коммит с поддержкой Tahoe (26) |
| 3 | установщик | `python3 fetch-macOS-v2.py -s tahoe` (без терминала его проверка падает на ширине экрана — сверить `BaseSystem.dmg` по `BaseSystem.chunklist` вручную), `qemu-img convert BaseSystem.dmg -O raw BaseSystem.img` | все блоки chunklist совпали |
| 4 | диск и запуск | `qemu-img create -f qcow2 mac.qcow2 200G`; `run.sh` с `PIN=0-15` | — |
| 5 | установка | `RAM_MB=8192 CPUS=4 ./run.sh install` → в загрузчике «macOS Base System» → Disk Utility: стереть диск **200 ГБ** (не 402 МБ — это OpenCore) в APFS, имя через `meta_l-a` → Reinstall macOS. Установщик качает ~15 ГБ и распаковывает до ~37 ГБ; экран может стоять — смотреть рост `mac.qcow2`. Перезагрузка → в загрузчике «macOS Installer» | рабочий стол |
| 6 | первая настройка | страна; «Set up as new»; Apple ID — Other Sign-In Options → Sign in Later → Skip; пользователь `arcana`, пароль из `~/.config/arcana/mac-vm.env`, галку «сброс через Apple Account» снять; геолокация, аналитика — нет; Screen Time — позже; FileVault — нет; обновления — только скачивать | вход в систему |
| 7 | SSH | в Терминале гостя `sudo launchctl load -w /System/Library/LaunchDaemons/ssh.plist`; ключ — `sshpass` (см. «Грабли»), запись `Host mac` в `~/.ssh/config` | `ssh mac true` |
| 8 | настройки гостя | `/etc/sudoers.d/arcana` (NOPASSWD); `pmset -a sleep 0 displaysleep 0 disksleep 0 powernap 0`; `systemsetup -settimezone Europe/Moscow`; `mdutil -i off /`; `com.apple.SoftwareUpdate` — все `Automatic*` в false; автовход — `/etc/kcpassword` + `autoLoginUser` | `sudo -n true` |
| 9 | анализ фото в macOS | `launchctl disable gui/$(id -u)/com.apple.mediaanalysisd` и то же для `com.apple.photoanalysisd`; применяется после холодного старта. Сам по себе он почти не грузит — главный пожиратель в симуляторе, шаг 14 | — |
| 10 | снимок | `start.sh stop`, `qemu-img snapshot -c macos-clean mac.qcow2` | в `-l` |
| 11 | Xcode | `scp` архива; `pkgutil --check-signature` (иначе стоп); `xip -x` (~4 мин) в `nohup`; `mv` в `/Applications`; `spctl -a -vv`; `xcode-select -s`; `xcodebuild -license accept`; `xcodebuild -runFirstLaunch` | `xcodebuild -version` |
| 12 | образ симулятора | `xcodebuild -downloadPlatform iOS` в `nohup` (~20 мин, 10,6 ГБ, без Apple ID) | `simctl list runtimes` |
| 13 | инструменты | Node — архив nodejs.org + SHASUMS256; Miniforge — сумма из GitHub API; `conda create -n ios ruby=3.3 openjdk=17 ccache`; `gem install cocoapods`; Maestro `MAESTRO_VERSION=<как на ноутбуке>`; пути — `scp ~/VMs/macos/guest/zshenv mac:.zshenv` | `ssh mac 'node -v; pod --version; java -version; maestro --version'` |
| 14 | симуляторы | `simctl create` iPhone 11 и iPhone SE (3rd gen); 17 Pro и 17 Pro Max Xcode создаёт сам. **В каждом**: `simctl boot <UDID>`, `simctl spawn <UDID> launchctl disable system/com.apple.mediaanalysisd` и `…/com.apple.photoanalysisd`, `simctl shutdown <UDID>` — иначе `mediaanalysisd` симулятора после загрузки ест 7–8 ядер | `simctl spawn <UDID> launchctl print-disabled system` |
| 15 | снимок | `qemu-img snapshot -c xcode-ready mac.qcow2` | в `-l` |
| 16 | замер | `scp ~/VMs/macos/guest/{bench.sh,bench-full.sh,d0.yaml,d4.yaml} mac:`, затем в госте `nohup ~/bench-full.sh > ~/bench.log &`; шаги — `~/d4.steps`, сравнить с «Скоростью» | шаг ≈ 3,7 с |

## Айфон (когда появится)

| Что | Как |
|---|---|
| модель | iPhone 11 или новее: получают текущую iOS 27, по скорости ближе к телефонам покупателей, чем флагман; 64 ГБ хватит. Чем новее, тем дольше будет получать свежую iOS (у моделей — 6–8 лет) |
| при покупке | продавец при тебе выходит из своего Apple ID, телефон стирается и активируется без экрана «Блокировка активации» — только потом платить; IMEI (`*#06#`) = настройки = коробка; «Детали и история обслуживания» без «Неизвестная деталь» (неоригинальный экран меняет отклик касания); аккумулятор ≥ 80 %; своя SIM ловит сеть |
| кабель | у iPhone 11–14 разъём Lightning: USB-C → Lightning |
| первая пара | только по кабелю («Доверять этому компьютеру»), дальше отладка по Wi-Fi. Пара сбрасывается после сброса телефона или переустановки виртуалки |
| подключение | в виртуалку — проброс USB по идентификатору устройства (айфон переподключается при паре); с Linux напрямую — `go-ios`, `libimobiledevice` (установка, системный лог, отчёты о падениях, скриншоты) |
| нужен аккаунт | платный Apple Developer: без него сборка на телефоне живёт 7 дней; айфон регистрируется по UDID, профиль подписи — файлом с сайта Apple (в Xcode виртуалки в Apple ID не входить) |

## Без виртуалки: облако Expo + айфон

Запасной путь, если виртуалка откажет. Нужны платный аккаунт и айфон.

| Что | Как | Без Mac |
|---|---|---|
| сборка для разработки | `eas build -p ios --profile development`, установка по ссылке или QR; JS — с Metro на ноутбуке по Wi-Fi, правка JS без новой сборки | да |
| TestFlight | `eas build -p ios` + `eas submit -p ios` | да |
| логи JS, отладчик Hermes | Metro и React Native DevTools на ноутбуке | да |
| системный лог, падения, скриншоты | `go-ios` / `libimobiledevice` с Linux | да |
| нажатия, сценарии | нужен WebDriverAgent, собрать его без Xcode трудно — нажимает владелец | плохо |
| точки остановки в Swift, Instruments | только Xcode | нет |

## Чего в виртуалке не проверить

| Что | Почему | Где проверять |
|---|---|---|
| доставка пушей с сервера (APNs) | симулятор принимает их только на Mac с чипом Apple или T2 | айфон + платный аккаунт Apple Developer |
| покупки Apple в sandbox | — | айфон; в симуляторе — файл `.storekit` без денег |
| плавность, отклик, жесты на ощупь | нет видеокарты, медленный процессор | айфон |
| показ пуша и переход по нему | проверяется: `xcrun simctl push booted com.arcanasense.app push.apns` | — |

## Сборка приложения и цикл

Скрипты — `project/destiny-matrix/mobile/scripts/`, окружение — `ios-env.sh` (вариант `apple`, локальный стенд,
Metro на **8082**: у Android свой 8081; симулятор видит ноутбук как `10.0.2.2`).

```bash
cd project/destiny-matrix/mobile
scripts/ios-metro.sh < /dev/null > ~/VMs/macos/metro-ios.log 2>&1 &   # Metro на 8082 с ключом обновлений
scripts/ios-build.sh --prebuild   # первый раз и после app.config.ts, plugins/, нативной зависимости; иначе без ключа
scripts/ios-run.sh                # поставить в симулятор и открыть на Metro ноутбука; open — перезапустить
scripts/ios-run.sh shot <имя>     # снимок в ~/VMs/macos/shots/<имя>.png
```

- `ios-sync.sh` (его зовёт `ios-build.sh`) копирует `mobile/` и шрифты сайта в `~/arcana/` гостя; `npm ci` в госте —
  только при смене `package-lock.json`.
- Сборка идёт в госте под `nohup`, `ios-build.sh` раз в 30 с печатает размер `~/arcana/build` и число компиляторов:
  `xcodebuild -quiet` молчит, пока компилирует. Первая полная — `pod install` ~1 мин + компиляция 423 с (01.12.2026,
  16 ядер), `.app` 328 МБ; дальше инкрементально.
- Подпись — `CODE_SIGN_IDENTITY=-` («на этом компьютере», без команды Apple). С `CODE_SIGNING_ALLOWED=NO` приложение
  без подписи: связки ключей нет, `expo-secure-store` падает, на экране «Не удалось открыть защищённое хранилище».
- `ios-run.sh` открывает приложение аргументами `simctl launch … --initialUrl http://10.0.2.2:8082
  -EXDevMenuIsOnboardingFinished YES -EXDevMenuShowsAtLaunch NO -EXDevMenuShowFloatingActionButton NO`:
  `simctl openurl` со схемой `arcanasense://` спрашивает «Открыть в Arcana Sense?», свежая установка открывает меню
  разработчика, а его шестерёнка закрывает «Купить» на снимках.
- JS правится без сборки: Metro на ноутбуке подхватывает правку сам. Ошибки JS — в `~/VMs/macos/metro-ios.log`,
  нативные — `ssh mac 'xcrun simctl spawn <UDID> log show --last 5m --predicate "process == \"ArcanaSense\""'`.
- Связка ключей iOS переживает удаление приложения (проверено 01.12.2026): язык и дата из `expo-secure-store`
  остались после `simctl uninstall` + установки. Чистый первый запуск — `xcrun simctl keychain <UDID> reset`.

### Запуск из окна Xcode (нужен для покупок по файлу StoreKit)

Файл StoreKit (`mobile/storekit/Arcana.storekit`) действует, только когда приложение запускает сам Xcode: `simctl launch`
его не видит. Запуск — AppleScript по SSH:

```bash
ssh mac 'open -a Xcode ~/arcana/mobile/ios/ArcanaSense.xcworkspace'
ssh mac 'osascript -e "tell application \"Xcode\"
set ws to active workspace document
set active run destination of ws to (first run destination of ws whose name is \"iPhone 17 Pro\")
run ws
end tell"'
ssh mac 'osascript -e "tell application \"Xcode\" to get status of last scheme action result of active workspace document"'
```

- Первый `osascript` macOS спрашивает окном «sshd-keygen-wrapper wants access to control Xcode» — «Allow» через
  `qmp.py click`. Пока окно висит, `osascript` молчит.
- Окно Xcode не видит путей из `~/.zshenv`: фаза Sentry зовёт голый `node`. Лечит ссылка
  `sudo ln -sf ~/opt/node/bin/node /usr/local/bin/node` (Xcode даёт фазам свой PATH, `/usr/local/bin` в нём есть);
  `launchctl setenv` и `ios/.xcode.env.local` не помогают.
- Xcode собирает в свою папку (`~/Library/Developer/Xcode/DerivedData`), не в `~/arcana/build`: первый раз — полная
  сборка. Ошибки: `get message of every build error of last scheme action result …`, лог — `get build log …`.
- В списке устройств Xcode только iPhone 17-й серии и Air; созданных через `simctl` iPhone 11 и SE там нет.
- Покупка по файлу StoreKit: окно «You're all set» висит, пока его не закрыть, и транзакция приходит в приложение только
  после «OK» — до этого заказ «ждёт оплаты».
- Тестовый пользователь живёт в базе стенда: на другом стенде его нет, а покупка на сайте без входа заводит его
  со случайным паролем.
- Ссылка на файл StoreKit и аргументы запуска (`--initialUrl`, флаги меню разработчика) — в схеме
  `ios/ArcanaSense.xcodeproj/xcshareddata/xcschemes/ArcanaSense.xcscheme`, `LaunchAction`.

### Пуши и напоминание в симуляторе

- Пуш: `xcrun simctl push <UDID> com.arcanasense.app push.json` с `{"aps":{"alert":{"title":…,"body":…}},"link":"arcanasense:///ru/account?tab=notifications"}`.
  При открытом приложении — баннер; нажатие открывает ссылку (`modules/arcana-push/ios/PushCenter.swift`).
- Нажать на баннер: Maestro с `appId: com.apple.springboard` видит системные уведомления; запустить сценарий
  `extendedWaitUntil` по тексту баннера заранее (старт Maestro ~20 с, баннер живёт ~5 с), потом слать пуш.
  Сценарий с `appId` приложения баннер не видит. В Центре уведомлений пуши сворачиваются в стопку, нажатие по ним
  приложение не открыло — нажимать баннер.
- Запланированные напоминания (`ArcanaDaily`) лежат в
  `~/Library/Developer/CoreSimulator/Devices/<UDID>/data/Library/UserNotifications/<id>/PendingNotifications.plist`
  (`plutil -convert xml1 -o - …`, идентификаторы `daily-ГГГГ-ММ-ДД`).
- Токен APNs симулятор на Intel не получает: `registerForRemoteNotifications` заканчивается ошибкой, приложение её
  глотает. Живой токен и доставка с сервера — только на айфоне.

### Maestro на iOS

- **Искать по `id`, не по тексту.** В дереве XCTest видны и элементы под наложениями (экран выбора языка лежит
  поверх вкладок), и соседние вкладки: `tapOn: Русский` нашёл не ту надпись и нажал мимо, `id: language-ru` — верно.
- **После `scrollUntilVisible` — `waitForAnimationToEnd`**: иначе нажатие на поле гасит докрутку, фокуса нет, а
  `inputText` «проходит» в пустоту (поля пустые, ошибка «Введите число»).
- **`scrollUntilVisible` с `centerElement: true`**: без него поле под нижней панелью вкладок считается видимым, и
  нажатие попадает в кнопку вкладки (на 17 Pro вместо поля открылась «Матрица»).
- **После нажатия на поле — `waitForAnimationToEnd`, потом `inputText`**: пока выезжает клавиатура, первая цифра
  теряется (`14` → `4` на 17 Pro).
- **`hideKeyboard` у цифровой клавиатуры ненадёжен**: у `number-pad` на iOS нет «Готово». Кнопки нажимаются и при
  открытой клавиатуре (`keyboardShouldPersistTaps="handled"`), так что шаг можно пропустить.
- Снимки `takeScreenshot` — по относительному имени в `--test-output-dir`; абсолютный путь не работает.
- **`openLink` со схемой `arcanasense://`** iOS переспрашивает окном «Open in “Arcana Sense”?»: после него
  `tapOn: {text: Open, optional: true}`. Ссылка на тот же экран, что уже открыт, его не перезагружает — сначала уйти назад.
- **`back` в Maestro — только Android**; на iOS — кнопка «назад» в заголовке (`point: 9%,10%` на 17 Pro).
- **`launchApp` теряет файл StoreKit** запуска из Xcode: покупки проверять без перезапуска приложения.
- **Без сети**: остановить стенд целиком (next на 3000 и uvicorn на 8010), Metro оставить. Одного uvicorn мало:
  статьи отдаёт next. Обратно — `run-python.sh` с теми же переменными (02.12.2026).

## Состояние приложения для iOS

01.12.2026: вариант сборки `apple` (`app.config.ts`: раздел `ios`, шрифты сайта через `UIAppFonts`), развилки в
коде — покупки (канал `none`: ни Google Play, ни Т-Банк; «Купить» ведёт на «Покупки недоступны» до этапа L), подпись
сборки «App Store», визиты `apple`, без напоминания. Свои модули (`modules/arcana-*`) — только Android, JS подключает
их через `requireOptional…`. Сервер `apple` ещё не принимает (визиты, `/mobile/version`) — этап H.

Работает в симуляторе: проход гостя целиком (язык, дата, «Сегодня», схема, «Пара», «Знания», «Для вас»). Что
пришлось поправить под iOS: `AppState` `focus` — только Android (на iOS — нативная красная ошибка), прогрев вкладок —
только Android (на iOS оставлял приложение на чужой вкладке), `automaticallyAdjustKeyboardInsets` у прокрутки страниц
(клавиатура закрывала поля даты). Порядок дальше — `docs/mobile-ios-plan.md`.

## Грабли, на которые уже наступали

- **Зависание**: процессор гостя занят, диск и сеть по нулю, экран застыл (и мышь не двигается), часы стоят.
  Дважды при установке macOS — на 8 и на 4 ядрах без закрепления. Гипотеза: потоки прыгают между P- и E-ядрами.
  С `taskset -c 0-15` зависаний в работе не было: 4 ядра — распаковка Xcode, первая загрузка симулятора с
  нагрузкой 37, Maestro; 16 ядер — загрузки симулятора и три прогона замера. Единственное зависание на P-ядрах —
  тёплая перезагрузка (пункт ниже). Признак: `/proc/<pid qemu>/io` — `rchar`/`wchar` не растут минутами при
  CPU 400–800 %. Выход: `start.sh stop` не сработает — `quit` в QMP, `qemu-img check mac.qcow2`, запуск заново.
- **Паника гостя «NMIPI for unresponsive processor: cross-call timeout»** (01.12.2026): гость перезагрузился сам,
  когда на ноутбуке шла сборка стенда (`compose/scripts/run.sh`) на тех же P-ядрах, к которым привязана виртуалка, —
  ядро гостя не дождалось ответа своего процессора. Тяжёлое на ноутбуке (сборка Docker, Gradle, полный `jest`) — при
  выключенной виртуалке или до её запуска. Отчёт о панике — `/Library/Logs/DiagnosticReports/Kernel-*.panic` в госте,
  Apple его не отправлять. После такой перезагрузки загрузчик OpenCore ждёт выбора: пробел, стрелка вправо, Enter
  через `qmp.py key`, как в `start.sh`.
- **Штатное выключение тоже зависает** (01.12.2026 дважды, в 20:54 и 22:53, оба раза после долгой работы с симулятором
  и окном Xcode): `start.sh stop` ждёт 90 с, гость не отвечает, запись на диск стоит. Выход тот же — `quit` в QMP и
  `qemu-img check mac.qcow2`; оба раза образ был цел. Снимок после этого — уже на выключенной машине.
- **Зависание на «тёплой» перезагрузке гостя**: `sudo reboot` с 16 ядрами (01.12.2026) — экран застыл ровно на
  команде, все 16 ядер крутятся, диск по нулю. Первое зависание при установке тоже пришлось на перезагрузку
  установщика. Штатное выключение `shutdown -h` (`start.sh stop`) отрабатывает за 7 с. **Гостя не перезагружать —
  выключать и запускать заново** (`start.sh stop && start.sh`).
- **`mediaanalysisd` внутри симулятора** (анализ фото iOS, родитель — `launchd_sim`, путь внутри образа
  `…/iOS 26.5.simruntime/…`) после загрузки симулятора ест 7–8 ядер и сбивает замеры: шаг Maestro с ним 4,8–5,4 с
  против 3,7. Сначала я отключил одноимённую службу macOS — не помогло: она стоит на 0 %. Отключение в симуляторе —
  чеклист, шаг 14, действует со следующей загрузки симулятора. Службы самой macOS остановить на ходу не даёт SIP
  (`bootout` → «Operation not permitted»), `kill` — launchd поднимает снова.
- **Нажатие Maestro на вкладку сайта в Safari иногда не срабатывает**: 1 раз из ~40 «Пара» не открыла страницу за
  30 с — нажатие пришлось на догрузку предыдущей. Один такой сбой — перезапустить сценарий, не звать регрессией.
- **`pod install`: «The Swift pod `AppCheckCore` depends upon `GoogleUtilities` and `RecaptchaInterop`, which do not
  define modules»** — его тянет вход через Google. Лечится модульными заголовками только этим двум подам:
  `expo-build-properties` → `ios.extraPods: [{ name, modular_headers: true }]` (уже в `app.config.ts`).
- **После загрузки гостя `XprotectService` (антивирус macOS) проверяет весь образ симулятора** — 7–8 ядер, полчаса и
  больше; сборка в это время стоит: `actool` (каталоги картинок) ждёт на 0 % процессора. Отключить без снятия SIP
  нельзя. Большие файлы в домашнем каталоге гостя (копия образа симулятора, архив Xcode) — удалять сразу.
- **Metro отвечает 500 «Must specify --private-key-path argument to sign development manifest»**: в `app.config.ts`
  есть `updates.codeSigningCertificate`, и клиент iOS просит подписанный манифест. Metro для iOS — только через
  `scripts/ios-metro.sh` (ключ `~/.config/arcana/updates-keys/private-key.pem`).
- **ccache не участвует**: `apple.ccacheEnabled` прописывает `CC = ccache-clang.sh`, но Xcode 26 вызывает `clang`
  напрямую — `ccache -s` пуст после сборок. Смена настроек сборки из командной строки (`CODE_SIGN_IDENTITY`)
  пересобирает всё заново (216 с).
- **Нет стрелки «назад» на экране, открытом с экрана без системной шапки** (вкладки, кабинет): кнопка в дереве есть и
  нажимается, но не рисуется. iOS 26 не рисует её, когда шапка появляется с анимацией после скрытой. Лечит патч
  `mobile/patches/react-native-screens+4.30.1.patch` (показ без анимации, если шапка была скрыта). При обновлении
  `react-native-screens` проверить, нужен ли он ещё: «Сегодня» → «Купить», стрелка слева вверху.
- **`patch-package` без `--include`** тащит в патч сборочный мусор из `node_modules/<пакет>/android/.cxx` (2,7 МБ):
  `npx patch-package <пакет> --include '<путь к файлу>'`.
- **Не править скрипт, пока он выполняется**: bash читает файл по ходу, и хвост прогона исполнит сдвинутые строки.
- **Экран установщика macOS замирает, хотя работа идёт**: в фазе загрузки полоса не двигается. Смотреть рост
  `mac.qcow2` и чтение/запись процесса QEMU, не картинку.
- **Загрузчик OpenCore по умолчанию стоит на EFI** и ждёт 2 с. Диск по умолчанию из macOS не задать: `bless` и
  «Загрузочный диск» блокирует SIP. Выбирает `start.sh` (пробел — остановить отсчёт, стрелка вправо, Enter).
- **Apple ID с этого компьютера не создать**: «Your account cannot be created at this time» (антифрод Apple; VPN,
  несовпадение страны, несколько попыток подряд). Для Xcode он не понадобился: архив из Internet Archive
  (`xcode-26.6`), подпись проверена дважды — на Linux (цепочка Software Update → Apple Root CA, корень сверен с
  `apple.com/appleca/AppleIncRootCertificate.cer`, RSA-подпись оглавления и суммы содержимого) и в госте
  (`pkgutil --check-signature` → «signed Apple Software», `spctl` → «source=Apple System»). Образ симулятора
  `xcodebuild -downloadPlatform iOS` качает без входа.
- **Homebrew на Intel Mac больше не ставится**: установщик — «only supported on Apple Silicon processors!». Node —
  архивом с nodejs.org (сверка SHASUMS256), остальное — Miniforge (conda-forge собирает под osx-64; сумма
  установщика — в описании релиза GitHub, поле `digest`: файл `.sha256` по ссылке `latest/download` отдаёт 404).
- **`pod`: «can't find gem cocoapods»** — нет `GEM_HOME`; conda задаёт его только при `conda activate`, поэтому он
  прописан в `~/.zshenv`.
- **Java в conda-окружении** лежит в `envs/ios/lib/jvm/bin`, не в `envs/ios/bin`: нужен `JAVA_HOME`.
- **`sshpass` висит или ругается `ksshaskpass`**: на ноутбуке `SSH_ASKPASS_REQUIRE=prefer`, плюс ssh сначала
  предлагает ключ. Вход по паролю скриптом: `env -u SSH_ASKPASS -u SSH_ASKPASS_REQUIRE -u DISPLAY sshpass -e ssh
  -o PubkeyAuthentication=no …`. Сейчас пароль не нужен: ключ уже в госте.
- **`sysadminctl -autologin set`** даёт ошибку 22: автовход сделан через `/etc/kcpassword` (пароль XOR с ключом
  `7D 89 52 23 D2 BC DD EA A3 B9 1F`, дополнение до кратного 12) и `autoLoginUser` в `com.apple.loginwindow`.
- **«Выделить всё» в госте — `meta_l-a`**, не `ctrl-a`: так диск получил имя «Macintosh HDUntitled». Системный том
  запечатан, переименовать нельзя — имя оставлено.
- **Первый `simctl openurl` после загрузки симулятора** отваливается по таймауту, пока не спала нагрузка: ждать
  `sysctl -n vm.loadavg` < 10.
- **Установщик сам взял последнюю macOS**: режим восстановления был 26.6.2, поставилась 26.7.3.
- `start.sh` нажимает клавиши загрузчика первые ~5 с; если хост занят (Docker Desktop, сборка), загрузчик появляется
  позже, и виртуалка стоит на выборе диска («EFI» выделен), SSH не отвечает. `qmp.py shot` покажет экран; лечится
  `python3 qmp.py key right && python3 qmp.py key ret` (02.12.2026).
