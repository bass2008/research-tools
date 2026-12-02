#!/usr/bin/env bash
# Metro for the simulator: scripts/ios-metro.sh > ~/VMs/macos/metro-ios.log 2>&1 &
# The iOS dev client asks for a manifest signed by the updates key (app.config.ts updates.codeSigningCertificate).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/ios-env.sh
exec npx expo start --dev-client --port "$IOS_METRO_PORT" --private-key-path ~/.config/arcana/updates-keys/private-key.pem
