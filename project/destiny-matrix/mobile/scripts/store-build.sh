#!/usr/bin/env bash
# A store build (docs/mobile-requirements.md «Варианты сборки», «Версии и обновления») against prod, errors to the store's
# Hawk project: RuStore — an APK signed with the release key; Google Play — an AAB signed with the upload key (Google
# signs the installs with the release key itself, docs/mobile-google.md «Ключ подписи»).
#   ARCANA_MOBILE_VERSION=1.0.0 ARCANA_MOBILE_VERSION_CODE=1 scripts/store-build.sh rustore|google [--prerelease]
# The release (no flag) is the full set — AppMetrica too — and only from committed code: the store's JS is what the next
# OTA updates are built on. --prerelease is for the phone: any code, no AppMetrica, Hawk as the release's but under its
# own release name (mobile@X.Y.Z-prerelease), so its source map never replaces the release's; it talks to the local
# stand unless ARCANA_PRERELEASE_API says otherwise (https://arcana-sense.com — prod). Not for upload.
set -euo pipefail
cd "$(dirname "$0")/.."
STORE="${1:-}" PRE=0
case "${2:-}" in --prerelease) PRE=1 ;; "") ;; *) echo "неизвестный ключ ${2}: только --prerelease" >&2; exit 2 ;; esac
case "$STORE" in rustore|google) ;; *) echo "магазин: rustore или google" >&2; exit 2 ;; esac
: "${ARCANA_MOBILE_VERSION:?нужна версия магазина X.Y.0}" "${ARCANA_MOBILE_VERSION_CODE:?нужен versionCode — общий счётчик магазинов}"
# the third number is the JS update's: 1.1.0 with update 2 shows as 1.1.2, so a store build is X.Y.0; the fix of a store
# release found broken may go out as X.Y.1 with ARCANA_MOBILE_FIX=1 (owner's decision 09.12.2026)
if [[ ! "$ARCANA_MOBILE_VERSION" =~ ^[0-9]+\.[0-9]+\.0$ ]]; then
  [[ "$ARCANA_MOBILE_VERSION" =~ ^[0-9]+\.[0-9]+\.[1-9][0-9]*$ && "${ARCANA_MOBILE_FIX:-}" = 1 ]] \
    || { echo "версия магазина — X.Y.0 (новая сборка поднимает среднее число); исправление сломанной — X.Y.1 с ARCANA_MOBILE_FIX=1: $ARCANA_MOBILE_VERSION" >&2; exit 2; }
fi
if [ "$PRE" = 0 ] && [ -n "$(git status --porcelain -- . ../web/lib ../engine)" ]; then
  echo "есть незакоммиченные правки — релиз в магазин только из коммита (на телефон: --prerelease)" >&2; exit 1
fi
source scripts/store-env.sh
echo "сервер сборки: $EXPO_PUBLIC_API_BASE"
CI=1 npx expo prebuild --platform android --no-install
TASK=$([ "$STORE" = google ] && echo bundleRelease || echo assembleRelease)
(cd android && SENTRY_DISABLE_AUTO_UPLOAD=true CI=1 NODE_ENV=production CMAKE_BUILD_PARALLEL_LEVEL=2 \
  ./gradlew ":app:$TASK" -PreactNativeArchitectures=arm64-v8a,armeabi-v7a --max-workers=2 --console=plain)
TOOLS="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
SUFFIX=$([ "$PRE" = 1 ] && echo "-prerelease" || true)
MAP=android/app/build/generated/sourcemaps/react/release/index.android.bundle.map
if [ "$STORE" = google ]; then
  BUILT=android/app/build/outputs/bundle/release/app-release.aab
  OUT="${ARCANA_STORE_APK:-/home/sergey/Samba/apk/arcana-sense-google-${ARCANA_MOBILE_VERSION}${SUFFIX}.aab}"
  # gradle signs with the debug key: an AAB with two signers is refused, so its signature goes before the upload key's
  cp "$BUILT" "$OUT.unsigned" && zip -q -d "$OUT.unsigned" 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/*.DSA' 'META-INF/*.EC' || true
  (set -a; . ~/.config/arcana/google-upload.env; set +a
   "$JAVA_HOME/bin/jarsigner" -keystore "$GOOGLE_UPLOAD_STORE_FILE" -storepass:env GOOGLE_UPLOAD_STORE_PASSWORD \
     -keypass:env GOOGLE_UPLOAD_KEY_PASSWORD -sigalg SHA256withRSA -digestalg SHA-256 -signedjar "$OUT" "$OUT.unsigned" \
     "$GOOGLE_UPLOAD_KEY_ALIAS" >/dev/null)
  rm -f "$OUT.unsigned"
  SIGNERS="$("$JAVA_HOME/bin/jarsigner" -verify -verbose -certs "$OUT" | grep -o 'CN=[^,]*' | sort -u)"
  echo "подписи: $SIGNERS"
  [ "$SIGNERS" = "CN=Arcana Sense Upload" ] || { echo "AAB подписан не одним ключом загрузки — в Google Play нельзя" >&2; exit 1; }
  # the bundle's manifest is in aapt2's proto format: as the root of a zip aapt2 reads it
  M="$(mktemp -d)" && unzip -q -j "$OUT" base/manifest/AndroidManifest.xml base/resources.pb -d "$M"
  (cd "$M" && zip -q proto.zip AndroidManifest.xml resources.pb)
  "$TOOLS/aapt2" dump xmltree --file AndroidManifest.xml "$M/proto.zip" >"$M/manifest.txt"
  grep -oE '(versionCode|versionName|targetSdkVersion)\([^)]*\)=[^ ]+' "$M/manifest.txt" | sed 's/([^)]*)//'
  grep -A1 "E: uses-permission" "$M/manifest.txt" | grep -oE 'name\(0x01010003\)="[^"]+"' | cut -d'"' -f2 | sed 's/^/uses-permission /'
  rm -rf "$M"
  sha256sum "$OUT"
  HAWK_MOBILE_TOKEN=$(set -a; . ~/.config/arcana/hawk.env; printenv "$HAWK_TOKEN_VAR") scripts/hawk-map.sh "$MAP" "$ARCANA_MOBILE_RELEASE"
  echo "android/ собран для магазина: следующая сборка на телефон — scripts/phone-build.sh --prebuild"
  exit 0
fi
BUILT=android/app/build/outputs/apk/release/app-release.apk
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
  scripts/hawk-map.sh "$MAP" "$ARCANA_MOBILE_RELEASE"
echo "android/ собран для магазина: следующая сборка на телефон — scripts/phone-build.sh --prebuild"
