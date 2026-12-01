#!/usr/bin/env bash
# sync-robokassa-keys.sh <ssh target> <env file in /srv/arcana> <local keys file>
set -euo pipefail
TARGET="$1" ENV_FILE="$2" SOURCE="$3"
if [ ! -f "$SOURCE" ]; then
  echo "Робокасса: нет $SOURCE — ключи на сервере не трогаю (docs/robokassa.md)"; exit 0
fi
KEYS="$(grep -E '^ROBOKASSA_[A-Z0-9_]+=' "$SOURCE" || true)"
for key in LOGIN PASSWORD1 PASSWORD2; do
  if ! printf '%s\n' "$KEYS" | grep -q "^ROBOKASSA_$key=."; then
    echo "Робокасса: в $SOURCE нет ROBOKASSA_$key (docs/robokassa.md)" >&2; exit 1
  fi
done
# the keys go through stdin, not the command line: ps on the server would show them
printf '%s\n' "$KEYS" | ssh -o StrictHostKeyChecking=accept-new "$TARGET" "cd /srv/arcana && touch $ENV_FILE \
  && sed -i '/^ROBOKASSA_/d' $ENV_FILE && cat >> $ENV_FILE"
echo "Робокасса: ключей $(printf '%s\n' "$KEYS" | wc -l) → $ENV_FILE"
