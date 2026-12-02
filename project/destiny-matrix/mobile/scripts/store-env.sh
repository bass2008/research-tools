# The environment of a store build; store-build.sh and ota-publish.sh --prod share it, so a JS update is built for exactly
# the app in the store. Needs STORE (rustore, google or apple) and PRE (1 — the pre-release for the phone).
case "$STORE" in rustore|google|apple) ;; *) echo "STORE — rustore, google или apple, не «$STORE»" >&2; exit 2 ;; esac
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
export ARCANA_MOBILE_RELEASE="mobile@${ARCANA_MOBILE_VERSION}$([ "$PRE" = 1 ] && echo -prerelease || true)"
# each store build reports to its own Hawk project
case "$STORE" in google) HAWK_TOKEN_VAR=HAWK_TOKEN_GOOGLE ;; apple) HAWK_TOKEN_VAR=HAWK_TOKEN_APPLE ;; *) HAWK_TOKEN_VAR=HAWK_TOKEN_RUSTORE ;; esac
EXPO_PUBLIC_ERRORS_DSN=$("$(dirname "${BASH_SOURCE[0]}")/hawk-dsn.sh" "$HAWK_TOKEN_VAR")
EXPO_PUBLIC_APPMETRICA_KEY=$([ "$PRE" = 1 ] || (set -a; . ~/.config/arcana/appmetrica.env; printf %s "$APPMETRICA_API_KEY"))
[ "$PRE" = 1 ] || [ -n "$EXPO_PUBLIC_APPMETRICA_KEY" ] || { echo "нет ключа AppMetrica в ~/.config/arcana/appmetrica.env" >&2; exit 1; }
export EXPO_PUBLIC_ERRORS_DSN EXPO_PUBLIC_APPMETRICA_KEY
if [ "$STORE" = apple ]; then
  # the App Store build pushes through APNs: app.config.ts picks it for the store, no file is needed
  :
elif [ "$STORE" = google ]; then
  # the Google Play build pushes through FCM: Firebase's file (docs/mobile-builds.md «Пуши»)
  export ARCANA_FCM_CONFIG="$HOME/.config/arcana/google-services.json"
  [ -f "$ARCANA_FCM_CONFIG" ] || { echo "нет $ARCANA_FCM_CONFIG" >&2; exit 1; }
else
  # RuStore Push of the release key's project: the pre-release and the release share it (docs/mobile-builds.md «Пуши»)
  ARCANA_RUSTORE_PUSH_PROJECT=$( (set -a; . ~/.config/arcana/rustore-push.env 2>/dev/null; printf %s "${RUSTORE_PUSH_PROJECT_STORE:-}") )
  [ "$PRE" = 1 ] || [ -n "$ARCANA_RUSTORE_PUSH_PROJECT" ] || { echo "нет проекта RuStore Push в ~/.config/arcana/rustore-push.env" >&2; exit 1; }
  export ARCANA_RUSTORE_PUSH_PROJECT
fi
