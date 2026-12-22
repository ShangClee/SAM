#!/usr/bin/env bash
set -euo pipefail

PORT="${1:-8090}"
DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Serving 한국어 SAM Simulator from $DIR"
echo "Open: http://localhost:${PORT}/web/"
exec python3 -m http.server "$PORT" -d "$DIR"
