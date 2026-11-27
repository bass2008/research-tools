#!/usr/bin/env bash
# Hawk's Sentry DSN of a project from its integration token in ~/.config/arcana/hawk.env (tokens stay out of the repo):
# the key is the token's integrationId and secret without dashes.
#   scripts/hawk-dsn.sh HAWK_TOKEN_MOBILE_DEV | HAWK_TOKEN_RUSTORE
set -euo pipefail
TOKEN="$(set -a; . "${HAWK_ENV:-$HOME/.config/arcana/hawk.env}"; printenv "$1" || true)"
[ -n "$TOKEN" ] || { echo "нет $1 в ~/.config/arcana/hawk.env" >&2; exit 1; }
python3 -c 'import base64, json, sys
t = json.loads(base64.b64decode(sys.argv[1]))
print("https://" + (t["integrationId"] + t["secret"]).replace("-", "") + "@k1.hawk.so/0")' "$TOKEN"
