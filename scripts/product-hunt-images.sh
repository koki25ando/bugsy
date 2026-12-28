#!/usr/bin/env bash
# Build the Product Hunt images into store/product-hunt/:
# a 240x240 thumbnail and five 1270x760 gallery images.
# Needs Google Chrome, Node 22+ and ffmpeg.
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
OUT=store/product-hunt
PORT=8769
DEBUG=9340
PROFILE="$(mktemp -d)"
mkdir -p "$OUT"

# The icon is a 16x16 pixel drawing, so 240 is an exact 15x enlargement
ffmpeg -y -loglevel error -i icons/icon128.png \
  -vf "scale=16:16:flags=neighbor,scale=240:240:flags=neighbor,format=rgb24" "$OUT/thumbnail.png"

python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SRV=$!
"$CHROME" --headless=new --remote-debugging-port="$DEBUG" --user-data-dir="$PROFILE" \
  --hide-scrollbars about:blank >/dev/null 2>&1 &
CHP=$!
trap 'kill $SRV $CHP 2>/dev/null; wait 2>/dev/null; rm -rf "$PROFILE"' EXIT
sleep 3

i=0
for name in swarm longer-you-stay squash-one-two-hatch quiet-mode free-and-private; do
  i=$((i + 1))
  wait_ms=2000
  [ "$i" = 1 ] && wait_ms=9000 # simulates about 20 seconds of bugs first
  node scripts/cdp-shot.js "$DEBUG" "http://localhost:$PORT/dev/product-hunt.html?n=$i" \
    "$OUT/$i-$name.png" "$wait_ms" 1270 760
done
ls -l "$OUT"
