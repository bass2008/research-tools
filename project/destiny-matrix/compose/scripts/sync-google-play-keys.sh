#!/usr/bin/env bash
# sync-google-play-keys.sh <ssh target> <env file in /srv/arcana>
# Google Play billing on the server follows ~/.config/arcana/google-play.env (docs/mobile-google.md «Включение на
# сервере»): GOOGLE_PLAY_ENABLED and the service account's JSON in GOOGLE_PLAY_SERVICE_ACCOUNT; no file — Google Play off
set -euo pipefail
TARGET="$1" ENV_FILE="$2" SOURCE="${GOOGLE_PLAY_ENV:-$HOME/.config/arcana/google-play.env}"
KEYS=""
if [ -f "$SOURCE" ]; then
  KEYS="$(grep -E '^(GOOGLE_PLAY_ENABLED|GOOGLE_PLAY_SERVICE_ACCOUNT)=' "$SOURCE")"
  if [ "$(printf '%s\n' "$KEYS" | wc -l)" != 2 ]; then
    echo "Google Play: в $SOURCE нужны GOOGLE_PLAY_ENABLED и GOOGLE_PLAY_SERVICE_ACCOUNT" >&2; exit 1
  fi
fi
# the key goes through stdin, not the command line: ps on the server would show it
printf '%s' "$KEYS" | ssh -o StrictHostKeyChecking=accept-new "$TARGET" "cd /srv/arcana && touch $ENV_FILE \
  && sed -i '/^GOOGLE_PLAY_ENABLED=/d;/^GOOGLE_PLAY_SERVICE_ACCOUNT=/d' $ENV_FILE && cat >> $ENV_FILE \
  && { [ -z \"\$(tail -c1 $ENV_FILE)\" ] || echo >> $ENV_FILE; }"
if [ -n "$KEYS" ]; then echo "Google Play: ключ на сервере ($ENV_FILE)"; else echo "Google Play: файла $SOURCE нет — на сервере выключен"; fi
