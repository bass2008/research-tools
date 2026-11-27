#!/usr/bin/env bash
# Local release APK for the owner's phone (README «Автономная локальная сборка»), copied to Samba with its checksum.
# --prebuild regenerates android/ first: needed after a change in app.config.ts, plugins/ or a native dependency.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/local-env.sh
if [ "${1:-}" = "--prebuild" ]; then CI=1 npx expo prebuild --platform android --no-install; fi
(cd android && SENTRY_DISABLE_AUTO_UPLOAD=true CI=1 NODE_ENV=production CMAKE_BUILD_PARALLEL_LEVEL=2 \
  ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --max-workers=2 --console=plain)
APK=android/app/build/outputs/apk/release/app-release.apk
SAMBA="${ARCANA_APK_COPY:-/home/sergey/Samba/apk/arcana-sense-dev.apk}"
cp "$APK" "$SAMBA"
sha256sum "$APK" "$SAMBA"
# the JS built into the APK reports as plain mobile@X.Y.Z
scripts/hawk-map.sh android/app/build/generated/sourcemaps/react/release/index.android.bundle.map "$ARCANA_MOBILE_RELEASE"
