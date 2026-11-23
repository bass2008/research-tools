#!/usr/bin/env bash
# Install an APK on the phone over Wi-Fi debugging, keeping the app's data. Play Protect's «scan this app?» dialog is
# answered «Не проверять» (owner's rule). The phone: ANDROID_SERIAL, or the only device adb sees.
set -uo pipefail
source ~/Android/env.sh
APK="${1:-android/app/build/outputs/apk/release/app-release.apk}"
[ -f "$APK" ] || { echo "Нет файла $APK"; exit 1; }
OUT=$(mktemp)
adb install -r "$APK" > "$OUT" 2>&1 &
INSTALL=$!
for _ in $(seq 1 90); do
  kill -0 $INSTALL 2>/dev/null || break
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  BOUNDS=$(adb shell cat /sdcard/ui.xml 2>/dev/null | grep -o 'text="\(Не проверять\|Don.t scan\)"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' \
    | grep -o 'bounds="[^"]*"' | head -1)
  if [ -n "$BOUNDS" ]; then
    read -r x1 y1 x2 y2 < <(echo "$BOUNDS" | grep -o '[0-9]\+' | tr '\n' ' ')
    adb shell input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 ))
    echo "Play Protect: «Не проверять»"
  fi
  sleep 2
done
wait $INSTALL
STATUS=$?
tail -1 "$OUT"; rm -f "$OUT"
exit $STATUS
