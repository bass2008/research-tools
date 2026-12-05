#!/usr/bin/env bash
# The whole release of a committed tree to prod (docs/release-process.md §1–8), one command:
# build, sitemap crawl, gate, manifest, test contour with acceptance and bank payments, prod, prod checks,
# test contour off, cleanup; with --ota also the app's JS update to the channel test. Stops at the first failure.
#   compose/scripts/release-prod-full.sh [--skip-checks] [--new /ru/page --new /en/page] [--payments 8,13,4]
#                                        [--ota 1.0.0[:rustore,google]]
# --ota: the app's JS update for the store build 1.0.0, to RuStore and Google Play unless the stores are named; one
# update is one version in every store — the last one plus one (1.0.1 → 1.0.2), written as three numbers
# --skip-checks: build, crawl and gate already passed for this code, and later commits changed no site code.
# --clear-hawk: empty both Hawk projects after prod; only when the owner asks for it.
# --payments 8,13: payments on the test bank; none by default — only when asked, when the release touched them or
# may have (docs/release-process.md §5).
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD
PY="${PY:-/home/sergey/miniconda3/envs/research3.12/bin/python}"
SSH="${ARCANA_SSH_USER:-root}@${ARCANA_PROD_IP:-45.80.130.166}"
CHECKS=1 NEW=() PAYMENTS=none OTA="" CLEAR_HAWK=0
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-checks) CHECKS=0; shift ;;
    --new) NEW+=("$2"); shift 2 ;;
    --payments) PAYMENTS="$2"; shift 2 ;;
    --ota) OTA="$2"; shift 2 ;;
    --clear-hawk) CLEAR_HAWK=1; shift ;;
    *) echo "неизвестный ключ: $1" >&2; exit 2 ;;
  esac
done
R="$ROOT/reports/release-$(date +%F)"; mkdir -p "$R"
step() { echo; echo "=== $(date +%T) $*"; }
stop() { echo "СТОП: $*" >&2; exit 1; }

step "0. ветка, дерево, сеть"
[ "$(git branch --show-current)" = main ] || stop "ветка не main"
[ -z "$(git -C "$ROOT/../.." status --porcelain)" ] || stop "в репозитории незакоммиченные правки — релиз только из коммита"
for _ in 1 2 3; do
  [ "$(curl -s -m 8 -o /dev/null -w '%{http_code}' https://cr.selcloud.ru/v2/)" = 401 ] \
    || stop "cr.selcloud.ru не отвечает с этого компьютера — нужен VPN, через который открывается Selectel"
done
HEAD=$(git rev-parse --short HEAD)
echo "коммит $HEAD, отчёт $R"

serve() {
  # a free port finds no pid: grep's 1 must not end the run under pipefail
  ss -lptnH "sport = :3399" | grep -oP 'pid=\K[0-9]+' | xargs -r kill || true
  (cd web && PORT=3399 HOSTNAME=127.0.0.1 setsid --fork node .next/standalone/server.js >"$R/standalone.log" 2>&1)
  for _ in $(seq 1 60); do
    curl -sf -o /dev/null -H "Host: arcana-sense.ru" http://127.0.0.1:3399/ && return 0; sleep 1
  done
  stop "сборка на :3399 не поднялась ($R/standalone.log)"
}

if [ "$CHECKS" = 1 ]; then
  step "1. сборка с боевым адресом"
  (cd web && NEXT_PUBLIC_SITE_URL=https://arcana-sense.ru npm run build) >"$R/build.log" 2>&1 || stop "сборка ($R/build.log)"
  serve
  step "1. перебор карты сайта"
  ARGS=(); for n in "${NEW[@]}"; do ARGS+=(--new "$n"); done
  "$PY" compose/scripts/release-crawl.py "$R/crawl.json" "${ARGS[@]}" | tee "$R/crawl.log"
  "$PY" - "$R/crawl.json" <<'PY' || stop "перебор нашёл дефекты ($R/crawl.json)"
import json, sys
left = {k: v for k, v in json.load(open(sys.argv[1]))["problems"].items() if v}
print("дефекты перебора:", left or "нет")
sys.exit(1 if left else 0)
PY
  "$PY" ../../tools/seo/build-position-arcanum.py --check
  step "2–3. гейт: тесты, сборка, e2e (~40 мин, лог $R/gate.log)"
  ARCANA_TEST_LOGS="$R/gate-logs" bash compose/scripts/run-tests.sh >"$R/gate.log" 2>&1 \
    || { grep -E "УПАЛО|FAILED" "$R/gate.log" | tail -5; stop "гейт ($R/gate.log)"; }
  grep -E "passed|failed" "$R/gate.log" | tail -5
else
  step "1–3. проверки пропущены (--skip-checks)"
  curl -sf -o /dev/null -H "Host: arcana-sense.ru" http://127.0.0.1:3399/ || serve
fi

step "5. манифест и кандидат"
"$PY" compose/scripts/release-manifest.py --output reports/unified/release-manifest.json --preflight passed \
  --sitemap-url http://127.0.0.1:3399/sitemap.xml
compose/scripts/assert-release-candidate.sh
(cd compose && docker compose -f docker-compose.localized.yml down) >/dev/null 2>&1 || true

step "5. тестовый контур (10–15 мин)"
(cd compose && ./scripts/release-test.sh) 2>&1 | tee "$R/release-test.log"

step "5. приёмка теста"
accept() { "$PY" compose/scripts/release-acceptance.py "$R" 2>&1 | tee "$R/acceptance.log" | tail -3
  tail -1 "$R/acceptance.log" | awk '{ exit !($1 == $3) }'; }
# one repeat: a single timeout of the cabinet passed on repeat before (release 01.12)
accept || { echo "повтор приёмки"; accept; } || stop "приёмка теста ($R/acceptance.log)"

if [ "$PAYMENTS" = none ]; then
  step "5. оплаты на тестовом банке не выбраны"
else
  step "5. оплаты на тестовом банке: $PAYMENTS"
  COMBOS="$PAYMENTS" "$PY" compose/scripts/release-payments.py "$R" 2>&1 | tee "$R/payments.log" | tail -2
  grep "^PAYMENTS DONE" "$R/payments.log" | awk '{ exit !($3 == $5) }' || stop "оплаты ($R/payments.log)"
fi

step "5. прод"
(cd compose && ./scripts/release-prod.sh) 2>&1 | tee "$R/release-prod.log"

if [ "$CLEAR_HAWK" = 1 ]; then
  step "5. очистка Hawk"
  (set -a; . ~/.config/arcana/hawk.env; set +a
   for p in "acrana-sense.ru prod" "acrana-sense.ru test"; do "$PY" compose/scripts/hawk-clear.py "$p" --apply | tail -1; done) \
    2>&1 | tee "$R/hawk.log"
fi

step "6. приёмка прода"
curl -s -m 20 https://arcana-sense.ru/version/current.txt | tee "$R/prod-version.txt" | grep -q "$HEAD" || stop "на проде не $HEAD"
(cd infra && BASE=https://arcana-sense.ru ./check.sh) 2>&1 | tee "$R/prod-check.log"
SMOKE=(); for n in "${NEW[@]}"; do case "$n" in /en/*) SMOKE+=(--com "$n") ;; *) SMOKE+=(--ru "$n") ;; esac; done
"$PY" compose/scripts/release-prod-smoke.py "${SMOKE[@]}" 2>&1 | tee "$R/prod-smoke.log"
"$PY" - "reports/unified/prod-before-$HEAD.json" "reports/unified/prod-after-$HEAD.json" <<'PY' || true
import json, sys
a, b = (json.load(open(p)) for p in sys.argv[1:3])
flat = lambda d: {**d.get("counts", {}), "successful_not_refunded": d.get("successful_not_refunded")}
before, after = flat(a), flat(b)
print("данные прода до → после:", ", ".join(f"{k} {before.get(k)} → {after.get(k)}" for k in before))
PY

step "7. тестовый контур выключить"
ssh "$SSH" 'cd /srv/arcana && docker compose -p arcana-test -f docker-compose.test.yml stop' 2>&1 | grep -v '^\*\*' || true
echo "контейнеров теста: $(ssh "$SSH" 'docker ps --filter label=com.docker.compose.project=arcana-test -q | wc -l' 2>/dev/null)"

if [ -n "$OTA" ]; then
  VERSION="${OTA%%:*}" STORE=rustore,google; [ "$OTA" = "$VERSION" ] || STORE="${OTA#*:}"
  step "обновление приложения: сборка $VERSION, магазины $STORE, канал test"
  (cd mobile && ARCANA_MOBILE_VERSION="$VERSION" scripts/ota-publish.sh --prod --store "$STORE") 2>&1 | tee "$R/ota.log"
  ssh "$SSH" "cd /srv/arcana && docker compose exec -T api python -m app.app_updates list --runtime $VERSION" 2>&1 | grep -v '^\*\*'
fi

step "8. уборка"
docker images --format '{{.Repository}}:{{.Tag}}' | grep '^cr\.selcloud\.ru/arcana/' | xargs -r docker rmi >/dev/null 2>&1 || true
docker buildx prune -f --filter until=168h >/dev/null 2>&1 || true
ss -lptnH "sport = :3399" | grep -oP 'pid=\K[0-9]+' | xargs -r kill || true

echo
echo "=== ГОТОВО: прод $HEAD, логи $R"
[ -z "$OTA" ] || echo "Обновление приложения — в канале test: проверить на телефоне, потом «Всем» в админке прода."
