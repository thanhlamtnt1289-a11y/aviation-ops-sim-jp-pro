#!/usr/bin/env bash
# T08 H3 — Master pre-PR verification script
# Runs syntax checks on all src/**/*.js + sw.js and executes all check_*.mjs scripts.
# Works with Node.js (preferred) or Apple JavaScriptCore (jsc) fallback on macOS.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

JSC="/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"
if command -v node >/dev/null 2>&1; then
  RUNTIME="node"
elif [ -x "$JSC" ]; then
  RUNTIME="jsc"
else
  echo "[FAIL] Neither node nor jsc found in PATH." >&2
  exit 1
fi

echo "=== check_all.sh (runtime: $RUNTIME) ==="

echo "[1/4] Syntax check: src/**/*.js + sw.js"
JS_COUNT=0
while IFS= read -r -d '' f; do
  JS_COUNT=$((JS_COUNT + 1))
  if [ "$RUNTIME" = "node" ]; then
    node --check "$f"
  else
    "$JSC" -m -e "checkModuleSyntax(readFile('$f'))" >/dev/null
  fi
done < <(find src -name '*.js' ! -path 'src/data/ngoLayout.js' -print0; printf 'sw.js\0')
echo "  [OK] $JS_COUNT JS files passed syntax check."

echo "[2/4] ERA / ESA / Spot 7 standby check"
if [ "$RUNTIME" = "node" ]; then
  node scripts/check_era_standby.mjs
else
  "$JSC" -m scripts/check_era_standby.mjs
fi

echo "[3/4] Schedule & shift role integrity check"
if [ "$RUNTIME" = "node" ]; then
  node scripts/check_schedule.mjs
else
  "$JSC" -m scripts/check_schedule.mjs
fi

echo "[4/4] W&B shift flight-load check"
if [ "$RUNTIME" = "node" ]; then
  node scripts/check_wb_shift.mjs
else
  "$JSC" -m scripts/check_wb_shift.mjs
fi

echo "=== ALL CHECKS PASSED ==="
