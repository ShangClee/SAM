#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
OUT_DIR="$ROOT/ts/dist"

if command -v rustup >/dev/null 2>&1; then
  if ! rustup target list --installed | grep -qx "wasm32-unknown-unknown"; then
    echo "Error: Rust target 'wasm32-unknown-unknown' is not installed." >&2
    echo "Install it with: rustup target add wasm32-unknown-unknown" >&2
    exit 1
  fi
else
  SYSROOT="$(rustc --print sysroot)"
  if [ ! -d "$SYSROOT/lib/rustlib/wasm32-unknown-unknown" ]; then
    echo "Error: Rust target 'wasm32-unknown-unknown' is not available in $SYSROOT." >&2
    echo "Install rustup and run: rustup target add wasm32-unknown-unknown" >&2
    exit 1
  fi
fi

cargo build --release --manifest-path "$ROOT/Cargo.toml" --target wasm32-unknown-unknown
mkdir -p "$OUT_DIR"
cp "$ROOT/target/wasm32-unknown-unknown/release/sam_next.wasm" "$OUT_DIR/sam_next.wasm"
echo "Built $OUT_DIR/sam_next.wasm"
