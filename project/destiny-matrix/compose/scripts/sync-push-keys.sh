#!/usr/bin/env bash
# sync-push-keys.sh <ssh target> <env file in /srv/arcana>
set -euo pipefail
TARGET="$1" ENV_FILE="$2"
KEYS="$(cat "${RUSTORE_PUSH_ENV:-$HOME/.config/arcana/rustore-push.env}" "${FCM_ENV:-$HOME/.config/arcana/fcm.env}" \
  | grep -E '^(RUSTORE_PUSH_PROJECTS|FCM_SERVICE_ACCOUNT)=')"
if [ "$(printf '%s\n' "$KEYS" | wc -l)" != 2 ]; then
  echo "ключи пушей: нужны RUSTORE_PUSH_PROJECTS и FCM_SERVICE_ACCOUNT (docs/mobile-builds.md «Пуши»)" >&2; exit 1
fi
# the keys go through stdin, not the command line: ps on the server would show them
printf '%s\n' "$KEYS" | ssh -o StrictHostKeyChecking=accept-new "$TARGET" "cd /srv/arcana && touch $ENV_FILE \
  && sed -i '/^RUSTORE_PUSH_PROJECTS=/d;/^FCM_SERVICE_ACCOUNT=/d' $ENV_FILE && cat >> $ENV_FILE"
