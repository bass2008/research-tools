#!/usr/bin/env bash
# Debug build for the simulator in the macOS VM. The build runs in the guest under nohup (an SSH command is cut at
# 5 minutes); this script follows its log. --prebuild regenerates ios/: after app.config.ts, plugins/ or a native
# dependency changed. Result: ~/arcana/build/Build/Products/Debug-iphonesimulator/*.app in the guest.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/ios-env.sh
scripts/ios-sync.sh
env | grep -E '^(ARCANA_|EXPO_PUBLIC_)' | python3 -c 'import shlex, sys
for line in sys.stdin:
    k, v = line.rstrip("\n").split("=", 1); print(f"export {k}={shlex.quote(v)}")' | ssh mac 'umask 077; cat > ~/arcana/build.env'
prebuild=0; [ "${1:-}" = --prebuild ] && prebuild=1
ssh mac "cat > ~/arcana/build.sh" <<EOF
set -e
. ~/arcana/build.env
cd ~/arcana/mobile
if [ $prebuild = 1 ] || [ ! -d ios ]; then npx expo prebuild -p ios --clean --no-install; fi
cd ios && pod install
ws=\$(ls -d *.xcworkspace | head -1); scheme=\${ws%.xcworkspace}
start=\$(date +%s)
# ad-hoc signature, no Apple team: an unsigned app has no keychain, and expo-secure-store fails
xcodebuild -workspace "\$ws" -scheme "\$scheme" -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ~/arcana/build CODE_SIGN_IDENTITY=- -quiet
echo "xcodebuild \$(( \$(date +%s) - start )) s"
EOF
ssh mac 'rm -f ~/arcana/build.log; nohup zsh -c "zsh ~/arcana/build.sh; echo \"exit \$?\"" > ~/arcana/build.log 2>&1 < /dev/null &'
start=$(date +%s)
while :; do
  sleep 30
  tail=$(ssh mac 'tail -3 ~/arcana/build.log' 2>/dev/null || echo "ssh failed")
  # xcodebuild -quiet stays silent while compiling: report the build folder and the compilers instead
  work=$(ssh mac 'echo "build $(du -sm ~/arcana/build 2>/dev/null | cut -f1) MB, compilers $(pgrep -f "clang|swift-frontend" | wc -l | tr -d " ")"' 2>/dev/null || true)
  echo "$(( $(date +%s) - start )) s: $work | $(echo "$tail" | tail -1 | cut -c1-120)"
  case "$tail" in *"exit "[0-9]*) break;; esac
done
ssh mac 'grep -E "error:|xcodebuild [0-9]+ s|^exit" ~/arcana/build.log | tail -20'
ssh mac 'tail -1 ~/arcana/build.log' | grep -q '^exit 0$'
