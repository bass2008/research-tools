#!/usr/bin/env bash
# Install the last simulator build and open it on this laptop's Metro (start it first:
#   . scripts/ios-env.sh && npx expo start --dev-client --port $IOS_METRO_PORT).
#   scripts/ios-run.sh            install and open
#   scripts/ios-run.sh open       open again without installing
#   scripts/ios-run.sh shot NAME  screenshot into ~/VMs/macos/shots/NAME.png
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/ios-env.sh
url="arcanasense://expo-development-client/?url=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "http://10.0.2.2:$IOS_METRO_PORT")"
case "${1:-install}" in
  shot)
    out=~/VMs/macos/shots/"${2:-shot}".png
    ssh mac "xcrun simctl io $IOS_SIM screenshot /tmp/ios-shot.png" > /dev/null
    scp -q mac:/tmp/ios-shot.png "$out" && echo "$out" ;;
  open)
    ssh mac "xcrun simctl openurl $IOS_SIM '$url'" ;;
  install)
    ssh mac "xcrun simctl bootstatus $IOS_SIM -b > /dev/null
      app=\$(ls -d ~/arcana/build/Build/Products/Debug-iphonesimulator/*.app | head -1)
      xcrun simctl install $IOS_SIM \"\$app\" && xcrun simctl openurl $IOS_SIM '$url'" ;;
  *) echo "usage: ios-run.sh [install|open|shot NAME]" >&2; exit 2 ;;
esac
