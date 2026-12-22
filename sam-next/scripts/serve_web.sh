#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
PORT="${1:-8000}"

echo "Serving $ROOT/ts at http://localhost:$PORT/web/"
exec python3 -m http.server "$PORT" -d "$ROOT/ts"
