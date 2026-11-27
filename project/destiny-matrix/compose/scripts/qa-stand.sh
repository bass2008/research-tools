#!/usr/bin/env bash
# Стенд для фиче-аудитов и проверок агентами: свой проект compose, своя база, свои порты.
# Локальный стенд владельца (localhost:3000, его база) он не трогает: моки и проходы идут сюда.
#   scripts/qa-stand.sh up      поднять (сборка из рабочей копии, как run.sh)
#   scripts/qa-stand.sh down    остановить, база сохраняется
#   scripts/qa-stand.sh reset   остановить и стереть базу стенда
set -euo pipefail
cd "$(dirname "$0")/.."

export COMPOSE_PROJECT_NAME=arcana-qa
export WEB_PORT="${QA_WEB_PORT:-3500}" API_PORT="${QA_API_PORT:-8510}"
export SITE_LANG=ru ALL_FREE_WITHOUT_PAYMENT="${ALL_FREE_WITHOUT_PAYMENT:-0}"
export BUILD_COMMIT="$(git rev-parse --short HEAD)$(git diff --quiet HEAD -- .. || echo +)"
export BUILD_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
export BUILD_TIME="$(TZ=Europe/Moscow date '+%Y-%m-%d %H:%M МСК')"
export BUILD_ISO="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

case "${1:-up}" in
  up)
    docker network create arcana-print >/dev/null 2>&1 || true
    docker compose build
    docker compose up -d --wait --remove-orphans --renew-anon-volumes
    echo "стенд аудита: http://localhost:$WEB_PORT (RU) / http://127.0.0.1:$WEB_PORT (EN) · api 127.0.0.1:$API_PORT"
    echo "контейнеры arcana-qa-*, база — том arcana-qa_api-var; админ snborodaenko@mail.ru / 123, платежи mock"
    ;;
  down) docker compose down ;;
  reset) docker compose down -v ;;
  *) echo "использование: qa-stand.sh [up|down|reset]"; exit 1 ;;
esac
