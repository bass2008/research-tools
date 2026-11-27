#!/usr/bin/env bash
# The Hermes source map of a JS bundle to Hawk for one release: errors arrive as app:///index.android.bundle 1:<offset>,
# and Hawk finds the map by that file name, so it goes up as index.android.bundle.map with "file" set.
#   scripts/hawk-map.sh <map> <release>    (release: mobile@X.Y.Z or mobile@X.Y.Z+N)
set -euo pipefail
MAP="$1" RELEASE="$2"
ENV="${HAWK_ENV:-$HOME/.config/arcana/hawk.env}"
if [ ! -f "$ENV" ]; then echo "нет $ENV — карта $RELEASE в Hawk не загружена" >&2; exit 0; fi
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT
python3 - "$MAP" "$DIR/index.android.bundle.map" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
data["file"] = "index.android.bundle"
json.dump(data, open(sys.argv[2], "w"))
PY
# local and phone builds report to the dev mobile project (EXPO_PUBLIC_ERRORS_DSN of scripts/local-env.sh)
(set -a; . "$ENV"; set +a; ../compose/scripts/hawk-sourcemaps.sh "${HAWK_MOBILE_TOKEN:-$HAWK_TOKEN_MOBILE_DEV}" "$RELEASE" "$DIR")
