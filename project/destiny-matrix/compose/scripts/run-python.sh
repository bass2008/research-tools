#!/usr/bin/env bash
# Запуск без докера: uvicorn и next dev, оба подхватывают правки без перезапуска.
# Аргументы ru/en сохранены как алиасы общего приложения, язык выбирается по Host.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
  "") ;;
  *) echo "использование: run-python.sh"; exit 1 ;;
esac
export SITE_LANG=ru NEXT_PUBLIC_SITE_LANG=ru NEXT_PUBLIC_SUPPORTED_LOCALES=ru,en
export ALL_FREE_WITHOUT_PAYMENT="${ALL_FREE_WITHOUT_PAYMENT:-0}"
export WEB_PORT="${WEB_PORT:-3000}" API_PORT="${API_PORT:-8010}"
export MOCK_PAYMENTS="${MOCK_PAYMENTS:-1}" SESSION_COOKIE_SECURE=0
export NEXT_PUBLIC_ALL_FREE_WITHOUT_PAYMENT="$ALL_FREE_WITHOUT_PAYMENT"
# как в compose: PDF стенда лежат в локальном каталоге, а не в бакете S3
export REPORTS_STORE="${REPORTS_STORE:-local}"
# как в compose: без постоянного ключа API подписывает токены случайным при каждом старте —
# сессии слетают после перезапуска, а токен агента индивидуальных разборов не принимается
export JWT_SECRET="${JWT_SECRET:-local-development-secret-not-for-prod-000}"
# the phone at home and the Android emulator reach the stand by these addresses (the app's «Локалхост»):
# the site profile and next dev's allowedDevOrigins both read them
export MOBILE_LOCAL_HOSTS="${MOBILE_LOCAL_HOSTS-192.168.0.95,10.0.2.2}"

PY="${PY:-/home/sergey/miniconda3/envs/research3.12/bin/python}"
LOGS=/tmp/arcana; mkdir -p "$LOGS"

# ключи Postbox и секрет браузера печати лежат вне репозитория: без smtp.env письма пишутся в лог
for env in ~/.config/arcana/smtp.env ~/.config/arcana/reports.env; do
  if [ -f "$env" ]; then set -a; . "$env"; set +a; fi
done

# JS updates of the app (docs/mobile-requirements.md «Версии и обновления»): files in api/var/updates, the manifest
# signed with the key whose certificate is mobile/certs/certificate.pem
if [ -f ~/.config/arcana/updates-keys/private-key.pem ]; then
  export APP_UPDATES_KEY_FILE="${APP_UPDATES_KEY_FILE:-$HOME/.config/arcana/updates-keys/private-key.pem}"
fi

# Локальная разработка никогда не отправляет настоящие письма, включая smtp.env.
export MAIL_TO_LOG=1
export MAIL_SITE_ORIGIN="http://localhost:$WEB_PORT"

# Один и тот же allowlist передаём BFF и API, включая Host внутреннего браузера.
export SITE_PROFILES="$("$PY" - <<'CONFIG'
import json, os
port = os.environ["WEB_PORT"]
provider = os.environ.get("PAYMENT_PROVIDER", "mock")
ru = f"http://localhost:{port}"
mobile_hosts = [f"{host.strip()}:{port}" for host in os.environ.get("MOBILE_LOCAL_HOSTS", "").split(",") if host.strip()]
com = lambda origin, hosts: {"origin": origin, "hosts": hosts, "defaultLocale": "en", "locales": ["en", "ru"],
                             "payments": [{"id": provider, "provider": provider,
                                           "notificationUrl": f"{ru}/api/payments/notify/{provider}"}]}
# a phone's address gets a profile of its own: links the server builds (a PDF file, a bank's return) lead back to the
# address the phone used — under 127.0.0.1 they pointed at the phone itself
print(json.dumps([
    {"origin": ru, "hosts": [f"localhost:{port}", f"ru.localhost:{port}"],
     "defaultLocale": "ru", "locales": ["ru", "en"],
     "payments": [{"id": provider, "provider": provider,
                   "notificationUrl": f"{ru}/api/payments/notify/{provider}"}]},
    com(f"http://127.0.0.1:{port}", [f"127.0.0.1:{port}", f"com.localhost:{port}", f"host.docker.internal:{port}"]),
    *[com(f"http://{host}", [host]) for host in mobile_hosts],
    # http://localhost without a port: VK ID sign-in works locally only here (scripts/local-port80.py forwards it).
    # Not a second Russian profile: a Russian PDF looks for exactly one (web/lib/siteProfile.ts printLinkSite)
    {"origin": "http://localhost", "hosts": ["localhost"], "defaultLocale": "en", "locales": ["en", "ru"],
     "payments": [{"id": provider, "provider": provider, "notificationUrl": f"{ru}/api/payments/notify/{provider}"}]},
]))
CONFIG
)"

# Печать PDF без докера не работает: Chromium живёт в контейнере. Если демон отвечает —
# поднимаем его тем же образом, что и в compose; браузер видит фронт как host.docker.internal.
if docker info >/dev/null 2>&1; then
  docker build -q -f compose/browser.Dockerfile -t arcana-browser:dev compose >/dev/null
  docker rm -f arcana-browser-dev >/dev/null 2>&1 || true
  docker run -d --name arcana-browser-dev -p 3001:3001 --memory 512m \
    -e BROWSER_SECRET="${BROWSER_SECRET:-dev-browser-secret}" \
    --add-host host.docker.internal:host-gateway arcana-browser:dev >/dev/null
  export BROWSER_URL=http://127.0.0.1:3001 WEB_INTERNAL_URL="http://host.docker.internal:$WEB_PORT"
  echo "== браузер печати поднят"
else
  echo "== docker не отвечает: печать PDF будет недоступна"
fi

# Ждём, пока порт реально освободится: `sleep 2` не хватало, и uvicorn падал на «address already
# in use» — скрипт при этом молча висел в ожидании здоровья, а выглядело как зависшая сборка.
for port in "$API_PORT" "$WEB_PORT"; do
  for pid in $(ss -ltnp 2>/dev/null | grep ":$port " | grep -o 'pid=[0-9]*' | cut -d= -f2); do kill "$pid"; done
done
for port in "$API_PORT" "$WEB_PORT"; do
  for _ in $(seq 1 40); do
    ss -ltn 2>/dev/null | grep -q ":$port " || break
    sleep 0.5
  done
done

echo "== api"
# setsid --fork, а не просто setsid: без форка процесс остаётся потомком скрипта, и bash в конце
# ждёт его завершения — скрипт не выходил, пока работает api, и это выглядело как зависание.
(cd api && PYTHONPATH=.. "$PY" -m app.schema ensure >>"$LOGS/api.log" 2>&1 \
  && PYTHONPATH=.. setsid --fork "$PY" -m uvicorn app.main:app --host 127.0.0.1 --port "$API_PORT" \
       --reload --reload-dir app --reload-dir ../engine \
       </dev/null >>"$LOGS/api.log" 2>&1 &)

echo "== фронт: режим разработки Next.js"
cd web
# После перезапуска кеш Turbopack в .next/dev ломается: страницы перезагружаются по кругу.
rm -rf .next/dev
export NEXT_PUBLIC_BUILD_COMMIT="$(git rev-parse --short HEAD)$(git diff --quiet HEAD -- .. || echo +)"
export NEXT_PUBLIC_BUILD_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
export NEXT_PUBLIC_BUILD_TIME="$(TZ=Europe/Moscow date '+%Y-%m-%d %H:%M МСК')"
export NEXT_PUBLIC_SITE_URL="${SITE_URL:-http://127.0.0.1:$WEB_PORT}"
# dev-сервер собирает страницы по запросу; SESSION_COOKIE_SECURE=0 задан выше для HTTP.
NODE_ENV=development API_INTERNAL_URL="http://127.0.0.1:$API_PORT" \
  setsid --fork ./node_modules/.bin/next dev -p "$WEB_PORT" </dev/null >"$LOGS/web.log" 2>&1 &

# Ожидание с пределом: молчаливое «висит» ничего не говорит о причине, а причина всегда в логе.
for _ in $(seq 1 90); do
  curl -sf -o /dev/null "http://127.0.0.1:$WEB_PORT/" \
    && curl -sf -o /dev/null "http://127.0.0.1:$API_PORT/api/health" && ready=1 && break
  sleep 1
done
if [ "${ready:-0}" != 1 ]; then
  echo "не поднялось за 90 с:"
  curl -sf -o /dev/null "http://127.0.0.1:$API_PORT/api/health" || { echo "-- api ($LOGS/api.log)"; tail -5 "$LOGS/api.log"; }
  curl -sf -o /dev/null "http://127.0.0.1:$WEB_PORT/" || { echo "-- фронт ($LOGS/web.log)"; tail -5 "$LOGS/web.log"; }
  exit 1
fi
# Port 80 needs `sysctl net.ipv4.ip_unprivileged_port_start=80` once; without it the forwarder is skipped.
if [ "$(cat /proc/sys/net/ipv4/ip_unprivileged_port_start 2>/dev/null || echo 1024)" -le 80 ]; then
  for pid in $(ss -ltnp 2>/dev/null | grep ":80 " | grep -o 'pid=[0-9]*' | cut -d= -f2); do kill "$pid"; done
  setsid --fork "$PY" ../compose/scripts/local-port80.py "$WEB_PORT" </dev/null >>"$LOGS/port80.log" 2>&1
  echo "VK ID локально: http://localhost (порт 80 → $WEB_PORT)"
fi
echo "сайт: http://127.0.0.1:$WEB_PORT (COM) / http://localhost:$WEB_PORT (RU)  ·  логи: $LOGS"
