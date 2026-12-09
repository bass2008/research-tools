#!/usr/bin/env bash
# Выложить общий фронтенд/API на test.arcana-sense.ru и test.arcana-sense.com.
#
# Образы свои, с тегом test-*: так фичу проверяют агентами до того, как она уедет на прод. База
# тоже своя, платежи идут через тестовый терминал банка, счётчик Метрики в сборку не попадает.
set -euo pipefail
cd "$(dirname "$0")/.."

# Тест выкладывается и из грязного дерева: его смысл — быстро посмотреть правку живьём, а
# коммит делается перед прод-релизом. Незакоммиченное видно по тегу: к нему дописывается время
# сборки, поэтому образ из рабочего дерева нельзя спутать с образом коммита.
if [ -n "$(git status --porcelain -- . ../../tools/seo)" ]; then
  echo "== дерево не чистое: образ будет помечен временем сборки"
fi

# Общий образ содержит оба языка: проверяем оба набора словарей.
scripts/assert-unit-tests.sh ru
scripts/assert-unit-tests.sh en

SITE=https://test.arcana-sense.ru
IP="${ARCANA_PROD_IP:-45.80.130.166}"
SSH_USER="${ARCANA_SSH_USER:-root}"
REGISTRY="${ARCANA_REGISTRY:-cr.selcloud.ru/arcana}"
TAG="test-$(git rev-parse --short HEAD)$(git diff --quiet HEAD -- .. || TZ=Europe/Moscow date '+-%H%M')"

# Тестовый домен закрыт Basic Auth. Берём те же локальные реквизиты, которыми bootstrap
# создаёт /etc/nginx/.htpasswd-test на сервере; пароль в репозиторий и вывод не попадает.
AUTH_ENV="${ARCANA_TEST_AUTH_ENV:-$HOME/.config/arcana/test-auth.env}"
test -r "$AUTH_ENV" || { echo "нет реквизитов Basic Auth: $AUTH_ENV" >&2; exit 1; }
. "$AUTH_ENV"
: "${TEST_BASIC_USER:?в $AUTH_ENV не задан TEST_BASIC_USER}"
: "${TEST_BASIC_PASSWORD:?в $AUTH_ENV не задан TEST_BASIC_PASSWORD}"
TEST_CURL=(curl --fail --silent --show-error --user "$TEST_BASIC_USER:$TEST_BASIC_PASSWORD")

CRAAS_ENV="${CRAAS_ENV:-$HOME/.config/arcana/craas.env}"
test -r "$CRAAS_ENV" || { echo "нет реквизитов реестра: $CRAAS_ENV" >&2; exit 1; }
set -a; . "$CRAAS_ENV"; set +a

export SITE_URL="$SITE" BUILD_COMMIT="$TAG" BUILD_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
export BUILD_TIME="$(TZ=Europe/Moscow date '+%Y-%m-%d %H:%M МСК')"
# Та же метка машинным форматом. Заголовок `Last-Modified` сайт больше не отдаёт (Decision 8),
# метка осталась только для админской таблицы настроек.
export BUILD_ISO="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

ZSTD="compression=zstd,compression-level=10,force-compression=true"

echo "== сборка и отправка $TAG"
echo "$CRAAS_TOKEN" | docker login cr.selcloud.ru -u "$CRAAS_USER" --password-stdin >/dev/null
docker buildx build --push -f api.Dockerfile \
  --output "type=image,name=$REGISTRY/api:$TAG,$ZSTD" ..
# NEXT_PUBLIC_METRIKA_ID не передаём намеренно: тестовые визиты не должны попадать в статистику
WEB_ARGS=(
  --build-arg "NEXT_PUBLIC_SITE_URL=$SITE"
  --build-arg "BUILD_COMMIT=$BUILD_COMMIT"
  --build-arg "BUILD_BRANCH=$BUILD_BRANCH"
  --build-arg "BUILD_TIME=$BUILD_TIME"
  --build-arg "BUILD_ISO=$BUILD_ISO"
)
docker buildx build --push -f web.Dockerfile "${WEB_ARGS[@]}" \
  --output "type=image,name=$REGISTRY/web:$TAG,$ZSTD" ../web
# Same arguments hit the build cache, so the maps belong to the chunks of the pushed image.
MAPS="$(mktemp -d)"
docker buildx build -f web.Dockerfile "${WEB_ARGS[@]}" --target maps --output "type=local,dest=$MAPS" ../web
(. "${HAWK_ENV:-$HOME/.config/arcana/hawk.env}" && scripts/hawk-sourcemaps.sh "$HAWK_TOKEN_TEST" "$BUILD_COMMIT" "$MAPS") \
  || echo "ВНИМАНИЕ: карты исходников в Hawk не загружены, стеки ошибок этого релиза будут без имён"
rm -rf "$MAPS"

echo "== запуск на $IP"
scripts/sync-push-keys.sh "$SSH_USER@$IP" .env.test
scripts/sync-google-play-keys.sh "$SSH_USER@$IP" .env.test
scripts/sync-robokassa-keys.sh "$SSH_USER@$IP" .env.test "${ROBOKASSA_ENV:-$HOME/.config/arcana/robokassa-test.env}"
scp -q -o StrictHostKeyChecking=accept-new docker-compose.test.yml "$SSH_USER@$IP:/srv/arcana/docker-compose.test.yml"
scp -q -o StrictHostKeyChecking=accept-new ../infra/prune-images.sh "$SSH_USER@$IP:/usr/local/bin/arcana-prune-images"
ssh -o StrictHostKeyChecking=accept-new "$SSH_USER@$IP" "chmod 755 /usr/local/bin/arcana-prune-images"
# Браузер печати тестовый контур берёт у прода. Чистка сразу после старта: на тесте
# откатываться незачем, а сборок в день бывает несколько, и диск машины 20 ГБ.
ssh -o StrictHostKeyChecking=accept-new "$SSH_USER@$IP" "cd /srv/arcana \
  && sed -i '/^TEST_TAG=/d' .env.test 2>/dev/null || true \
  && printf 'REGISTRY=%s\nTAG=%s\n' '$REGISTRY' '$TAG' > .env.test.tag \
  && (docker network create arcana-print >/dev/null 2>&1 || true) \
  && /usr/local/bin/arcana-registry-login \
  && REGISTRY='$REGISTRY' TAG='$TAG' docker compose -p arcana-test -f docker-compose.test.yml pull -q \
  && docker ps -q --filter label=com.docker.compose.project=arcana-test-en | xargs -r docker stop >/dev/null \
  && docker ps -q --filter label=com.docker.compose.project=arcana-test-localized | xargs -r docker stop >/dev/null \
  && DEPLOYED_AT=\$(date -u +%Y-%m-%dT%H:%M:%SZ) REGISTRY='$REGISTRY' TAG='$TAG' docker compose -p arcana-test -f docker-compose.test.yml up -d --wait --remove-orphans \
  && /usr/local/bin/arcana-prune-images prune"

echo "== проверка"
until "${TEST_CURL[@]}" -o /dev/null "$SITE/"; do sleep 3; done
"${TEST_CURL[@]}" "$SITE/version/current.txt"
"${TEST_CURL[@]}" https://test.arcana-sense.com/version/current.txt
"${TEST_CURL[@]}" "$SITE/" | grep '<html lang="ru"' >/dev/null
"${TEST_CURL[@]}" https://test.arcana-sense.com/en/ | grep '<html lang="en"' >/dev/null
echo "== отчёты PDF"
ssh -o StrictHostKeyChecking=accept-new "$SSH_USER@$IP" \
  "cd /srv/arcana && docker compose -p arcana-test -f docker-compose.test.yml exec -T api python -m app.report_check" || echo "ВНИМАНИЕ: не все PDF скачиваются"
mkdir -p ../reports/unified
# Свидетельство для прод-релиза пишется только из чистого дерева: выкладка правок, которых нет
# в коммите, ничего не говорит о самом коммите, а прод сверяет именно его.
if [ -n "$(git status --porcelain -- . ../../tools/seo)" ]; then
  echo "== дерево не чистое: свидетельство для прода не обновлено"
else
  git rev-parse HEAD > ../reports/unified/tested-commit.txt
fi
echo "готово: $SITE"
