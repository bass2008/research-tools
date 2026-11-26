#!/usr/bin/env bash
# A store build (docs/mobile-requirements.md «Варианты сборки», «Версии и обновления»): the RuStore APK against prod,
# signed with the release key, AppMetrica and the prod Hawk on. Google Play's AAB comes with its own release.
#   ARCANA_MOBILE_VERSION=1.0.0 ARCANA_MOBILE_VERSION_CODE=1 scripts/store-build.sh rustore [--allow-dirty]
# Only from committed code, as OTA updates: the store's JS is what the next updates are built on.
# --allow-dirty builds a check copy (-check.apk): not for upload and not for a phone — it talks to the prod API; it sends
# nothing to AppMetrica and reports errors to the test Hawk.
set -euo pipefail
cd "$(dirname "$0")/.."
STORE="${1:-}" DIRTY_OK=0
[ "${2:-}" = "--allow-dirty" ] && DIRTY_OK=1
[ "$STORE" = rustore ] || { echo "магазин: rustore (Google Play — AAB, отдельно)" >&2; exit 2; }
: "${ARCANA_MOBILE_VERSION:?нужна версия магазина X.Y.Z}" "${ARCANA_MOBILE_VERSION_CODE:?нужен versionCode — общий счётчик магазинов}"
CHECK=0
if [ -n "$(git status --porcelain -- . ../web/lib ../engine)" ]; then
  [ "$DIRTY_OK" = 1 ] || { echo "есть незакоммиченные правки — сборка в магазин только из коммита (для проверки: --allow-dirty)" >&2; exit 1; }
  CHECK=1
fi
source ~/Android/env.sh
unset ARCANA_MOBILE_LOCAL EXPO_PUBLIC_TEST_BASIC EXPO_PUBLIC_API_BASIC
export ARCANA_MOBILE_STORE="$STORE" ARCANA_MOBILE_CHANNEL=production EXPO_PUBLIC_API_BASE=https://arcana-sense.com
export ARCANA_MOBILE_RELEASE="mobile@${ARCANA_MOBILE_VERSION}"
COMPOSE=$([ "$CHECK" = 1 ] && echo docker-compose.test.yml || echo docker-compose.yml)
# the prod profiles line is not plain JSON (${METRIKA_ID:-…}): take the DSN by its key
EXPO_PUBLIC_ERRORS_DSN=$(python3 -c 'import re, sys; print(re.search(r"\"errorsDsn\":\"([^\"]+)\"", open(sys.argv[1]).read()).group(1))' "../compose/$COMPOSE")
EXPO_PUBLIC_APPMETRICA_KEY=$([ "$CHECK" = 1 ] || (set -a; . ~/.config/arcana/appmetrica.env; printf %s "$APPMETRICA_API_KEY"))
[ -n "$EXPO_PUBLIC_ERRORS_DSN" ] || { echo "нет DSN ошибок в ../compose/$COMPOSE" >&2; exit 1; }
[ "$CHECK" = 1 ] || [ -n "$EXPO_PUBLIC_APPMETRICA_KEY" ] || { echo "нет ключа AppMetrica в ~/.config/arcana/appmetrica.env" >&2; exit 1; }
export EXPO_PUBLIC_ERRORS_DSN EXPO_PUBLIC_APPMETRICA_KEY
CI=1 npx expo prebuild --platform android --no-install
(cd android && SENTRY_DISABLE_AUTO_UPLOAD=true CI=1 NODE_ENV=production CMAKE_BUILD_PARALLEL_LEVEL=2 \
  ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a --max-workers=2 --console=plain)
BUILT=android/app/build/outputs/apk/release/app-release.apk
TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
SUFFIX=$([ "$CHECK" = 1 ] && echo "-check" || true)
OUT="${ARCANA_STORE_APK:-/home/sergey/Samba/apk/arcana-sense-${STORE}-${ARCANA_MOBILE_VERSION}${SUFFIX}.apk}"
(set -a; . ~/.config/arcana/android-release.env; set +a
 "$TOOLS/apksigner" sign --ks "$ANDROID_RELEASE_STORE_FILE" --ks-key-alias "$ANDROID_RELEASE_KEY_ALIAS" \
   --ks-pass env:ANDROID_RELEASE_STORE_PASSWORD --key-pass env:ANDROID_RELEASE_KEY_PASSWORD --v4-signing-enabled false \
   --out "$OUT" "$BUILT")
CERT="$("$TOOLS/apksigner" verify --print-certs "$OUT")"
if grep -q "Android Debug" <<<"$CERT"; then echo "подписан отладочным ключом — в магазин нельзя" >&2; exit 1; fi
grep -E "certificate DN|SHA-1" <<<"$CERT"
"$TOOLS/aapt2" dump permissions "$OUT"
sha256sum "$BUILT" "$OUT"
[ "$CHECK" = 1 ] || HAWK_MOBILE_TOKEN=$(set -a; . ~/.config/arcana/hawk.env; printf %s "$HAWK_TOKEN_PROD") \
  scripts/hawk-map.sh android/app/build/generated/sourcemaps/react/release/index.android.bundle.map "$ARCANA_MOBILE_RELEASE"
echo "android/ собран для магазина: следующая сборка на телефон — scripts/phone-build.sh --prebuild"
