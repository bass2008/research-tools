# The environment of a local build for the owner's phone; phone-build.sh and ota-publish.sh share it, so a JS update
# is built for exactly the app it goes to.
source ~/Android/env.sh
export ARCANA_MOBILE_LOCAL=1
export EXPO_PUBLIC_API_BASE="${EXPO_PUBLIC_API_BASE:-http://192.168.0.95:3000}"
export ARCANA_MOBILE_VERSION="${ARCANA_MOBILE_VERSION:-0.1.6}"
export ARCANA_MOBILE_RELEASE="${ARCANA_MOBILE_RELEASE:-mobile@${ARCANA_MOBILE_VERSION}}"
export EXPO_PUBLIC_TEST_BASIC=$(set -a; . ~/.config/arcana/test-auth.env; printf '%s:%s' "$TEST_BASIC_USER" "$TEST_BASIC_PASSWORD" | base64 -w0)
export EXPO_PUBLIC_ERRORS_DSN=$(python3 -c 'import json; from pathlib import Path; print(json.loads(Path("../compose/docker-compose.test.yml").read_text().splitlines()[1].strip())[0]["errorsDsn"])')
