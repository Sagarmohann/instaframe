#!/usr/bin/env bash
# Builds dist/InstaFrame-v<version>.zip containing only the files Chrome needs.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(python3 -c 'import json;print(json.load(open("manifest.json"))["version"])')
mkdir -p dist
out="dist/InstaFrame-v${version}.zip"
rm -f "$out"
stage=$(mktemp -d)
mkdir -p "$stage/InstaFrame"
cp manifest.json background.js content.js gif.js hook.js yt-fps.js x-hook.js LICENSE "$stage/InstaFrame/"
cp -R icons "$stage/InstaFrame/"
(cd "$stage" && zip -qrX "$OLDPWD/$out" InstaFrame)
rm -rf "$stage"
echo "$out"
