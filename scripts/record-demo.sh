#!/usr/bin/env bash
# Record the demo video (1920x1080, 30fps, silent) to store/demo/bugsy-demo.mp4.
# The feed is made up; the bugs are the real src/content.js.
# Needs Google Chrome, Node 22+ and ffmpeg.
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
OUT="${1:-store/demo/bugsy-demo.mp4}"
WORKERS="${WORKERS:-4}"
PORT=8767
DEBUG=9334
TMP="$(mktemp -d)"
PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null; wait 2>/dev/null; rm -rf "$TMP"' EXIT
mkdir -p "$(dirname "$OUT")"

python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
PIDS+=($!)
for ((i = 0; i < WORKERS; i++)); do
  "$CHROME" --headless=new --remote-debugging-port="$((DEBUG + i))" --user-data-dir="$TMP/profile$i" \
    --hide-scrollbars about:blank >/dev/null 2>&1 &
  PIDS+=($!)
done
sleep 4

JOBS=()
for ((i = 0; i < WORKERS; i++)); do
  node scripts/record-demo.js "$((DEBUG + i))" "http://localhost:$PORT/dev/demo-video.html" \
    "$TMP/part$i.mp4" "$i" "$WORKERS" >"$TMP/log$i" 2>&1 &
  JOBS+=($!)
  echo "file 'part$i.mp4'" >>"$TMP/list.txt"
  sleep 0.7 # http.server drops connections when every page loads at once
done
for ((i = 0; i < WORKERS; i++)); do
  wait "${JOBS[$i]}" || { cat "$TMP/log$i" >&2; exit 1; }
done

# The parts only join cleanly if every worker simulated the same bugs.
for ((i = 0; i < WORKERS - 1; i++)); do
  head -n "$(wc -l <"$TMP/log$i")" "$TMP/log$((WORKERS - 1))" | cmp -s - "$TMP/log$i" ||
    { echo "ERROR: worker $i simulated different bugs" >&2; exit 1; }
done
cat "$TMP/log$((WORKERS - 1))"

ffmpeg -y -loglevel error -f concat -i "$TMP/list.txt" -c copy -movflags +faststart "$OUT"
echo "wrote $OUT"
