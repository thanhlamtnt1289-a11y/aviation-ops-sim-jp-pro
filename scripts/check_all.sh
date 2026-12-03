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

echo "[1/8] Syntax check: src/**/*.js + sw.js"
JS_COUNT=0
while IFS= read -r -d '' f; do
  JS_COUNT=$((JS_COUNT + 1))
  if [ "$RUNTIME" = "node" ]; then
    node --check "$f"
  else
    "$JSC" -m -e "checkModuleSyntax(readFile('$f'))" >/dev/null
  fi
done < <(find src -name '*.js' -print0; printf 'sw.js\0')
echo "  [OK] $JS_COUNT JS files passed syntax check."

echo "[2/8] ERA / ESA / 3-spot standby check"
if [ "$RUNTIME" = "node" ]; then
  node scripts/check_era_standby.mjs
else
  "$JSC" -m scripts/check_era_standby.mjs
fi

echo "[3/8] Schedule & shift role integrity check"
if [ "$RUNTIME" = "node" ]; then
  node scripts/check_schedule.mjs
else
  "$JSC" -m scripts/check_schedule.mjs
fi

echo "[4/8] W&B shift flight-load check"
if [ "$RUNTIME" = "node" ]; then
  node scripts/check_wb_shift.mjs
else
  "$JSC" -m scripts/check_wb_shift.mjs
fi

echo "[5/8] NGO real apron layout check (full mode: data + 3D scene)"
if [ "$RUNTIME" = "node" ]; then
  node scripts/check_ngo_layout.mjs
else
  "$JSC" -m -e "
    import * as L from './src/data/ngoLayout.js';
    import { A3D_SPOTS, A3D_OBSTACLES } from './src/data/airports.js';
    import { getSpotEraPolygon } from './src/three3d/spotLayout.js';
    const { NGO_FRAME: FR, NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, ngoStandEraBox, ngoSegBox } = L;
    const errs = [], ov = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.z2, b.z2) - Math.max(a.z1, b.z1)), EPS = 0.5;
    const mars = (a, b) => (a.mars || []).includes(b.no) || (b.mars || []).includes(a.no);
    const era = Object.fromEntries(NGO_STANDS.map(s => [s.no, ngoStandEraBox(s)]));
    const ofz = f => ngoSegBox(f, (f.ofz ?? f.width / 2) - f.width / 2);
    for (const [id, no] of Object.entries(L.NGO_INTERACTIVE_STANDS)) {
      const sp = A3D_SPOTS.find(s => s.id === id), st = NGO_STANDS.find(s => s.no === no);
      if (!sp) { errs.push('missing ' + id); continue; }
      if (Math.hypot(sp.cx - st.x, sp.cz - st.z) > 0.5) errs.push(id + ' pos mismatch');
      if ((sp.heading ?? '+z') !== st.heading) errs.push(id + ' heading mismatch');
      const poly = getSpotEraPolygon(sp), bb = { x1: Math.min(...poly.map(p => p[0])), x2: Math.max(...poly.map(p => p[0])), z1: Math.min(...poly.map(p => p[1])), z2: Math.max(...poly.map(p => p[1])) };
      for (const t of NGO_TAXIWAYS) if (ov(bb, ofz(t)) > EPS) errs.push('Spot ' + no + ' ERA in ' + t.id);
      for (const rd of NGO_ROADS) if (!(rd.throughStands || []).includes(no) && ov(bb, ngoSegBox(rd)) > EPS) errs.push('Spot ' + no + ' ERA on ' + rd.id);
      for (const b of NGO_BUILDINGS) if (ov(bb, b) > EPS) errs.push('Spot ' + no + ' ERA in ' + b.id);
      for (const o of NGO_STANDS) if (o.no !== no && !mars(o, st) && ov(bb, era[o.no]) > EPS) errs.push('Spot ' + no + ' ERA overlaps ' + o.no);
    }
    const scene = readFile('src/three3d/AirportScene3D.js');
    if (!/from ['\"]\.\.\/data\/ngoLayout\.js['\"]/.test(scene)) errs.push('missing ngoLayout import');
    if ((scene.match(/\[\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*,\s*'\d{1,3}[A-Z]?'/g) || []).length) errs.push('hardcoded stand marks');
    if (/-580\b/.test(scene)) errs.push('legacy -580 runway');
    for (const o of A3D_OBSTACLES) for (const t of NGO_TAXIWAYS) if (ov(o, ofz(t)) > EPS) errs.push('obstacle ' + o.id + ' in ' + t.id);
    if (errs.length) { print('FAIL: ' + errs.join('; ')); throw new Error('check_ngo_layout FAILED'); }
    print('✓ NGO layout OK — data + 3D scene');
  "
fi

echo "[6/8] NGO ops layout check (dolly pools, quick points, road graph)"
if [ "$RUNTIME" != "node" ]; then
  echo "[FAIL] cần node (brew install node)" >&2
  exit 1
fi
node scripts/check_ngo_ops.mjs

echo "[7/8] Stale pre-T09 coordinate check"
node scripts/check_stale_frame.mjs

echo "[8/8] Turnaround geo vs 3D airport sync check"
node scripts/check_turnaround_geo.mjs

echo "=== ALL CHECKS PASSED ==="
