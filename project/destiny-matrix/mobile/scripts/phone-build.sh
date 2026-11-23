#!/usr/bin/env bash
# Local release APK for the owner's phone (README «Автономная локальная сборка»), copied to Samba with its checksum.
# --prebuild regenerates android/ first: needed after a change in app.config.ts, plugins/ or a native dependency.
set -euo pipefail
cd "$(dirname "$0")/.."
source ~/Android/env.sh
export ARCANA_MOBILE_LOCAL=1
export EXPO_PUBLIC_API_BASE="${EXPO_PUBLIC_API_BASE:-http://192.168.0.95:3000}"
export ARCANA_MOBILE_RELEASE="${ARCANA_MOBILE_RELEASE:-mobile@0.2.0-phone}"
export EXPO_PUBLIC_TEST_BASIC=$(set -a; . ~/.config/arcana/test-auth.env; printf '%s:%s' "$TEST_BASIC_USER" "$TEST_BASIC_PASSWORD" | base64 -w0)
export EXPO_PUBLIC_ERRORS_DSN=$(python3 -c 'import json; from pathlib import Path; print(json.loads(Path("../compose/docker-compose.test.yml").read_text().splitlines()[1].strip())[0]["errorsDsn"])')
if [ "${1:-}" = "--prebuild" ]; then CI=1 npx expo prebuild --platform android --no-install; fi
(cd android && SENTRY_DISABLE_AUTO_UPLOAD=true CI=1 NODE_ENV=production CMAKE_BUILD_PARALLEL_LEVEL=2 \
  ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --max-workers=2 --console=plain)
APK=android/app/build/outputs/apk/release/app-release.apk
SAMBA="${ARCANA_APK_COPY:-/home/sergey/Samba/apk/arcana-sense.apk}"
cp "$APK" "$SAMBA"
sha256sum "$APK" "$SAMBA"
