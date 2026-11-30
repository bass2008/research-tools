#!/usr/bin/env bash
# A store build (docs/mobile-requirements.md «Варианты сборки», «Версии и обновления»): the RuStore APK against prod,
# signed with the release key, errors to RuStore's Hawk project. Google Play's AAB comes with its own release.
#   ARCANA_MOBILE_VERSION=1.0.0 ARCANA_MOBILE_VERSION_CODE=1 scripts/store-build.sh rustore [--prerelease]
# The release (no flag) is the full set — AppMetrica too — and only from committed code: the store's JS is what the next
# OTA updates are built on. --prerelease is for the phone: any code, no AppMetrica, Hawk as the release's but under its
# own release name (mobile@X.Y.Z-prerelease), so its source map never replaces the release's; it talks to the local
# stand unless ARCANA_PRERELEASE_API says otherwise (https://arcana-sense.com — prod). Not for upload.
set -euo pipefail
cd "$(dirname "$0")/.."
STORE="${1:-}" PRE=0
case "${2:-}" in --prerelease) PRE=1 ;; "") ;; *) echo "неизвестный ключ ${2}: только --prerelease" >&2; exit 2 ;; esac
[ "$STORE" = rustore ] || { echo "магазин: rustore (Google Play — AAB, отдельно)" >&2; exit 2; }
: "${ARCANA_MOBILE_VERSION:?нужна версия магазина X.Y.Z}" "${ARCANA_MOBILE_VERSION_CODE:?нужен versionCode — общий счётчик магазинов}"
if [ "$PRE" = 0 ] && [ -n "$(git status --porcelain -- . ../web/lib ../engine)" ]; then
  echo "есть незакоммиченные правки — релиз в магазин только из коммита (на телефон: --prerelease)" >&2; exit 1
fi
source ~/Android/env.sh
unset ARCANA_MOBILE_LOCAL EXPO_PUBLIC_TEST_BASIC EXPO_PUBLIC_API_BASIC
export ARCANA_MOBILE_STORE="$STORE" ARCANA_MOBILE_CHANNEL=production
if [ "$PRE" = 1 ]; then
  export ARCANA_MOBILE_PRERELEASE=1 EXPO_PUBLIC_API_BASE="${ARCANA_PRERELEASE_API:-http://192.168.0.95:3000}"
  # the pre-release reaches the password-protected test stand; the store release never carries its password
  EXPO_PUBLIC_TEST_BASIC=$( (set -a; . ~/.config/arcana/test-auth.env 2>/dev/null; [ -n "${TEST_BASIC_USER:-}" ] && printf '%s:%s' "$TEST_BASIC_USER" "$TEST_BASIC_PASSWORD" | base64 -w0) || true)
  export EXPO_PUBLIC_TEST_BASIC
  if [ "$EXPO_PUBLIC_API_BASE" = https://test.arcana-sense.com ]; then export EXPO_PUBLIC_API_BASIC="$EXPO_PUBLIC_TEST_BASIC"; fi
else
  unset ARCANA_MOBILE_PRERELEASE
  export EXPO_PUBLIC_API_BASE=https://arcana-sense.com
fi
echo "сервер сборки: $EXPO_PUBLIC_API_BASE"
export ARCANA_MOBILE_RELEASE="mobile@${ARCANA_MOBILE_VERSION}$([ "$PRE" = 1 ] && echo -prerelease || true)"
HAWK_TOKEN_VAR=HAWK_TOKEN_RUSTORE
EXPO_PUBLIC_ERRORS_DSN=$(scripts/hawk-dsn.sh "$HAWK_TOKEN_VAR")
EXPO_PUBLIC_APPMETRICA_KEY=$([ "$PRE" = 1 ] || (set -a; . ~/.config/arcana/appmetrica.env; printf %s "$APPMETRICA_API_KEY"))
[ "$PRE" = 1 ] || [ -n "$EXPO_PUBLIC_APPMETRICA_KEY" ] || { echo "нет ключа AppMetrica в ~/.config/arcana/appmetrica.env" >&2; exit 1; }
# RuStore Push of the release key's project: the pre-release and the release share it (docs/mobile-builds.md «Пуши»)
ARCANA_RUSTORE_PUSH_PROJECT=$( (set -a; . ~/.config/arcana/rustore-push.env 2>/dev/null; printf %s "${RUSTORE_PUSH_PROJECT_STORE:-}") )
[ "$PRE" = 1 ] || [ -n "$ARCANA_RUSTORE_PUSH_PROJECT" ] || { echo "нет проекта RuStore Push в ~/.config/arcana/rustore-push.env" >&2; exit 1; }
export EXPO_PUBLIC_ERRORS_DSN EXPO_PUBLIC_APPMETRICA_KEY ARCANA_RUSTORE_PUSH_PROJECT
CI=1 npx expo prebuild --platform android --no-install
(cd android && SENTRY_DISABLE_AUTO_UPLOAD=true CI=1 NODE_ENV=production CMAKE_BUILD_PARALLEL_LEVEL=2 \
  ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a --max-workers=2 --console=plain)
BUILT=android/app/build/outputs/apk/release/app-release.apk
TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
SUFFIX=$([ "$PRE" = 1 ] && echo "-prerelease" || true)
OUT="${ARCANA_STORE_APK:-/home/sergey/Samba/apk/arcana-sense-${STORE}-${ARCANA_MOBILE_VERSION}${SUFFIX}.apk}"
(set -a; . ~/.config/arcana/android-release.env; set +a
 "$TOOLS/apksigner" sign --ks "$ANDROID_RELEASE_STORE_FILE" --ks-key-alias "$ANDROID_RELEASE_KEY_ALIAS" \
   --ks-pass env:ANDROID_RELEASE_STORE_PASSWORD --key-pass env:ANDROID_RELEASE_KEY_PASSWORD --v4-signing-enabled false \
   --out "$OUT" "$BUILT")
CERT="$("$TOOLS/apksigner" verify --print-certs "$OUT")"
if grep -q "Android Debug" <<<"$CERT"; then echo "подписан отладочным ключом — в магазин нельзя" >&2; exit 1; fi
grep -E "certificate DN|SHA-1" <<<"$CERT"
"$TOOLS/aapt2" dump permissions "$OUT"
# gradle's output is debug-signed: phone-install.sh would install it by default, and RuStore Push refuses that signature
cp "$OUT" "$BUILT"
sha256sum "$OUT"
HAWK_MOBILE_TOKEN=$(set -a; . ~/.config/arcana/hawk.env; printenv "$HAWK_TOKEN_VAR") \
  scripts/hawk-map.sh android/app/build/generated/sourcemaps/react/release/index.android.bundle.map "$ARCANA_MOBILE_RELEASE"
echo "android/ собран для магазина: следующая сборка на телефон — scripts/phone-build.sh --prebuild"
