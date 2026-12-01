#!/usr/bin/env bash
# Copy the app into the macOS VM (ssh mac). node_modules there holds macOS binaries: `npm ci` runs only when
# package-lock.json changed. The guest's ios/ and node_modules survive --delete as excluded paths.
set -euo pipefail
cd "$(dirname "$0")/.."
ssh mac 'mkdir -p ~/arcana/mobile ~/arcana/web/public/fonts'
rsync -a --delete --exclude /node_modules --exclude /android --exclude /ios --exclude /.expo \
  --exclude 'modules/*/android/build' --exclude __pycache__ ./ mac:arcana/mobile/
rsync -a --delete ../web/public/fonts/ mac:arcana/web/public/fonts/
ssh mac 'cd ~/arcana/mobile && if ! cmp -s package-lock.json node_modules/.synced-lock 2>/dev/null; then
  npm ci --no-audit --no-fund > ~/arcana/npm-ci.log 2>&1 || { tail -20 ~/arcana/npm-ci.log; exit 1; }
  cp package-lock.json node_modules/.synced-lock; echo "npm ci done"; fi'
