# Окружение Android

Всё стоит в домашнем каталоге, без sudo (sudo на машине просит пароль).

## Где что лежит

| Что | Где |
|---|---|
| JDK 17 (Temurin 17.0.20.1) | `~/Android/jdk17` |
| Android SDK | `~/Android/Sdk`: cmdline-tools, platform-tools, emulator, platforms 35 и 36, build-tools 35 и 36, ndk, cmake, образы `android-35;google_apis;x86_64` и `android-31` |
| переменные | `~/Android/env.sh` (`JAVA_HOME`, `ANDROID_HOME`, PATH с `adb`, `emulator`, Maestro). `.bashrc` подключает его, **неинтерактивный bash — нет**: в скриптах и командах агента `. ~/Android/env.sh` первой строкой |
| Maestro | `~/.maestro`, 2.10.0 |
| Node | системный v26.4.0 |
| проект | `project/destiny-matrix/mobile`. `android/` и `ios/` создаёт `expo prebuild`, в git их нет (`.gitignore`) |
| APK для владельца | `/home/sergey/Samba/apk/`: `arcana-sense-dev.apk` (дев), `arcana-sense-dev-qa.apk`, `arcana-sense-rustore-1.0.0-prerelease.apk`, `arcana-sense-rustore-1.0.0.apk`. Какая сборка куда — `docs/mobile-builds.md` |

## Эмуляторы

| AVD | Устройство | Экран | Android | Для чего |
|---|---|---|---|---|
| `pixel` | Pixel 7 | 1080×2400, 420 dpi, 4 ГБ | 15 (API 35) | основной: проверка сборки, эталон `perf/emulator-pixel.json` |
| `pixel-b`, `pixel2` | Pixel 7 | 1080×2400 | 15 | копии `pixel` |
| `miui12` | Pixel 5 | 1080×2340 | 12 (API 31) | старый Android |

```bash
. ~/Android/env.sh
emulator -avd pixel -no-snapshot-save -no-boot-anim -gpu host &   # без окна: + -no-window -no-audio
adb wait-for-device                        # готов за ~20 с
adb exec-out screencap -p > shot.png       # снимок экрана, читается Read
adb emu kill
```

- `-gpu host` обязательно. `swiftshader` рисует программно, и замеры плавности на нём врут (`docs/mobile-tech.md`).
- Ноутбук из эмулятора — `10.0.2.2`. Стенд — `http://192.168.0.95:3000` (адрес ноутбука в домашней сети; телефону —
  только этот, ему нужна домашняя сеть). Metro для эмулятора: `adb reverse tcp:8081 tcp:8081`.
- Телефон и эмулятор одновременно — `export ANDROID_SERIAL=<серийный>` (серийный эмулятора `emulator-5554`).

## Телефон владельца

Samsung S24 Ultra, 1440p: эталон плавности `perf/s24-ultra.json`. Подключение по Wi-Fi и правила работы с ним — в
`SKILL.md` («Правила владельца», «Подключение»).

## Ключи и секреты

Только в `~/.config/arcana/`, в репозиторий — никогда (репозиторий публичный). Значения не печатать.

| Файл | Для чего |
|---|---|
| `android/app/debug.keystore` | отладочный ключ дев-сборок. Лежит в сгенерированном `android/`, в git его нет: потеряешь — дев-сборка не встанет поверх установленной |
| `android-release.jks`, `android-release.env` | релизный ключ (RuStore, Google Play), его берёт `store-build.sh` |
| `google-upload.jks`, `google-upload.env`, `google-upload-certificate.pem` | ключ загрузки Google Play: им `store-build.sh google` подписывает AAB; ключ подписи для консоли — `scripts/google-pepk.sh` |
| `rustore-push.env` | RuStore Push: проект дев (отладочный ключ) и прод (релизный), сервисные токены. Проект привязан к SHA-256 подписи |
| `google-services.json`, `fcm.env` | FCM: файл для сборки и сервисный аккаунт для отправки с сервера |
| `rustore-api.env` | ключ RuStore Public API (загрузка релиза) |
| `appmetrica.env` | ключ AppMetrica — только для релиза; дев и пре-релиз собираются без AppMetrica |
| `hawk.env` | токены Hawk; DSN выдаёт `scripts/hawk-dsn.sh HAWK_TOKEN_MOBILE_DEV` |
| `test-auth.env` | пароль тестового контура для кнопки «Тест» панели разработки |
| `updates-keys/` | закрытый ключ подписи OTA-обновлений (открытый — `mobile/certs/certificate.pem`) |

Как сборка выбирает пуши, сервер, подпись — `docs/mobile-builds.md`.

## Память

| Кто | Сколько |
|---|---|
| ноутбук всего | 31 ГБ, 32 потока (i9-13900HX: P-ядра — логические 0–15, E-ядра — 16–31) |
| Docker Desktop (стенд) | 9 ГБ |
| эмулятор `pixel` | ~4 ГБ |
| виртуалка macOS (iOS) | 12 ГБ — с эмулятором Android **по очереди** (`ios-env.md`) |

## Грабли окружения

- **Gradle без `prebuild` берёт нативную часть последнего `prebuild`.** После `store-build.sh` в `android/` лежит
  конфигурация сборки для магазина: адрес обновлений — прод, версия — магазинная. 01.12.2026 тестовый APK, собранный
  одним `./gradlew :app:assembleRelease`, получил JS локальной сборки, но проверял обновления на проде — и прод
  записал эмулятор в учёт устройств. После сборки для магазина локальная — только `phone-build.sh --prebuild`;
  проверка: `aapt2 dump xmltree --file AndroidManifest.xml <apk> | grep -A2 EXPO_UPDATE_URL`.
- Неинтерактивный bash не видит `adb` и `emulator` — забыт `. ~/Android/env.sh`.
- Maestro сохраняет `takeScreenshot` только в `~/.maestro/tests/<дата>/<flow>/takeScreenshot/`: абсолютный путь
  отвергает.
- `hawk-map.sh` (карты исходников в Hawk) 30.11.2026 падал на Bad Gateway: APK при этом собран и уже в Samba,
  сбой на стороне Hawk.
- Установка на телефон висит, потом выход 143: телефон заблокирован, и диалог Play Protect не виден. Разбудить и
  разблокировать телефон (попросить владельца), поставить заново.
- В окружении задано `SSH_ASKPASS=ksshaskpass` с `SSH_ASKPASS_REQUIRE=prefer`: `ssh`/`sshpass` без терминала зовут
  окно KDE вместо пароля. Для скриптового входа по паролю — `env -u SSH_ASKPASS -u SSH_ASKPASS_REQUIRE -u DISPLAY`.
- Покупка Google на эмуляторе — только мок: стенд поднимать `GOOGLE_PLAY_MOCK=1 MOCK_PAYMENTS=1 compose/scripts/run-python.sh`,
  иначе `/mobile/billing/status` отдаёт `provider: null`. Страна мок-магазина по умолчанию RU — это канал Т-Банка;
  для Google: пять касаний по версии в «Настройках» → панель разработчика → «US». Новый аккаунт стенда входит только
  после подтверждения почты: ссылка — в `/tmp/arcana/api.log` (`MAIL_TO_LOG=1`).
- `adb install -r` поверх старой сборки оставляет её скачанные обновления: если обновление новее встроенного JS новой
  сборки, запускается оно, а не JS сборки. Проверяя, какое обновление получит новая сборка, выкладывать его после
  сборки и запускать дважды; что запущено — `app_update_clients.update_id` на стенде.
