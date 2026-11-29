# The environment of a local build for the owner's phone; phone-build.sh and ota-publish.sh share it, so a JS update
# is built for exactly the app it goes to.
source ~/Android/env.sh
export ARCANA_MOBILE_LOCAL=1
export EXPO_PUBLIC_API_BASE="${EXPO_PUBLIC_API_BASE:-http://192.168.0.95:3000}"
# the dev build stays below the store's 1.0.0 (owner, 27.11.2026)
export ARCANA_MOBILE_VERSION="${ARCANA_MOBILE_VERSION:-0.9.9}"
export ARCANA_MOBILE_RELEASE="${ARCANA_MOBILE_RELEASE:-mobile@${ARCANA_MOBILE_VERSION}}"
export EXPO_PUBLIC_TEST_BASIC=$(set -a; . ~/.config/arcana/test-auth.env; printf '%s:%s' "$TEST_BASIC_USER" "$TEST_BASIC_PASSWORD" | base64 -w0)
# every build but the store upload reports to the dev mobile Hawk project (owner's rule, 27.11.2026)
export EXPO_PUBLIC_ERRORS_DSN=$("$(dirname "${BASH_SOURCE[0]}")/hawk-dsn.sh" HAWK_TOKEN_MOBILE_DEV)
# pushes (docs/mobile-builds.md «Пуши»): FCM by Firebase's file, ARCANA_PUSH_PROVIDER=rustore — the debug key's RuStore project
if [ -f ~/.config/arcana/google-services.json ]; then export ARCANA_FCM_CONFIG="$HOME/.config/arcana/google-services.json"; fi
export ARCANA_RUSTORE_PUSH_PROJECT=$( (set -a; . ~/.config/arcana/rustore-push.env 2>/dev/null; printf %s "${RUSTORE_PUSH_PROJECT_DEV:-}") )
