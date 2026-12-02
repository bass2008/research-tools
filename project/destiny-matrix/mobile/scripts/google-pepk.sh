#!/usr/bin/env bash
# The release key for Play App Signing (docs/mobile-google.md «Ключ подписи»): Play Console → App integrity → «Export and
# upload a key from Java keystore» gives the encryption key; this script encrypts our release key with it for upload.
#   scripts/google-pepk.sh <encryption_public_key.pem>   → ~/.config/arcana/google-play-signing-key.zip
set -euo pipefail
PEM="${1:?путь к encryption_public_key.pem из Play Console}"
[ -s "$PEM" ] || { echo "нет файла $PEM" >&2; exit 1; }
source ~/Android/env.sh
JAR="$HOME/.cache/arcana/pepk.jar"
mkdir -p "$(dirname "$JAR")"
[ -s "$JAR" ] || curl -fsS -o "$JAR" https://www.gstatic.com/play-apps-publisher-rapid/signing-tool/prod/pepk.jar
OUT="${ARCANA_PEPK_OUT:-$HOME/.config/arcana/google-play-signing-key.zip}"
(set -a; . ~/.config/arcana/android-release.env; set +a; umask 077
 "$JAVA_HOME/bin/java" -jar "$JAR" --keystore="$ANDROID_RELEASE_STORE_FILE" --alias="$ANDROID_RELEASE_KEY_ALIAS" \
   --keystore-pass="$ANDROID_RELEASE_STORE_PASSWORD" --key-pass="$ANDROID_RELEASE_KEY_PASSWORD" \
   --output="$OUT" --include-cert --rsa-aes-encryption --encryption-key-path="$PEM")
echo "в Play Console загрузить: $OUT"
echo "сертификат ключа загрузки (если консоль спросит): $HOME/.config/arcana/google-upload-certificate.pem"
