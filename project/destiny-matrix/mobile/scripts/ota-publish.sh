#!/usr/bin/env bash
# A JS update without a store for the local builds (docs/mobile-requirements.md «Версии и обновления»): the JS of this
# checkout, built as phone-build.sh builds, registered on the local stand.
#   scripts/ota-publish.sh [--channel test|production] [--critical] [--note "текст"] [--allow-dirty]
# Only from committed code: the next store release is built from git, and an update it lacks is lost on it.
# --allow-dirty is for the test channel only; such an update cannot be promoted to everyone (app_updates.UNCOMMITTED).
# On prod the same CLI runs inside the api container once the bucket and the signing key are there.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/local-env.sh
CHANNEL=test CRITICAL=() NOTE="" DIRTY_OK=0
while [ $# -gt 0 ]; do
  case "$1" in
    --channel) CHANNEL="$2"; shift 2 ;;
    --critical) CRITICAL=(--critical); shift ;;
    --note) NOTE="$2"; shift 2 ;;
    --allow-dirty) DIRTY_OK=1; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
COMMIT="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain -- .)" ]; then
  if [ "$DIRTY_OK" != 1 ] || [ "$CHANNEL" != test ]; then
    echo "в mobile/ есть незакоммиченные правки — закоммить их (для канала test можно --allow-dirty):" >&2
    git status --short -- . | head -20 >&2
    exit 1
  fi
  COMMIT="$COMMIT + незакоммиченные правки"
fi
NOTE="${NOTE:+$NOTE · }commit $COMMIT"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
CI=1 npx expo export --platform android --source-maps --output-dir "$OUT" >/dev/null
CI=1 npx expo config --type public --json > "$OUT/expoConfig.json"
LINE="$(cd ../api && PYTHONPATH=.. "${PY:-/home/sergey/miniconda3/envs/research3.12/bin/python}" -m app.app_updates publish "$OUT" \
  --runtime "$ARCANA_MOBILE_VERSION" --channel "$CHANNEL" "${CRITICAL[@]}" --note "$NOTE")"
echo "$LINE"
NUMBER="$(sed -nE 's/^опубликовано: [0-9.]+\+([0-9]+) .*/\1/p' <<<"$LINE")"
# errors from this update come as release mobile@X.Y.Z+N (src/native/updates.ts releaseName)
scripts/hawk-map.sh "$(ls "$OUT"/_expo/static/js/android/*.hbc.map)" "${ARCANA_MOBILE_RELEASE}+${NUMBER}"
