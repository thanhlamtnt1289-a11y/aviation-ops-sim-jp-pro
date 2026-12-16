// Một nơi duy nhất tính tiến độ: trang chủ, thanh bên và lộ trình cùng đọc từ đây nên luôn khớp nhau.
import { appState } from './state.js';
import { WB_SCENARIOS } from '../data/aircraft.js';
import { PAX_SCENARIOS, DGR_CASES, SAFETY_CHECKLIST_GROUPS } from '../data/airports.js';
import { OPS_MARSHALLING_SIGNALS } from '../data/dictionary.js';
import { NGO_LIGHT_GUN_SIGNALS } from '../data/centrairNgo.js';
import { DRIVE_SCENARIO_IDS } from '../data/ngoDriveScenarios.js';
import { ULD_MISSIONS } from '../data/uldBuildData.js';

export const TOTALS = {
  wb: WB_SCENARIOS.length,
  pax: PAX_SCENARIOS.length,
  dgr: DGR_CASES.length,
  uld: ULD_MISSIONS.length,
  safety: SAFETY_CHECKLIST_GROUPS.reduce((s, g) => s + g.items.length, 0),
  marshal: OPS_MARSHALLING_SIGNALS.length,
  lightGun: NGO_LIGHT_GUN_SIGNALS.length,
  drive: DRIVE_SCENARIO_IDS.length
};
TOTALS.cargo = TOTALS.dgr + TOTALS.uld;

const uniq = (arr, valid) => new Set((Array.isArray(arr) ? arr : []).filter(x => !valid || valid.includes(x))).size;
export function doneCounts() {
  const a = appState;
  const dgr = uniq(a.cargoSolved, DGR_CASES.map(c => c.id));
  const uld = uniq(a.uldSolved, ULD_MISSIONS.map(m => m.id));
  return {
    wb: uniq(a.wbSolved, WB_SCENARIOS.map(s => s.id)),
    pax: uniq(a.paxSolved, PAX_SCENARIOS.map(s => s.id)),
    dgr, uld, cargo: dgr + uld,
    safety: Math.min(TOTALS.safety, Object.values(a.safetyChecked || {}).filter(Boolean).length),
    marshal: Math.min(TOTALS.marshal, a.opsBestMarshal || 0),
    lightGun: Math.min(TOTALS.lightGun, a.opsBestLightGun || 0),
    drive: uniq(a.airport3dSolved, DRIVE_SCENARIO_IDS)
  };
}

const ratio = (v, max) => Math.max(0, Math.min(1, max ? (v || 0) / max : 0));
// Phần thi của đề chính thức: đạt mốc đỗ ở cả hai phần (学科 + 実技) mới là 100%
function officialExamRatio(written, practical, legacyPct) {
  const b = appState.examBest || {};
  const one = id => (b[id] ? (b[id].ok ? 1 : ratio(b[id].pct, 65) * 0.95) : 0);
  return Math.max((one(written) + one(practical)) / 2, ratio(legacyPct, 70) * 0.5);
}

export function stageProgress(stageId) {
  const a = appState, d = doneCounts(), q = a.quizStats || {};
  const parts = {
    tg1: [ratio(a.taBestScore, 100), ratio(d.pax, TOTALS.pax), ratio(d.safety, TOTALS.safety), ratio(d.marshal, TOTALS.marshal),
      a.opsPushbackDone ? 1 : 0, officialExamRatio('ssw1_w', 'ssw1_p', q.bestExam)],
    gse: [ratio(d.drive, TOTALS.drive), ratio(a.exam3dBest, 80), ratio(d.lightGun, TOTALS.lightGun), ratio(q.bestNgoExam, 80)],
    cargo: [ratio(d.uld, TOTALS.uld), ratio(d.dgr, TOTALS.dgr), ratio(q.bestCargoExam, 70)],
    tg2: [ratio(d.wb, TOTALS.wb), a.marshalDrillPassed ? 1 : 0, officialExamRatio('ssw2_w', 'ssw2_p', q.bestTg2Exam)]
  }[stageId] || [0];
  return Math.round((parts.reduce((x, y) => x + y, 0) / parts.length) * 100);
}

export const STAGE_IDS = ['tg1', 'gse', 'cargo', 'tg2'];
export function computeOverallProgress() {
  return Math.round(STAGE_IDS.reduce((s, id) => s + stageProgress(id), 0) / STAGE_IDS.length);
}

// Mục nào trong lộ trình đã đạt: true / false. Mục chỉ để tra cứu (không chấm điểm) trả về null.
export function itemDone(id) {
  const a = appState, d = doneCounts(), b = a.examBest || {};
  switch (id) {
    case 'tg1_ta': return (a.taBestScore || 0) >= 80;
    case 'tg1_marshal': return d.marshal >= Math.ceil(TOTALS.marshal * 0.8);
    case 'tg1_push': return !!a.opsPushbackDone;
    case 'tg1_pax': return d.pax >= TOTALS.pax;
    case 'tg1_safety': return d.safety >= TOTALS.safety;
    case 'tg1_exam': return !!(b.ssw1_w && b.ssw1_w.ok && b.ssw1_p && b.ssw1_p.ok);
    case 'gse_light': return d.lightGun >= TOTALS.lightGun;
    case 'gse_drive': return d.drive >= TOTALS.drive;
    case 'gse_ops3d': return (a.exam3dBest || 0) >= 80;
    case 'gse_exam': return (a.quizStats.bestNgoExam || 0) >= 80;
    case 'cg_build': return d.uld >= TOTALS.uld;
    case 'cg_dgr': return d.dgr >= TOTALS.dgr;
    case 'cg_exam': return (a.quizStats.bestCargoExam || 0) >= 70;
    case 'tg2_wb': return d.wb >= TOTALS.wb;
    case 'tg2_drill': return !!a.marshalDrillPassed;
    case 'tg2_exam': return !!(b.ssw2_w && b.ssw2_w.ok && b.ssw2_p && b.ssw2_p.ok);
    default: return null;
  }
}
