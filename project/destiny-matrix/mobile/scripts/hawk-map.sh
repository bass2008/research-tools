#!/usr/bin/env bash
# The Hermes source map of a JS bundle to Hawk for one release: errors arrive as app:///index.android.bundle 1:<offset>
# (on an iPhone app:///main.jsbundle, HAWK_BUNDLE), and Hawk finds the map by that file name, so it goes up as
# <bundle>.map with "file" set.
#   scripts/hawk-map.sh <map> <release>    (release: mobile@1.0.0 for a store build, mobile@1.0.2 for its update 2)
set -euo pipefail
MAP="$1" RELEASE="$2"
ENV="${HAWK_ENV:-$HOME/.config/arcana/hawk.env}"
if [ ! -f "$ENV" ]; then echo "нет $ENV — карта $RELEASE в Hawk не загружена" >&2; exit 0; fi
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT
BUNDLE="${HAWK_BUNDLE:-index.android.bundle}"
python3 - "$MAP" "$DIR/$BUNDLE.map" "$BUNDLE" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
data["file"] = sys.argv[3]
json.dump(data, open(sys.argv[2], "w"))
PY
# local and phone builds report to the dev mobile project (EXPO_PUBLIC_ERRORS_DSN of scripts/local-env.sh)
(set -a; . "$ENV"; set +a; ../compose/scripts/hawk-sourcemaps.sh "${HAWK_MOBILE_TOKEN:-$HAWK_TOKEN_MOBILE_DEV}" "$RELEASE" "$DIR")
