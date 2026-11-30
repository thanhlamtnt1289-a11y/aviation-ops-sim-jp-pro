#!/usr/bin/env node
/**
 * T06 Schedule & Shift Mission Integrity Checker
 * Verifies:
 *   1. Every acType exists in AIRCRAFT_PROFILES.
 *   2. Every linkWb (if set) exists in WB_SCENARIOS.
 *   3. Zero spot overlap within each day (including >= 10-minute buffer between ETD and next ETA).
 *   4. Turnaround duration (STD - STA) >= MIN_TURNAROUND_MIN[acType] for every rotation.
 *   5. Every SHIFT_ROLES target points to a real module & valid subtab in src/main.js / roadmap.js.
 *
 * Usage: node scripts/check_schedule.mjs
 * Exit code 0 = PASS, 1 = FAIL.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const { AIRCRAFT_PROFILES, WB_SCENARIOS } = await import(path.join(root, 'src/data/aircraft.js'));
const { SCHEDULE_DAYS, MIN_TURNAROUND_MIN, SHIFT_ROLES, parseTimeMin } = await import(path.join(root, 'src/data/flightSchedule.js'));

const validAc = new Set(Object.keys(AIRCRAFT_PROFILES));
const validWb = new Set(WB_SCENARIOS.map(s => s.id));
const validMods = new Set(['dashboard', 'wb', 'airport3d', 'turnaround', 'pax', 'cargo', 'safety', 'quiz', 'ops', 'schedule', 'shift']);
const validSubs = {
  airport3d: new Set(['flight', 'drive', 'ops3d']),
  ops: new Set(['marshal', 'pushback', 'lightgun', 'mca', 'ngoguide', 'dict']),
  cargo: new Set(['buildup', 'uld', 'dgr', 'flow'])
};

let errors = 0;
let totalRot = 0;

for (const day of SCHEDULE_DAYS) {
  const bySpot = new Map();
  for (const r of day.rotations) {
    totalRot++;
    if (!validAc.has(r.acType)) {
      console.error(`[FAIL] ${day.id} ${r.id}: unknown acType "${r.acType}"`);
      errors++;
    }
    if (r.linkWb && !validWb.has(r.linkWb)) {
      console.error(`[FAIL] ${day.id} ${r.id}: unknown linkWb "${r.linkWb}"`);
      errors++;
    }
    const sta = parseTimeMin(r.sta);
    const std = parseTimeMin(r.std);
    const turn = std - sta;
    const minTurn = MIN_TURNAROUND_MIN[r.acType] || 30;
    if (turn < minTurn) {
      console.error(`[FAIL] ${day.id} ${r.id} (${r.acType}): turnaround ${turn}m < min ${minTurn}m`);
      errors++;
    }
    if (!bySpot.has(r.spot)) bySpot.set(r.spot, []);
    bySpot.get(r.spot).push({ r, start: parseTimeMin(r.eta || r.sta), end: parseTimeMin(r.etd || r.std) });
  }

  for (const [spot, list] of bySpot.entries()) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const cur = list[i];
      const gap = cur.start - prev.end;
      if (gap < 10) {
        console.error(`[FAIL] ${day.id} Spot ${spot}: ${prev.r.id} (end ${prev.r.etd}) vs ${cur.r.id} (start ${cur.r.eta}) gap=${gap}m < 10m`);
        errors++;
      }
    }
  }
  console.log(`[OK] ${day.id}: ${day.rotations.length} rotations checked across ${bySpot.size} spots`);
}

for (const role of SHIFT_ROLES) {
  for (const tg of role.targets) {
    if (!validMods.has(tg.mod)) {
      console.error(`[FAIL] Role ${role.id}: unknown module "${tg.mod}"`);
      errors++;
    }
    if (tg.sub && validSubs[tg.mod] && !validSubs[tg.mod].has(tg.sub)) {
      console.error(`[FAIL] Role ${role.id}: unknown subtab "${tg.sub}" for module "${tg.mod}"`);
      errors++;
    }
  }
}

console.log(`Checked ${totalRot} rotations across ${SCHEDULE_DAYS.length} days and ${SHIFT_ROLES.length} roles. Errors: ${errors}`);
process.exit(errors === 0 ? 0 : 1);
