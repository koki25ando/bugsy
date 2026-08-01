#!/usr/bin/env bash
# Build the zip for the Chrome Web Store into dist/. Leaves out dev/ and .claude/.
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
OUT="dist/bugsy-${VERSION}.zip"

mkdir -p dist
rm -f "$OUT"

# -X drops macOS extended attributes, which otherwise appear as stray files in review
zip -r -X -q "$OUT" manifest.json src icons -x '*.DS_Store' -x '__MACOSX/*'

echo "built $OUT"
unzip -Z1 "$OUT" | sed 's/^/  /'

if unzip -Z1 "$OUT" | grep -qE '^(dev/|\.claude/|dist/|store/)'; then
  echo "ERROR: development files leaked into the package" >&2
  exit 1
fi
