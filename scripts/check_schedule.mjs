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
import { AIRCRAFT_PROFILES, WB_SCENARIOS } from '../src/data/aircraft.js';
import { SCHEDULE_DAYS, MIN_TURNAROUND_MIN, SHIFT_ROLES, parseTimeMin } from '../src/data/flightSchedule.js';

const log = (...a) => (typeof console !== 'undefined' ? console.log(...a) : print(a.join(' ')));
const err = (...a) => (typeof console !== 'undefined' ? console.error(...a) : print(a.join(' ')));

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
      err(`[FAIL] ${day.id} ${r.id}: unknown acType "${r.acType}"`);
      errors++;
    }
    if (r.linkWb && !validWb.has(r.linkWb)) {
      err(`[FAIL] ${day.id} ${r.id}: unknown linkWb "${r.linkWb}"`);
      errors++;
    }
    const sta = parseTimeMin(r.sta);
    const std = parseTimeMin(r.std);
    const turn = std - sta;
    const minTurn = MIN_TURNAROUND_MIN[r.acType] || 30;
    if (turn < minTurn) {
      err(`[FAIL] ${day.id} ${r.id} (${r.acType}): turnaround ${turn}m < min ${minTurn}m`);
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
        err(`[FAIL] ${day.id} Spot ${spot}: ${prev.r.id} (end ${prev.r.etd}) vs ${cur.r.id} (start ${cur.r.eta}) gap=${gap}m < 10m`);
        errors++;
      }
    }
  }
  log(`[OK] ${day.id}: ${day.rotations.length} rotations checked across ${bySpot.size} spots`);
}

for (const role of SHIFT_ROLES) {
  for (const tg of role.targets) {
    if (!validMods.has(tg.mod)) {
      err(`[FAIL] Role ${role.id}: unknown module "${tg.mod}"`);
      errors++;
    }
    if (tg.sub && validSubs[tg.mod] && !validSubs[tg.mod].has(tg.sub)) {
      err(`[FAIL] Role ${role.id}: unknown subtab "${tg.sub}" for module "${tg.mod}"`);
      errors++;
    }
  }
}

log(`Checked ${totalRot} rotations across ${SCHEDULE_DAYS.length} days and ${SHIFT_ROLES.length} roles. Errors: ${errors}`);
if (errors > 0) {
  if (typeof process !== 'undefined' && process.exit) process.exit(1);
  throw new Error(`check_schedule failed with ${errors} errors`);
}
if (typeof process !== 'undefined' && process.exit) process.exit(0);
