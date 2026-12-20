#!/usr/bin/env bash
# Regenerate the Chrome Web Store screenshots (exactly 1280x800) without any real
# account or third-party content: the feed is a made-up page (dev/store-shot.html)
# with the real content script drawing on top of it.
# Needs Google Chrome and Node 22+ (for the built-in WebSocket).
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PORT=8766
DEBUG=9333
PROFILE="$(mktemp -d)"

python3 -m http.server "$PORT" >/dev/null 2>&1 &
SRV=$!
"$CHROME" --headless=new --remote-debugging-port="$DEBUG" --user-data-dir="$PROFILE" \
  --hide-scrollbars about:blank >/dev/null 2>&1 &
CHP=$!
trap 'kill $SRV $CHP 2>/dev/null; rm -rf "$PROFILE"' EXIT
sleep 2

# t=200 is about 49 bugs on the default curve
node scripts/cdp-shot.js "$DEBUG" "http://localhost:$PORT/dev/store-shot.html?t=200" \
  store/screenshots/store-01-feed.png 15000
node scripts/cdp-shot.js "$DEBUG" "http://localhost:$PORT/dev/ui.html" \
  store/screenshots/store-02-settings.png 3000

node scripts/cdp-shot.js "$DEBUG" "http://localhost:$PORT/dev/promo-tile.html" \
  store/screenshots/store-promo-small.png 2000 440 280

echo "wrote store/screenshots/store-01-feed.png and store-02-settings.png and store-promo-small.png"
