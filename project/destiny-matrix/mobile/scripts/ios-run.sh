#!/usr/bin/env bash
# Install the last simulator build and open it on this laptop's Metro (start it first: scripts/ios-metro.sh).
#   scripts/ios-run.sh            install and open
#   scripts/ios-run.sh open       restart the app without installing
#   scripts/ios-run.sh shot NAME  screenshot into ~/VMs/macos/shots/NAME.png
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/ios-env.sh
# launch arguments instead of openurl: no «Open in Arcana Sense?» prompt; no dev menu, its tour and its gear button
# over the top bar in screenshots
launch="xcrun simctl launch --terminate-running-process $IOS_SIM com.arcanasense.app \
  --initialUrl http://10.0.2.2:$IOS_METRO_PORT -EXDevMenuIsOnboardingFinished YES -EXDevMenuShowsAtLaunch NO \
  -EXDevMenuShowFloatingActionButton NO > /dev/null"
case "${1:-install}" in
  shot)
    out=~/VMs/macos/shots/"${2:-shot}".png
    ssh mac "xcrun simctl io $IOS_SIM screenshot /tmp/ios-shot.png" > /dev/null 2>&1
    scp -q mac:/tmp/ios-shot.png "$out" && echo "$out" ;;
  open)
    ssh mac "$launch" ;;
  install)
    ssh mac "xcrun simctl bootstatus $IOS_SIM -b > /dev/null
      app=\$(ls -d ~/arcana/build/Build/Products/Debug-iphonesimulator/*.app | head -1)
      xcrun simctl install $IOS_SIM \"\$app\" && $launch" ;;
  *) echo "usage: ios-run.sh [install|open|shot NAME]" >&2; exit 2 ;;
esac
