#!/usr/bin/env bash
# ストア提出用の zip を dist/ に作る。dev/ や .claude/ は入れない。
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
OUT="dist/bugsy-${VERSION}.zip"

mkdir -p dist
rm -f "$OUT"

# -X: macOS の拡張属性を入れない（入ると審査で余計なファイルとして見られる）
zip -r -X -q "$OUT" manifest.json src icons -x '*.DS_Store' -x '__MACOSX/*'

echo "built $OUT"
unzip -Z1 "$OUT" | sed 's/^/  /'

if unzip -Z1 "$OUT" | grep -qE '^(dev/|\.claude/|dist/|store/)'; then
  echo "ERROR: 開発用ファイルが混入しています" >&2
  exit 1
fi
