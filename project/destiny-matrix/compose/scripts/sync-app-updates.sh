#!/usr/bin/env bash
# sync-app-updates.sh <ssh target>: JS updates of the app on prod (docs/mobile-requirements.md «Версии и обновления») —
# files in the R2 bucket, the signing key in the api volume. Takes effect when the api is next recreated.
set -euo pipefail
TARGET="$1"
KEY="${APP_UPDATES_PRIVATE_KEY:-$HOME/.config/arcana/updates-keys/private-key.pem}"
CERT="$(dirname "$0")/../../mobile/certs/certificate.pem"
[ -r "$KEY" ] || { echo "нет ключа подписи обновлений: $KEY" >&2; exit 1; }
# the app accepts only updates signed by the pair of the certificate built into it
if [ "$(openssl x509 -pubkey -noout -in "$CERT")" != "$(openssl pkey -pubout -in "$KEY")" ]; then
  echo "ключ $KEY не от сертификата $CERT: приложение отвергнет его обновления" >&2; exit 1
fi
ssh -o StrictHostKeyChecking=accept-new "$TARGET" "cd /srv/arcana \
  && sed -i '/^APP_UPDATES_STORE=/d;/^S3_UPDATES_BUCKET=/d;/^APP_UPDATES_KEY_FILE=/d' .env \
  && printf 'APP_UPDATES_STORE=s3\nS3_UPDATES_BUCKET=arcana-updates\nAPP_UPDATES_KEY_FILE=/srv/api/var/updates-key.pem\n' >> .env"
# through stdin, not the command line; a one-off container of the api service writes into its volume
ssh -o StrictHostKeyChecking=accept-new "$TARGET" "cd /srv/arcana && docker compose run --rm --no-deps -T --entrypoint sh api \
  -c 'umask 077 && cat > /srv/api/var/updates-key.pem'" < "$KEY"
