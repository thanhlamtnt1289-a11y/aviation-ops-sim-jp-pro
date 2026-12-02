#!/usr/bin/env node
// T08 H1 Verification Script: checks EVERY rotation with `load` in flightSchedule.js
// (a) no NaN in any hold/pax/CG field;
// (b) sum(hold.bag + hold.cargo) === expected flight load (within <= 1 kg);
// (c) initial state is FAIL (requires learner to balance);
// (d) a PASS redistribution conserving exact total mass exists.
import { SCHEDULE_DAYS } from '../src/data/flightSchedule.js';
import { buildShiftWbInput } from '../src/modules/wbModule.js';

const log = (...a) => (typeof console !== 'undefined' ? console.log(...a) : print(a.join(' ')));
const errLog = (...a) => (typeof console !== 'undefined' ? console.error(...a) : print('ERR: ' + a.join(' ')));

let checked = 0;
let failures = 0;

for (const day of SCHEDULE_DAYS) {
  for (const rot of day.rotations) {
    if (!rot.load) continue;
    checked++;
    const r = buildShiftWbInput({ acType: rot.acType, load: rot.load, fltNo: rot.arrFlt || rot.depFlt });
    const holds = r.input.holds;
    let sumBag = 0;
    let sumCargo = 0;
    let hasNaN = false;

    for (const h of r.profile.holds) {
      const entry = holds[h.id];
      if (!entry || typeof entry !== 'object' || Number.isNaN(entry.bag) || Number.isNaN(entry.cargo)) {
        hasNaN = true;
      } else {
        sumBag += entry.bag;
        sumCargo += entry.cargo;
      }
    }
    for (const z of r.profile.paxZones) {
      if (Number.isNaN(r.input.pax[z.id])) hasNaN = true;
    }
    if (Number.isNaN(r.initialRes.zfw) || Number.isNaN(r.initialRes.zfwMac)) hasNaN = true;

    const totalActual = sumBag + sumCargo;
    const totalExpected = r.expectedBagKg + r.expectedCargoKg;
    const diffKg = Math.abs(totalActual - totalExpected);

    const errs = [];
    if (hasNaN) errs.push('NaN detected');
    if (diffKg > 1) errs.push(`hold total mismatch: actual=${totalActual} expected=${totalExpected}`);
    if (r.initialRes.status === 'PASS') errs.push(`initial state unexpectedly PASS (zfwMac=${r.initialRes.zfwMac.toFixed(1)}%)`);
    if (!r.solution.solved) errs.push(`no PASS solution found (best zfwMac=${r.solution.res.zfwMac.toFixed(1)}%)`);

    if (errs.length) {
      failures++;
      errLog(`FAIL [${day.id} ${rot.id} ${rot.acType}]: ${errs.join('; ')}`);
    }
  }
}

log(`check_wb_shift: checked=${checked} rotations, failures=${failures}`);
if (failures > 0 || checked === 0) {
  if (typeof process !== 'undefined' && process.exit) process.exit(1);
  throw new Error(`check_wb_shift failed: ${failures}/${checked}`);
}
