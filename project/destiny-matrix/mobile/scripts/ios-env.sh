# The environment of a local iOS build: the simulator in the macOS VM (arcana-mobile-skill, references/ios-env.md).
# Metro on the laptop and prebuild in the VM must share it: Metro serves the manifest and inlines EXPO_PUBLIC_*.
export ARCANA_MOBILE_LOCAL=1
export ARCANA_MOBILE_STORE=apple
# APNs sandbox: the token request runs as on an iPhone, but the Intel simulator gets no token (references/ios-env.md)
export ARCANA_PUSH_PROVIDER=apns
export EXPO_PUBLIC_API_BASE="${EXPO_PUBLIC_API_BASE:-http://192.168.0.95:3000}"
export ARCANA_MOBILE_VERSION="${ARCANA_MOBILE_VERSION:-0.9.9}"
export ARCANA_MOBILE_RELEASE="${ARCANA_MOBILE_RELEASE:-mobile@${ARCANA_MOBILE_VERSION}}"
export EXPO_PUBLIC_TEST_BASIC=$(set -a; . ~/.config/arcana/test-auth.env; printf '%s:%s' "$TEST_BASIC_USER" "$TEST_BASIC_PASSWORD" | base64 -w0)
export EXPO_PUBLIC_ERRORS_DSN=$("$(dirname "${BASH_SOURCE[0]}")/hawk-dsn.sh" HAWK_TOKEN_MOBILE_DEV)
# Android's Metro keeps 8081; the simulator reaches the laptop as 10.0.2.2 (QEMU network)
export IOS_METRO_PORT="${IOS_METRO_PORT:-8082}"
export IOS_SIM="${IOS_SIM:-4F36FFC6-2E0E-4B72-9749-BB4A1BDA6498}"
