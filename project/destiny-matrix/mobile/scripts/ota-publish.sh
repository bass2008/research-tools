#!/usr/bin/env bash
# A JS update without a store (docs/mobile-requirements.md «Версии и обновления»): the JS of this checkout, built as the
# app it goes to is built, registered on the local stand or, with --prod, on prod.
#   scripts/ota-publish.sh [--channel test|production] [--critical] [--note "текст"] [--allow-dirty]
#   ARCANA_MOBILE_VERSION=1.0.0 scripts/ota-publish.sh --prod [--store rustore,google] [--channel test|production] [--critical] [--note "текст"]
# One update is one version in every store: «--store rustore,google» publishes the same commit to both under one number
# (1.0.2 on build 1.0.0 in RuStore and in Google Play alike). Versions are three numbers everywhere, never with a plus.
# Only from committed code: the next store release is built from git, and an update it lacks is lost on it.
# --allow-dirty is for the local test channel only; such an update cannot be promoted to everyone (app_updates.UNCOMMITTED).
# --prod builds in the store release's environment (scripts/store-env.sh, RuStore unless --store says otherwise) on top of the store
# version ARCANA_MOBILE_VERSION; the CLI inside prod's api container puts the files into the R2 bucket and the row into its
# base. An update reaches only the builds of its store (api/app/app_updates.py STORES).
set -euo pipefail
cd "$(dirname "$0")/.."
ARGS=("$@")
CHANNEL=test CRITICAL=() NOTE="" DIRTY_OK=0 PROD=0 STORE=rustore NUMBER_ARG=()
while [ $# -gt 0 ]; do
  case "$1" in
    --prod) PROD=1; shift ;;
    --store) STORE="$2"; shift 2 ;;
    --channel) CHANNEL="$2"; shift 2 ;;
    --critical) CRITICAL=(--critical); shift ;;
    --note) NOTE="$2"; shift 2 ;;
    --allow-dirty) DIRTY_OK=1; shift ;;
    --number) NUMBER_ARG=(--number "$2"); shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
if [[ "$STORE" == *,* ]]; then
  # the first store gets the next number, the others take the same one
  for one in ${STORE//,/ }; do
    LINE="$("$0" "${ARGS[@]}" --store "$one" "${NUMBER_ARG[@]}" | tee /dev/stderr | grep '^опубликовано:')"
    NUMBER_ARG=(--number "$(sed -nE 's/.* · номер ([0-9]+) · .*/\1/p' <<<"$LINE")")
  done
  exit 0
fi
if [ "$PROD" = 1 ]; then
  : "${ARCANA_MOBILE_VERSION:?нужна версия приложения в магазине X.Y.Z: обновление получают только её установки}"
  [ "$DIRTY_OK" = 0 ] || { echo "--allow-dirty — только для локального стенда" >&2; exit 2; }
  PRE=0
  source scripts/store-env.sh
  SOURCES=(. ../web/lib ../engine)
else
  source scripts/local-env.sh
  # the local build is the store app.config.ts defaults to unless ARCANA_MOBILE_STORE says otherwise
  STORE="${ARCANA_MOBILE_STORE:-google}"
  SOURCES=(.)
fi
# the App Store's build is the iPhone's: its update is the iOS JS (api/app/app_updates.py PLATFORMS)
if [ "$STORE" = apple ]; then PLATFORM=ios BUNDLE=main.jsbundle; else PLATFORM=android BUNDLE=index.android.bundle; fi
COMMIT="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain -- "${SOURCES[@]}")" ]; then
  if [ "$PROD" = 1 ] || [ "$DIRTY_OK" != 1 ] || [ "$CHANNEL" != test ]; then
    echo "есть незакоммиченные правки — закоммить их (для канала test локального стенда можно --allow-dirty):" >&2
    git status --short -- "${SOURCES[@]}" | head -20 >&2
    exit 1
  fi
  COMMIT="$COMMIT + незакоммиченные правки"
fi
NOTE="${NOTE:+$NOTE · }commit $COMMIT"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
CI=1 npx expo export --platform "$PLATFORM" --source-maps --output-dir "$OUT" >/dev/null
CI=1 npx expo config --type public --json > "$OUT/expoConfig.json"
# the store build's own JS, the base of patches for phones that never updated (app_updates.base): two files of its APK
if [ "$STORE" = apple ]; then APK="${ARCANA_STORE_APK:-}"
elif [ "$PROD" = 1 ] && [ "$STORE" = google ]; then APK="${ARCANA_STORE_APK:-/home/sergey/Samba/apk/arcana-sense-google-$ARCANA_MOBILE_VERSION.aab}"
elif [ "$PROD" = 1 ]; then APK="${ARCANA_STORE_APK:-/home/sergey/Samba/apk/arcana-sense-rustore-$ARCANA_MOBILE_VERSION.apk}"
else APK="${ARCANA_STORE_APK:-android/app/build/outputs/apk/release/app-release.apk}"; fi
BASE=""
if [ -n "$APK" ] && [ -f "$APK" ]; then
  # an APK keeps them under assets/, Google's AAB under base/assets/, an IPA in Payload/*.app (app_updates.base_from_apk)
  mkdir -p "$OUT/base-src" && unzip -q -o "$APK" 'assets/app.manifest' 'assets/index.android.bundle' \
    'base/assets/app.manifest' 'base/assets/index.android.bundle' 'Payload/*.app/main.jsbundle' \
    'Payload/*.app/EXUpdates.bundle/app.manifest' -d "$OUT/base-src" 2>/dev/null || [ -n "$(ls -A "$OUT/base-src")" ]
  (cd "$OUT/base-src" && zip -q -r ../store-base.zip .) && rm -rf "$OUT/base-src"
  BASE="store-base.zip"
else
  echo "нет сборки магазина «$APK» (ARCANA_STORE_APK): патчи от её кода не посчитаются, телефоны без обновлений скачают целый файл" >&2
fi
if [ "$PROD" = 1 ]; then
  TARGET="${ARCANA_SSH_USER:-root}@${ARCANA_PROD_IP:-45.80.130.166}"
  DIST="/tmp/ota-$COMMIT-$$"
  # the note goes as base64: it is free text and passes two shells
  NOTE64="$(printf %s "$NOTE" | base64 -w0)"
  tar -C "$OUT" --exclude='*.map' -czf - . | ssh -o StrictHostKeyChecking=accept-new "$TARGET" \
    "cd /srv/arcana && docker compose exec -T api sh -c 'rm -rf $DIST && mkdir -p $DIST && tar -xzf - -C $DIST'"
  REGISTER=""
  [ -n "$BASE" ] && REGISTER="docker compose exec -T api python -m app.app_updates base $DIST/$BASE \
    --runtime $ARCANA_MOBILE_VERSION --store $STORE --label $STORE-$ARCANA_MOBILE_VERSION && "
  LINE="$(ssh -o StrictHostKeyChecking=accept-new "$TARGET" "cd /srv/arcana && $REGISTER\
    docker compose exec -T api python -m app.app_updates publish $DIST --runtime $ARCANA_MOBILE_VERSION \
       --store $STORE --channel $CHANNEL ${CRITICAL[*]:-} ${NUMBER_ARG[*]:-} --note \"\$(printf %s $NOTE64 | base64 -d)\"; status=\$?; \
    docker compose exec -T api rm -rf $DIST; exit \$status")"
  HAWK_TOKEN="$HAWK_TOKEN_VAR"
else
  if [ -n "$BASE" ]; then (cd ../api && PYTHONPATH=.. "${PY:-/home/sergey/miniconda3/envs/research3.12/bin/python}" -m app.app_updates base \
    "$OUT/$BASE" --runtime "$ARCANA_MOBILE_VERSION" --store "$STORE" --label "local $ARCANA_MOBILE_VERSION"); fi
  LINE="$(cd ../api && PYTHONPATH=.. "${PY:-/home/sergey/miniconda3/envs/research3.12/bin/python}" -m app.app_updates publish "$OUT" \
    --runtime "$ARCANA_MOBILE_VERSION" --store "$STORE" --channel "$CHANNEL" "${CRITICAL[@]}" "${NUMBER_ARG[@]}" --note "$NOTE")"
  HAWK_TOKEN=HAWK_TOKEN_MOBILE_DEV
fi
echo "$LINE"
NUMBER="$(sed -nE 's/.* · номер ([0-9]+) · .*/\1/p' <<<"$LINE")"
IFS=. read -r MAJOR MINOR PATCH <<<"$ARCANA_MOBILE_VERSION"
# errors from update 2 on build 1.0.0 come as release mobile@1.0.2 (src/native/updates.ts releaseName)
HAWK_MOBILE_TOKEN=$( (set -a; . ~/.config/arcana/hawk.env 2>/dev/null; printenv "$HAWK_TOKEN") || true) HAWK_BUNDLE="$BUNDLE" \
  scripts/hawk-map.sh "$(ls "$OUT"/_expo/static/js/"$PLATFORM"/*.hbc.map)" \
  "${ARCANA_MOBILE_RELEASE/$ARCANA_MOBILE_VERSION/$MAJOR.$MINOR.$((PATCH + NUMBER))}"
