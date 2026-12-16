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

run_mjs() {
  local script="$1"
  shift
  if [ "$RUNTIME" = "node" ]; then
    node --import ./scripts/lib/three_loader.mjs "$script" "$@" # 'three' trỏ về vendor/, không cần npm install
  else
    if [ "$#" -gt 0 ]; then
      "$JSC" -m "$script" -- "$@"
    else
      "$JSC" -m "$script"
    fi
  fi
}

echo "[1/20] Syntax check: src/**/*.js + sw.js"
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

echo "[2/20] ERA / ESA / 3-spot standby check"
run_mjs scripts/check_era_standby.mjs

echo "[3/20] Schedule & shift role integrity check"
run_mjs scripts/check_schedule.mjs

echo "[4/20] W&B shift flight-load check"
run_mjs scripts/check_wb_shift.mjs

echo "[5/20] NGO real apron layout check (full mode: data + 3D scene)"
if [ "$RUNTIME" = "node" ]; then
  run_mjs scripts/check_ngo_layout.mjs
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

echo "[6/20] NGO ops layout check (dolly pools, quick points, road graph)"
run_mjs scripts/check_ngo_ops.mjs

echo "[7/20] Stale pre-T09 coordinate check"
run_mjs scripts/check_stale_frame.mjs

echo "[8/20] Turnaround geo vs 3D airport sync check"
run_mjs scripts/check_turnaround_geo.mjs

echo "[9/20] Drive world bounds & road-lane collider check"
run_mjs scripts/check_drive_world.mjs

echo "[10/20] Shared 99-stand markings check (3D Airport vs Turnaround)"
run_mjs scripts/check_stand_markings.mjs

echo "[11/20] Parked fleet & interactive spot stop-bar check (R8/R9)"
run_mjs scripts/check_parked_fleet.mjs

echo "[12/20] NGO traffic simulation check (120 min peak)"
run_mjs scripts/check_ngo_traffic.mjs 120 peak

echo "[13/20] GSE 3D model dimensions, mesh & triangle check (T12 M2)"
run_mjs scripts/check_gse_models.mjs

echo "[14/20] Traffic & dolly-pool real GSE model check (T12 G1/G2)"
run_mjs scripts/check_traffic_models.mjs

echo "[15/20] Drive HUD keeps canvas & sim-traffic collision check (T14)"
run_mjs scripts/check_drive_collision.mjs

echo "[16/20] Turnaround: service vehicles never overlap, every aircraft type and click order (T18)"
run_mjs scripts/check_stand_gse.mjs

echo "[17/20] ULD build-up: model answers, faults, net & straps (T18)"
run_mjs scripts/check_uld_build.mjs

echo "[18/20] NGO driving drills SC1-SC6 with autopilot (T18)"
run_mjs scripts/check_drive_scenarios.mjs

if [ "$RUNTIME" = "node" ]; then
  echo "[19/20] Question banks, exams, spaced review, turnaround plan, W&B cases (T18)"
  run_mjs scripts/check_learning.mjs
  echo "[20/20] License server: bind person+device, sharing detection, lock (T16)"
  node scripts/check_license.mjs
else
  echo "[19-20/20] (skipped: needs Node.js)"
fi

echo "[build] offline-singlefile.html + sw.js file list"
python3 scripts/build_singlefile.py
python3 scripts/build_singlefile.py --check

echo "=== ALL CHECKS PASSED ==="
