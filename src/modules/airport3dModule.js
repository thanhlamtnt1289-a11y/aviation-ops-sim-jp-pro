// Module G: Three.js PBR 5-Airport Simulator + Direct 3D Raycasting + 10 POVs + GSE Drive + 100pt 3D Exam
import { AIRCRAFT_PROFILES } from '../data/aircraft.js';
import { suggestGfxQuality } from '../three3d/realism3D.js';
import { INITIAL_WORLD_DOLLIES, generatePoolDollies, computeSpotStandbyPositions } from '../three3d/spotLayout.js';
import { NGO_FRAME, NGO_STANDS, NGO_TAXIWAYS, NGO_ROADS, NGO_BUILDINGS, NGO_TRAFFIC_RULES, ngoSegBox, ngoStand } from '../data/ngoLayout.js';
import { NGO_DOLLY_POOLS, NGO_GSE_QUICK_POINTS } from '../data/ngoOpsLayout.js';
import { NGO_WORLD_BOUNDS, NGO_STATIC_AC_COLLIDERS, NGO_RWY_EXTENTS, _makeAcBox } from '../data/ngoDriveWorld.js';
import {
  NGO_CARGO_DISTRICT,
  A3D_AIRPORTS,
  A3D_SPOTS,
  A3D_FACILITIES,
  A3D_FLIGHT_PHASES,
  A3D_MISSIONS,
  A3D_OBSTACLES,
  A3D_RADIO_COMMS,
  A3D_VIEWPOINTS,
  computeFlightCyclePose,
  evaluateAirportZone,
  NGO_STAND7_X
} from '../data/airports.js';
import { a3dAudio } from '../engines/audioEngine.js';
import { appState, bi, saveState, t } from '../core/state.js';
import { wbState } from './wbModule.js';
import { DOLLY_TYPES } from '../three3d/crewBuilder3D.js';

// T10 B3: Default dolly pool derived from NGO_DOLLY_POOLS (P200W)
const _ngoPrimaryPool = NGO_DOLLY_POOLS[0];
const NGO_DEFAULT_POOL = {
  x: Math.round((_ngoPrimaryPool.x1 + _ngoPrimaryPool.x2) * 0.5),
  z: Math.round((_ngoPrimaryPool.z1 + _ngoPrimaryPool.z2) * 0.5),
  r: 18
};

function makeInitialHandsOn() {
  return {
    beaconOn: true,
    chocksOn: false,
    conesOn: false,
    pbbExt: 0,
    loaderH: 0,
    uldLoaded: false,
    fods: [
      { id: 'F1', x: -5.5, z: 24.5, ja: '金属ボルト (Nose Gear前)', vi: 'Bu-lông kim loại (Trước càng mũi)', en: 'Metal Bolt (Ahead of Nose Gear)', cleared: false },
      { id: 'F2', x: -13.0, z: 12.0, ja: 'ビニール袋 (右エンジン前方)', vi: 'Túi nilon (Trước động cơ phải)', en: 'Plastic Sheet (Ahead of Starboard Engine)', cleared: false },
      { id: 'F3', x: 7.5, z: -2.0, ja: '手荷物ベルト (左主翼付近)', vi: 'Dây đai hành lý (Gần cánh trái)', en: 'Baggage Strap (Near Port Wing)', cleared: false }
    ],
    violations: 0,
    lastMsgJa: '到着完了！ビーコン消灯後、3D画面上の赤いFOD・PBB・ローダーを直接クリックまたは右パネルで操作して100点実技試験へ挑戦！',
    lastMsgVi: 'Tàu bay vừa dừng tại Spot 7! Hãy tắt Beacon rồi CLICK TRỰC TIẾP lên FOD đỏ, PBB, High-Loader trên màn hình 3D (hoặc dùng bảng bên phải)!',
    lastMsgEn: 'Aircraft on-block at Spot 7! Switch Beacon OFF first, then CLICK DIRECTLY on red 3D FOD items, PBB, and High-Loader (or use this panel) for the 100pt exam!',
    examResult: null
  };
}

export const a3d = {
  subtab: 'flight', // 'flight' | 'drive' | 'ops3d'
  airportId: 'NGO',
  fleetAircraftId: 'A320',
  weather: 'clear',
  timeOfDay: 'day',
  gfxQuality: suggestGfxQuality(), // T16: phones start on 'med' (smooth), desktops on 'high'
  labelMode: 'smart',
  expanded: false,
  soundOn: false,
  showZones: true,
  syncWbFailure: true,
  spot101BeaconOn: true,
  ngoVehMode: 'standard', // 'standard' (TT 30km/h) | 'towing' (TT + 1..6 Dollies 15km/h) | 'high38' (>3.8m) | 'backing' (Semi-Trailer Reverse Bay)
  dollyType: 'ake',       // 'ake' | 'akh' | 'pmc' | 'bulk' | 'semi'
  dollyCount: 3,          // T07 Part C/V6: user-selected towed count (1 .. maxTow[load])
  dollySweep: { active: false, total: 8, deposited: 0, startMs: 0, collisions: 0, overspeeds: 0, overLimit: 0, eraViol: 0, pool: { ...NGO_DEFAULT_POOL }, done: false, score: 100 },
  dollyLoad: 'loaded',    // 'empty' (light) | 'loaded' (heavy)
  coupledDolly: null,     // { id, type, count } when coupled in 3D world
  nearbyDolly: null,
  worldDollies: INITIAL_WORLD_DOLLIES.map(d => ({ ...d })),
  driveJoyX: 0,
  driveJoyY: 0,
  // T17: on-screen drive control style — 'joy' (analog stick) | 'dpad' (direction buttons); ramped values for dpad
  dpad: { up: false, down: false, left: false, right: false },
  dpadX: 0,
  dpadY: 0,
  driveGear: 'D',
  quickPlaceOpen: false,
  yubikoshi: { timer: 0, dir: 'fwd', labelJa: '', labelVi: '', labelEn: '', lastStopKey: '', lastRevAt: 0 },
  ngoDriveScenario: 'SC1', // 'SC1' | 'SC2' | 'SC3' | 'SC4' | 'SC5' (Reverse Trailer Bay Parking)
  ngoScenarioTime: 0,
  backingBay: { cx: 218, cz: 26, len: 11.4, w: 5.0 },
  backingStatus: { hitchDeg: 0, latErr: 0, angErr: 0, depthPct: 0, jackknife: false, parked: false, hintJa: '', hintVi: '', hintEn: '' },
  prevHitch: null,
  trailerHeadings: [0, 0, 0, 0, 0, 0],
  trailerAngVels: [0, 0, 0, 0, 0, 0],
  swayIntensity: 0,
  totalMassKg: 3400,
  hitEffects: {},
  incidentLock: null,
  ui: { views: false, settings: false, map: true, hudInfo: false, landSide: false, panels: {}, ctl: 'joy' }, // drawers / collapsible panels (kept across re-renders)
  marshalDrill: { active: false, x: 0, z: -35, heading: Math.PI / 2, v: 0, moved: false, result: null, t: 0 },
  marshallerDemoSignal: null, // null = auto phase | 'm_straight' | 'm_left' | 'm_right' | 'm_slow' | 'm_stop' | 'm_emerg_stop' | 'm_chocks' | 'm_allclear'
  ilsRedOn: true,
  blastActive: false,
  camMode: 'flight_follow',
  gseType: 'tractor',
  missionId: 'M1',
  missionDone: false,
  checkpointIdx: 0,
  brakeCheckedForEra: false,
  heldOutside101: false,
  score: 100,
  selectedFacility: 'serviceroad',
  flightPlaying: true,
  flightPhaseIdx: 0,
  flightProgress: 0,
  flightSpeed: 1,
  handsOn: makeInitialHandsOn(),
  aiTime: 0,
  veh: { x: -48, z: -38, heading: 0, speed: 0, steerAngle: 0 },
  vehTrail: [],
  cartPoses: [],
  ngoLiveAc: null,
  spotterAlert: { pushback: false, service: false, blast: false, blastDist: 999 },
  impactFlash: 0,
  impactPos: null,
  camShake: 0,
  lastSpotterWarnTime: 0,
  cam: { tx: -10, ty: 2, tz: 10, dist: 105, yaw: 0.45, pitch: 0.50 },
  driveZoom: 1.0,
  _lastMinimapMs: 0,
  _lastBkDomMs: 0,
  keys: { up: false, down: false, left: false, right: false, brake: false },
  freeCam: {
    mode: 'walk', // 'walk' (1.7m) | 'drone' (2..300m)
    x: -24, y: 1.7, z: 34, yaw: 0.4, pitch: -0.05, speedMul: 1.0,
    keys: { fwd: false, back: false, left: false, right: false, up: false, down: false, shift: false },
    joyX: 0, joyY: 0
  },
  dragging: false,
  lastMouse: { x: 0, y: 0 },
  lastViolTime: 0,
  logs: [],
  rafId: null,
  lastFrame: 0,
  initialized: false
};

let scene3d = null;
let toastTimer = null;

function showRaycastToast(msg) {
  const el = document.getElementById('a3d-raycast-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function handle3DInteract(hit) {
  if (a3d.subtab !== 'ops3d') {
    showRaycastToast(t('「3. 操作実習」タブで3D直接クリック操作が使えます', 'Chuyển sang Tab 3 (Thực hành 3D) để click thao tác trực tiếp!', 'Switch to Tab 3 (Direct 3D Ops) to click-interact with FOD/PBB/Loader!'));
    return;
  }
  if (hit.type === 'fod') {
    collectHandsOnFod(hit.id);
    showRaycastToast(`✓ ${t('3DクリックでFOD回収', 'Click 3D nhặt sạch FOD', '3D Click Collected FOD')} [${hit.id}]!`);
  } else if (hit.type === 'pbb') {
    setHandsOnPbb(a3d.handsOn.pbbExt > 0.5 ? 0 : 100);
    renderHandsOnPanel();
    showRaycastToast(a3d.handsOn.pbbExt > 0.5 ? '✓ PBB Docked (100%)' : 'PBB Retracted (0%)');
  } else if (hit.type === 'loader') {
    if (a3d.handsOn.loaderH < 0.85) {
      setHandsOnLoader(100);
      renderHandsOnPanel();
      showRaycastToast('✓ High-Lift Loader Raised (100%) — Click again to load ULD!');
    } else {
      toggleHandsOnUld();
      showRaycastToast(a3d.handsOn.uldLoaded ? '✓ AKH ULD Loaded!' : 'ULD Unloaded');
    }
  } else if (hit.type === 'chocks') {
    toggleHandsOnChocks();
    showRaycastToast(a3d.handsOn.chocksOn ? '✓ Chocks ON' : 'Chocks OFF');
  }
}

function logA3d(type, ja, vi, en) {
  a3d.logs.unshift({ type, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }), ja, vi, en: en || vi });
  if (a3d.logs.length > 20) a3d.logs.pop();
  const el = document.getElementById('a3d-log-list');
  if (el) {
    el.innerHTML = a3d.logs.map(l => `<div class="alert alert-${l.type === 'ok' ? 'ok' : (l.type === 'danger' ? 'danger' : (l.type === 'warn' ? 'warn' : 'info'))}" style="padding:6px 9px;font-size:12px;margin-bottom:5px;">[${l.time}] ${t(l.ja, l.vi, l.en)}</div>`).join('');
  }
}

function checkHandsOnSafety(label) {
  if (a3d.handsOn.beaconOn) {
    a3d.handsOn.violations += 1;
    a3dAudio.playBeep(360, 0.25);
    a3d.handsOn.lastMsgJa = `⚠ 安全違反 (-15pt): 赤ビーコン点灯中に「${label}」を実施しました！先にビーコンOFFを確認してください。`;
    a3d.handsOn.lastMsgVi = `⚠ VI PHẠM AN TOÀN (-15đ): Thao tác "${label}" khi đèn Beacon đỏ đang SÁNG! Phải tắt Beacon trước.`;
    a3d.handsOn.lastMsgEn = `⚠ SAFETY VIOLATION (-15pt): Performed "${label}" while Red Beacon was still ON! Switch Beacon OFF first.`;
    return false;
  }
  return true;
}

export function toggleHandsOnBeacon() {
  a3d.handsOn.beaconOn = !a3d.handsOn.beaconOn;
  a3dAudio.playChirp();
  a3d.handsOn.lastMsgJa = a3d.handsOn.beaconOn ? '衝突防止灯 ON — 接近禁止！' : 'ビーコン消灯よし！3D上のFOD・PBB・ローダーをクリック操作できます。';
  a3d.handsOn.lastMsgVi = a3d.handsOn.beaconOn ? 'Beacon ON — Cấm tiếp cận!' : 'Beacon OFF! Bạn có thể click thẳng FOD/PBB/Loader trên 3D hoặc thao tác bảng này.';
  a3d.handsOn.lastMsgEn = a3d.handsOn.beaconOn ? 'Anti-Collision Beacon ON — Do Not Approach!' : 'Beacon OFF verified! Click FOD, PBB, and High-Loader directly in 3D or use controls below.';
  renderHandsOnPanel();
}
export function toggleHandsOnChocks() {
  if (!a3d.handsOn.chocksOn && !checkHandsOnSafety('Chocks')) { renderHandsOnPanel(); return; }
  a3d.handsOn.chocksOn = !a3d.handsOn.chocksOn;
  a3dAudio.playChirp();
  renderHandsOnPanel();
}
export function toggleHandsOnCones() {
  if (!a3d.handsOn.conesOn && !checkHandsOnSafety('Cones')) { renderHandsOnPanel(); return; }
  a3d.handsOn.conesOn = !a3d.handsOn.conesOn;
  a3dAudio.playChirp();
  renderHandsOnPanel();
}
export function collectHandsOnFod(fid) {
  if (!checkHandsOnSafety('FOD Walkaround')) { renderHandsOnPanel(); return; }
  const f = a3d.handsOn.fods.find(x => x.id === fid);
  if (f) {
    f.cleared = true;
    a3dAudio.playChirp();
    a3d.handsOn.lastMsgJa = `✓ FOD [${fid}] を回収しました！`;
    a3d.handsOn.lastMsgVi = `✓ Đã nhặt sạch FOD [${fid}] trên sân đỗ!`;
    a3d.handsOn.lastMsgEn = `✓ Collected and cleared FOD [${fid}] from the stand!`;
  }
  renderHandsOnPanel();
}
export function setHandsOnPbb(val) {
  const v = Math.max(0, Math.min(100, Number(val) || 0)) / 100;
  if (v > 0.1 && !checkHandsOnSafety('PBB')) { renderHandsOnPanel(); return; }
  a3d.handsOn.pbbExt = v;
  const lbl = document.getElementById('ho-pbb-pct');
  if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
}
export function setHandsOnLoader(val) {
  const v = Math.max(0, Math.min(100, Number(val) || 0)) / 100;
  if (v > 0.1 && !checkHandsOnSafety('High-Lift Loader')) { renderHandsOnPanel(); return; }
  a3d.handsOn.loaderH = v;
  const lbl = document.getElementById('ho-ldr-pct');
  if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
}
export function toggleHandsOnUld() {
  if (!checkHandsOnSafety('Load ULD')) { renderHandsOnPanel(); return; }
  if (a3d.handsOn.loaderH < 0.85) {
    a3dAudio.playBeep(480, 0.18);
    a3d.handsOn.lastMsgJa = '⚠ ローダーを85%以上上げてからULDを押し込んでください！';
    a3d.handsOn.lastMsgVi = '⚠ Hãy nâng sàn High-Lift Loader lên ≥85% trước khi nạp thùng ULD!';
    a3d.handsOn.lastMsgEn = '⚠ Raise the High-Lift Loader platform to ≥85% before transferring the AKH ULD!';
    renderHandsOnPanel();
    return;
  }
  a3d.handsOn.uldLoaded = !a3d.handsOn.uldLoaded;
  a3dAudio.playChirp();
  renderHandsOnPanel();
}
export function gradeHandsOn3dExam() {
  const ho = a3d.handsOn;
  let score = 0;
  const notes = [];
  if (!ho.beaconOn) { score += 15; notes.push('✓ Beacon OFF (+15)'); } else notes.push('✗ Beacon still ON (0/15)');
  if (ho.chocksOn && ho.conesOn) { score += 20; notes.push('✓ Chocks & Cones (+20)'); } else notes.push('✗ Missing Chocks/Cones (0/20)');
  const fodCnt = ho.fods.filter(f => f.cleared).length;
  score += fodCnt * 10;
  notes.push(`${fodCnt === 3 ? '✓' : '⚠'} FOD Walkaround ${fodCnt}/3 (+${fodCnt * 10}/30)`);
  if (ho.pbbExt >= 0.9) { score += 15; notes.push('✓ Port PBB Docked (+15)'); } else notes.push('✗ PBB not docked ≥90% (0/15)');
  if (ho.loaderH >= 0.85 && ho.uldLoaded) { score += 20; notes.push('✓ High-Loader & AKH ULD (+20)'); } else notes.push('✗ ULD not loaded (0/20)');
  if (ho.violations > 0) {
    const pen = ho.violations * 15;
    score = Math.max(0, score - pen);
    notes.push(`⚠ Safety Violations: -${pen}pt`);
  }
  ho.examResult = { score, notes };
  if (appState.exam3dBest === null || score > appState.exam3dBest) {
    appState.exam3dBest = score;
    saveState();
  }
  if (typeof window !== 'undefined' && window.__reportShiftTaskResult) {
    const severe = ho.beaconOn ? { ja: '赤ビーコン点灯中にERA内で荷役を実施した', vi: 'Thao tác trong ERA khi đèn beacon đỏ còn sáng', en: 'Operated inside ERA while red anti-collision beacon was ON' } : null;
    window.__reportShiftTaskResult('airport3d', 'ops3d', score, ho.violations || 0, severe);
  }
  a3dAudio.playChirp();
  renderHandsOnPanel();
}
export function resetHandsOn3d() {
  a3d.handsOn = makeInitialHandsOn();
  renderHandsOnPanel();
}

function renderHandsOnPanel() {
  const el = document.getElementById('a3d-handson-panel');
  if (!el) return;
  const ho = a3d.handsOn;
  const fodCleared = ho.fods.filter(f => f.cleared).length;
  el.innerHTML = `
    <div class="alert ${ho.violations > 0 ? 'alert-danger' : 'alert-info'}" style="font-size:12.5px;margin-bottom:10px;">
      ${t(ho.lastMsgJa, ho.lastMsgVi, ho.lastMsgEn)}
    </div>
    <div class="section-label">1. ${t('安全確認・輪止め・コーン', 'Khóa an toàn Beacon, Chèn bánh & Cọc tiêu', 'Beacon Safety Check, Chocks & Cones')}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
      <button class="btn btn-sm ${ho.beaconOn ? 'btn-danger-outline' : 'btn-primary'}" id="ho-btn-beacon">${ho.beaconOn ? '🔴 Beacon ON → OFF' : '⚪ Beacon OFF (SAFE)'}</button>
      <button class="btn btn-sm ${ho.chocksOn ? 'btn-primary' : ''}" id="ho-btn-chocks">${ho.chocksOn ? '✓ Chocks ON' : t('輪止め (Chocks)', 'Chèn bánh (Chocks)', 'Wheel Chocks')}</button>
      <button class="btn btn-sm ${ho.conesOn ? 'btn-primary' : ''}" id="ho-btn-cones">${ho.conesOn ? '✓ Cones ON' : t('コーン (Cones)', 'Cọc tiêu (Cones)', 'Safety Cones')}</button>
    </div>
    <div class="section-label">2. ${t('ウォークアラウンド FOD回収（3D上を直接クリックも可）', 'Nhặt 3 FOD (Click thẳng trên 3D hoặc bấm bên dưới)', 'Walkaround FOD Sweep (Click Directly in 3D or Below)')} (${fodCleared}/3)</div>
    <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:10px;">
      ${ho.fods.map(f => `<button class="btn btn-sm ${f.cleared ? '' : 'btn-danger-outline'}" data-fod="${f.id}" ${f.cleared ? 'disabled' : ''} style="justify-content:space-between;"><span>${f.cleared ? '✓' : '⚠'} [${f.id}] ${t(f.ja, f.vi, f.en)}</span><span>${f.cleared ? 'CLEARED' : t('回収', 'Nhặt', 'Pick Up')}</span></button>`).join('')}
    </div>
    <div class="section-label">3. ${t('PBB ＆ Low-Deck ハイリフト操作', 'Điều khiển PBB & High-Lift Loader', 'Port PBB & Starboard High-Lift Loader')}</div>
    <div class="field" style="margin-bottom:8px;">
      <label>${t('左舷 PBB スライド', 'Ống lồng PBB L1', 'Port L1 PBB Extension')}: <strong id="ho-pbb-pct">${Math.round(ho.pbbExt * 100)}%</strong></label>
      <input type="range" id="ho-rng-pbb" min="0" max="100" value="${Math.round(ho.pbbExt * 100)}" />
    </div>
    <div class="field" style="margin-bottom:8px;">
      <label>${t('右舷 High-Loader 昇降', 'Độ cao Low-Deck Loader', 'Starboard High-Loader Lift')}: <strong id="ho-ldr-pct">${Math.round(ho.loaderH * 100)}%</strong></label>
      <input type="range" id="ho-rng-ldr" min="0" max="100" value="${Math.round(ho.loaderH * 100)}" />
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
      <button class="btn btn-sm ${ho.uldLoaded ? 'btn-primary' : ''}" id="ho-btn-uld">${ho.uldLoaded ? '✓ AKH ULD Loaded' : t('📦 AKH ULD搭載', '📦 Nạp thùng AKH ULD', '📦 Load AKH ULD')}</button>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button class="btn btn-sm btn-primary" id="ho-btn-grade">🏆 ${t('3D実技試験 採点 (100点)', 'Chấm điểm Thi 3D (100đ)', 'Grade 3D Practical Exam (100pt)')}</button>
      <button class="btn btn-sm" id="ho-btn-reset">↺ ${t('リセット', 'Làm lại', 'Reset')}</button>
    </div>
    ${ho.examResult ? `
      <div class="alert ${ho.examResult.score >= 80 ? 'alert-ok' : 'alert-warn'}" style="margin-top:10px;margin-bottom:0;font-size:12.5px;">
        <strong>SCORE: ${ho.examResult.score} / 100 (${ho.examResult.score >= 80 ? 'PASS 合格' : 'RETRY'})</strong>
        <ul style="margin:5px 0 0 16px;padding:0;">${ho.examResult.notes.map(n => `<li>${n}</li>`).join('')}</ul>
      </div>
    ` : ''}
  `;
  document.getElementById('ho-btn-beacon').onclick = toggleHandsOnBeacon;
  document.getElementById('ho-btn-chocks').onclick = toggleHandsOnChocks;
  document.getElementById('ho-btn-cones').onclick = toggleHandsOnCones;
  document.getElementById('ho-btn-uld').onclick = toggleHandsOnUld;
  document.getElementById('ho-btn-grade').onclick = gradeHandsOn3dExam;
  document.getElementById('ho-btn-reset').onclick = resetHandsOn3d;
  document.getElementById('ho-rng-pbb').oninput = e => setHandsOnPbb(e.target.value);
  document.getElementById('ho-rng-ldr').oninput = e => setHandsOnLoader(e.target.value);
  el.querySelectorAll('[data-fod]').forEach(b => { b.onclick = () => collectHandsOnFod(b.dataset.fod); });
}

function renderFlightPhasePanel() {
  const ph = A3D_FLIGHT_PHASES[a3d.flightPhaseIdx];
  const radio = A3D_RADIO_COMMS[a3d.flightPhaseIdx];
  const radioEl = document.getElementById('a3d-radio-bar');
  if (radioEl && radio) {
    radioEl.innerHTML = `<span class="radio-dot"></span><strong style="color:#38BDF8;flex-shrink:0;">[${radio.ch}]</strong><span class="ja">${t(radio.ja, radio.vi, radio.en)}</span>`;
  }
  const strip = document.getElementById('a3d-phase-strip');
  if (strip) {
    strip.innerHTML = A3D_FLIGHT_PHASES.map((item, i) => `
      <button class="phase-chip ${i === a3d.flightPhaseIdx ? 'active' : (i < a3d.flightPhaseIdx ? 'passed' : '')}" data-phase="${i}">
        <strong>${i + 1}.</strong> ${t(item.tagJa, item.tagVi, item.tagEn)}
      </button>
    `).join('');
    strip.querySelectorAll('[data-phase]').forEach(b => {
      b.onclick = () => { a3d.flightPhaseIdx = Number(b.dataset.phase); a3d.flightProgress = 0; a3dAudio.playChirp(); renderFlightPhasePanel(); };
    });
  }
  const panel = document.getElementById('a3d-flight-roles-panel');
  if (panel) {
    panel.innerHTML = `
      <div class="alert alert-info" style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <strong>${t(ph.titleJa, ph.titleVi, ph.titleEn)}</strong>
          <span class="badge badge-accent">STEP ${a3d.flightPhaseIdx + 1} / 10</span>
        </div>
        <div class="progress-bar-wrap" style="margin:7px 0 4px;"><div class="progress-bar-fill" id="a3d-flight-prog" style="width:${Math.round(a3d.flightProgress * 100)}%"></div></div>
        <div style="font-size:12px;margin-top:4px;"><strong>${t('安全ポイント:', 'Trọng điểm an toàn:', 'Safety Key Point:')}</strong> ${t(ph.safetyJa, ph.safetyVi, ph.safetyEn)}</div>
      </div>
      ${ph.roles.map(r => {
        const tasks = appState.lang === 'ja' ? r.tasksJa : (appState.lang === 'en' ? (r.tasksEn || r.tasksVi) : r.tasksVi);
        return `
        <div class="crew-role-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:13px;">${bi(r.roleJa, r.roleVi, r.roleEn)}</strong>
            <span class="badge badge-neutral">${r.badge}</span>
          </div>
          <ul>${tasks.map(tk => `<li class="ja">${tk}</li>`).join('')}</ul>
        </div>
      `;
      }).join('')}
    `;
  }
}

export function setA3dViewpoint(vpId, fromManualOrbit = false) {
  if (vpId === 'free' && a3d.camMode !== 'free') {
    const sc = scene3d && scene3d.smoothCam;
    if (sc && sc.pos && sc.target) {
      const [px, py, pz] = sc.pos;
      const [tx, ty, tz] = sc.target;
      const dx = tx - px, dy = ty - py, dz = tz - pz;
      const len = Math.max(0.01, Math.hypot(dx, dy, dz));
      a3d.freeCam.x = px;
      a3d.freeCam.z = pz;
      a3d.freeCam.mode = py > 4.0 ? 'drone' : 'walk';
      a3d.freeCam.y = a3d.freeCam.mode === 'walk' ? 1.7 : Math.max(2.0, Math.min(300, py));
      a3d.freeCam.yaw = Math.atan2(dx, dz);
      a3d.freeCam.pitch = Math.max(-1.35, Math.min(1.35, Math.asin(Math.max(-1, Math.min(1, dy / len)))));
    }
  }
  a3d.camMode = vpId;
  if (!fromManualOrbit) a3d.prevCamMode = null;
  const fh = document.getElementById('a3d-free-hud');
  if (fh) fh.style.display = (vpId === 'free' || (a3d.subtab === 'drive' && a3d.ui.pad !== false)) ? 'flex' : 'none';
  document.querySelectorAll('[data-vp]').forEach(b => b.classList.toggle('btn-primary', b.dataset.vp === vpId));
  document.querySelectorAll('[data-ocvp]').forEach(b => b.classList.toggle('on', b.dataset.ocvp === vpId));
  const retBtn = document.getElementById('a3d-return-vp');
  if (retBtn) retBtn.style.display = (a3d.camMode === 'orbit' && a3d.prevCamMode && a3d.prevCamMode !== 'orbit') ? 'inline-flex' : 'none';
  const vp = A3D_VIEWPOINTS.find(v => v.id === vpId);
  const descEl = document.getElementById('a3d-vp-desc');
  if (descEl && vp) {
    descEl.textContent = `[${vp.key}] ${t(vp.ja, vp.vi, vp.en)} — ${t(vp.descJa, vp.descVi, vp.descEn)}`;
    descEl.classList.remove('faded');
    clearTimeout(setA3dViewpoint._fade);
    setA3dViewpoint._fade = setTimeout(() => descEl.classList.add('faded'), 5000);
  }
}

function enterOrbitFromCurrentCamera() {
  if (a3d.camMode === 'orbit') return;
  a3d.prevCamMode = a3d.camMode;
  const sc = scene3d && scene3d.smoothCam;
  if (sc && sc.pos && sc.target) {
    const [px, py, pz] = sc.pos;
    let [tx, ty, tz] = sc.target;
    let dx = px - tx, dy = py - ty, dz = pz - tz;
    let dist = Math.hypot(dx, dy, dz);
    if (dist > 60) {
      // Keep exact same view ray with a 25m orbit radius so eye-level/tower/pilot views orbit smoothly
      const inv = 1 / dist;
      tx = px - dx * inv * 25;
      ty = py - dy * inv * 25;
      tz = pz - dz * inv * 25;
      dx = px - tx; dy = py - ty; dz = pz - tz;
      dist = 25;
    }
    dist = Math.max(4, Math.min(3800, dist));
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.max(-1.2, Math.min(1.48, Math.asin(Math.max(-1, Math.min(1, dy / dist)))));
    const curFov = sc.fov || 48;
    a3d.cam = { tx, ty, tz, dist, yaw, pitch, fov: curFov, fovFrom: curFov, fovBlendT: 0 };
  }
  setA3dViewpoint('orbit', true);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function triggerYubikoshi(dir = 'fwd', reason = null) {
  const isRev = dir === 'rev';
  a3d.yubikoshi.timer = 2.2;
  a3d.yubikoshi.dir = isRev ? 'rev' : 'fwd';
  a3d.yubikoshi.labelJa = isRev ? '指差呼称「後方・左右ミラーヨシ！」' : '指差呼称「停止線・前方安全ヨシ！」';
  a3d.yubikoshi.labelVi = isRev ? 'Chỉ tay hô: "PHÍA SAU & GƯƠNG AN TOÀN — YOSHI!"' : 'Chỉ tay hô: "VẠCH DỪNG & PHÍA TRƯỚC AN TOÀN — YOSHI!"';
  a3d.yubikoshi.labelEn = isRev ? 'Point & Call: "REAR & MIRRORS CLEAR — YOSHI!"' : 'Point & Call: "STOP LINE & AHEAD CLEAR — YOSHI!"';
  a3dAudio.playChirp();
  if (reason !== 'silent') {
    logA3d('ok', `👉 ${a3d.yubikoshi.labelJa}`, `👉 ${a3d.yubikoshi.labelVi}`, `👉 ${a3d.yubikoshi.labelEn}`);
  }
}

export function getEffectiveMaxTow(dollyType, load = a3d.dollyLoad) {
  const spec = DOLLY_TYPES[dollyType] || DOLLY_TYPES.ake;
  if (spec.maxTow && typeof spec.maxTow === 'object') {
    const key = load === 'empty' ? 'empty' : 'loaded';
    return spec.maxTow[key] ?? spec.maxTow.loaded ?? 1;
  }
  return typeof spec.maxTow === 'number' ? spec.maxTow : 4;
}

export function startDollySweepMission(dollyType = 'bulk') {
  const dt = ['ake', 'akh', 'pmc', 'bulk'].includes(dollyType) ? dollyType : 'bulk';
  a3d.ngoDriveScenario = 'SC6';
  a3d.ngoVehMode = 'standard';
  a3d.dollyType = dt;
  a3d.dollyLoad = 'empty';
  a3d.coupledDolly = null;
  a3d.cartPoses = [];
  a3d.dollyChain = null;
  const b200Pt = NGO_GSE_QUICK_POINTS.find(p => p.id === 'B200') || { x: NGO_DEFAULT_POOL.x + 15, z: NGO_DEFAULT_POOL.z, yaw: -Math.PI / 2 };
  a3d.veh = { x: b200Pt.x, z: NGO_DEFAULT_POOL.z, heading: b200Pt.yaw, speed: 0, steerAngle: 0 };
  a3d.score = 100;
  a3d.dollySweep = {
    active: true, total: 8, deposited: 0, startMs: performance.now(),
    collisions: 0, overspeeds: 0, overLimit: 0, eraViol: 0,
    pool: { ...NGO_DEFAULT_POOL }, done: false, score: 100
  };
  // T12 D1: Generate sweep dollies directly from NGO_DOLLY_POOLS (no hardcoded SW_1..SW_8!)
  a3d.worldDollies = generatePoolDollies().map((d, idx) => (idx < 8 ? { ...d, type: dt } : d));
  const sweepMax = getEffectiveMaxTow(dt, 'empty');
  const bulkGrpNoteJa = dt === 'bulk' ? '（3台グループ単位で回収・最大3+3）' : '';
  const bulkGrpNoteVi = dt === 'bulk' ? ' (gom theo nhóm 3 xe, tối đa 3+3)' : '';
  const bulkGrpNoteEn = dt === 'bulk' ? ' (collect in 3-cart groups, max 3+3)' : '';
  a3d.camMode = 'chase';
  logA3d('ok',
    `🧹 ドーリー回収任務開始（全8台・空車上限 ${sweepMax}台${bulkGrpNoteJa}）！200番台ドーリー置場 (${NGO_DEFAULT_POOL.x}, ${NGO_DEFAULT_POOL.z}) へ返却してください`,
    `🧹 Bắt đầu Dọn Dolly (8 xe rỗng · giới hạn ${sweepMax} toa${bulkGrpNoteVi})! Gom và đưa về Bãi Dolly khối 200 (${NGO_DEFAULT_POOL.x}, ${NGO_DEFAULT_POOL.z})`,
    `🧹 Dolly Sweep started (8 empty units · max ${sweepMax}${bulkGrpNoteEn})! Collect & deposit at Block 200 Dolly Pool (${NGO_DEFAULT_POOL.x}, ${NGO_DEFAULT_POOL.z})`
  );
  renderAirport3dUI();
}

// T12 Q1–Q3: Quick-place player GSE (with 0.3 s fade, 10 m × 5 busy shift along road, brings entire towed train!)
export function quickPlacePlayerGse(targetX, targetZ, targetYaw, labelText = '') {
  if (a3d.subtab !== 'drive') return false;
  const fx = Math.cos(targetYaw), fz = Math.sin(targetYaw);
  const liveCols = (scene3d && typeof scene3d.getDynamicColliders === 'function') ? scene3d.getDynamicColliders() : [];
  const isBusyAt = (px, pz) => {
    if (liveCols.some(c => Math.hypot(c.x - px, c.z - pz) < 4.5)) return true;
    if ((a3d.worldDollies || []).some(wd => !wd.coupled && Math.hypot(wd.x - px, wd.z - pz) < 4.5)) return true;
    return false;
  };
  let placeX = targetX, placeZ = targetZ, placed = false;
  for (let attempt = 0; attempt <= 5; attempt++) {
    const cx = targetX + fx * attempt * 10;
    const cz = targetZ + fz * attempt * 10;
    if (!isBusyAt(cx, cz)) {
      placeX = cx;
      placeZ = cz;
      placed = true;
      break;
    }
  }
  if (!placed) {
    a3dAudio.playBeep(320, 0.25);
    logA3d('warn',
      '⚠ その場所は使用中です（最大50mずらしても空きなし）。別の地点を選んでください。',
      '⚠ Chỗ đang bận (đã thử dời tối đa 50 m dọc đường). Hãy chọn điểm khác!',
      '⚠ Spot is busy (tried shifting up to 50 m along road). Please choose another point!'
    );
    return false;
  }

  // 0.3 s fade overlay transition (Q2)
  const fadeEl = document.getElementById('a3d-fade-overlay');
  if (fadeEl) {
    fadeEl.classList.add('active');
    setTimeout(() => fadeEl.classList.remove('active'), 300);
  }

  a3d.veh.x = placeX;
  a3d.veh.z = placeZ;
  a3d.veh.heading = targetYaw;
  a3d.veh.speed = 0;
  a3d.veh.steerAngle = 0;
  // Q3: If towing a train, line all towed carts straight behind tractor along targetYaw!
  a3d.prevHitch = null;
  a3d.dollyChain = null;
  a3d.trailerHeadings = [targetYaw, targetYaw, targetYaw, targetYaw, targetYaw, targetYaw];
  a3d.quickPlaceOpen = false;
  if (a3d.camMode === 'free') a3d.camMode = 'chase';
  a3dAudio.playChirp();
  logA3d('ok',
    `📍 GSEをクイック配置しました: ${labelText || `(${placeX.toFixed(0)}, ${placeZ.toFixed(0)})`}`,
    `📍 Đã đặt nhanh GSE tới: ${labelText || `(${placeX.toFixed(0)}, ${placeZ.toFixed(0)})`}`,
    `📍 Quick-placed GSE at: ${labelText || `(${placeX.toFixed(0)}, ${placeZ.toFixed(0)})`}`
  );
  renderAirport3dUI();
  return true;
}

// T15: cinematic colour grade (CSS filter on the WebGL canvas) only on 'High' quality; switched off
// for the session if the device holds < 40 fps for 4 s after an 8 s warm-up, so weak phones never pay for it.
function gradeWatch(now) {
  const st = document.getElementById('a3d-stage-box');
  if (!st) return;
  if (!a3d._gradeStart) a3d._gradeStart = now;
  const want = a3d._gradeForce || (a3d.gfxQuality === 'high' && !a3d._gradeOff);
  if (st.classList.contains('a3d-grade') !== want) st.classList.toggle('a3d-grade', want);
  if (!want || a3d._gradeForce || now - a3d._gradeStart < 8000 || now - (a3d._gradeT || 0) < 1000) return;
  a3d._gradeT = now;
  const fps = typeof window !== 'undefined' && window.__a3dDiag ? window.__a3dDiag.fps : null;
  if (fps && fps < 40) { a3d._gradeLow = (a3d._gradeLow || 0) + 1; if (a3d._gradeLow >= 4) a3d._gradeOff = true; }
  else a3d._gradeLow = 0;
}

// T14 R1: update drive-HUD controls without rebuilding the 3D canvas (full re-render destroys WebGL).
function syncDriveHudInPlace() {
  const g = document.getElementById('a3d-drv-gear');
  if (g) {
    g.classList.toggle('a3d-drv-rev', a3d.driveGear === 'R');
    const s = g.querySelector('span'); if (s) s.textContent = a3d.driveGear === 'R' ? 'R' : 'D';
  }
  const c = document.getElementById('a3d-drv-couple');
  if (c) {
    c.classList.toggle('a3d-drv-active', !!a3d.coupledDolly);
    const s = c.querySelector('span');
    if (s) s.textContent = a3d.coupledDolly ? `${a3d.coupledDolly.count}/6` : t('連結/切離', 'Nối/Tháo', 'Couple');
  }
  const q = document.getElementById('a3d-drv-quick');
  if (q) q.classList.toggle('a3d-drv-active', !!a3d.quickPlaceOpen);
  const pop = document.getElementById('a3d-quickplace-pop');
  if (pop) pop.style.display = a3d.quickPlaceOpen ? '' : 'none';
}

export function toggleCoupleDolly(forceUncouple = false) {
  if (a3d.subtab !== 'drive') return;
  const kmh = Math.abs(a3d.veh.speed || 0) * 3.6;
  if (kmh > 3.5) {
    a3dAudio.playBeep(380, 0.18);
    logA3d('warn', '⚠ 連結・切離し前に車両を完全停止してください！', '⚠ Phải dừng hẳn xe TT trước khi nối hoặc tháo Dolly!', '⚠ Stop the tractor completely before coupling or uncoupling dollies!');
    return;
  }

  // T07 Part C3: Dolly Sweep — deposit at Dolly Pool
  const sw = a3d.dollySweep;
  if (!forceUncouple && sw && sw.active && !sw.done && a3d.coupledDolly) {
    const inPool = Math.hypot(a3d.veh.x - sw.pool.x, a3d.veh.z - sw.pool.z) <= sw.pool.r;
    if (inPool) {
      const cnt = a3d.coupledDolly.count || 1;
      sw.deposited += cnt;
      a3d.coupledDolly = null;
      a3d.cartPoses = [];
      a3d.dollyChain = null;
      a3d.ngoVehMode = 'standard';
      a3dAudio.playChirp();
      logA3d('ok',
        `🅿 ドーリープール返却完了 +${cnt}台（計 ${sw.deposited}/${sw.total}台）`,
        `🅿 Đã trả +${cnt} xe về Bãi Dolly (Tổng ${sw.deposited}/${sw.total})`,
        `🅿 Deposited +${cnt} unit(s) at Dolly Pool (${sw.deposited}/${sw.total})`
      );
      if (sw.deposited >= sw.total) {
        sw.done = true;
        const elapsedS = Math.round((performance.now() - sw.startMs) / 1000);
        sw.score = Math.max(0, 100 - sw.collisions * 15 - sw.overspeeds * 10 - sw.eraViol * 25 - sw.overLimit * 40);
        logA3d('ok',
          `🏆 ドーリー回収任務完了！スコア ${sw.score}/100（所要 ${elapsedS}秒）`,
          `🏆 Hoàn thành Dọn Dolly! Điểm ${sw.score}/100 (Thời gian ${elapsedS}s)`,
          `🏆 Dolly Sweep Complete! Score ${sw.score}/100 (${elapsedS}s)`
        );
        if (typeof window !== 'undefined' && window.__reportShiftTaskResult) {
          const sev = sw.overLimit > 0
            ? { ja: 'ドーリー牽引上限超過', vi: 'Vượt giới hạn kéo dolly', en: 'Exceeded dolly max tow limit' }
            : (sw.eraViol > 0 ? { ja: 'ERA進入違反', vi: 'Vi phạm đi vào ERA', en: 'ERA intrusion violation' } : null);
          window.__reportShiftTaskResult('airport3d', 'drive', sw.score, sw.collisions + sw.eraViol + sw.overLimit, sev);
        }
      }
      syncDriveHudInPlace();
      return;
    }
  }

  // T12 D3 & D4: When already towing, check if backing rear tail up to another uncoupled train (3+3 = 6, max NGO_TRAFFIC_RULES.maxTowedCarts!)
  if (!forceUncouple && a3d.coupledDolly) {
    const tail = (a3d.cartPoses && a3d.cartPoses.length) ? a3d.cartPoses[a3d.cartPoses.length - 1] : a3d.veh;
    const tx = tail.rx ?? tail.x, tz = tail.rz ?? tail.z;
    const nearTail = (a3d.worldDollies || []).find(wd => {
      if (wd.coupled) return false;
      const hx = wd.x + Math.cos(wd.heading) * 2.2;
      const hz = wd.z + Math.sin(wd.heading) * 2.2;
      return Math.hypot(tx - hx, tz - hz) <= 4.5 || Math.hypot(tx - wd.x, tz - wd.z) <= 6.5;
    });
    if (nearTail) {
      const hardMax = NGO_TRAFFIC_RULES.maxTowedCarts || 6;
      const addCnt = nearTail.count || 1;
      const curCnt = a3d.coupledDolly.count || 1;
      if (curCnt + addCnt > hardMax) {
        if (sw && sw.active) sw.overLimit += 1;
        a3dAudio.playBeep(260, 0.35);
        logA3d('danger',
          `🚨 最大牽引台数上限超過（現在 ${curCnt}台 + ${addCnt}台 > 上限 ${hardMax}台）！これ以上連結できません`,
          `🚨 Vượt giới hạn tối đa ${hardMax} toa (đang kéo ${curCnt} + ${addCnt} > ${hardMax})! Không thể nối thêm`,
          `🚨 Max tow limit exceeded (${curCnt} + ${addCnt} > max ${hardMax} carts)! Cannot couple more`
        );
        return;
      }
      nearTail.coupled = true;
      a3d.coupledDolly.count = curCnt + addCnt;
      a3d.coupledDolly.groups = a3d.coupledDolly.groups || [{ id: a3d.coupledDolly.id, count: curCnt, type: a3d.coupledDolly.type }];
      a3d.coupledDolly.groups.push({ id: nearTail.id, count: addCnt, type: nearTail.type });
      a3d.dollyCount = a3d.coupledDolly.count;
      a3d.dollyChain = null;
      a3dAudio.playChirp();
      logA3d('ok',
        `🔗 3+3 追加連結完了！現在 🧳 ${a3d.coupledDolly.count}/${hardMax}台 牽引中（制限15km/h）`,
        `🔗 Đã nối thêm đoàn +${addCnt} toa! Đang kéo 🧳 ${a3d.coupledDolly.count}/${hardMax} toa (Giới hạn 15 km/h)`,
        `🔗 Coupled +${addCnt} cart train! Now towing 🧳 ${a3d.coupledDolly.count}/${hardMax} (15 km/h max)`
      );
      syncDriveHudInPlace();
      return;
    }
  }

  // T12 D5: Uncouple — if towing > 3 carts (e.g. 6), detach the LAST 3 carts cleanly in place (stationary, zero drift!); else detach all!
  if (a3d.coupledDolly) {
    const curCnt = a3d.coupledDolly.count || 1;
    const groups = a3d.coupledDolly.groups || [{ id: a3d.coupledDolly.id, count: curCnt, type: a3d.coupledDolly.type }];
    const dropGroup = groups.pop();
    const dropCnt = (curCnt > 3 && dropGroup) ? dropGroup.count : curCnt;
    const remainCnt = Math.max(0, curCnt - dropCnt);
    const dropIdx = remainCnt;
    const dropPose = (a3d.cartPoses && a3d.cartPoses[dropIdx]) ? a3d.cartPoses[dropIdx] : {
      x: a3d.veh.x - Math.cos(a3d.veh.heading) * (4.0 + dropIdx * 3.5),
      z: a3d.veh.z - Math.sin(a3d.veh.heading) * (4.0 + dropIdx * 3.5),
      heading: a3d.veh.heading
    };
    const wdId = dropGroup ? dropGroup.id : a3d.coupledDolly.id;
    const wd = a3d.worldDollies.find(d => d.id === wdId);
    if (wd) {
      wd.coupled = false;
      wd.count = dropCnt;
      wd.x = dropPose.x;
      wd.z = dropPose.z;
      wd.heading = dropPose.heading;
    }
    const info = DOLLY_TYPES[a3d.coupledDolly.type] || DOLLY_TYPES.ake;
    if (remainCnt > 0) {
      a3d.coupledDolly.count = remainCnt;
      a3d.coupledDolly.groups = groups;
      a3d.dollyCount = remainCnt;
      a3d.dollyChain = null;
      a3dAudio.playChirp();
      logA3d('ok',
        `⛓‍💥 後方 ${dropCnt}台を切離し完了（残り 🧳 ${remainCnt}/6台 牽引中）・輪止め確認！`,
        `⛓‍💥 Đã tháo ${dropCnt} toa cuối đứng yên tại chỗ (còn 🧳 ${remainCnt}/6 toa đang kéo) — kiểm tra chèn bánh!`,
        `⛓‍💥 Detached rear ${dropCnt} carts cleanly (${remainCnt}/6 still coupled) — verify chocks!`
      );
    } else {
      a3d.coupledDolly = null;
      a3d.cartPoses = [];
      a3d.dollyChain = null;
      if (a3d.ngoVehMode === 'towing') a3d.ngoVehMode = 'standard';
      a3dAudio.playChirp();
      logA3d('ok',
        `⛓‍💥 ドーリー切離し完了 (${info.nameJa} ×${dropCnt})・輪止め確認！`,
        `⛓‍💥 Đã tháo đoàn Dolly (${info.nameVi} ×${dropCnt}) — nhớ kiểm tra chèn bánh!`,
        `⛓‍💥 Uncoupled Dolly train (${info.nameEn} ×${dropCnt}) — verify wheel chocks!`
      );
    }
    syncDriveHudInPlace();
    return;
  }

  // T12 D2: Couple whole train of 3 when tug rear hitch is near front drawbar
  const near = a3d.nearbyDolly;
  if (!near) {
    a3dAudio.playBeep(420, 0.16);
    logA3d(
      'info',
      '🔗 青/緑のリングがあるドーリー付近へ後退して [C] または「連結/切離」を押してください。',
      '🔗 Hãy lùi đuôi xe TT sát móc đầu đoàn Dolly có vòng xanh rồi bấm [C] hoặc "Nối/Tháo"!',
      '🔗 Back your tug hitch close to a highlighted Dolly train drawbar and press [C] or Couple!'
    );
    return;
  }
  near.coupled = true;
  const cnt = Math.min(NGO_TRAFFIC_RULES.maxTowedCarts || 6, near.count || 3);
  a3d.coupledDolly = {
    id: near.id,
    type: near.type,
    count: cnt,
    groups: [{ id: near.id, count: cnt, type: near.type }]
  };
  a3d.dollyType = near.type;
  a3d.dollyCount = cnt;
  a3d.ngoVehMode = near.type === 'semi' ? 'backing' : 'towing';
  a3d.prevHitch = null;
  a3d.dollyChain = null;
  a3d.trailerHeadings = [near.heading, near.heading, near.heading, near.heading, near.heading, near.heading];
  triggerYubikoshi('rev', 'silent');
  const info = DOLLY_TYPES[near.type] || DOLLY_TYPES.ake;
  logA3d(
    'ok',
    `🔗 連結完了: ${info.nameJa} 🧳 ${cnt}/6台（牽引時 制限15km/h・指差呼称ヨシ！）`,
    `🔗 Đã nối cả đoàn: ${info.nameVi} 🧳 ${cnt}/6 toa (Giới hạn 15 km/h · Đã 指差呼称!)`,
    `🔗 Coupled train: ${info.nameEn} 🧳 ${cnt}/6 carts (15 km/h towing limit · Point & Call OK!)`
  );
  syncDriveHudInPlace();
}

function resetBackingScenario() {
  // Wide-open Cargo Apron Practice Yard: TT faces West (-X), trailer tail points East (+X) toward BAY 01 (218, 26) — synced with AirportScene3D.js!
  a3d.ngoDriveScenario = 'SC5';
  a3d.ngoVehMode = 'backing';
  a3d.ngoScenarioTime = 0;
  a3d.veh.x = 197.0;
  a3d.veh.z = 22.2;
  a3d.veh.heading = Math.PI - 0.08;
  a3d.veh.speed = 0;
  a3d.veh.steerAngle = 0;
  a3d.prevHitch = null;
  a3d.trailerHeadings = [Math.PI - 0.08, Math.PI, Math.PI, Math.PI, Math.PI, Math.PI];
  a3d.backingStatus = { hitchDeg: 0, latErr: -3.8, angErr: 5, depthPct: 0, jackknife: false, parked: false, hintJa: '', hintVi: '', hintEn: '' };
  a3d.camMode = 'backing';
  const hx = a3d.veh.x - Math.cos(a3d.veh.heading) * 1.95;
  const hz = a3d.veh.z - Math.sin(a3d.veh.heading) * 1.95;
  const th = a3d.trailerHeadings[0];
  a3d.cartPoses = [{ x: hx - Math.cos(th) * 3.2, z: hz - Math.sin(th) * 3.2, heading: th }];
}

function stepPhysics(dt, now) {
  a3d.aiTime += dt;
  const hudZone = document.getElementById('a3d-hud-zone');
  const hudSpd = document.getElementById('a3d-hud-spd');
  const hudScr = document.getElementById('a3d-hud-score');

  if (a3d.subtab === 'ops3d') {
    const ho = a3d.handsOn;
    const fCnt = ho.fods.filter(f => f.cleared).length;
    if (hudZone) { hudZone.textContent = ho.beaconOn ? '🔴 BEACON ON — WAIT' : '🟢 CLICK 3D FOD / PBB / LOADER'; hudZone.className = `hud-pill ${ho.beaconOn ? 'danger' : 'ok'}`; }
    if (hudSpd) hudSpd.textContent = `FOD ${fCnt}/3 | PBB ${Math.round(ho.pbbExt * 100)}%`;
    if (hudScr) hudScr.textContent = `VIOL ${ho.violations}`;
    return;
  }

  if (a3d.subtab === 'flight' && a3d.marshalDrill.active) {
    updateMarshalDrill(dt);
    const md = a3d.marshalDrill;
    const toStop = STOP_Z - md.z;
    if (hudZone) { hudZone.textContent = `🚧 ${t('誘導実習', 'Tập dẫn tàu', 'Lead-in drill')}`; hudZone.className = 'hud-pill ok'; }
    if (hudSpd) hudSpd.textContent = `${(md.v * 3.6).toFixed(1)} km/h`;
    if (hudScr) hudScr.textContent = `${toStop >= 0 ? '▲' : '▼'} ${Math.abs(toStop).toFixed(1)} m`;
    const live = document.getElementById('a3d-drill-live');
    if (live) {
      const r = md.result;
      live.innerHTML = r
        ? `<div class="alert ${r.ok ? 'alert-ok' : 'alert-danger'}" style="margin:0;">${t(r.ja, r.vi, r.en)}<br><span class="mono">${t('停止誤差', 'Sai lệch dừng', 'Stop error')}: ${r.stopErr >= 0 ? '+' : ''}${r.stopErr.toFixed(2)} m · ${t('横ずれ', 'Lệch ngang', 'Lateral')}: ${r.lat.toFixed(2)} m · ${t('機首角', 'Lệch hướng', 'Heading')}: ${r.hdg.toFixed(1)}°</span></div>`
        : `<div class="drill-gauges"><span>${t('速度', 'Tốc độ', 'Speed')} <b>${(md.v * 3.6).toFixed(1)}</b> km/h</span><span>${t('停止線まで', 'Còn tới vạch', 'To stop bar')} <b>${toStop.toFixed(1)}</b> m</span><span>${t('横ずれ', 'Lệch ngang', 'Lateral')} <b>${md.x >= 0 ? t('左', 'trái', 'L') : t('右', 'phải', 'R')} ${Math.abs(md.x).toFixed(1)}</b> m</span></div>`;
    }
    return;
  }

  // T07 Part B: Free-Move Camera kinematics (Walk 1.7m / Drone 2..300m) + AABB collision + ERA reminder
  if (a3d.camMode === 'free') {
    const fc = a3d.freeCam;
    const fk = fc.keys;
    const baseSpd = fc.mode === 'walk' ? (fk.shift ? 4.0 : 1.4) : (fk.shift ? 30.0 : 8.0);
    const spd = baseSpd * (fc.speedMul || 1.0);
    const fwdIn = (fk.fwd ? 1 : 0) - (fk.back ? 1 : 0) - (fc.joyY || 0);
    const strIn = (fk.right ? 1 : 0) - (fk.left ? 1 : 0) + (fc.joyX || 0);
    const upIn = fc.mode === 'drone' ? ((fk.up ? 1 : 0) - (fk.down ? 1 : 0)) : 0;

    const fx = Math.sin(fc.yaw), fz = Math.cos(fc.yaw);
    const rx = -fz, rz = fx; // right horizontal vector
    const mag = Math.hypot(fwdIn, strIn);
    const nf = mag > 1 ? fwdIn / mag : fwdIn;
    const ns = mag > 1 ? strIn / mag : strIn;
    const candX = Math.max(NGO_WORLD_BOUNDS.minX, Math.min(NGO_WORLD_BOUNDS.maxX, fc.x + (fx * nf + rx * ns) * spd * dt));
    const candZ = Math.max(NGO_WORLD_BOUNDS.minZ, Math.min(NGO_WORLD_BOUNDS.maxZ, fc.z + (fz * nf + rz * ns) * spd * dt));
    const candY = fc.mode === 'walk' ? 1.7 : Math.max(2.0, Math.min(300.0, fc.y + upIn * spd * 0.7 * dt));

    const blocked = (px, pz, py) => {
      if (py > 24) return false; // flying above buildings & tails
      const obs = [
        ...A3D_OBSTACLES,
        ...NGO_STATIC_AC_COLLIDERS,
        { x1: NGO_STAND7_X - 5.5, x2: NGO_STAND7_X + 5.5, z1: -28, z2: 17 }
      ];
      return obs.some(o => px >= o.x1 - 0.8 && px <= o.x2 + 0.8 && pz >= o.z1 - 0.8 && pz <= o.z2 + 0.8);
    };
    if (!blocked(candX, fc.z, candY)) fc.x = candX;
    if (!blocked(fc.x, candZ, candY)) fc.z = candZ;
    fc.y = candY;

    // Gentle HUD reminder if walking inside Spot 7 ERA while red anti-collision beacon is ON
    const hudZone = document.getElementById('a3d-hud-zone');
    if (hudZone) {
      const beaconLit = a3d.subtab === 'flight' ? (a3d.flightPhaseIdx <= 1 || a3d.flightPhaseIdx >= 7) : a3d.spot101BeaconOn;
      const inEra = fc.mode === 'walk' && beaconLit && Math.abs(fc.x - NGO_STAND7_X) < 34 && fc.z > -45 && fc.z < 38;
      if (inEra) {
        hudZone.textContent = t('⚠ 徒歩でERA内（赤ビーコン点灯中）— 安全注意', '⚠ Đang đi bộ trong ERA khi đèn beacon sáng!', '⚠ Walking inside ERA while red beacon is ON!');
        hudZone.className = 'hud-pill warn';
      } else {
        hudZone.textContent = fc.mode === 'walk'
          ? t('🚶 自由移動（徒歩 1.7m）', '🚶 Đi bộ tự do (1.7m)', '🚶 Free Walk (1.7m)')
          : t(`🚁 ドローン (高度 ${Math.round(fc.y)}m)`, `🚁 Drone (Cao ${Math.round(fc.y)}m)`, `🚁 Drone (Alt ${Math.round(fc.y)}m)`);
        hudZone.className = 'hud-pill ok';
      }
    }
  }

  if (a3d.subtab === 'flight') {
    const ph = A3D_FLIGHT_PHASES[a3d.flightPhaseIdx];
    if (a3d.flightPlaying) {
      a3d.flightProgress += (dt * a3d.flightSpeed) / ph.duration;
      if (a3d.flightProgress >= 1) {
        a3d.flightProgress = 0;
        a3d.flightPhaseIdx = (a3d.flightPhaseIdx + 1) % A3D_FLIGHT_PHASES.length;
        a3dAudio.playChirp();
        renderFlightPhasePanel();
      }
    }
    const pose = computeFlightCyclePose(a3d.flightPhaseIdx, a3d.flightProgress);
    const gsKt = Math.round((pose.ac.gs || 0) * 1.944);
    const compactHud = window.innerWidth <= 900;
    if (hudZone) { hudZone.textContent = `${a3d.flightPhaseIdx + 1}/10 · ${t(ph.tagJa, ph.tagVi, ph.tagEn)}`; hudZone.className = `hud-pill ${pose.ac.beaconOn ? 'danger' : 'ok'}`; }
    if (hudSpd) hudSpd.textContent = compactHud
      ? `${gsKt} kt${pose.ac.y > 1 ? ` · ${Math.round(pose.ac.y)}m` : ''}`
      : `GS ${gsKt} kt${pose.ac.y > 1 ? ` · ALT ${Math.round(pose.ac.y)} m` : ''} · ${pose.ac.beaconOn ? 'BEACON ON' : 'BEACON OFF'}`;
    if (hudScr) hudScr.textContent = compactHud
      ? `${Math.round(a3d.flightProgress * 100)}% · ${pose.ac.beaconOn ? 'BEACON ON' : 'BEACON OFF'}`
      : `${Math.round(a3d.flightProgress * 100)}%`;
    const bar = document.getElementById('a3d-flight-prog');
    if (bar) bar.style.width = `${Math.round(a3d.flightProgress * 100)}%`;
    return;
  }

  // Decay impact flash, camera shake, Yubisasikoshou & collision knockback timers smoothly
  a3d.impactFlash = Math.max(0, (a3d.impactFlash || 0) - dt * 2.2);
  a3d.camShake = Math.max(0, (a3d.camShake || 0) - dt * 2.6);
  if (a3d.yubikoshi && a3d.yubikoshi.timer > 0) {
    a3d.yubikoshi.timer = Math.max(0, a3d.yubikoshi.timer - dt);
  }
  if (a3d.hitEffects) {
    Object.keys(a3d.hitEffects).forEach(k => {
      const e = a3d.hitEffects[k];
      e.t = (e.t || 0) + dt;
      if (!a3d.incidentLock && e.t > 1.2 && e.release == null) e.release = e.t; // incident closed → start recovery
      if (e.release != null && e.t - e.release > 1.6) delete a3d.hitEffects[k];
    });
  }
  // Show the mandatory-procedure popup only after the crash has visibly played out
  if (a3d.incidentLock && a3d.incidentLock.revealAt && !a3d.incidentLock.revealed && performance.now() >= a3d.incidentLock.revealAt) {
    a3d.incidentLock.revealed = true;
    renderIncidentOverlay();
  }

  // Live Chubu Centrair (NGO) Driving Scenarios (Moving Departing / Taxiing Aircraft + Active Spotters!)
  a3d.ngoScenarioTime = (a3d.ngoScenarioTime || 0) + dt;
  const st = a3d.ngoScenarioTime;
  let liveAc = { x: NGO_STAND7_X, z: 10, heading: Math.PI / 2, beaconOn: false, chocksOn: true, blastOn: false, mode: 'parked' };
  const sAlert = { pushback: false, service: false, blast: false, blastDist: 999 };

  if (a3d.ngoDriveScenario === 'SC1') {
    // SC1: Aircraft at Spot 7 activates 6 Pushback/Self-Taxi-Out signs & pushes across Behind-Stand Road (-38)!
    const cyc = st % 28;
    if (cyc < 5) {
      liveAc = { x: NGO_STAND7_X, z: 10, heading: Math.PI / 2, beaconOn: true, chocksOn: false, blastOn: false, mode: 'pushback' };
      sAlert.pushback = true;
    } else if (cyc < 16) {
      const p = (cyc - 5) / 11;
      liveAc = { x: NGO_STAND7_X, z: 10 - p * 54, heading: Math.PI / 2, beaconOn: true, chocksOn: false, blastOn: true, mode: 'pushback' };
      sAlert.pushback = true;
    } else if (cyc < 22) {
      const p = (cyc - 16) / 6;
      // keeps pushing straight back down the lead-in corridor (no tail swing into the Centre Pier)
      liveAc = { x: NGO_STAND7_X, z: -44 - p * 110, heading: Math.PI / 2, beaconOn: true, chocksOn: false, blastOn: true, mode: 'pushback' };
      sAlert.pushback = p < 0.7;
    } else {
      // Safe window — Spotter waves CLEAR! Aircraft moved onto D-TAXILANE (z = -111)
      liveAc = { x: NGO_STAND7_X + 30, z: -111, heading: Math.PI, beaconOn: true, chocksOn: false, blastOn: false, mode: 'clear' };
      sAlert.pushback = false;
    }
  } else if (a3d.ngoDriveScenario === 'SC2') {
    // SC2: Taxiing aircraft on D-TAXILANE (z = -111) crosses Block-200 Service Lane (x = 191.2) — wait for >=100m clearance!
    const cyc = st % 26;
    const tx = 40 + (cyc / 26) * 320;
    liveAc = { x: tx, z: -111, heading: 0, beaconOn: true, chocksOn: false, blastOn: true, mode: 'taxi_cross' };
    const tailDist = tx >= 191.2 ? Math.max(0, Math.round((tx - 19) - 191.2)) : 0;
    sAlert.blastDist = tailDist;
    sAlert.service = (tx > 110 && tailDist < 100); // True 1:1 100m jet-blast clearance behind aircraft tail!
  } else if (a3d.ngoDriveScenario === 'SC3') {
    // SC3: 24h Engine Run-Up at Spot 7 (Anti-collision ON + Chocks STILL IN!) + #71 Blast Active
    liveAc = { x: NGO_STAND7_X, z: 10, heading: Math.PI / 2, beaconOn: true, chocksOn: true, blastOn: true, mode: 'runup' };
    sAlert.pushback = true;
    sAlert.blast = true;
  } else {
    // SC4: High Vehicle >3.8m + ILS Red Lamp + Fire Station Check
    liveAc = { x: NGO_STAND7_X, z: 10, heading: Math.PI / 2, beaconOn: false, chocksOn: true, blastOn: false, mode: 'parked' };
  }
  a3d.ngoLiveAc = liveAc;
  a3d.spotterAlert = sAlert;

  // Open-Cab TT Driving + Mass-Dependent Acceleration/Braking & Articulated Dolly Sway Physics
  const v = a3d.veh;
  const isBackMode = a3d.ngoDriveScenario === 'SC5' || a3d.ngoVehMode === 'backing' || (a3d.coupledDolly && a3d.coupledDolly.type === 'semi');
  const isTowingActive = isBackMode || a3d.ngoVehMode === 'towing' || Boolean(a3d.coupledDolly);
  const activeDollyId = isBackMode ? 'semi' : ((a3d.coupledDolly && a3d.coupledDolly.type) || a3d.dollyType || 'ake');
  const numUnits = isBackMode ? 1 : (a3d.coupledDolly ? a3d.coupledDolly.count : (a3d.ngoVehMode === 'towing' ? (a3d.dollyCount || 3) : 0));
  const dSpec = DOLLY_TYPES[activeDollyId] || DOLLY_TYPES.ake;
  const unitMass = isTowingActive ? ((a3d.dollyLoad === 'empty' ? dSpec.emptyMassKg : dSpec.loadedMassKg) || 1200) : 0;
  const totalMassKg = 3400 + (isTowingActive ? unitMass * numUnits : 0);
  a3d.totalMassKg = totalMassKg;
  const massRatio = 3400 / Math.max(3400, totalMassKg); // 1.0 unloaded → ~0.11 heavy 6x PMC
  const accelScale = Math.pow(massRatio, 0.52);
  const brakeScale = Math.pow(massRatio, 0.42);

  // T12 J1/J3/J4: Proportional touch joystick + keyboard steering & throttle + NGO_TRAFFIC_RULES speed cap (30 / 15 / 10 km/h)
  // T17: direction-button mode ramps steering/throttle in smoothly (fine control on phones); stick mode is proportional as before
  const useDpad = a3d.ui.ctl === 'dpad' && a3d.camMode !== 'free';
  if (useDpad) {
    const dp = a3d.dpad;
    const tx = (dp.right ? 1 : 0) - (dp.left ? 1 : 0);
    const ty = (dp.down ? 1 : 0) - (dp.up ? 1 : 0);
    const stepTo = (cur, tgt, inRate, outRate) => {
      const rate = (tgt === 0 || Math.sign(tgt) !== Math.sign(cur)) && cur !== 0 ? outRate : inRate;
      const d = tgt - cur, mx = rate * dt;
      return Math.abs(d) <= mx ? tgt : cur + Math.sign(d) * mx;
    };
    a3d.dpadX = stepTo(a3d.dpadX || 0, tx, 2.6, 5.5);
    a3d.dpadY = stepTo(a3d.dpadY || 0, ty, 3.2, 9.0);
  } else { a3d.dpadX = 0; a3d.dpadY = 0; }
  const rawJX = useDpad ? a3d.dpadX : (a3d.driveJoyX || 0);
  const rawJY = useDpad ? a3d.dpadY : (a3d.driveJoyY || 0);
  const joyX = Math.abs(rawJX) > 0.06 ? rawJX : 0;
  const joyY = Math.abs(rawJY) > 0.06 ? rawJY : 0;
  const keySteer = (a3d.keys.left ? -0.52 : 0) + (a3d.keys.right ? 0.52 : 0);
  const targetSteer = Math.max(-0.52, Math.min(0.52, keySteer + joyX * 0.52));
  v.steerAngle = (v.steerAngle || 0) + (targetSteer - (v.steerAngle || 0)) * Math.min(1, dt * 11);

  // J4: Speed cap by distance to nearest aircraft (10 km/h <15 m, 15 km/h <35 m or towing, 30 km/h on GSE lanes)
  let nearestAcDist = Math.hypot(v.x - liveAc.x, v.z - liveAc.z);
  for (let i = 0; i < NGO_STATIC_AC_COLLIDERS.length; i++) {
    const c = NGO_STATIC_AC_COLLIDERS[i];
    const d = Math.hypot(v.x - (c.x1 + c.x2) * 0.5, v.z - (c.z1 + c.z2) * 0.5);
    if (d < nearestAcDist) nearestAcDist = d;
  }
  const rulesKmh = NGO_TRAFFIC_RULES.speedKmh || { gseLanes: 30, towingCarts: 15 };
  const capKmh = nearestAcDist < 15 ? 10 : ((isTowingActive || nearestAcDist < 35) ? (rulesKmh.towingCarts || 15) : (rulesKmh.gseLanes || 30));
  const maxFwdMs = isBackMode ? Math.min(7.5, capKmh / 3.6) : (capKmh / 3.6);
  const maxRevMs = isBackMode ? -3.4 : -4.5;

  // Throttle input: keyboard OR joystick (gear 'R' flips upward push into reverse!)
  const joyThrottle = joyY !== 0 ? (a3d.driveGear === 'R' ? -Math.abs(joyY) : -joyY) : 0;
  const prevSpeed = v.speed;
  if (a3d.incidentLock) {
    // Mandatory Ramp Incident Lock: tractor must remain completely stationary until 4-step procedure completes!
    v.speed = 0;
  } else if (a3d.keys.brake) {
    v.speed = Math.abs(v.speed) < 0.35 ? 0 : v.speed - Math.sign(v.speed) * (20 * brakeScale) * dt;
  } else if (a3d.keys.up || joyThrottle > 0.05) {
    const mag = a3d.keys.up ? 1.0 : joyThrottle;
    v.speed = Math.min(maxFwdMs, v.speed + (8.8 * accelScale * mag) * dt);
  } else if (a3d.keys.down || joyThrottle < -0.05) {
    const mag = a3d.keys.down ? 1.0 : -joyThrottle;
    v.speed = Math.max(maxRevMs, v.speed - (7.6 * accelScale * mag) * dt);
  } else {
    v.speed = Math.abs(v.speed) < 0.15 ? 0 : v.speed - Math.sign(v.speed) * (5.2 * brakeScale) * dt;
  }
  if (v.speed > maxFwdMs) v.speed = Math.max(maxFwdMs, v.speed - 8.0 * dt);

  // Auto-trigger 指差呼称 (Yubisasikoshou) when initiating Reverse from stop, OR stopping cleanly at a Stop Line!
  if (a3d.keys.down && prevSpeed >= -0.05 && Math.abs(prevSpeed) < 0.5 && now - (a3d.yubikoshi.lastRevAt || 0) > 4500) {
    a3d.yubikoshi.lastRevAt = now;
    triggerYubikoshi('rev');
  }
  const nearStopZone =
    NGO_TRAFFIC_RULES.aircraftAheadPrioritySigns.some(s => Math.hypot(v.x - s.at[0], v.z - s.at[1]) < 12) ||
    (Math.abs(v.z - NGO_RWY_EXTENTS.z) < 24 && (Math.abs(v.x - NGO_RWY_EXTENTS.x1) < 40 || Math.abs(v.x - NGO_RWY_EXTENTS.x2) < 40)) ||
    (Math.abs(v.z - 50) < 6 && Math.abs(v.x + 225) < 35);
  if (nearStopZone && Math.abs(v.speed) < 0.25) {
    const sk = `${Math.round(v.x / 10)}_${Math.round(v.z / 10)}`;
    if (a3d.yubikoshi.lastStopKey !== sk) {
      a3d.yubikoshi.lastStopKey = sk;
      triggerYubikoshi('fwd');
    }
  } else if (!nearStopZone) {
    a3d.yubikoshi.lastStopKey = '';
  }

  const tractorYawRate = Math.abs(v.speed) > 0.10
    ? v.steerAngle * ((isBackMode && v.speed < 0) ? 0.92 : (isBackMode ? 2.2 : 3.4)) * (v.speed >= 0 ? 1 : -1) * Math.min(1, Math.abs(v.speed) / 3.0)
    : 0;
  if (Math.abs(v.speed) > 0.10) {
    v.heading += tractorYawRate * dt;
  }
  const nx = Math.max(NGO_WORLD_BOUNDS.minX, Math.min(NGO_WORLD_BOUNDS.maxX, v.x + Math.cos(v.heading) * v.speed * dt));
  const nz = Math.max(NGO_WORLD_BOUNDS.minZ, Math.min(NGO_WORLD_BOUNDS.maxZ, v.z + Math.sin(v.heading) * v.speed * dt));

  // Full 1:1 NGO Island Collision Detection (Buildings, Parked Aircraft, Live Aircraft, Ground Crew & AI Traffic — T10 B1)
  const liveAcBox = _makeAcBox(liveAc.x, liveAc.z, liveAc.heading === 0 ? '+x' : (Math.abs(liveAc.heading - Math.PI) < 0.1 ? '-x' : '+z'), 38, 'Active Aircraft');
  const dynamicObs = [
    ...A3D_OBSTACLES,
    ...NGO_STATIC_AC_COLLIDERS,
    liveAcBox
  ];
  const pad = 1.65;
  const hitObj = dynamicObs.find(o => nx >= o.x1 - pad && nx <= o.x2 + pad && nz >= o.z1 - pad && nz <= o.z2 + pad);

  // Check collisions against live Ground Crew & Airside Traffic Vehicles (both TT cab and swinging Dolly tail!)
  const liveCols = (scene3d && typeof scene3d.getDynamicColliders === 'function') ? scene3d.getDynamicColliders() : [];
  let hitCol = null;
  let hitSource = { x: nx, z: nz };
  for (const c of liveCols) {
    if (a3d.hitEffects && a3d.hitEffects[c.id]) continue; // already knocked back
    const dCab = Math.hypot(nx - c.x, nz - c.z);
    if (dCab < c.r + 1.35) {
      hitCol = c;
      hitSource = { x: nx, z: nz };
      break;
    }
    if (a3d.cartPoses && a3d.cartPoses.length) {
      const hitCart = a3d.cartPoses.find(cp => Math.hypot(cp.x - c.x, cp.z - c.z) < c.r + 1.15);
      if (hitCart) {
        hitCol = c;
        hitSource = { x: hitCart.x, z: hitCart.z };
        break;
      }
    }
  }

  if (hitCol) {
    const impactKmh = Math.max(4, Math.abs(v.speed) * 3.6);
    const dx = hitCol.x - hitSource.x;
    const dz = hitCol.z - hitSource.z;
    const dist = Math.max(0.1, Math.hypot(dx, dz));
    const ux = dx / dist, uz = dz / dist;

    // Realistic momentum transfer & knockback on collided person or vehicle
    if (hitCol.kind === 'person') {
      v.speed = 0; // Automatic emergency brake on personnel strike
      v.x -= ux * 0.65;
      v.z -= uz * 0.65;
      const throwM = Math.min(4.5, 1.6 + impactKmh * 0.22); // thrown further the faster the impact
      a3d.hitEffects[hitCol.id] = { kind: 'person', dx: ux * throwM, dz: uz * throwM, spin: (Math.random() - 0.5) * 1.2, t: 0 };
    } else {
      v.x -= ux * 0.85;
      v.z -= uz * 0.85;
      v.speed = -v.speed * 0.48;
      v.heading += (Math.random() - 0.5) * Math.min(0.32, impactKmh * 0.015);
      a3d.hitEffects[hitCol.id] = {
        kind: 'vehicle',
        dx: ux * Math.min(3.5, 0.9 + impactKmh * 0.08),
        dz: uz * Math.min(3.5, 0.9 + impactKmh * 0.08),
        spin: (Math.random() > 0.5 ? 1 : -1) * Math.min(0.45, 0.12 + impactKmh * 0.014),
        t: 0
      };
    }

    a3d.impactFlash = 1.0;
    a3d.impactPos = { x: hitCol.x, z: hitCol.z };
    a3d.camShake = Math.min(1.0, 0.45 + impactKmh / 20);
    const pen = hitCol.kind === 'person' ? 40 : 25;
    a3d.score = Math.max(0, a3d.score - pen);
    a3dAudio.playCrash(hitCol.kind === 'person' ? 1.3 : Math.min(1.4, impactKmh / 12));
    logA3d(
      'danger',
      `🚨 [${hitCol.kind === 'person' ? '人身接触事故' : '車両接触事故'} -${pen}pt] ${hitCol.nameJa}に衝突 (${impactKmh.toFixed(0)}km/h)！必須事故処理手順を実施せよ！`,
      `🚨 [${hitCol.kind === 'person' ? 'VA CHẠM NGƯỜI' : 'VA CHẠM PHƯƠNG TIỆN'} -${pen}đ] Đụng ${hitCol.nameVi} (${impactKmh.toFixed(0)} km/h)! Bắt buộc thực hiện 4 bước xử lý sự cố!`,
      `🚨 [${hitCol.kind === 'person' ? 'PERSONNEL STRIKE' : 'VEHICLE COLLISION'} -${pen}pt] Hit ${hitCol.nameEn} (${impactKmh.toFixed(0)} km/h)! Complete mandatory 4-step procedure!`
    );
    if (!a3d.incidentLock) {
      a3d.incidentLock = {
        kind: hitCol.kind,
        nameJa: hitCol.nameJa,
        nameVi: hitCol.nameVi,
        nameEn: hitCol.nameEn,
        speedKmh: Math.round(impactKmh),
        step: 0,
        revealAt: performance.now() + 2200, // vehicle is locked at once; the procedure appears after the crash plays out
        prevCam: { mode: a3d.camMode, cam: { ...a3d.cam } }
      };
      // Show the consequence: orbit camera on the person / vehicle that was hit
      a3d.camMode = 'orbit';
      // camera beyond the victim looking back at the vehicle (3/4 view), centred where the victim lands
      const land = hitCol.kind === 'person' ? Math.min(4.5, 1.6 + impactKmh * 0.22) * 0.8 : 1.5;
      a3d.cam = { tx: hitCol.x + ux * land, ty: 0.7, tz: hitCol.z + uz * land, dist: 11, yaw: Math.atan2(ux, uz) + 0.75, pitch: 0.42 };
    }
  } else if (hitObj) {
    const impactKmh = Math.abs(v.speed) * 3.6;
    // Realistic physical bounce & push-out along shortest penetration axis!
    const dL = Math.abs(nx - (hitObj.x1 - pad));
    const dR = Math.abs((hitObj.x2 + pad) - nx);
    const dT = Math.abs(nz - (hitObj.z1 - pad));
    const dB = Math.abs((hitObj.z2 + pad) - nz);
    const mMin = Math.min(dL, dR, dT, dB);
    if (mMin === dL) v.x = hitObj.x1 - pad - 0.35;
    else if (mMin === dR) v.x = hitObj.x2 + pad + 0.35;
    else if (mMin === dT) v.z = hitObj.z1 - pad - 0.35;
    else v.z = hitObj.z2 + pad + 0.35;

    v.speed = -v.speed * 0.42;
    v.heading += (Math.random() - 0.5) * Math.min(0.24, impactKmh * 0.012);
    if (impactKmh > 3.0 && now - a3d.lastViolTime > 1200) {
      a3d.lastViolTime = now;
      a3d.impactFlash = Math.min(1.0, 0.45 + impactKmh / 28);
      a3d.impactPos = { x: nx, z: nz };
      a3d.camShake = Math.min(1.0, 0.35 + impactKmh / 25);
      const pen = impactKmh > 15 ? 25 : 15;
      a3d.score = Math.max(0, a3d.score - pen);
      a3dAudio.playCrash(Math.min(1.4, impactKmh / 14));
      logA3d(
        'danger',
        `💥 衝突事故発生 (${impactKmh.toFixed(0)}km/h · -${pen}pt): 現場保存し直ちにCOC (0569-38-1500 / 内線3000) へ通報せよ！`,
        `💥 VA CHẠM CHƯỚNG NGẠI (${impactKmh.toFixed(0)} km/h · -${pen}đ): Giữ nguyên hiện trường và báo ngay COC (0569-38-1500 / nội bộ 3000)!`,
        `💥 COLLISION (${impactKmh.toFixed(0)} km/h · -${pen}pt): Preserve the scene and report immediately to COC (0569-38-1500 / Ext. 3000)!`
      );
      if (impactKmh > 10 && !a3d.incidentLock) {
        a3d.incidentLock = { kind: 'obstacle', nameJa: hitObj.name, nameVi: hitObj.name, nameEn: hitObj.name, speedKmh: Math.round(impactKmh), step: 0, revealAt: performance.now() + 1600 };
      }
    }
  } else {
    v.x = nx;
    v.z = nz;
    // TRUE Articulated Tractor-Trailer Dynamics: Mass Inertia + Rearward Amplification (Trailer Whip/Sway) + Reverse Counter-Steer!
    const isBacking = isBackMode;
    const wheelBase = dSpec.wheelBase || 3.15;
    const hitchArm = isBacking ? 1.95 : 1.9;
    const curHx0 = v.x - Math.cos(v.heading) * hitchArm;
    const curHz0 = v.z - Math.sin(v.heading) * hitchArm;

    // Detect nearby uncoupled World Dolly for interactive Coupling [C] — both initial couple (tug hitch) AND 3+3 tail couple!
    let nearest = null, bestDist = 9.5;
    if (!isBacking) {
      const refPt = (a3d.coupledDolly && a3d.cartPoses && a3d.cartPoses.length)
        ? { x: a3d.cartPoses[a3d.cartPoses.length - 1].rx ?? a3d.cartPoses[a3d.cartPoses.length - 1].x, z: a3d.cartPoses[a3d.cartPoses.length - 1].rz ?? a3d.cartPoses[a3d.cartPoses.length - 1].z }
        : { x: curHx0, z: curHz0 };
      const maxLim = NGO_TRAFFIC_RULES.maxTowedCarts || 6;
      const canAppend = !a3d.coupledDolly || (a3d.coupledDolly.count || 0) < maxLim;
      if (canAppend) {
        for (const wd of (a3d.worldDollies || [])) {
          if (wd.coupled) continue;
          const hx = wd.x + Math.cos(wd.heading) * 2.2;
          const hz = wd.z + Math.sin(wd.heading) * 2.2;
          const d = Math.min(Math.hypot(refPt.x - wd.x, refPt.z - wd.z), Math.hypot(refPt.x - hx, refPt.z - hz));
          if (d < bestDist) { bestDist = d; nearest = wd; }
        }
      }
    }
    a3d.nearbyDolly = nearest;

    if (!isTowingActive || numUnits <= 0) {
      a3d.cartPoses = [];
      a3d.dollyChain = null;
      a3d.swayIntensity = 0;
    } else {
      // Non-slip geometric multi-trailer kinematics (exact for both forward off-tracking & reverse counter-steer)
      const L_i = (dSpec.pivotZ || 0) + (dSpec.drawbarLen || 2.15);
      const M_i = dSpec.axleToRear || 1.32;
      const needReset = !a3d.prevHitch
        || !Array.isArray(a3d.dollyChain)
        || a3d.dollyChain.length !== numUnits
        || a3d.dollyChainSpecId !== dSpec.id
        || Math.hypot(curHx0 - a3d.prevHitch.x, curHz0 - a3d.prevHitch.z) > 6.0;

      if (needReset) {
        a3d.prevHitch = { x: curHx0, z: curHz0 };
        a3d.dollyChainSpecId = dSpec.id;
        a3d.dollyChain = [];
        let hx = curHx0, hz = curHz0;
        for (let ci = 0; ci < numUnits; ci++) {
          const phi = (a3d.trailerHeadings && a3d.trailerHeadings[ci] != null) ? a3d.trailerHeadings[ci] : v.heading;
          const ux = Math.cos(phi), uz = Math.sin(phi);
          const ax = hx - ux * L_i, az = hz - uz * L_i;
          const rx = ax - ux * M_i, rz = az - uz * M_i;
          a3d.dollyChain.push({ hx, hz, ax, az, rx, rz, heading: phi });
          hx = rx; hz = rz;
        }
      }

      const prevH0x = a3d.prevHitch.x;
      const prevH0z = a3d.prevHitch.z;
      const totalStep = Math.hypot(curHx0 - prevH0x, curHz0 - prevH0z);
      const subSteps = Math.max(1, Math.ceil(totalStep / 0.25));
      const maxHitchRad = 78 * Math.PI / 180; // ±78° physical bumper limit

      for (let st = 1; st <= subSteps; st++) {
        const frac = st / subSteps;
        let targetHx = prevH0x + (curHx0 - prevH0x) * frac;
        let targetHz = prevH0z + (curHz0 - prevH0z) * frac;
        let parentHdg = v.heading;

        for (let ci = 0; ci < numUnits; ci++) {
          const unit = a3d.dollyChain[ci];
          const dx = targetHx - unit.hx;
          const dz = targetHz - unit.hz;
          const ux0 = Math.cos(unit.heading);
          const uz0 = Math.sin(unit.heading);
          // Non-slip axle constraint: axle moves strictly along unit's previous heading vector u_i
          const proj = dx * ux0 + dz * uz0;
          const candAx = unit.ax + ux0 * proj;
          const candAz = unit.az + uz0 * proj;
          let phi = Math.atan2(targetHz - candAz, targetHx - candAx);
          let diff = wrapAngle(phi - parentHdg);
          if (Math.abs(diff) > maxHitchRad) {
            diff = Math.sign(diff) * maxHitchRad;
            phi = wrapAngle(parentHdg + diff);
          }
          const ux = Math.cos(phi), uz = Math.sin(phi);
          unit.hx = targetHx;
          unit.hz = targetHz;
          unit.heading = phi;
          unit.ax = targetHx - ux * L_i;
          unit.az = targetHz - uz * L_i;
          unit.rx = unit.ax - ux * M_i;
          unit.rz = unit.az - uz * M_i;

          targetHx = unit.rx;
          targetHz = unit.rz;
          parentHdg = phi;
        }
      }

      // Display-only visual sway (<= 2 deg = 0.035 rad), never fed back into kinematics
      const maxVisSway = 2 * Math.PI / 180;
      const loadMul = a3d.dollyLoad === 'empty' ? 1.25 : 0.70;
      const swayBase = Math.max(-1, Math.min(1, -tractorYawRate * Math.abs(v.speed) * 0.04 * (dSpec.swayGain || 1.0) * loadMul));
      let maxHitchDeg = 0;
      let parentHdgOut = v.heading;
      const cartPoses = a3d.dollyChain.map((u, ci) => {
        a3d.trailerHeadings[ci] = u.heading;
        const hitchDeg = Math.abs(wrapAngle(u.heading - parentHdgOut)) * 180 / Math.PI;
        if (hitchDeg > maxHitchDeg) maxHitchDeg = hitchDeg;
        parentHdgOut = u.heading;
        const visSway = Math.max(-maxVisSway, Math.min(maxVisSway, swayBase * maxVisSway * (0.5 + ci * 0.18)));
        return {
          x: u.ax,
          z: u.az,
          hx: u.hx,
          hz: u.hz,
          rx: u.rx,
          rz: u.rz,
          heading: u.heading,
          visualSway: visSway,
          hitchDeg
        };
      });

      // Jackknife warning when reversing with hitch angle >= 62°
      if (v.speed < -0.15 && maxHitchDeg >= 62 && now - (a3d.lastJackknifeWarn || 0) > 2200) {
        a3d.lastJackknifeWarn = now;
        logA3d(
          'danger',
          `⚠ ジャックナイフ警告（連結角 ${Math.round(maxHitchDeg)}°）！前進して姿勢を戻してください`,
          `⚠ Cảnh báo gập khớp Jackknife (${Math.round(maxHitchDeg)}°)! Hãy tiến nhẹ để thẳng đoàn xe`,
          `⚠ Jackknife Warning (${Math.round(maxHitchDeg)}°)! Pull forward to straighten the train`
        );
      }

      // Optional debug verification log when ?debug=dolly is enabled
      if (typeof window !== 'undefined' && window.location && window.location.search.includes('debug=dolly')) {
        a3d._dollyDbgFrame = (a3d._dollyDbgFrame || 0) + 1;
        if (a3d._dollyDbgFrame % 30 === 0) {
          let maxTipErr = 0;
          cartPoses.forEach(cp => {
            const visPhi = cp.heading + (cp.visualSway || 0);
            const pvX = cp.x + Math.cos(visPhi) * (dSpec.pivotZ || 0);
            const pvZ = cp.z + Math.sin(visPhi) * (dSpec.pivotZ || 0);
            const barHdg = Math.atan2(cp.hz - pvZ, cp.hx - pvX);
            const tipX = pvX + Math.cos(barHdg) * (dSpec.drawbarLen || 0);
            const tipZ = pvZ + Math.sin(barHdg) * (dSpec.drawbarLen || 0);
            maxTipErr = Math.max(maxTipErr, Math.hypot(tipX - cp.hx, tipZ - cp.hz));
          });
          console.log('[debug=dolly]', { units: numUnits, maxHitchDeg: +maxHitchDeg.toFixed(1), maxTipErrM: +maxTipErr.toFixed(4) });
        }
      }

      a3d.swayIntensity = Math.min(1, maxHitchDeg / 78);
      a3d.prevHitch = { x: curHx0, z: curHz0 };
      a3d.cartPoses = cartPoses;
    }

    // SC5 Live Reverse Bay-Parking Telemetry, Counter-Steer Assistant & Cone Collision Grading
    if (isBacking && a3d.cartPoses && a3d.cartPoses[0]) {
      const tr = a3d.cartPoses[0];
      const bay = a3d.backingBay;
      const hitchDeg = Math.round(Math.abs(wrapAngle(tr.heading - v.heading)) * 180 / Math.PI);
      const jackknife = hitchDeg >= 62;
      const latErr = Number((tr.z - bay.cz).toFixed(2));
      const angErr = Math.round(Math.abs(wrapAngle(tr.heading - Math.PI)) * 180 / Math.PI);
      // Bay X spans [212.3, 223.7] (cx 218 ± len/2); depth 100% when trailer center reaches x ≈ 217.8
      const depthPct = Math.max(0, Math.min(100, Math.round(((tr.x - 209.0) / 8.8) * 100)));
      const tailX = tr.x - Math.cos(tr.heading) * 3.1;
      const tailZ = tr.z - Math.sin(tr.heading) * 3.1;

      // Check rear dock wall bumper (+X >= 223.55) & side bay cones (|z - 26| > 1.95 when trailer inside bay X)
      const hitBackWall = tailX >= bay.cx + bay.len * 0.5 - 0.15;
      const hitSideCones = (tailX > bay.cx - bay.len * 0.5 + 0.4) && (Math.abs(tailZ - bay.cz) > bay.w * 0.5 - 0.55);
      if ((hitBackWall || hitSideCones) && Math.abs(v.speed) > 0.3 && now - a3d.lastViolTime > 1500) {
        a3d.lastViolTime = now;
        v.speed = -v.speed * 0.35;
        a3d.impactFlash = 0.65;
        a3d.camShake = 0.55;
        a3d.score = Math.max(0, a3d.score - 10);
        a3dAudio.playCrash(0.65);
        logA3d(
          'danger',
          hitBackWall ? '💥 ドック後壁接触 (-10pt): 少し前進して位置を調整してください！' : '💥 枠線コーン接触 (-10pt): 前進してトレーラー角度を修正！',
          hitBackWall ? '💥 Chạm tường cuối chuồng (-10đ): Nhích tiến lên 1 chút để chỉnh lại!' : '💥 Quẹt cọc tiêu viền chuồng (-10đ): Tiến lên trả lái rồi lùi lại cho thẳng!',
          hitBackWall ? '💥 Dock Rear Bumper Hit (-10pt): Pull forward slightly!' : '💥 Bay Cone Clipped (-10pt): Pull forward to realign trailer!'
        );
      }

      const alignedInBay = depthPct >= 78 && Math.abs(latErr) <= 0.85 && angErr <= 11 && hitchDeg <= 18;
      const wasParked = a3d.backingStatus && a3d.backingStatus.parked;
      const parked = alignedInBay && Math.abs(v.speed) < 0.35;
      if (parked && !wasParked) {
        a3dAudio.playChirp();
        if (!appState.airport3dSolved.includes('SC5_BAY')) {
          appState.airport3dSolved.push('SC5_BAY');
          saveState();
        }
        logA3d(
          'ok',
          `🎉 牽引バック車庫入れ合格（PASS）！スコア ${a3d.score}/100（横ズレ ${Math.abs(latErr)}m・角度誤差 ${angErr}°）`,
          `🎉 ĐỖ CHUỒNG RƠ-MOÓC THÀNH CÔNG (PASS)! Điểm ${a3d.score}/100 (Lệch ngang ${Math.abs(latErr)}m · Lệch góc ${angErr}°)`,
          `🎉 TRAILER BAY PARKING PASS! Score ${a3d.score}/100 (Lat ${Math.abs(latErr)}m · Angle ${angErr}°)`
        );
      }

      // Live real-time counter-steer coaching hint!
      let hintJa, hintVi, hintEn;
      if (parked) {
        hintJa = '✅ 完璧！枠内中央にまっすぐ停車完了！';
        hintVi = '✅ XUẤT SẮC! Rơ-moóc đã nằm gọn & thẳng tắp trong chuồng!';
        hintEn = '✅ PERFECT! Trailer cleanly aligned & stopped inside bay!';
      } else if (jackknife) {
        hintJa = '⚠️ ジャックナイフ危険！一度前進(▲)して頭と荷台を真っ直ぐに戻せ！';
        hintVi = '⚠️ NGUY CƠ GẬP MOÓC (JACKKNIFE)! Bấm TIẾN (▲) kéo thẳng đầu xe và moóc ra ngay!';
        hintEn = '⚠️ JACKKNIFE RISK! Pull FORWARD (▲) to straighten tractor & trailer!';
      } else if (alignedInBay) {
        hintJa = '🟢 枠内進入OK！ブレーキ（Space）で停止すると合格判定！';
        hintVi = '🟢 Đã lọt chuẩn vào chuồng! Phanh dừng hẳn (Space) để chốt đạt chuẩn PASS!';
        hintEn = '🟢 Inside Bay! Brake to a full stop (Space) to complete PASS!';
      } else if (latErr < -0.65) {
        hintJa = '↙ バック(▼)＋左ハンドル(◀)で荷台後端を枠中央(+Z側)へ誘導 → 揃ったら右(▶)で追従！';
        hintVi = '↪ Lùi (▼) + đánh lái TRÁI (◀) để đẩy đuôi moóc dịch sang tâm BAY 01 → rồi trả PHẢI (▶) bám thẳng!';
        hintEn = '↪ Reverse (▼) + Steer LEFT (◀) to swing trailer tail into bay center, then chase RIGHT (▶)!';
      } else if (latErr > 0.65) {
        hintJa = '↖ バック(▼)＋右ハンドル(▶)で荷台後端を枠中央(-Z側)へ誘導 → 揃ったら左(◀)で追従！';
        hintVi = '↩ Lùi (▼) + đánh lái PHẢI (▶) để đẩy đuôi moóc dịch vào tâm BAY 01 → rồi trả TRÁI (◀) bám thẳng!';
        hintEn = '↩ Reverse (▼) + Steer RIGHT (▶) to swing trailer tail into bay center, then chase LEFT (◀)!';
      } else {
        hintJa = '🎯 枠中心線に一致！小刻みに微調整しながらゆっくり後退(▼)してBAY 01奥へ！';
        hintVi = '🎯 Đuôi moóc đã thẳng tâm chuồng! Giữ tay lái êm, lùi chậm (▼) vào vạch BAY 01!';
        hintEn = '🎯 Aligned with Bay Center! Ease gently in REVERSE (▼) into BAY 01!';
      }

      a3d.backingStatus = { hitchDeg, latErr, angErr, depthPct, jackknife, parked, hintJa, hintVi, hintEn };
      // Throttle DOM innerHTML updates to ~8fps (prevents 60fps DOM thrashing & lag!)
      if (now - (a3d._lastBkDomMs || 0) > 125) {
        a3d._lastBkDomMs = now;
        const bkEl = document.getElementById('a3d-backing-live');
        if (bkEl) {
          const badgeCls = parked ? 'badge-ok' : (jackknife ? 'badge-danger' : 'badge-accent');
          bkEl.innerHTML = `
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
              <span class="badge ${jackknife ? 'badge-danger' : (hitchDeg > 40 ? 'badge-warn' : 'badge-ok')}">${t('折れ角', 'Góc gập moóc', 'Hitch')}: ${hitchDeg}°</span>
              <span class="badge badge-neutral">${t('横ズレ', 'Lệch ngang', 'Lat')}: ${latErr >= 0 ? '+' : ''}${latErr}m</span>
              <span class="badge badge-neutral">${t('角度差', 'Lệch góc', 'Angle')}: ${angErr}°</span>
              <span class="badge ${badgeCls}">${t('進入', 'Vào chuồng', 'Depth')}: ${depthPct}%</span>
            </div>
            <div class="alert ${parked ? 'alert-ok' : (jackknife ? 'alert-danger' : 'alert-info')}" style="margin:0;padding:7px 9px;font-size:12px;">
              ${t(hintJa, hintVi, hintEn)}
            </div>
          `;
        }
      }
    }
  }

  const kmh = Math.abs(v.speed) * 3.6;
  const ev = evaluateAirportZone(v.x, v.z, kmh, a3d.spot101BeaconOn, {
    towingCarts: a3d.ngoVehMode === 'towing' || Boolean(a3d.coupledDolly),
    over38m: a3d.ngoVehMode === 'high38',
    ilsRedOn: a3d.ilsRedOn,
    blastActive: a3d.blastActive || a3d.ngoDriveScenario === 'SC3'
  });

  // Live Ground Spotter Danger Intervention (whistle + STOP alert if driver ignores active Pushback / Service Lane 100m / Run-Up!)
  const inPushbackDanger = sAlert.pushback && v.x >= -17 && v.x <= 18 && v.z >= -44 && v.z <= -28;
  const inServiceBlastDanger = sAlert.service && v.x >= -38 && v.x <= -24 && v.z < -42 && v.z > -76;
  if ((inPushbackDanger || inServiceBlastDanger) && now - a3d.lastSpotterWarnTime > 2400) {
    a3d.lastSpotterWarnTime = now;
    a3d.score = Math.max(0, a3d.score - 20);
    a3dAudio.playWhistle();
    if (inPushbackDanger) {
      logA3d(
        'danger',
        '🛑 [地上監視員 警告 -20pt] 航空機出発／エンジン試運転中！後方の通行禁止、監視員の手前で停止せよ！',
        '🛑 [GIÁM SÁT VIÊN CẢNH BÁO -20đ] Máy bay đang đẩy lùi / thử nổ động cơ! Cấm đi phía sau, hãy dừng trước giám sát viên!',
        '🛑 [SPOTTER WARNING -20pt] Aircraft departing / engine run-up active! Stop short of the spotter!'
      );
    } else {
      logA3d(
        'danger',
        `🛑 [地上監視員 警告 -20pt] 航空機通過後の離隔不足（${sAlert.blastDist}m）！ブラスト回避のため100m以上待機せよ！`,
        `🛑 [GIÁM SÁT VIÊN CẢNH BÁO -20đ] Chưa đủ 100m sau tàu bay (mới ${sAlert.blastDist}m)! Dừng tránh luồng phản lực Jet Blast!`,
        `🛑 [SPOTTER WARNING -20pt] Insufficient jet blast clearance (${sAlert.blastDist}m)! Wait until ≥100m behind aircraft!`
      );
    }
  }

  if ((!ev.allowed || ev.speeding) && now - a3d.lastViolTime > 2500) {
    a3d.lastViolTime = now;
    a3d.score = Math.max(0, a3d.score - ev.penalty);
    a3dAudio.playBeep(400, 0.2);
    logA3d(ev.allowed ? 'warn' : 'danger', `[違反 -${ev.penalty}pt] ${ev.ja}`, `[Vi phạm -${ev.penalty}đ] ${ev.vi}`, `[Violation -${ev.penalty}pt] ${ev.en || ev.vi}`);
    if (typeof window !== 'undefined' && window.__reportShiftTaskResult && (ev.speeding || ev.zone === 'ERA_DANGER' || ev.zone === 'PBB_DANGER')) {
      window.__reportShiftTaskResult('airport3d', 'drive', null, 1, { ja: ev.ja, vi: ev.vi, en: ev.en || ev.vi });
    }
  }
  const m = A3D_MISSIONS.find(x => x.id === a3d.missionId);
  if (m && !a3d.missionDone && m.target) {
    if (Math.hypot(v.x - m.target.x, v.z - m.target.z) <= m.target.r && kmh < 1.2 && (!m.requireBeaconOff || !a3d.spot101BeaconOn)) {
      a3d.missionDone = true;
      if (!appState.airport3dSolved.includes(m.id)) { appState.airport3dSolved.push(m.id); saveState(); }
      if (typeof window !== 'undefined' && window.__reportShiftTaskResult) window.__reportShiftTaskResult('airport3d', 'drive', a3d.score, 0, null);
      logA3d('ok', `🎉 ミッション ${m.id} 達成 (${a3d.score}/100)`, `🎉 Hoàn thành ${m.id} (${a3d.score}/100)!`, `🎉 Mission ${m.id} Complete (${a3d.score}/100)!`);
    }
  }
  if (hudZone) {
    const warnTxt = inPushbackDanger
      ? t('🛑 地上監視員停止指示 — 航空機出発待機！', '🛑 GIÁM SÁT VIÊN RA HIỆU DỪNG — CHỜ MÁY BAY RA!', '🛑 SPOTTER STOP — HOLD FOR DEPARTING AIRCRAFT!')
      : (inServiceBlastDanger ? t(`🛑 ブラスト危険！後方100m待機 (${sAlert.blastDist}m)`, `🛑 NGUY HIỂM JET BLAST! ĐỢI ĐỦ 100m (${sAlert.blastDist}m)`, `🛑 JET BLAST HAZARD! HOLD FOR 100m (${sAlert.blastDist}m)`) : t(ev.ja, ev.vi, ev.en));
    // T15: the speed pill already shows the limit → drop a trailing "(制限…)/(giới hạn…)/(limit…)" in the badge; full text in tooltip
    const shortTxt = warnTxt.replace(/\s*[（(][^（()）]*(?:制限|giới hạn|limit|km\/h)[^（()）]*[）)]\s*$/i, '') || warnTxt;
    if (hudZone.textContent !== shortTxt) { hudZone.textContent = shortTxt; hudZone.title = warnTxt; }
    hudZone.className = `hud-pill ${!ev.allowed || ev.speeding || inPushbackDanger || inServiceBlastDanger ? 'danger' : 'ok'}`;
  }
  if (hudSpd) {
    const towTag = (isTowingActive && numUnits > 0) ? `🧳 ${numUnits}/${NGO_TRAFFIC_RULES.maxTowedCarts || 6} · ` : '';
    const effLim = Math.min(ev.speedLimit, capKmh);
    const massTag = (a3d.totalMassKg || 3400) > 3500 ? ` · ${(a3d.totalMassKg / 1000).toFixed(1)}t` : '';
    const swayTag = (a3d.swayIntensity || 0) > 0.55 ? ` · ⚠SWAY` : '';
    hudSpd.textContent = `${towTag}${kmh.toFixed(0)} / ${effLim} km/h${massTag}${swayTag}`;
    hudSpd.className = `hud-pill ${(a3d.swayIntensity || 0) > 0.55 ? 'danger' : ''}`;
  }
  if (hudScr) hudScr.textContent = `SCORE ${a3d.score}/100`;
}

export function isResumableA3dState(r) {
  if (!r || typeof r !== 'object') return false;
  if ((r.flightPhaseIdx || 0) > 0) return true;
  if (r.subtab === 'drive' || r.subtab === 'ops3d') return true;
  if (r.dollySweepActive) return true;
  return false;
}

export function saveA3dResume() {
  // T08 H2: Never overwrite an unhandled pending resume snapshot before user clicks Resume / Fresh start
  if (appState.a3dResume && !a3d._resumeHandled && isResumableA3dState(appState.a3dResume)) return;
  const snap = {
    subtab: a3d.subtab,
    flightPhaseIdx: a3d.flightPhaseIdx,
    flightProgress: Number((a3d.flightProgress || 0).toFixed(3)),
    fleetAircraftId: a3d.fleetAircraftId,
    camMode: a3d.camMode,
    veh: { x: Number(a3d.veh.x.toFixed(2)), z: Number(a3d.veh.z.toFixed(2)), heading: Number(a3d.veh.heading.toFixed(3)) },
    missionId: a3d.missionId,
    dollySweepActive: Boolean(a3d.dollySweep && a3d.dollySweep.active && !a3d.dollySweep.done),
    savedAt: Date.now()
  };
  if (!isResumableA3dState(snap)) return;
  appState.a3dResume = snap;
  saveState();
}

export function stopAirport3dLoop() {
  if (a3d.rafId) { cancelAnimationFrame(a3d.rafId); a3d.rafId = null; }
  saveA3dResume();
}

function drawNgoMinimap() {
  const now = performance.now();
  if (now - (a3d._lastMinimapMs || 0) < 100) return;
  a3d._lastMinimapMs = now;
  const c = document.getElementById('a3d-minimap');
  if (!c || c.offsetParent === null) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(c.clientWidth * dpr) || 440, H = Math.round(c.clientHeight * dpr) || 280;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const ctx = c.getContext('2d');
  const isFlight = a3d.subtab === 'flight';
  const pose = isFlight ? computeFlightCyclePose(a3d.flightPhaseIdx, a3d.flightProgress).ac : null;
  const px = isFlight ? pose.x : a3d.veh.x;
  const pz = isFlight ? pose.z : a3d.veh.z;
  const local = (a3d.ui.mapZoom || (isFlight ? 'island' : 'local')) === 'local';
  // View window (scene metres): local = follows the player (~560 m wide), island = whole Centrair island (T09 A9)
  const spanX = local ? 560 : 4200;
  const spanZ = spanX * (H / W);
  const cx = local ? px : NGO_FRAME.RWY_X + 80;
  const cz = local ? pz : -160;
  const mx = wx => ((wx - (cx - spanX / 2)) / spanX) * W;
  const mz = wz => ((wz - (cz - spanZ / 2)) / spanZ) * H;
  const k = W / spanX; // px per metre
  const rect = (x1, z1, x2, z2) => ctx.fillRect(mx(Math.min(x1, x2)), mz(Math.min(z1, z2)), Math.max(1.5, Math.abs(x2 - x1) * k), Math.max(1.5, Math.abs(z2 - z1) * k));

  ctx.fillStyle = '#0a2540'; ctx.fillRect(0, 0, W, H); // Ise Bay
  ctx.fillStyle = '#25303f';                           // island
  ctx.beginPath();
  const rwyZ = NGO_FRAME.RWY_Z;
  [[-2100, rwyZ - 140], [2050, rwyZ - 140], [2050, 320], [1500, 760], [-1520, 760], [-2100, 480]].forEach(([ix, iz], n) => (n ? ctx.lineTo(mx(ix), mz(iz)) : ctx.moveTo(mx(ix), mz(iz))));
  ctx.closePath(); ctx.fill();

  // Apron concrete slab
  ctx.fillStyle = '#3a4656';
  rect(-1520, -370, 1900, 160);

  // Runway, TWY A/B/C & Apron Taxilanes from NGO_TAXIWAYS
  NGO_TAXIWAYS.forEach(tw => {
    const b = ngoSegBox(tw);
    ctx.fillStyle = tw.kind === 'runway' ? '#505c6b' : (tw.kind === 'twy' ? '#2f3a48' : '#475569');
    rect(b.x1, b.z1, b.x2, b.z2);
  });

  // GSE Roads & Crossings from NGO_ROADS
  NGO_ROADS.forEach(rd => {
    const b = ngoSegBox(rd);
    ctx.fillStyle = rd.kind === 'crossing' ? '#facc15' : '#64748b';
    rect(b.x1, b.z1, b.x2, b.z2);
  });

  // 99 AIP Stands from NGO_STANDS
  ctx.fillStyle = '#f87171';
  NGO_STANDS.forEach(st => {
    ctx.fillRect(mx(st.x) - 1, mz(st.z) - 1, Math.max(2, 3 * k), Math.max(2, 3 * k));
  });

  // Buildings from NGO_BUILDINGS
  NGO_BUILDINGS.forEach(b => {
    ctx.fillStyle = /Tower/.test(b.id) ? '#f87171' : (/Cargo|Shed/.test(b.id) ? '#c8d1dc' : '#9fb3c8');
    rect(b.x1, b.z1, b.x2, b.z2);
  });

  // Spot 7 stand lead-in + aircraft
  const st7 = ngoStand('7') || { x: NGO_STAND7_X, z: 10 };
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = Math.max(1, 1.2 * dpr);
  ctx.beginPath(); ctx.moveTo(mx(st7.x), mz(-111)); ctx.lineTo(mx(st7.x), mz(st7.z)); ctx.stroke();
  const drawPlane = (x, z, hdg, col, size) => {
    ctx.save(); ctx.translate(mx(x), mz(z)); ctx.rotate(hdg + Math.PI / 2); ctx.fillStyle = col;
    const L = Math.max(7 * dpr, size * k), S = L * 0.9;
    ctx.fillRect(-L * 0.08, -L / 2, L * 0.16, L);           // fuselage
    ctx.fillRect(-S / 2, -L * 0.08, S, L * 0.14);            // wing
    ctx.fillRect(-S * 0.18, L * 0.36, S * 0.36, L * 0.08);   // tail
    ctx.restore();
  };
  if (isFlight) drawPlane(px, pz, pose.heading ?? Math.PI / 2, '#22d3ee', 40);
  else drawPlane(st7.x, st7.z, Math.PI / 2, '#e2e8f0', 40);

  // World dolly trains (blue = free, green = in coupling range)
  (a3d.worldDollies || []).filter(d => !d.coupled).forEach(d => {
    ctx.fillStyle = a3d.nearbyDolly && a3d.nearbyDolly.id === d.id ? '#22c55e' : '#3b82f6';
    ctx.beginPath(); ctx.arc(mx(d.x), mz(d.z), Math.max(2.5 * dpr, 4 * k), 0, Math.PI * 2); ctx.fill();
  });
  // Towed units behind the player
  ctx.fillStyle = '#93c5fd';
  (a3d.cartPoses || []).forEach(cp => { ctx.beginPath(); ctx.arc(mx(cp.x), mz(cp.z), Math.max(2 * dpr, 1.8 * k), 0, Math.PI * 2); ctx.fill(); });

  // Player: heading arrow
  if (!isFlight) {
    ctx.save(); ctx.translate(mx(px), mz(pz)); ctx.rotate(a3d.veh.heading || 0);
    const r = 7 * dpr;
    ctx.fillStyle = '#22d3ee'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4 * dpr;
    ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.7, r * 0.6); ctx.lineTo(-r * 0.35, 0); ctx.lineTo(-r * 0.7, -r * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // Labels derived from NGO_FRAME & NGO_BUILDINGS
  ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(9 * dpr)}px system-ui, sans-serif`;
  const lab = (txt, x, z) => { const X = mx(x), Y = mz(z); if (X > 10 && X < W - 10 && Y > 10 && Y < H - 4) ctx.fillText(txt, X, Y); };
  const bMid = rx => { const b = NGO_BUILDINGS.find(it => rx.test(it.id)); return b ? [(b.x1 + b.x2) / 2, (b.z1 + b.z2) / 2] : null; };
  lab('RWY 36/18', NGO_FRAME.RWY_X, NGO_FRAME.RWY_Z - 35);
  const t1m = bMid(/T1 main/); if (t1m) lab('T1', t1m[0], t1m[1]);
  const pm = bMid(/Centre Pier/); if (pm) lab('PIER', pm[0], pm[1]);
  const t2m = bMid(/^T2 \(/); if (t2m) lab('T2', t2m[0], t2m[1]);
  const cm = bMid(/Int'l Cargo Terminal 1/); if (cm) lab('CARGO', cm[0], cm[1]);
  if (local) { lab('Spot 7', st7.x, st7.z - 16); lab('D-TAXILANE', st7.x, -111); }
  // Scale bar + mode badge
  const barM = local ? 100 : 1000;
  ctx.fillStyle = '#e2e8f0'; ctx.fillRect(8 * dpr, H - 10 * dpr, barM * k, 2 * dpr);
  ctx.textAlign = 'left'; ctx.font = `600 ${Math.round(8 * dpr)}px system-ui, sans-serif`;
  ctx.fillText(`${barM} m`, 8 * dpr, H - 14 * dpr);
  ctx.textAlign = 'right'; ctx.fillText(local ? '🔍 −' : '🔍 +', W - 6 * dpr, 12 * dpr);
}

export async function startAirport3dLoop() {
  const glCanvas = document.getElementById('airport3d-gl');
  const hudCanvas = document.getElementById('airport3d-hud2d');
  if (!glCanvas || !hudCanvas) return;

  if (!scene3d || scene3d.canvas !== glCanvas) {
    if (scene3d) scene3d.dispose();
    try {
      const { AirportScene3D } = await import('../three3d/AirportScene3D.js');
      scene3d = new AirportScene3D(glCanvas, hudCanvas, { onInteract: handle3DInteract });
      // T14: test hook for automated checks (read-only handles, no behaviour change)
      if (typeof window !== 'undefined') window.__a3dTest = { a3d, scene: () => scene3d };
      if (typeof window !== "undefined" && window.__DEV3D) window.__scene = scene3d;
    } catch (err) {
      const ctx = hudCanvas.getContext('2d');
      ctx.fillStyle = '#0B1324'; ctx.fillRect(0, 0, hudCanvas.width, hudCanvas.height);
      ctx.fillStyle = '#7DD3FC'; ctx.font = '14px monospace';
      ctx.fillText('Three.js loading error: ' + err.message, 20, 40);
      return;
    }
  }

  if (!a3d.rafId && appState.activeModule === 'airport3d') {
    a3d.lastFrame = 0;
    const loop = now => {
      if (appState.activeModule !== 'airport3d') { a3d.rafId = null; return; }
      const dt = a3d.lastFrame ? Math.min(0.05, (now - a3d.lastFrame) / 1000) : 0.016;
      a3d.lastFrame = now;
      stepPhysics(dt, now);
      scene3d.renderFrame({ ...a3d, lang: appState.lang, liveryId: appState.livery || 'ANA', wbConseq: wbState.aircraftId === a3d.fleetAircraftId ? wbState.lastConseq : null }, now);
      drawNgoMinimap();
      gradeWatch(now);
      if (!a3d._lastResumeSave) a3d._lastResumeSave = now;
      if (now - a3d._lastResumeSave > 5000 && (a3d._resumeHandled || !isResumableA3dState(appState.a3dResume))) {
        a3d._lastResumeSave = now;
        saveA3dResume();
      }
      a3d.rafId = requestAnimationFrame(loop);
    };
    a3d.rafId = requestAnimationFrame(loop);
  }
}

export function initAirport3dModule() {
  if (!a3d.initialized) {
    a3d.initialized = true;
    window.addEventListener('keydown', e => {
      if (appState.activeModule !== 'airport3d') return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (a3d.camMode === 'free') {
        const fk = a3d.freeCam.keys;
        if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') fk.fwd = true;
        if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') fk.back = true;
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') fk.left = true;
        if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') fk.right = true;
        if (e.key === 'q' || e.key === 'Q') fk.down = true;
        if (e.key === 'e' || e.key === 'E') fk.up = true;
        if (e.key === 'Shift') fk.shift = true;
        if (e.key === 'f' || e.key === 'F') {
          a3d.freeCam.mode = a3d.freeCam.mode === 'walk' ? 'drone' : 'walk';
          a3d.freeCam.y = a3d.freeCam.mode === 'walk' ? 1.7 : Math.max(8, a3d.freeCam.y);
          const tb = document.getElementById('a3d-free-mode-btn');
          if (tb) tb.textContent = a3d.freeCam.mode === 'walk' ? '🚶' : '🚁';
        }
      } else {
        if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') a3d.keys.up = true;
        if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') a3d.keys.down = true;
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') a3d.keys.left = true;
        if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') a3d.keys.right = true;
        if (e.key === ' ') a3d.keys.brake = true;
      }
      if ((e.key === 'y' || e.key === 'Y') && a3d.subtab === 'drive') {
        triggerYubikoshi((a3d.veh.speed || 0) < -0.1 || a3d.keys.down ? 'rev' : 'fwd');
      }
      if ((e.key === 'c' || e.key === 'C') && a3d.subtab === 'drive') {
        toggleCoupleDolly();
      }
      const vp = A3D_VIEWPOINTS.find(v => v.key.toLowerCase() === String(e.key).toLowerCase());
      if (vp) setA3dViewpoint(vp.id);
    });
    window.addEventListener('keyup', e => {
      const fk = a3d.freeCam.keys;
      if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') { a3d.keys.up = false; fk.fwd = false; }
      if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') { a3d.keys.down = false; fk.back = false; }
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') { a3d.keys.left = false; fk.left = false; }
      if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') { a3d.keys.right = false; fk.right = false; }
      if (e.key === 'q' || e.key === 'Q') fk.down = false;
      if (e.key === 'e' || e.key === 'E') fk.up = false;
      if (e.key === 'Shift') fk.shift = false;
      if (e.key === ' ') a3d.keys.brake = false;
    });
  }
  renderAirport3dUI();
}

// ── T17: drive control style (analog joystick OR direction buttons), switchable on the stage and in Settings ──
function renderDriveStick() {
  const isPad = a3d.ui.ctl === 'dpad';
  const seg = (mode, icon, ja, vi, en) => `<button class="a3d-ctl-opt ${(mode === 'dpad') === isPad ? 'on' : ''}" data-ctlmode="${mode}" aria-pressed="${(mode === 'dpad') === isPad}" aria-label="${t(ja, vi, en)}" title="${t(ja, vi, en)}">${icon}</button>`;
  const dir = (k, sym, ja, vi, en) => `<span class="a3d-dpad-btn a3d-dpad-${k}" data-dp="${k}" aria-label="${t(ja, vi, en)}">${sym}</span>`;
  return `<div class="a3d-ctl-left">
      <div class="a3d-ctl-seg" role="group" aria-label="${t('運転操作の切替', 'Đổi kiểu lái', 'Switch drive controls')}">
        ${seg('joy', '🕹', 'ジョイスティック', 'Joystick', 'Joystick')}${seg('dpad', '✚', '方向ボタン', 'Nút điều hướng', 'Direction buttons')}
      </div>
      <div class="a3d-free-joy" id="a3d-free-joy" aria-label="${t('運転ジョイスティック', 'Joystick lái xe', 'Drive Joystick')}"><div class="a3d-free-knob" id="a3d-free-knob"></div></div>
      <div class="a3d-dpad" id="a3d-dpad" role="group" aria-label="${t('方向ボタン', 'Nút điều hướng', 'Direction buttons')}">
        ${dir('up', '▲', '前進', 'Tiến', 'Forward')}${dir('left', '◀', '左', 'Trái', 'Left')}<span class="a3d-dpad-hub"></span>${dir('right', '▶', '右', 'Phải', 'Right')}${dir('down', '▼', '後退', 'Lùi', 'Back')}
      </div>
    </div>`;
}
function clearDriveInputs() {
  a3d.dpad.up = a3d.dpad.down = a3d.dpad.left = a3d.dpad.right = false;
  a3d.dpadX = 0; a3d.dpadY = 0; a3d.driveJoyX = 0; a3d.driveJoyY = 0;
  const k = document.getElementById('a3d-free-knob'); if (k) k.style.transform = 'translate(0,0)';
  document.querySelectorAll('.a3d-dpad-btn.pressed').forEach(b => b.classList.remove('pressed'));
}
function setDriveCtlMode(mode) {
  a3d.ui.ctl = mode === 'dpad' ? 'dpad' : 'joy';
  saveOcPrefs();
  clearDriveInputs();
  const hud = document.getElementById('a3d-free-hud');
  if (hud && hud.classList.contains('a3d-drive-joy-hud')) {
    hud.classList.toggle('ctl-dpad', a3d.ui.ctl === 'dpad');
    hud.classList.toggle('ctl-joy', a3d.ui.ctl !== 'dpad');
  }
  document.querySelectorAll('[data-ctlmode]').forEach(b => {
    const on = b.dataset.ctlmode === a3d.ui.ctl;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  });
  const sel = document.getElementById('a3d-ctl-sel'); if (sel && sel.value !== a3d.ui.ctl) sel.value = a3d.ui.ctl;
}
function wireDriveDpad() {
  document.querySelectorAll('[data-ctlmode]').forEach(b => {
    b.onclick = e => { e.stopPropagation(); setDriveCtlMode(b.dataset.ctlmode); };
    b.ontouchstart = e => e.stopPropagation();
  });
  const pad = document.getElementById('a3d-dpad');
  if (!pad) return;
  // One thumb can slide between arrows or hold a diagonal (e.g. ▲+◀); a second finger may hold another arrow.
  const touches = new Map();
  let mouseHeld = null;
  const zoneOf = (cx, cy) => {
    const r = pad.getBoundingClientRect();
    const half = r.width / 2 || 1;
    const nx = (cx - (r.left + half)) / half, ny = (cy - (r.top + r.height / 2)) / (r.height / 2 || 1);
    const z = { up: ny < -0.34, down: ny > 0.34, left: nx < -0.34, right: nx > 0.34 };
    if (z.up && z.down) z.up = z.down = false;
    return z;
  };
  const apply = () => {
    const all = [...touches.values()]; if (mouseHeld) all.push(mouseHeld);
    ['up', 'down', 'left', 'right'].forEach(k => {
      const on = all.some(z => z[k]);
      a3d.dpad[k] = on;
      const el = pad.querySelector(`[data-dp="${k}"]`); if (el) el.classList.toggle('pressed', on);
    });
  };
  const track = e => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const tch = e.changedTouches[i];
      touches.set(tch.identifier, zoneOf(tch.clientX, tch.clientY));
    }
    apply();
  };
  pad.ontouchstart = e => { e.stopPropagation(); e.preventDefault(); track(e); };
  pad.ontouchmove = e => { e.stopPropagation(); e.preventDefault(); track(e); };
  const endT = e => { for (let i = 0; i < e.changedTouches.length; i++) touches.delete(e.changedTouches[i].identifier); apply(); };
  pad.ontouchend = endT;
  pad.ontouchcancel = () => { touches.clear(); apply(); };
  pad.onmousedown = e => { e.stopPropagation(); e.preventDefault(); mouseHeld = zoneOf(e.clientX, e.clientY); apply(); };
  if (!wireDriveDpad._win) {
    wireDriveDpad._win = true;
    window.addEventListener('mousemove', e => { if (wireDriveDpad._held && wireDriveDpad._held()) wireDriveDpad._move(e); });
    window.addEventListener('mouseup', () => { if (wireDriveDpad._up) wireDriveDpad._up(); });
    window.addEventListener('blur', () => clearDriveInputs());
  }
  wireDriveDpad._held = () => !!mouseHeld && document.body.contains(pad);
  wireDriveDpad._move = e => { mouseHeld = zoneOf(e.clientX, e.clientY); apply(); };
  wireDriveDpad._up = () => { if (mouseHeld) { mouseHeld = null; apply(); } };
}

// ── On-stage control rail: the controls used while driving / watching live INSIDE the 3D frame ──
const OC_PREF_KEY = 'a3d.oc.v1';
function loadOcPrefs() {
  if (loadOcPrefs._done) return;
  loadOcPrefs._done = true;
  try { const o = JSON.parse(localStorage.getItem(OC_PREF_KEY) || '{}'); ['oc', 'pad', 'bar'].forEach(k => { if (typeof o[k] === 'boolean') a3d.ui[k] = o[k]; }); if (o.ctl === 'joy' || o.ctl === 'dpad') a3d.ui.ctl = o.ctl; } catch (e) { /* storage blocked */ }
}
function saveOcPrefs() {
  try { localStorage.setItem(OC_PREF_KEY, JSON.stringify({ oc: a3d.ui.oc !== false, pad: a3d.ui.pad !== false, bar: a3d.ui.bar !== false, ctl: a3d.ui.ctl === 'dpad' ? 'dpad' : 'joy' })); } catch (e) { /* storage blocked */ }
}
function onStageViewList(isFlight, isDrive) {
  if (isDrive) return ['chase', 'gse_cab', 'backing', 'top', 'orbit'];
  if (isFlight) return BASIC_VIEWS;
  return ['orbit', 'top', 'terminal', 'tower'];
}
function viewLabel(id) {
  if (id === 'chase') return t('🚗 車両追従', '🚗 Sau xe', '🚗 Chase');
  const vp = A3D_VIEWPOINTS.find(v => v.id === id);
  return vp ? t(vp.ja, vp.vi, vp.en) : id;
}
function ocBtn(id, icon, label, active = false, extraCls = '') {
  return `<button class="a3d-oc-btn ${active ? 'on' : ''} ${extraCls}" id="${id}"><span class="a3d-oc-ic">${icon}</span><span class="a3d-oc-lb">${label}</span></button>`;
}
function renderOnStageControls(isFlight, isDrive) {
  // T12 G4: Collapse on-stage rail while driving with touch joystick so controls never overlap (user can still tap handle to expand)
  const driveJoyActive = isDrive && a3d.ui.pad !== false && a3d.camMode !== 'free';
  const open = driveJoyActive ? (a3d.ui.oc === true) : (a3d.ui.oc !== false);
  const items = [
    ocBtn('a3d-oc-full', a3d.expanded ? '✕' : '⛶', a3d.expanded ? t('戻る', 'Thu nhỏ', 'Exit') : t('全画面', 'Phóng to', 'Full'), a3d.expanded),
    ocBtn('a3d-oc-views', '🎥', t('視点', 'Góc nhìn', 'View'), a3d.ui.ocPop === 'views'),
    ocBtn('a3d-oc-map', '🗺', t('地図', 'Bản đồ', 'Map'), a3d.ui.map),
  ];
  if (isDrive) {
    items.push(ocBtn('a3d-oc-couple', a3d.coupledDolly ? '⛓‍💥' : '🔗', a3d.coupledDolly ? t('切離', 'Tháo', 'Uncouple') : t('連結', 'Nối', 'Couple'), a3d.coupledDolly));
    items.push(ocBtn('a3d-oc-yubi', '👉', t('指差', 'Yoshi', 'Yoshi')));
    items.push(ocBtn('a3d-oc-pad', '🎮', t('操作キー', 'Phím lái', 'Keys'), a3d.ui.pad !== false));
  }
  if (isFlight) {
    items.push(ocBtn('a3d-oc-play', a3d.flightPlaying ? '⏸' : '▶', a3d.flightPlaying ? t('停止', 'Dừng', 'Pause') : t('再生', 'Chạy', 'Play'), a3d.flightPlaying));
    items.push(ocBtn('a3d-oc-next', '⏭', t('次へ', 'Bước sau', 'Next')));
    items.push(ocBtn('a3d-oc-spd', `${a3d.flightSpeed}x`, t('速度', 'Tốc độ', 'Speed'), false, 'a3d-oc-land-only'));
    items.push(ocBtn('a3d-oc-fleet', '✈', a3d.fleetAircraftId || 'A320', a3d.ui.ocPop === 'fleet', 'a3d-oc-land-only'));
  }
  items.push(ocBtn('a3d-oc-set', '⚙', t('設定', 'Cài đặt', 'Settings'), a3d.ui.settings, 'a3d-oc-land-only'));
  if (a3d.expanded) items.push(ocBtn('a3d-oc-bar', '☰', t('ツール', 'Công cụ', 'Tools'), a3d.ui.bar !== false));
  const views = onStageViewList(isFlight, isDrive);
  const fleetIds = Object.keys(AIRCRAFT_PROFILES);
  return `
    <div class="a3d-oc ${open ? '' : 'collapsed'}" id="a3d-oc">
      <div class="a3d-oc-pop ${a3d.ui.ocPop === 'views' && open ? 'open' : ''}" id="a3d-oc-pop">
        ${views.map(id => `<button class="a3d-oc-chip ${a3d.camMode === id ? 'on' : ''} ${isDrive || BASIC_VIEWS.includes(id) ? '' : 'pro-only'}" data-ocvp="${id}">${viewLabel(id)}</button>`).join('')}
      </div>
      ${isFlight ? `<div class="a3d-oc-pop ${a3d.ui.ocPop === 'fleet' && open ? 'open' : ''}" id="a3d-oc-fleet-pop">
        ${fleetIds.map(fid => `<button class="a3d-oc-chip ${a3d.fleetAircraftId === fid ? 'on' : ''}" data-ocfleet="${fid}">✈ ${fid}</button>`).join('')}
      </div>` : ''}
      <div class="a3d-oc-rail">
        <div class="a3d-oc-items">${items.join('')}</div>
        <button class="a3d-oc-handle" id="a3d-oc-handle" aria-label="${open ? t('閉じる', 'Thu gọn', 'Hide') : t('操作パネル', 'Mở nút điều khiển', 'Show controls')}">${open ? '›' : '‹ 🎛'}</button>
      </div>
    </div>`;
}
function setImmersive(on) {
  a3d.expanded = on;
  document.body.classList.toggle('a3d-immersive', on);
  try {
    if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  } catch (e) { /* iPhone Safari has no Fullscreen API: CSS full-screen only */ }
  renderAirport3dUI();
}
function wireOnStageControls() {
  const $ = id => document.getElementById(id);
  const sb = $('a3d-stage-box');
  const oc = $('a3d-oc');
  if (!sb || !oc) return;
  const rerender = () => { saveOcPrefs(); renderAirport3dUI(); };
  // Smart dimming: the rail fades after a few idle seconds so it never hides the scene, and wakes on any touch
  const wake = () => { oc.classList.remove('dim'); clearTimeout(wireOnStageControls._t); wireOnStageControls._t = setTimeout(() => { if (!a3d.ui.ocPop) oc.classList.add('dim'); }, 4500); };
  sb.addEventListener('pointerdown', wake, { passive: true });
  oc.addEventListener('pointerenter', wake);
  wake();
  // T07 Part A: update on-stage controls IN-PLACE (never call renderAirport3dUI() which destroys WebGL canvas!)
  $('a3d-oc-handle').onclick = () => {
    a3d.ui.oc = a3d.ui.oc === false;
    a3d.ui.ocPop = null;
    saveOcPrefs();
    oc.classList.toggle('collapsed', a3d.ui.oc === false);
    const pop = $('a3d-oc-pop'); if (pop) pop.classList.remove('open');
    const fpop = $('a3d-oc-fleet-pop'); if (fpop) fpop.classList.remove('open');
    $('a3d-oc-handle').textContent = a3d.ui.oc === false ? '‹ 🎛' : '›';
  };
  $('a3d-oc-full').onclick = () => setImmersive(!a3d.expanded);
  $('a3d-oc-views').onclick = () => {
    a3d.ui.ocPop = a3d.ui.ocPop === 'views' ? null : 'views';
    const pop = $('a3d-oc-pop'); if (pop) pop.classList.toggle('open', a3d.ui.ocPop === 'views');
    const fpop = $('a3d-oc-fleet-pop'); if (fpop) fpop.classList.remove('open');
    $('a3d-oc-views').classList.toggle('on', a3d.ui.ocPop === 'views');
    const fb = $('a3d-oc-fleet'); if (fb) fb.classList.remove('on');
  };
  oc.querySelectorAll('[data-ocvp]').forEach(b => {
    b.onclick = () => {
      setA3dViewpoint(b.dataset.ocvp);
      a3d.ui.ocPop = null;
      const pop = $('a3d-oc-pop'); if (pop) pop.classList.remove('open');
      $('a3d-oc-views').classList.remove('on');
    };
  });
  $('a3d-oc-map').onclick = () => {
    a3d.ui.map = !a3d.ui.map;
    $('a3d-oc-map').classList.toggle('on', a3d.ui.map);
    const mb = $('a3d-minimap-box'); if (mb) mb.classList.toggle('hidden', !a3d.ui.map);
    const tm = $('a3d-toggle-map'); if (tm) tm.classList.toggle('btn-primary', a3d.ui.map);
  };
  const c = $('a3d-oc-couple'); if (c) c.onclick = () => { toggleCoupleDolly(); };
  const y = $('a3d-oc-yubi'); if (y) y.onclick = () => triggerYubikoshi((a3d.veh.speed || 0) < -0.1 || a3d.keys.down ? 'rev' : 'fwd');
  const pd = $('a3d-oc-pad'); if (pd) pd.onclick = () => {
    a3d.ui.pad = a3d.ui.pad === false;
    saveOcPrefs();
    pd.classList.toggle('on', a3d.ui.pad !== false);
    const dp = $('a3d-free-hud'); if (dp && a3d.camMode !== 'free') dp.style.display = a3d.ui.pad !== false ? 'flex' : 'none';
  };
  const pl = $('a3d-oc-play'); if (pl) pl.onclick = () => {
    const b = $('a3d-flight-play'); if (b) b.click();
    pl.classList.toggle('on', a3d.flightPlaying);
    const ic = pl.querySelector('.a3d-oc-ic'); if (ic) ic.textContent = a3d.flightPlaying ? '⏸' : '▶';
    const lb = pl.querySelector('.a3d-oc-lb'); if (lb) lb.textContent = a3d.flightPlaying ? t('停止', 'Dừng', 'Pause') : t('再生', 'Chạy', 'Play');
  };
  const nx = $('a3d-oc-next'); if (nx) nx.onclick = () => { const b = $('a3d-flight-next'); if (b) b.click(); };
  const sp = $('a3d-oc-spd'); if (sp) sp.onclick = () => {
    const b = $('a3d-flight-spd'); if (b) b.click();
    const ic = sp.querySelector('.a3d-oc-ic'); if (ic) ic.textContent = `${a3d.flightSpeed}x`;
  };
  const fl = $('a3d-oc-fleet'); if (fl) fl.onclick = () => {
    a3d.ui.ocPop = a3d.ui.ocPop === 'fleet' ? null : 'fleet';
    const fpop = $('a3d-oc-fleet-pop'); if (fpop) fpop.classList.toggle('open', a3d.ui.ocPop === 'fleet');
    const pop = $('a3d-oc-pop'); if (pop) pop.classList.remove('open');
    fl.classList.toggle('on', a3d.ui.ocPop === 'fleet');
    $('a3d-oc-views').classList.remove('on');
  };
  oc.querySelectorAll('[data-ocfleet]').forEach(b => {
    b.onclick = () => {
      a3d.fleetAircraftId = b.dataset.ocfleet;
      a3d.ui.ocPop = null;
      const fpop = $('a3d-oc-fleet-pop'); if (fpop) fpop.classList.remove('open');
      if (fl) { fl.classList.remove('on'); const lb = fl.querySelector('.a3d-oc-lb'); if (lb) lb.textContent = a3d.fleetAircraftId; }
      const sel = $('a3d-fleet-sel'); if (sel) sel.value = a3d.fleetAircraftId;
      oc.querySelectorAll('[data-ocfleet]').forEach(x => x.classList.toggle('on', x.dataset.ocfleet === a3d.fleetAircraftId));
    };
  });
  const st = $('a3d-oc-set'); if (st) st.onclick = () => {
    a3d.ui.settings = !a3d.ui.settings;
    a3d.ui.views = false;
    st.classList.toggle('on', a3d.ui.settings);
    const ds = $('a3d-drawer-settings'); if (ds) ds.classList.toggle('open', a3d.ui.settings);
    const dv = $('a3d-drawer-views'); if (dv) dv.classList.remove('open');
  };
  const br = $('a3d-oc-bar'); if (br) br.onclick = () => {
    a3d.ui.bar = a3d.ui.bar === false;
    saveOcPrefs();
    br.classList.toggle('on', a3d.ui.bar !== false);
    const mc = document.querySelector('#screen-airport3d .a3d-main-card');
    if (mc) mc.classList.toggle('bar-hidden', a3d.expanded && a3d.ui.bar === false);
  };
}
if (typeof window !== 'undefined' && !window.__a3dImmersiveWired) {
  window.__a3dImmersiveWired = true;
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && a3d.expanded && appState.activeModule === 'airport3d') { a3d.expanded = false; document.body.classList.remove('a3d-immersive'); renderAirport3dUI(); } });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && a3d.expanded) setImmersive(false); });
}

// Views shown to beginners (Pro shows every camera)
const BASIC_VIEWS = ['flight_follow', 'free', 'marshal_rear', 'marshaller', 'pilot', 'orbit', 'top', 'gse_cab'];

// Collapsible side panel whose open/closed state survives re-renders
function panel(id, title, body, defaultOpen = true) {
  const open = a3d.ui.panels[id] !== undefined ? a3d.ui.panels[id] : defaultOpen;
  return `<details class="a3d-panel card" data-panel="${id}" ${open ? 'open' : ''}><summary>${title}</summary><div class="a3d-panel-body">${body}</div></details>`;
}

// ---- Marshaller lead-in drill: the aircraft reacts to the trainee's hand signals ----
const STOP_Z = 10; // aircraft reference point at the Spot 7 stop bar
export function startMarshalDrill() {
  const md = a3d.marshalDrill;
  md.active = true;
  md.x = (Math.random() - 0.5) * 3.2;          // starts slightly off the lead-in line
  md.z = STOP_Z - 45;
  md.heading = Math.PI / 2 + (Math.random() - 0.5) * 0.1;
  md.v = 0; md.moved = false; md.result = null; md.t = 0;
  a3d.subtab = 'flight';
  a3d.flightPlaying = false;
  a3d.flightPhaseIdx = 1;
  a3d.flightProgress = 0.95;
  a3d.marshallerDemoSignal = null;
  a3d.camMode = 'marshal_rear';
}
export function stopMarshalDrill() {
  a3d.marshalDrill.active = false;
  a3d.marshallerDemoSignal = null;
}
function updateMarshalDrill(dt) {
  const md = a3d.marshalDrill;
  if (!md.active || md.result) return;
  md.t += dt;
  const sig = a3d.marshallerDemoSignal;
  let vT = 0, decel = 0.6, yaw = 0;
  if (sig === 'm_straight') vT = 2.4;              // ≈ 9 km/h — brisk walking pace
  else if (sig === 'm_slow') vT = 0.9;
  else if (sig === 'm_left') { vT = Math.max(1.0, Math.min(md.v, 1.6)); yaw = -1; }  // pilot's left = toward +X (port)
  else if (sig === 'm_right') { vT = Math.max(1.0, Math.min(md.v, 1.6)); yaw = 1; }
  else if (sig === 'm_emerg_stop') decel = 2.2;
  const accel = 0.35;
  md.v = md.v < vT ? Math.min(vT, md.v + accel * dt) : Math.max(vT, md.v - decel * dt);
  md.heading += yaw * (md.v / 24) * dt;          // nose-wheel steering, ~24m turn radius
  md.x += Math.cos(md.heading) * md.v * dt;
  md.z += Math.sin(md.heading) * md.v * dt;
  if (md.v > 0.3) md.moved = true;
  const overshoot = md.z - STOP_Z;
  const lat = Math.abs(md.x);
  const finish = (ok, codeJa, codeVi, codeEn) => {
    md.result = { ok, stopErr: overshoot, lat, hdg: Math.abs((md.heading - Math.PI / 2) * 57.3), ja: codeJa, vi: codeVi, en: codeEn };
    logA3d(ok ? 'ok' : 'danger', codeJa, codeVi, codeEn);
    if (ok) { a3dAudio.playChirp(); appState.marshalDrillPassed = true; saveState(); }
    else a3dAudio.playCrash(0.4);
    if (typeof window !== 'undefined' && window.__reportShiftTaskResult) {
      const mScore = ok ? (Math.abs(overshoot) <= 0.5 ? 100 : 85) : 35;
      const severe = overshoot > 3.0 ? { ja: 'マーシャリング誘導で停止線を3m以上超過（接触危険）', vi: 'Dẫn máy bay vượt vạch dừng hơn 3m (nguy cơ va chạm PBB/GSE)', en: 'Aircraft overran stop bar by >3m during marshalling (collision risk)' } : null;
      window.__reportShiftTaskResult('airport3d', 'flight', mScore, ok ? 0 : 1, severe);
    }
    renderAirport3dUI();
  };
  if (overshoot > 3.0) return finish(false, '停止線を3m以上超過！PBB・GSEと接触の危険', 'Vượt vạch dừng hơn 3m! Nguy cơ đâm PBB/GSE', 'Overran the stop bar by >3m — PBB/GSE collision risk');
  if (lat > 4.0) return finish(false, '誘導線から4m以上逸脱！翼端と障害物に注意', 'Lệch vạch dẫn hơn 4m! Nguy cơ đầu cánh va chạm', 'Drifted >4m off the lead-in line — wingtip clearance lost');
  if (md.moved && md.v < 0.02 && (sig === 'm_stop' || sig === 'm_emerg_stop')) {
    const good = Math.abs(overshoot) <= 0.5 && lat <= 0.6;
    const okish = Math.abs(overshoot) <= 1.5 && lat <= 1.2;
    if (good) finish(true, '完璧！停止線ぴったりに停止', 'Hoàn hảo! Dừng đúng vạch dừng', 'Perfect! Stopped right on the stop bar');
    else if (okish) finish(true, '合格：停止位置の誤差は許容範囲', 'Đạt: sai lệch vị trí dừng trong giới hạn cho phép', 'Pass: stop position within tolerance');
    else finish(false, overshoot < 0 ? '手前で停止しすぎ：PBBが届きません' : '停止位置ずれ：再誘導が必要', overshoot < 0 ? 'Dừng quá sớm: PBB không với tới cửa' : 'Dừng lệch vị trí: phải dẫn lại', overshoot < 0 ? 'Stopped too short — the PBB cannot reach' : 'Off position — re-marshal required');
  }
}

export function openA3dSubtab(tab = 'flight') {
  a3d.subtab = ['flight', 'drive', 'ops3d'].includes(tab) ? tab : 'flight';
  if (a3d.subtab !== 'flight') stopMarshalDrill();
  if (a3d.subtab === 'ops3d') { a3d.camMode = 'orbit'; a3d.cam = { tx: NGO_STAND7_X, ty: 3, tz: 12, dist: 46, yaw: -0.55, pitch: 0.42 }; }
  else if (a3d.subtab === 'drive') a3d.camMode = 'chase';
  else if (!a3d.marshalDrill.active) a3d.camMode = 'flight_follow';
  renderAirport3dUI();
}

export function renderAirport3dUI() {
  loadOcPrefs();
  const mount = document.getElementById('airport3d-mount');
  if (!mount) return;
  const isFlight = a3d.subtab === 'flight';
  const isDrive = a3d.subtab === 'drive';
  const isOps3d = a3d.subtab === 'ops3d';
  const m = A3D_MISSIONS.find(x => x.id === a3d.missionId) || A3D_MISSIONS[0];
  const fac = A3D_FACILITIES.find(f => f.id === a3d.selectedFacility) || A3D_FACILITIES[0];
  const curVp = A3D_VIEWPOINTS.find(v => v.id === a3d.camMode) || A3D_VIEWPOINTS[0];

  const resumeBanner = (appState.a3dResume && !a3d._resumeHandled && isResumableA3dState(appState.a3dResume)) ? `
    <div id="a3d-resume-bar" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 12px;margin-bottom:8px;border-radius:var(--radius-sm);background:var(--bg-surface);border:1.5px solid var(--accent);font-size:13px;">
      <span>🔄 ${t('前回の3Dシミュレーションの続きから再開しますか？', 'Tiếp tục mô phỏng 3D từ vị trí lần trước?', 'Resume 3D simulation where you left off?')} (${appState.a3dResume.fleetAircraftId} · ${appState.a3dResume.subtab === 'flight' ? `Phase ${(appState.a3dResume.flightPhaseIdx || 0) + 1}/10` : appState.a3dResume.subtab})</span>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-sm btn-primary" id="a3d-resume-yes">▶ ${t('再開する', 'Tiếp tục', 'Resume')}</button>
        <button class="btn btn-sm" id="a3d-resume-no">✕ ${t('最初から', 'Từ đầu', 'Fresh start')}</button>
      </div>
    </div>
  ` : '';

  mount.innerHTML = `${resumeBanner}
    <div class="subtabs">
      <button class="subtab ${isFlight ? 'active' : ''}" data-st="flight">${t('1. 離着陸・地上スタッフ連携 (Three.js PBR)', '1. Cất/Hạ cánh & Nhân viên (Three.js PBR)', '1. Flight Cycle & Ground Crew (Three.js PBR)')}</button>
      <button class="subtab ${isDrive ? 'active' : ''}" data-st="drive">${t(`2. NGOセントレア構内運転実習 (${appState.airport3dSolved.length}/3)`, `2. Thực hành Lái xe NGO Centrair (${appState.airport3dSolved.length}/3)`, `2. NGO Centrair Airside Driving (${appState.airport3dSolved.length}/3)`)}</button>
      <button class="subtab ${isOps3d ? 'active' : ''}" data-st="ops3d">${t(`3. 3D直接クリック実習・実技試験 (${appState.exam3dBest !== null ? appState.exam3dBest + 'pt' : '100pt'})`, `3. Click 3D FOD/PBB/Loader & Thi 3D (${appState.exam3dBest !== null ? appState.exam3dBest + 'đ' : '100đ'})`, `3. Direct 3D Raycast Ops & Exam (${appState.exam3dBest !== null ? appState.exam3dBest + 'pt' : '100pt'})`)}</button>
    </div>

    <div class="workspace-grid wide-left a3d-layout ${a3d.ui.landSide ? 'land-side-open' : ''}">
      <div>
        <div class="card a3d-main-card ${a3d.expanded ? 'immersive' : ''} ${a3d.expanded && a3d.ui.bar === false ? 'bar-hidden' : ''}">
          <!-- Compact toolbar: playback / vehicle on the left, view · map · settings drawers on the right -->
          <div class="a3d-toolbar">
            <div class="a3d-toolbar-left">
              ${isFlight ? `
                <button class="btn btn-sm btn-primary" id="a3d-flight-play" title="${t('再生/一時停止', 'Chạy / Dừng', 'Play / Pause')}">${a3d.flightPlaying ? '⏸' : '▶'}</button>
                <button class="btn btn-sm" id="a3d-flight-prev" title="${t('前の段階', 'Giai đoạn trước', 'Previous phase')}">⏮</button>
                <button class="btn btn-sm" id="a3d-flight-next" title="${t('次の段階', 'Giai đoạn sau', 'Next phase')}">⏭</button>
                <button class="btn btn-sm" id="a3d-flight-spd" title="${t('1x = 実時間', '1x = thời gian thật', '1x = real time')}">${a3d.flightSpeed}x</button>
                <select id="a3d-fleet-sel" class="a3d-select">
                  ${Object.values(AIRCRAFT_PROFILES).map(p => `<option value="${p.id}" ${a3d.fleetAircraftId === p.id ? 'selected' : ''}>✈ ${p.id}</option>`).join('')}
                </select>
              ` : (isDrive ? `
                <select id="a3d-ngo-veh-sel" class="a3d-select">
                  <option value="standard" ${a3d.ngoVehMode === 'standard' ? 'selected' : ''}>🚗 ${t('通常GSE (30km/h)', 'GSE thường (30km/h)', 'Standard GSE (30km/h)')}</option>
                  <option value="towing" ${a3d.ngoVehMode === 'towing' ? 'selected' : ''}>🚜 ${t('ドーリー牽引 (15km/h)', 'Kéo Dolly (15km/h)', 'Towing Dollies (15km/h)')}</option>
                  <option value="backing" ${a3d.ngoVehMode === 'backing' ? 'selected' : ''}>🅿 ${t('牽引バック車庫入れ', 'Lùi rơ-moóc vào chuồng', 'Semi-Trailer Reverse Bay')}</option>
                  <option value="high38" ${a3d.ngoVehMode === 'high38' ? 'selected' : ''}>🚛 ${t('全高3.8m超', 'Xe cao >3.8m', 'High Vehicle >3.8m')}</option>
                </select>
                <select id="a3d-dolly-type-sel" class="a3d-select" title="${t('ドーリー種別', 'Loại Dolly', 'Dolly Type')}">
                  ${Object.values(DOLLY_TYPES).map(d => `<option value="${d.id}" ${a3d.dollyType === d.id ? 'selected' : ''}>${t(d.nameJa, d.nameVi, d.nameEn)}</option>`).join('')}
                </select>
                <select id="a3d-dolly-count-sel" class="a3d-select" title="${t('牽引台数', 'Số lượng toa kéo', 'Towed Units Count')}">
                  ${(() => {
                    const maxT = getEffectiveMaxTow(a3d.dollyType, a3d.dollyLoad);
                    if ((a3d.dollyCount || 1) > maxT) a3d.dollyCount = maxT;
                    return Array.from({ length: maxT }, (_, i) => i + 1).map(n =>
                      `<option value="${n}" ${(a3d.dollyCount || 1) === n ? 'selected' : ''}>${n}${t('台', ' toa', 'u')}</option>`
                    ).join('');
                  })()}
                </select>
                <select id="a3d-dolly-load-sel" class="a3d-select" title="${t('積載重量（軽／重）', 'Tải trọng (Nhẹ/Nặng)', 'Load Mass (Light/Heavy)')}">
                  <option value="loaded" ${a3d.dollyLoad === 'loaded' ? 'selected' : ''}>📦 ${t('実車 (重)', 'Đầy tải (Nặng)', 'Loaded (Heavy)')}</option>
                  <option value="empty" ${a3d.dollyLoad === 'empty' ? 'selected' : ''}>🪶 ${t('空車 (軽)', 'Rỗng (Nhẹ)', 'Empty (Light)')}</option>
                </select>
                <span id="a3d-dolly-max-note" style="font-size:12px;color:var(--text-secondary);white-space:nowrap;">
                  ${(() => {
                    const sp = DOLLY_TYPES[a3d.dollyType] || DOLLY_TYPES.ake;
                    const cnt = a3d.coupledDolly ? a3d.coupledDolly.count : (a3d.dollyCount || 1);
                    const grp = (a3d.dollyType === 'bulk' && cnt > 3)
                      ? ` · <strong>${t(`グループA: 1–3 / グループB: 4–${cnt}`, `Nhóm A: 1–3 · Nhóm B: 4–${cnt}`, `Group A: 1–3 · Group B: 4–${cnt}`)}</strong>`
                      : '';
                    return `${t(sp.maxTowSourceJa, sp.maxTowSourceVi, sp.maxTowSourceEn)}${grp}`;
                  })()}
                </span>
                <button class="btn btn-sm ${a3d.coupledDolly ? 'btn-danger-outline' : 'btn-primary'}" id="a3d-btn-couple" title="Key: C">${a3d.coupledDolly ? `⛓‍💥 ${t('切離(C)', 'Tháo(C)', 'Uncouple(C)')}` : `🔗 ${t('連結(C)', 'Nối(C)', 'Couple(C)')}`}</button>
                <button class="btn btn-sm" id="a3d-btn-yubi" title="Key: Y">👉 ${t('指差呼称(Y)', 'Chỉ tay hô(Y)', 'Yoshi!(Y)')}</button>
                <span class="pro-only" style="display:contents;">
                  <button class="btn btn-sm ${a3d.spot101BeaconOn ? 'btn-danger-outline' : ''}" id="a3d-toggle-beacon">S6:${a3d.spot101BeaconOn ? '🔴' : '⚪'}</button>
                  <button class="btn btn-sm ${a3d.ilsRedOn ? 'btn-danger-outline' : ''}" id="a3d-toggle-ils">ILS:${a3d.ilsRedOn ? '🔴' : '⚪'}</button>
                  <button class="btn btn-sm ${a3d.blastActive ? 'btn-danger-outline' : ''}" id="a3d-toggle-blast">#71:${a3d.blastActive ? '🔥' : '⚪'}</button>
                </span>
              ` : `<span class="badge badge-ok">${t('3Dクリック操作', 'Click trực tiếp trên 3D', 'Click directly in 3D')}</span>`)}
            </div>
            <div class="a3d-toolbar-right">
              <button class="btn btn-sm ${a3d.ui.views ? 'btn-primary' : ''}" data-drawer="views" aria-label="${t('視点', 'Góc nhìn', 'Views')}">🎥<span class="a3d-btn-lbl"> ${t('視点', 'Góc nhìn', 'Views')} ▾</span></button>
              <button class="btn btn-sm ${a3d.ui.map ? 'btn-primary' : ''}" id="a3d-toggle-map" aria-label="${t('地図', 'Bản đồ', 'Map')}">🗺<span class="a3d-btn-lbl"> ${t('地図', 'Bản đồ', 'Map')}</span></button>
              <button class="btn btn-sm ${a3d.ui.settings ? 'btn-primary' : ''}" data-drawer="settings" aria-label="${t('設定', 'Cài đặt', 'Settings')}">⚙<span class="a3d-btn-lbl"> ${t('設定', 'Cài đặt', 'Settings')} ▾</span></button>
              <button class="btn btn-sm ${a3d.expanded ? 'btn-primary' : ''}" id="a3d-toggle-expand" title="${t('全画面', 'Toàn màn hình', 'Full screen')}">⛶</button>
              <button class="btn btn-sm a3d-land-panel-btn ${a3d.ui.landSide ? 'btn-primary' : ''}" id="a3d-land-panel-btn" aria-label="${t('パネル', 'Bảng điều khiển', 'Panels')}">☰</button>
            </div>
          </div>

          <div class="a3d-drawer ${a3d.ui.views ? 'open' : ''}" id="a3d-drawer-views">
            <div class="pov-bar">
              ${A3D_VIEWPOINTS.map(vp => `<button class="btn btn-sm ${a3d.camMode === vp.id ? 'btn-primary' : ''} ${BASIC_VIEWS.includes(vp.id) ? '' : 'pro-only'}" data-vp="${vp.id}"><span class="kbd-hint">${vp.key}</span> ${t(vp.ja, vp.vi, vp.en)}</button>`).join('')}
            </div>
          </div>

          <div class="a3d-drawer ${a3d.ui.settings ? 'open' : ''}" id="a3d-drawer-settings">
            <div class="a3d-settings-grid">
              <label class="a3d-set"><span>${t('空港', 'Sân bay', 'Airport')}</span>
                <select id="a3d-airport-sel" class="a3d-select">
                  ${Object.values(A3D_AIRPORTS).map(ap => `<option value="${ap.id}" ${a3d.airportId === ap.id ? 'selected' : ''}>${t(ap.nameJa, ap.nameVi, ap.nameEn || ap.id)}</option>`).join('')}
                </select>
              </label>
              <label class="a3d-set"><span>${t('天候', 'Thời tiết', 'Weather')}</span>
                <select id="a3d-wx-sel" class="a3d-select">
                  <option value="clear" ${a3d.weather === 'clear' ? 'selected' : ''}>☀ ${t('晴天', 'Trời quang', 'Clear')}</option>
                  <option value="rain" ${a3d.weather === 'rain' ? 'selected' : ''}>🌧 ${t('雨天', 'Mưa', 'Rain')}</option>
                  <option value="fog" ${a3d.weather === 'fog' ? 'selected' : ''}>🌫 ${t('濃霧', 'Sương mù', 'Fog')}</option>
                  <option value="snow" ${a3d.weather === 'snow' ? 'selected' : ''}>❄ ${t('積雪', 'Tuyết', 'Snow')}</option>
                </select>
              </label>
              <div class="a3d-set"><span>${t('時間帯', 'Thời điểm', 'Time')}</span>
                <div style="display:flex;gap:4px;">
                  <button class="btn btn-sm ${a3d.timeOfDay === 'day' ? 'btn-primary' : ''}" data-tod="day">☀</button>
                  <button class="btn btn-sm ${a3d.timeOfDay === 'sunset' ? 'btn-primary' : ''}" data-tod="sunset">🌅</button>
                  <button class="btn btn-sm ${a3d.timeOfDay === 'night' ? 'btn-primary' : ''}" data-tod="night">🌙</button>
                </div>
              </div>
              <label class="a3d-set pro-only"><span>${t('ラベル表示', 'Nhãn trên 3D', 'Labels')}</span>
                <select id="a3d-lbl-sel" class="a3d-select">
                  <option value="smart" ${a3d.labelMode === 'smart' ? 'selected' : ''}>Smart</option>
                  <option value="all" ${a3d.labelMode === 'all' ? 'selected' : ''}>${t('全部', 'Tất cả', 'All')}</option>
                  <option value="min" ${a3d.labelMode === 'min' ? 'selected' : ''}>${t('最小', 'Tối giản', 'Minimal')}</option>
                </select>
              </label>
              <label class="a3d-set pro-only"><span>${t('画質', 'Đồ họa', 'Graphics')}</span>
                <select id="a3d-gfx-sel" class="a3d-select">
                  <option value="high" ${a3d.gfxQuality === 'high' ? 'selected' : ''}>${t('高', 'Cao', 'High')}</option>
                  <option value="med" ${a3d.gfxQuality === 'med' ? 'selected' : ''}>${t('中', 'Vừa', 'Medium')}</option>
                  <option value="low" ${a3d.gfxQuality === 'low' ? 'selected' : ''}>${t('軽量', 'Nhẹ', 'Fast')}</option>
                </select>
              </label>
              <label class="a3d-set"><span>${t('運転操作', 'Kiểu lái xe', 'Drive controls')}</span>
                <select id="a3d-ctl-sel" class="a3d-select">
                  <option value="joy" ${a3d.ui.ctl !== 'dpad' ? 'selected' : ''}>🕹 ${t('ジョイスティック', 'Joystick', 'Joystick')}</option>
                  <option value="dpad" ${a3d.ui.ctl === 'dpad' ? 'selected' : ''}>✚ ${t('方向ボタン', 'Nút điều hướng', 'Direction buttons')}</option>
                </select>
              </label>
              <div class="a3d-set"><span>${t('音', 'Âm thanh', 'Sound')}</span>
                <button class="btn btn-sm ${a3d.soundOn ? 'btn-primary' : ''}" id="a3d-toggle-sound">${a3d.soundOn ? '🔊' : '🔇'}</button>
              </div>
              <div class="a3d-set"><span>${t('診断HUD', 'Số đo FPS', 'Diag HUD')}</span>
                <button class="btn btn-sm" id="a3d-toggle-diag" aria-label="${t('診断HUD切替', 'Bật/tắt Số đo FPS', 'Toggle Diag HUD')}">OFF</button>
              </div>
            </div>
          </div>

          <div class="airport3d-stage ${a3d.ui.hudInfo ? 'hud-info-open' : ''}" id="a3d-stage-box">
            <canvas id="airport3d-gl"></canvas>
            <canvas id="airport3d-hud2d"></canvas>
            <div class="a3d-vignette" aria-hidden="true"></div>
            <button class="a3d-land-exit-btn" id="a3d-land-exit-btn" aria-label="${t('メニュー・戻る', 'Menu / Quay lại', 'Menu / Exit')}">☰</button>
            <div class="a3d-minimap-wrap ${a3d.ui.map ? '' : 'hidden'} ${a3d.ui.mapBig ? 'big' : ''}" id="a3d-minimap-box" title="${t('タップ：拡大／全体切替', 'Chạm: phóng to / toàn đảo', 'Tap: zoom / island')}">
              <canvas id="a3d-minimap"></canvas>
            </div>
            <div class="raycast-toast" id="a3d-raycast-toast"></div>
            <div id="a3d-incident-overlay" class="a3d-incident-dock" style="display:none;"></div>
            <div class="hud-top">
              <div style="display:flex;gap:6px;align-items:center;">
                <div class="hud-pill" id="a3d-ap-name-pill" style="cursor:pointer;user-select:none;pointer-events:auto;" title="${t('5回タップで診断HUD切替', 'Chạm 5 lần để bật/tắt HUD chẩn đoán', 'Tap 5× to toggle Diag HUD')}">${(A3D_AIRPORTS[a3d.airportId] || A3D_AIRPORTS.NGO).id}</div>
                <div class="hud-pill ok" id="a3d-hud-zone">THREE.JS</div>
              </div>
              <div class="a3d-hud-right" style="display:flex;gap:6px;">
                <div class="hud-pill" id="a3d-hud-spd">0 km/h</div>
                <div class="hud-pill a3d-hud-secondary" id="a3d-hud-score">0%</div>
                <button class="a3d-hud-info-btn" id="a3d-hud-info-btn" aria-label="HUD Info">ⓘ</button>
              </div>
            </div>
            <div id="a3d-diag-hud" style="display:none;position:absolute;left:10px;bottom:10px;z-index:25;background:rgba(15,23,42,0.88);color:#e2e8f0;border:1px solid rgba(148,163,184,0.35);border-radius:8px;padding:6px 9px;font-family:var(--font-mono);font-size:11px;line-height:1.45;pointer-events:auto;">
              <span id="a3d-diag-text">fps -- · dc -- · tri -- · ctx 0/0 · ag --</span>
              <button class="btn btn-sm" id="a3d-diag-copy" style="margin-left:8px;padding:2px 7px;font-size:10.5px;">${t('コピー', 'Sao chép', 'Copy')}</button>
            </div>
            <div class="hud-banner">
              <div class="hud-pill pro-only a3d-hud-secondary" id="a3d-vp-desc" style="font-family:var(--font-sans);font-size:11.5px;">
                [${curVp.key}] ${t(curVp.ja, curVp.vi, curVp.en)} — ${t(curVp.descJa, curVp.descVi, curVp.descEn)}
              </div>
              <button class="btn btn-sm btn-primary" id="a3d-return-vp" style="display:${a3d.camMode === 'orbit' && a3d.prevCamMode && a3d.prevCamMode !== 'orbit' ? 'inline-flex' : 'none'};pointer-events:auto;margin-left:6px;">↺ ${t('元の視点へ', 'Về góc đã chọn', 'Back to view')}</button>
            </div>
            <div id="a3d-fade-overlay" class="a3d-fade-overlay"></div>
            ${isDrive ? `
              <div class="a3d-quickplace-pop" id="a3d-quickplace-pop" style="display:${a3d.quickPlaceOpen ? '' : 'none'}">
                <div class="a3d-qp-head">
                  <span>📍 ${t('GSEクイック配置', 'Đặt nhanh GSE', 'Quick-Place GSE')}</span>
                  <button class="btn btn-sm" id="a3d-qp-close" style="min-width:36px;min-height:36px;">✕</button>
                </div>
                <div class="a3d-qp-list">
                  <button class="a3d-qp-item a3d-qp-spot" data-qp="spot_standby">
                    <strong>🅿 ${t('現在のスポット待機位置', 'Vị trí chờ của Spot đang chơi', 'Current Spot Standby')}</strong>
                    <span>ESA / Standby (${a3d.activeSpotId || 'Spot 7'})</span>
                  </button>
                  ${NGO_GSE_QUICK_POINTS.map(p => `
                    <button class="a3d-qp-item" data-qp="${p.id}">
                      <strong>${p.label[appState.lang] || p.label.vi || p.label.en}</strong>
                      <span>${p.id} · (${p.x}, ${p.z})</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
            ${renderOnStageControls(isFlight, isDrive)}
            <div class="a3d-free-hud ${isDrive && a3d.camMode !== 'free' ? `a3d-drive-joy-hud ctl-${a3d.ui.ctl === 'dpad' ? 'dpad' : 'joy'}` : ''}" id="a3d-free-hud" style="display:${(a3d.camMode === 'free' || (isDrive && a3d.ui.pad !== false)) ? 'flex' : 'none'};">
              ${isDrive && a3d.camMode !== 'free' ? renderDriveStick() : `<div class="a3d-free-joy" id="a3d-free-joy" aria-label="${t('移動ジョイスティック', 'Joystick di chuyển', 'Move Joystick')}"><div class="a3d-free-knob" id="a3d-free-knob"></div></div>`}
              ${a3d.camMode === 'free' ? `
                <div class="a3d-free-btns">
                  <button class="btn btn-sm" id="a3d-free-mode-btn" title="${t('徒歩/ドローン切替 (F)', 'Đổi Đi bộ / Drone (F)', 'Toggle Walk / Drone (F)')}">${a3d.freeCam.mode === 'walk' ? '🚶' : '🚁'}</button>
                  <button class="btn btn-sm" id="a3d-free-up" aria-label="Up">▲</button>
                  <button class="btn btn-sm" id="a3d-free-dn" aria-label="Down">▼</button>
                </div>
              ` : `
                <div class="a3d-drv-btns" id="a3d-drv-btns">
                  <button class="a3d-drv-btn a3d-drv-brake" id="a3d-drv-brake" aria-label="${t('ブレーキ', 'Phanh', 'Brake')}">🛑<span>${t('ブレーキ', 'Phanh', 'Brake')}</span></button>
                  <button class="a3d-drv-btn ${a3d.driveGear === 'R' ? 'a3d-drv-rev' : ''}" id="a3d-drv-gear" aria-label="${t('ギア R/D', 'Số R/D', 'Gear R/D')}">⚙️<span>${a3d.driveGear === 'R' ? 'R' : 'D'}</span></button>
                  <button class="a3d-drv-btn ${a3d.coupledDolly ? 'a3d-drv-active' : ''}" id="a3d-drv-couple" title="${t('長押しで後方3台切離', 'Nhấn giữ để tháo 3 toa cuối', 'Hold to detach last 3')}">🔗<span>${a3d.coupledDolly ? `${a3d.coupledDolly.count}/6` : t('連結/切離', 'Nối/Tháo', 'Couple')}</span></button>
                  <button class="a3d-drv-btn" id="a3d-drv-quick">📍<span>${t('配置', 'Đặt nhanh', 'Quick')}</span></button>
                  <button class="a3d-drv-btn" id="a3d-drv-cam">🎥<span>${t('視点', 'Camera', 'Cam')}</span></button>
                </div>
              `}
            </div>
          </div>

          ${isFlight ? `<div class="phase-strip" id="a3d-phase-strip"></div><div class="radio-bar pro-only" id="a3d-radio-bar"></div>` : ''}
        </div>
      </div>

      <div class="a3d-side">
        ${isFlight ? `
          ${panel('marshal', `🚧 ${t('マーシャリング誘導 実習', 'Tập dẫn tàu bằng tín hiệu tay (Marshaller)', 'Marshalling Lead-in Drill')}`, `
            <div class="drill-box">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                <button class="btn btn-sm ${a3d.marshalDrill.active ? '' : 'btn-primary'}" id="a3d-drill-start">${a3d.marshalDrill.active ? '↺ ' + t('やり直し', 'Làm lại', 'Restart') : '🎮 ' + t('誘導実習を開始', 'Bắt đầu tập dẫn tàu', 'Start lead-in drill')}</button>
                ${a3d.marshalDrill.active ? `<button class="btn btn-sm" id="a3d-drill-stop">✕ ${t('終了', 'Thoát', 'Exit')}</button>` : ''}
                <button class="btn btn-sm ${a3d.camMode === 'marshal_rear' ? 'btn-primary' : ''}" id="a3d-focus-marsh">🧍 ${t('後方視点', 'Nhìn sau lưng', 'Rear view')}</button>
              </div>
              <div class="drill-help">${a3d.marshalDrill.active
                ? t('合図を押すと航空機が反応します。停止線（黄T字）ぴったりに止めましょう。', 'Bấm tín hiệu — máy bay sẽ phản ứng theo. Dừng mũi bánh đúng vạch dừng (chữ T vàng).', 'Press a signal — the aircraft responds. Stop the nose gear exactly on the yellow stop bar.')
                : t('「開始」で航空機が停止線の約45m手前で待機します。後方視点で腕の動きと機体の反応を確認。', 'Bấm "Bắt đầu": máy bay chờ cách vạch dừng ~45m. Dùng góc "Nhìn sau lưng" để thấy tay Marshaller và máy bay phản ứng.', 'Press Start: the aircraft waits ~45m before the stop bar. Use the rear view to watch the arm signals and the aircraft response.')}</div>
              <div id="a3d-drill-live" class="drill-live"></div>
            </div>
            <div class="marshal-sig-grid" style="display:flex;gap:5px;flex-wrap:wrap;">
              ${[
                [null, '🔄', t('自動連動', 'Tự động theo pha', 'Auto Sync')],
                ['m_straight', '⬆', t('1. 直進', '1. Đi thẳng', '1. Straight')],
                ['m_left', '⬅', t('2. 左折', '2. Rẽ trái', '2. Turn Left')],
                ['m_right', '➡', t('3. 右折', '3. Rẽ phải', '3. Turn Right')],
                ['m_slow', '🐢', t('4. 減速', '4. Giảm tốc', '4. Slow Down')],
                ['m_stop', '✋', t('5. 停止', '5. Dừng lại', '5. Stop')],
                ['m_emerg_stop', '🛑', t('6. 緊急停止', '6. Dừng khẩn cấp', '6. Emerg Stop')],
                ['m_chocks', '🧱', t('7. 輪止め設置', '7. Chèn bánh', '7. Chocks In')],
                ['m_allclear', '✅', t('8. 出発OK', '8. An toàn / OK', '8. All Clear')]
              ].map(([sid, ico, lbl]) => `<button class="btn btn-sm sig-btn ${a3d.marshallerDemoSignal === sid ? 'btn-primary' : ''}" data-msig="${sid || ''}"><span class="marshal-sig-ico">${ico}</span><span>${lbl}</span></button>`).join('')}
            </div>
          `, true)}
          ${panel('roles', `👷 ${t('地上スタッフ担当役割', 'Vai trò Nhân viên Mặt đất', 'Ground Crew Roles')}`, `<div id="a3d-flight-roles-panel"></div>`, appState.userLevel === 'pro')}
        ` : (isOps3d ? `
          ${panel('handson', `🖱 ${t('3D直接クリック ＆ 実技検定', 'Thao tác 3D trực tiếp & Thi 100đ', 'Direct 3D Ops & 100pt Exam')}`, `<div id="a3d-handson-panel"></div>`, true)}
        ` : `
          ${panel('drive', `🚜 ${t('NGO構内運転 実習', 'Bài tập lái xe NGO', 'NGO Driving Drills')}`, `
            <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">
              ${[
                ['SC5', t('🅿 SC5: トレーラー牽引バック車庫入れ実習（大型牽引・逆ハンドル練習）', '🅿 SC5: Luyện kéo rơ-moóc lùi vô chuồng BAY 01 (Như lái xe đầu kéo — đánh lái ngược)', '🅿 SC5: Semi-Trailer Reverse Bay Parking Drill (Articulated Counter-Steer)')],
                ['SC6', t('🧹 SC6: 空ドーリー回収・集積ミッション（8台・上限厳守）', '🧹 SC6: Nhiệm vụ Dọn Dolly rỗng (Gom 8 xe về Bãi Dolly)', '🧹 SC6: Empty Dolly Sweep Mission (Collect 8 to Dolly Pool)')],
                ['SC1', t('SC1: 航空機プッシュバック・自走アウト待機（地上監視員の停止合図）', 'SC1: Máy bay sắp đẩy lùi / tự chạy ra — Dừng chờ hiệu lệnh Giám sát viên', 'SC1: Aircraft Pushback / Self-Taxi-Out — Hold for Ground Spotter')],
                ['SC2', t('SC2: サービスレーン横断・通過後100mブラスト待機', 'SC2: Băng qua Service Lane — Đợi tàu bay đi xa ≥100m tránh Jet Blast', 'SC2: Service Lane Crossing — Wait ≥100m Behind Passing Aircraft')],
                ['SC3', t('SC3: 24時間エンジン試運転（チョーク有＋赤灯）＆ #71ブラスト警戒', 'SC3: Thử nổ động cơ 24h (còn chèn bánh + đèn đỏ) & Cảnh báo #71', 'SC3: 24h Engine Run-Up (Chocks In + Red Beacon) & #71 Blast Caution')],
                ['SC4', t('SC4: 全高3.8m超迂回・消防所赤回転灯・場周道路ILS赤灯', 'SC4: Xe cao >3.8m vòng mũi Center Pier, Trạm cứu hỏa & Đèn đỏ ILS', 'SC4: High Vehicle >3.8m Detour, Fire Station & Perimeter ILS Red Lamp')]
              ].map(([scid, lbl]) => `<button class="btn btn-sm ${a3d.ngoDriveScenario === scid ? 'btn-primary' : ''}" data-ngosc="${scid}" style="justify-content:flex-start;text-align:left;height:auto;padding:7px 10px;">${lbl}</button>`).join('')}
            </div>
            ${a3d.ngoDriveScenario === 'SC5' || a3d.ngoVehMode === 'backing' ? `
              <div style="padding:10px;border-radius:8px;border:1.5px solid var(--accent);background:var(--surface-2);margin-bottom:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                  <strong style="font-size:12.5px;">🅿 ${t('牽引バック車庫入れモニター (BAY 01)', 'Đồng hồ Lùi Chuồng Xe Đầu Kéo (BAY 01)', 'Trailer Backing Telemetry (BAY 01)')}</strong>
                  <div style="display:flex;gap:4px;flex-wrap:wrap;">
                    <button class="btn btn-sm ${a3d.camMode === 'backing' ? 'btn-primary' : ''}" id="a3d-bk-cam-3q">🎥 ${t('斜め後方', 'Góc lùi', 'Backing')}</button>
                    <button class="btn btn-sm ${a3d.camMode === 'top' ? 'btn-primary' : ''}" id="a3d-bk-cam-top">🦅 ${t('真上', 'Từ trên', 'Top')}</button>
                    <button class="btn btn-sm ${a3d.camMode === 'gse_cab' ? 'btn-primary' : ''}" id="a3d-bk-cam-cab">🪞 ${t('運転席', 'Cabin', 'Cab')}</button>
                    <button class="btn btn-sm" id="a3d-bk-reset">↺ ${t('やり直し', 'Đặt lại', 'Reset')}</button>
                  </div>
                </div>
                <div id="a3d-backing-live">
                  <div class="alert alert-info" style="margin:0;padding:7px 9px;font-size:12px;">
                    ${t('▼（S）で後退しながら◀/▶（A/D）で逆ハンドル操作：左に切ると荷台後端は右へ、右に切ると左へ曲がります！',
                        'Nhấn ▼ (S) để LÙI kết hợp ◀/▶ (A/D) đánh lái ngược: đánh TRÁI (◀) đuôi moóc bẻ sang PHẢI, đánh PHẢI (▶) đuôi moóc bẻ sang TRÁI — phanh dừng gọn trong BAY 01!',
                        'Hold ▼ (S) to REVERSE with ◀/▶ (A/D) counter-steering: steer LEFT to kick trailer tail RIGHT, steer RIGHT to kick tail LEFT — stop straight inside BAY 01!')}
                  </div>
                </div>
              </div>
            ` : ''}
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;">
              <span style="font-size:11px;font-weight:700;color:var(--text-secondary);width:100%;">${t('🗺 4.37kmセントレア島 クイック移動 (実寸地区ジャンプ):', '🗺 Nhảy nhanh tới các phân khu Sân bay NGO 4,37km:', '🗺 Quick Jump Across 1:1 4.37km NGO Island:')}</span>
              <button class="btn btn-sm" data-ngojump="dolly">🚜 ${t('ドーリー待機所', 'Bãi Dolly GSE', 'Dolly Staging')}</button>
              <button class="btn btn-sm" data-ngojump="t1">✈ T1 Spot 7</button>
              <button class="btn btn-sm" data-ngojump="pier">🌉 ${t('ピア先端', 'Mũi Pier', 'Pier Tip')}</button>
              <button class="btn btn-sm" data-ngojump="t2">🛫 T2 (#71–80)</button>
              <button class="btn btn-sm" data-ngojump="cargo">📦 Cargo (#101+)</button>
              <button class="btn btn-sm" data-ngojump="ils">🚨 ${t('場周ILS赤灯', 'Vành đai ILS', 'Perimeter ILS')}</button>
            </div>
            <div class="alert alert-warn" style="font-size:12px;margin-bottom:8px;">
              <strong>${t('実車衝突＆COC通報訓練', 'Va chạm vật lý & Quy trình báo COC', 'Collision Physics & COC Protocol')}:</strong>
              ${t('障害物へ接触すると衝撃・反動・衝突音が発生し、現場保存＆COC（0569-38-1500 / 内線3000）通報指示が出ます。',
                  'Đụng chướng ngại vật sẽ có phản lực bật lại, rung camera, âm thanh va chạm và lệnh giữ nguyên hiện trường báo COC (0569-38-1500 / nội bộ 3000).',
                  'Hitting obstacles triggers physical recoil, camera shake, crash audio, and the Centrair COC (0569-38-1500 / Ext. 3000) accident alert.')}
            </div>
            <div id="a3d-log-list" style="max-height:200px;overflow-y:auto;"></div>
        `, true)}
        `)}
      </div>
    </div>
  `;

  const resYes = document.getElementById('a3d-resume-yes');
  if (resYes) resYes.onclick = () => {
    const r = appState.a3dResume;
    a3d._resumeHandled = true;
    a3d._lastResumeSave = performance.now();
    if (r) {
      a3d.subtab = r.subtab || 'flight';
      a3d.flightPhaseIdx = r.flightPhaseIdx ?? 0;
      a3d.flightProgress = r.flightProgress ?? 0;
      a3d.fleetAircraftId = r.fleetAircraftId || 'A320';
      a3d.camMode = r.camMode || 'flight_follow';
      if (r.veh) { a3d.veh.x = r.veh.x; a3d.veh.z = r.veh.z; a3d.veh.heading = r.veh.heading; }
      if (r.missionId) a3d.missionId = r.missionId;
    }
    renderAirport3dUI();
  };
  const resNo = document.getElementById('a3d-resume-no');
  if (resNo) resNo.onclick = () => {
    a3d._resumeHandled = true;
    appState.a3dResume = null;
    saveState();
    const bar = document.getElementById('a3d-resume-bar');
    if (bar) bar.remove();
  };

  mount.querySelectorAll('[data-st]').forEach(b => { b.onclick = () => openA3dSubtab(b.dataset.st); });
  {
    const mb = document.getElementById('a3d-minimap-box');
      if (mb && !mb._wired) {
      mb._wired = true;
      // Tap: local ⇄ whole island. Double-tap: bigger / smaller panel.
      mb.addEventListener('click', () => {
        const cur = a3d.ui.mapZoom || (a3d.subtab === 'flight' ? 'island' : 'local');
        a3d.ui.mapZoom = cur === 'local' ? 'island' : 'local';
        a3d._lastMinimapMs = 0;
      });
      mb.addEventListener('dblclick', () => { a3d.ui.mapBig = !a3d.ui.mapBig; mb.classList.toggle('big', a3d.ui.mapBig); a3d._lastMinimapMs = 0; });
    }

  }
  mount.querySelectorAll('[data-tod]').forEach(b => {
    b.onclick = () => { a3d.timeOfDay = b.dataset.tod; mount.querySelectorAll('[data-tod]').forEach(x => x.classList.toggle('btn-primary', x.dataset.tod === a3d.timeOfDay)); };
  });
  mount.querySelectorAll('[data-vp]').forEach(b => { b.onclick = () => setA3dViewpoint(b.dataset.vp); });

  document.getElementById('a3d-airport-sel').onchange = e => {
    a3d.airportId = e.target.value;
    if (a3d.airportId === 'CTS' && a3d.weather === 'clear') { a3d.weather = 'snow'; document.getElementById('a3d-wx-sel').value = 'snow'; }
  };
  document.getElementById('a3d-wx-sel').onchange = e => { a3d.weather = e.target.value; };
  document.getElementById('a3d-lbl-sel').onchange = e => { a3d.labelMode = e.target.value; };
  document.getElementById('a3d-gfx-sel').onchange = e => { a3d.gfxQuality = e.target.value; };
  document.getElementById('a3d-ctl-sel').onchange = e => { setDriveCtlMode(e.target.value); };
  document.getElementById('a3d-toggle-sound').onclick = () => { a3d.soundOn = !a3d.soundOn; a3dAudio.setEnabled(a3d.soundOn); document.getElementById('a3d-toggle-sound').textContent = a3d.soundOn ? '🔊' : '🔇'; };
  mount.querySelectorAll('[data-drawer]').forEach(b => {
    b.onclick = () => {
      const k = b.dataset.drawer;
      a3d.ui[k] = !a3d.ui[k];
      b.classList.toggle('btn-primary', a3d.ui[k]);
      const d = document.getElementById(`a3d-drawer-${k}`);
      if (d) d.classList.toggle('open', a3d.ui[k]);
    };
  });
  const mapBtn = document.getElementById('a3d-toggle-map');
  if (mapBtn) mapBtn.onclick = () => {
    a3d.ui.map = !a3d.ui.map;
    mapBtn.classList.toggle('btn-primary', a3d.ui.map);
    const mb = document.getElementById('a3d-minimap-box');
    if (mb) mb.classList.toggle('hidden', !a3d.ui.map);
  };
  { const de = document.getElementById('a3d-vp-desc'); if (de) { clearTimeout(setA3dViewpoint._fade); setA3dViewpoint._fade = setTimeout(() => de.classList.add('faded'), 6000); } }
  mount.querySelectorAll('details[data-panel]').forEach(d => {
    d.addEventListener('toggle', () => { a3d.ui.panels[d.dataset.panel] = d.open; });
  });
  document.getElementById('a3d-toggle-expand').onclick = () => setImmersive(!a3d.expanded);
  document.body.classList.toggle('a3d-immersive', !!a3d.expanded);
  wireOnStageControls(mount);
  const hudInfoBtn = document.getElementById('a3d-hud-info-btn');
  if (hudInfoBtn) hudInfoBtn.onclick = () => {
    a3d.ui.hudInfo = !a3d.ui.hudInfo;
    const sb = document.getElementById('a3d-stage-box');
    if (sb) sb.classList.toggle('hud-info-open', a3d.ui.hudInfo);
  };
  // T11 Section 6: Mobile Diagnostic HUD (?diag=1 or 5 consecutive taps on airport name label; default OFF)
  const diagBox = document.getElementById('a3d-diag-hud');
  const diagTxt = document.getElementById('a3d-diag-text');
  const diagCopy = document.getElementById('a3d-diag-copy');
  const diagToggleBtn = document.getElementById('a3d-toggle-diag');
  const apNamePill = document.getElementById('a3d-ap-name-pill');
  const readDiagPref = () => {
    try {
      // T13 F0: Support diag=1 in BOTH location.search (?diag=1#3d) AND location.hash (#3d?diag=1)!
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('diag') === '1') return true;
      const hash = window.location.hash || '';
      const qIdx = hash.indexOf('?');
      if (qIdx >= 0 && new URLSearchParams(hash.slice(qIdx + 1)).get('diag') === '1') return true;
      return localStorage.getItem('a3d_diag_hud') === '1';
    } catch { return false; }
  };
  const writeDiagPref = on => {
    try { localStorage.setItem('a3d_diag_hud', on ? '1' : '0'); } catch {}
  };
  const refreshDiagHud = () => {
    if (!diagBox || !diagTxt) return;
    const d = (typeof window !== 'undefined' && window.__a3dDiag) || {};
    diagTxt.textContent = `${d.fps ?? '--'} fps · ${d.drawCalls ?? '--'} dc · ${d.triangles ?? '--'} tri · ctx ${d.contextLostCount ?? 0}/${d.contextRestoredCount ?? 0} · ${d.agentCount ?? '--'} ag`;
  };
  const setDiagOpen = on => {
    if (diagToggleBtn) {
      diagToggleBtn.textContent = on ? 'ON' : 'OFF';
      diagToggleBtn.classList.toggle('btn-primary', on);
    }
    if (!diagBox) return;
    diagBox.style.display = on ? 'flex' : 'none';
    diagBox.style.alignItems = 'center';
    if (window._a3dDiagTimer) { clearInterval(window._a3dDiagTimer); window._a3dDiagTimer = null; }
    if (on) {
      refreshDiagHud();
      window._a3dDiagTimer = setInterval(refreshDiagHud, 1000);
    }
  };
  setDiagOpen(readDiagPref());
  if (diagToggleBtn) {
    diagToggleBtn.onclick = () => {
      const nextOn = diagBox ? diagBox.style.display === 'none' : !readDiagPref();
      writeDiagPref(nextOn);
      setDiagOpen(nextOn);
    };
  }
  if (apNamePill) {
    let tapCount = 0, tapLast = 0;
    apNamePill.onclick = () => {
      const nowMs = Date.now();
      tapCount = (nowMs - tapLast < 2500) ? tapCount + 1 : 1;
      tapLast = nowMs;
      if (tapCount >= 5) {
        tapCount = 0;
        const nextOn = diagBox && diagBox.style.display === 'none';
        writeDiagPref(nextOn);
        setDiagOpen(nextOn);
      }
    };
  }
  if (diagCopy) {
    diagCopy.onclick = () => {
      const payload = JSON.stringify((typeof window !== 'undefined' && window.__a3dDiag) || {}, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload).then(() => { diagCopy.textContent = '✓'; setTimeout(() => { diagCopy.textContent = t('コピー', 'Sao chép', 'Copy'); }, 1200); }).catch(() => {});
      }
    };
  }
  const landPanelBtn = document.getElementById('a3d-land-panel-btn');
  if (landPanelBtn) landPanelBtn.onclick = () => {
    a3d.ui.landSide = !a3d.ui.landSide;
    landPanelBtn.classList.toggle('btn-primary', a3d.ui.landSide);
    const lay = mount.querySelector('.a3d-layout');
    if (lay) lay.classList.toggle('land-side-open', a3d.ui.landSide);
  };
  const landExitBtn = document.getElementById('a3d-land-exit-btn');
  if (landExitBtn) landExitBtn.onclick = () => {
    const menuBtn = document.getElementById('btn-mobile-menu');
    if (menuBtn) menuBtn.click();
  };

  if (isFlight) {
    document.getElementById('a3d-fleet-sel').onchange = e => { a3d.fleetAircraftId = e.target.value; };
    document.getElementById('a3d-flight-play').onclick = () => { if (a3d.marshalDrill.active) { stopMarshalDrill(); renderAirport3dUI(); return; } a3d.flightPlaying = !a3d.flightPlaying; document.getElementById('a3d-flight-play').textContent = a3d.flightPlaying ? '⏸' : '▶'; };
    document.getElementById('a3d-flight-prev').onclick = () => { stopMarshalDrill(); a3d.flightPhaseIdx = (a3d.flightPhaseIdx + 9) % 10; a3d.flightProgress = 0; renderFlightPhasePanel(); };
    document.getElementById('a3d-flight-next').onclick = () => { stopMarshalDrill(); a3d.flightPhaseIdx = (a3d.flightPhaseIdx + 1) % 10; a3d.flightProgress = 0; renderFlightPhasePanel(); };
    document.getElementById('a3d-flight-spd').onclick = () => { const seq = [1, 2, 4, 8, 0.5]; a3d.flightSpeed = seq[(seq.indexOf(a3d.flightSpeed) + 1) % seq.length]; document.getElementById('a3d-flight-spd').textContent = `${a3d.flightSpeed}x`; };
    const fm = document.getElementById('a3d-focus-marsh');
    if (fm) fm.onclick = () => { setA3dViewpoint('marshal_rear'); renderAirport3dUI(); };
    const ds = document.getElementById('a3d-drill-start');
    if (ds) ds.onclick = () => { startMarshalDrill(); renderAirport3dUI(); };
    const dx = document.getElementById('a3d-drill-stop');
    if (dx) dx.onclick = () => { stopMarshalDrill(); renderAirport3dUI(); };
    mount.querySelectorAll('[data-msig]').forEach(b => {
      b.onclick = () => {
        a3d.marshallerDemoSignal = b.dataset.msig || null;
        // Only switch to marshal_rear if still on default flight_follow; preserve any viewpoint the user explicitly picked
        if (a3d.marshallerDemoSignal && a3d.camMode === 'flight_follow') setA3dViewpoint('marshal_rear');
        mount.querySelectorAll('[data-msig]').forEach(x => x.classList.toggle('btn-primary', (x.dataset.msig || null) === a3d.marshallerDemoSignal));
        mount.querySelectorAll('[data-vp]').forEach(x => x.classList.toggle('btn-primary', x.dataset.vp === a3d.camMode));
        return;
      };
    });
    renderFlightPhasePanel();
  } else if (isOps3d) {
    renderHandsOnPanel();
  } else {
    const tb = document.getElementById('a3d-toggle-beacon');
    if (tb) tb.onclick = () => { a3d.spot101BeaconOn = !a3d.spot101BeaconOn; tb.textContent = `S6:${a3d.spot101BeaconOn ? '🔴' : '⚪'}`; tb.classList.toggle('btn-danger-outline', a3d.spot101BeaconOn); };
    const tv = document.getElementById('a3d-ngo-veh-sel');
    if (tv) {
      tv.onchange = e => {
        a3d.ngoVehMode = e.target.value;
        if (a3d.ngoVehMode === 'backing') {
          resetBackingScenario();
          renderAirport3dUI();
        }
      };
    }
    const dlSel = document.getElementById('a3d-dolly-load-sel');
    if (dlSel) {
      dlSel.onchange = e => {
        a3d.dollyLoad = e.target.value;
        const spec = DOLLY_TYPES[a3d.dollyType] || DOLLY_TYPES.ake;
        const maxT = getEffectiveMaxTow(a3d.dollyType, a3d.dollyLoad);
        if ((a3d.dollyCount || 1) > maxT) {
          const prev = a3d.dollyCount;
          a3d.dollyCount = maxT;
          a3d.dollyChain = null;
          if (a3d.coupledDolly && a3d.coupledDolly.count > maxT) a3d.coupledDolly.count = maxT;
          a3dAudio.playBeep(360, 0.22);
          logA3d(
            'warn',
            `⚠ 実車切替により牽引台数を ${prev}台 → ${maxT}台 へ自動調整しました（${spec.maxTowSourceJa}）`,
            `⚠ Đã tự hạ số toa từ ${prev} → ${maxT} do chuyển sang Đầy tải (${spec.maxTowSourceVi})`,
            `⚠ Auto-clamped towed count ${prev} → ${maxT} for Loaded mode (${spec.maxTowSourceEn})`
          );
          renderAirport3dUI();
          return;
        }
        logA3d(
          'info',
          a3d.dollyLoad === 'loaded' ? '📦 積載モード: 実車（重）— 制動距離延長＆遠心力増大' : '🪶 積載モード: 空車（軽）— 後部ドーリーが振られやすい状態',
          a3d.dollyLoad === 'loaded' ? '📦 Chế độ Đầy tải (Nặng) — Gia tốc chậm, quãng phanh dài hơn' : '🪶 Chế độ Rỗng (Nhẹ) — Đuôi Dolly dễ nảy & quăng hơn khi cua nhanh',
          a3d.dollyLoad === 'loaded' ? '📦 Load Mode: Loaded (Heavy) — Longer braking distance & high inertia' : '🪶 Load Mode: Empty (Light) — Rear dollies whip/fishtail easily in sharp turns'
        );
        renderAirport3dUI();
      };
    }
    const dtSel = document.getElementById('a3d-dolly-type-sel');
    if (dtSel) {
      dtSel.onchange = e => {
        a3d.dollyType = e.target.value;
        const maxT = getEffectiveMaxTow(a3d.dollyType, a3d.dollyLoad);
        if ((a3d.dollyCount || 1) > maxT) a3d.dollyCount = maxT;
        if (a3d.coupledDolly) a3d.coupledDolly.type = a3d.dollyType;
        if (a3d.dollyType === 'semi') {
          a3d.ngoVehMode = 'backing';
          resetBackingScenario();
        } else {
          a3d.ngoVehMode = 'towing';
          a3d.prevHitch = null;
        }
        renderAirport3dUI();
      };
    }
    const dcSel = document.getElementById('a3d-dolly-count-sel');
    if (dcSel) {
      dcSel.onchange = e => {
        const req = Number(e.target.value);
        const spec = DOLLY_TYPES[a3d.dollyType] || DOLLY_TYPES.ake;
        const maxT = getEffectiveMaxTow(a3d.dollyType, a3d.dollyLoad);
        if (req > maxT) {
          a3dAudio.playBeep(320, 0.25);
          logA3d('danger',
            `🚫 牽引上限超過（${req}台 > 上限${maxT}台）：${spec.maxTowSourceJa}`,
            `🚫 Quá giới hạn kéo (${req} toa > tối đa ${maxT} toa): ${spec.maxTowSourceVi}`,
            `🚫 Exceeds max tow limit (${req} > ${maxT}): ${spec.maxTowSourceEn}`
          );
          dcSel.value = String(a3d.dollyCount || Math.min(3, maxT));
          return;
        }
        a3d.dollyCount = req;
        a3d.dollyChain = null;
        a3d.ngoVehMode = a3d.dollyType === 'semi' ? 'backing' : 'towing';
        renderAirport3dUI();
      };
    }
    const swBtn = document.getElementById('a3d-btn-dolly-sweep');
    if (swBtn) swBtn.onclick = () => startDollySweepMission(a3d.dollyType === 'semi' ? 'bulk' : a3d.dollyType);
    const cBtn = document.getElementById('a3d-btn-couple');
    if (cBtn) cBtn.onclick = () => toggleCoupleDolly();
    const yBtn = document.getElementById('a3d-btn-yubi');
    if (yBtn) yBtn.onclick = () => triggerYubikoshi((a3d.veh.speed || 0) < -0.1 || a3d.keys.down ? 'rev' : 'fwd');
    const ti = document.getElementById('a3d-toggle-ils');
    if (ti) ti.onclick = () => { a3d.ilsRedOn = !a3d.ilsRedOn; ti.textContent = `ILS:${a3d.ilsRedOn ? '🔴' : '⚪'}`; ti.classList.toggle('btn-danger-outline', a3d.ilsRedOn); };
    const tbl = document.getElementById('a3d-toggle-blast');
    if (tbl) tbl.onclick = () => { a3d.blastActive = !a3d.blastActive; tbl.textContent = `#71:${a3d.blastActive ? '🔥' : '⚪'}`; tbl.classList.toggle('btn-danger-outline', a3d.blastActive); };
    mount.querySelectorAll('[data-ngosc]').forEach(b => {
      b.onclick = () => {
        const sc = b.dataset.ngosc;
        if (sc === 'SC5') {
          resetBackingScenario();
          renderAirport3dUI();
          return;
        }
        if (sc === 'SC6') {
          startDollySweepMission(a3d.dollyType === 'semi' ? 'bulk' : a3d.dollyType);
          return;
        }
        a3d.ngoDriveScenario = sc;
        if (a3d.ngoVehMode === 'backing') a3d.ngoVehMode = 'standard';
        a3d.ngoScenarioTime = 0;
        a3d.prevHitch = null;
        a3d.vehTrail = [];
        a3d.veh.speed = 0;
        if (a3d.ngoDriveScenario === 'SC1') { a3d.veh.x = -38; a3d.veh.z = -38; a3d.veh.heading = 0; }
        else if (a3d.ngoDriveScenario === 'SC2') { a3d.veh.x = -31; a3d.veh.z = -32; a3d.veh.heading = -Math.PI / 2; }
        else if (a3d.ngoDriveScenario === 'SC3') { a3d.veh.x = -85; a3d.veh.z = -38; a3d.veh.heading = 0; a3d.blastActive = true; }
        else { a3d.veh.x = -12; a3d.veh.z = 50; a3d.veh.heading = 0; a3d.ngoVehMode = 'high38'; a3d.ilsRedOn = true; }
        a3d.trailerHeadings = [a3d.veh.heading, a3d.veh.heading, a3d.veh.heading, a3d.veh.heading, a3d.veh.heading, a3d.veh.heading];
        a3d.camMode = 'chase';
        renderAirport3dUI();
      };
    });
    const bk3q = document.getElementById('a3d-bk-cam-3q');
    if (bk3q) bk3q.onclick = () => { setA3dViewpoint('backing'); renderAirport3dUI(); };
    const bkTop = document.getElementById('a3d-bk-cam-top');
    if (bkTop) bkTop.onclick = () => { setA3dViewpoint('top'); renderAirport3dUI(); };
    const bkCab = document.getElementById('a3d-bk-cam-cab');
    if (bkCab) bkCab.onclick = () => { setA3dViewpoint('gse_cab'); renderAirport3dUI(); };
    const bkRst = document.getElementById('a3d-bk-reset');
    if (bkRst) bkRst.onclick = () => { resetBackingScenario(); renderAirport3dUI(); };
    mount.querySelectorAll('[data-ngojump]').forEach(jb => {
      jb.onclick = () => {
        const dest = jb.dataset.ngojump;
        const qp = id => NGO_GSE_QUICK_POINTS.find(p => p.id === id);
        a3d.veh.speed = 0;
        a3d.prevHitch = null;
        if (dest === 'dolly') { const p = qp('B200'); a3d.veh.x = p.x; a3d.veh.z = p.z; a3d.veh.heading = p.yaw; }
        else if (dest === 't1') { const p = qp('R1_PIER'); a3d.veh.x = p.x; a3d.veh.z = p.z; a3d.veh.heading = p.yaw; }
        else if (dest === 'pier') { a3d.veh.x = -225; a3d.veh.z = -355.5; a3d.veh.heading = Math.PI; }
        else if (dest === 't2') { const p = qp('T2'); a3d.veh.x = p.x; a3d.veh.z = p.z; a3d.veh.heading = p.yaw; }
        else if (dest === 'cargo') { const p = qp('CARGO'); a3d.veh.x = p.x; a3d.veh.z = p.z; a3d.veh.heading = p.yaw; }
        else if (dest === 'ils') { const p = qp('R1_W'); a3d.veh.x = p.x; a3d.veh.z = p.z; a3d.veh.heading = p.yaw; a3d.ilsRedOn = true; }
        a3d.trailerHeadings = [a3d.veh.heading, a3d.veh.heading, a3d.veh.heading, a3d.veh.heading, a3d.veh.heading, a3d.veh.heading];
        a3d.camMode = 'chase';
        renderAirport3dUI();
      };
    });
    mount.querySelectorAll('#a3d-drive-pad .drive-key').forEach(btn => {
      const k = btn.dataset.k;
      const on = e => { e.preventDefault(); a3d.keys[k] = true; btn.classList.add('pressed'); };
      const off = () => { a3d.keys[k] = false; btn.classList.remove('pressed'); };
      btn.onmousedown = on; btn.onmouseup = off; btn.onmouseleave = off; btn.ontouchstart = on; btn.ontouchend = off;
    });
  }

  const retVpBtn = document.getElementById('a3d-return-vp');
  if (retVpBtn) retVpBtn.onclick = () => {
    if (a3d.prevCamMode && a3d.prevCamMode !== 'orbit') setA3dViewpoint(a3d.prevCamMode);
  };

  // Orbit drag (>= 6px threshold so plain click/tap NEVER changes viewpoint) + smooth wheel zoom
  const canvas = document.getElementById('airport3d-gl');
  let pointerDown = false;
  let dragStart = { x: 0, y: 0 };
  canvas.onmousedown = e => {
    pointerDown = true;
    a3d.dragging = false;
    dragStart = { x: e.clientX, y: e.clientY };
    a3d.lastMouse = { x: e.clientX, y: e.clientY };
  };
  canvas.onmousemove = e => {
    if (!pointerDown) return;
    if (!a3d.dragging) {
      if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) < 6) return;
      a3d.dragging = true;
      if (a3d.camMode !== 'free') enterOrbitFromCurrentCamera();
      a3d.lastMouse = { x: e.clientX, y: e.clientY };
      return;
    }
    const dx = e.clientX - a3d.lastMouse.x, dy = e.clientY - a3d.lastMouse.y;
    a3d.lastMouse = { x: e.clientX, y: e.clientY };
    if (a3d.camMode === 'free') {
      a3d.freeCam.yaw -= dx * 0.006;
      a3d.freeCam.pitch = Math.max(-1.35, Math.min(1.35, a3d.freeCam.pitch - dy * 0.005));
    } else {
      a3d.cam.yaw -= dx * 0.008;
      a3d.cam.pitch = Math.max(-1.2, Math.min(1.48, a3d.cam.pitch + dy * 0.006));
    }
  };
  canvas.onmouseup = () => { pointerDown = false; a3d.dragging = false; };
  canvas.onmouseleave = () => { pointerDown = false; a3d.dragging = false; };
  canvas.onwheel = e => {
    e.preventDefault();
    if (a3d.camMode === 'free') {
      a3d.freeCam.speedMul = Math.max(0.3, Math.min(4.0, (a3d.freeCam.speedMul || 1.0) * (e.deltaY < 0 ? 1.15 : 0.87)));
      return;
    }
    if (a3d.subtab === 'drive' && (a3d.camMode === 'chase' || a3d.camMode === 'backing' || a3d.camMode === 'top')) {
      a3d.driveZoom = Math.max(0.55, Math.min(2.6, (a3d.driveZoom || 1.0) + e.deltaY * 0.0012));
      return;
    }
    enterOrbitFromCurrentCamera();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    const maxDist = (typeof window !== 'undefined' && window.innerWidth <= 900) ? 1500 : 3800;
    a3d.cam.dist = Math.max(8, Math.min(maxDist, a3d.cam.dist * factor));
  };

  // T12 J1–J3: Shared touch/mouse joystick for BOTH Free-cam AND GSE Driving (multi-touch via touch.identifier!)
  const fJoy = document.getElementById('a3d-free-joy');
  const fKnob = document.getElementById('a3d-free-knob');
  if (fJoy && fKnob) {
    let activeTouchId = null;
    let mouseDrag = false;
    const setJoy = (cx, cy) => {
      const r = fJoy.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      const maxR = r.width * 0.36;
      const dist = Math.hypot(dx, dy);
      const nx = dist > maxR ? (dx / dist) * maxR : dx;
      const ny = dist > maxR ? (dy / dist) * maxR : dy;
      fKnob.style.transform = `translate(${nx.toFixed(1)}px, ${ny.toFixed(1)}px)`;
      if (a3d.camMode === 'free') {
        a3d.freeCam.joyX = nx / maxR;
        a3d.freeCam.joyY = ny / maxR;
      } else {
        a3d.driveJoyX = nx / maxR;
        a3d.driveJoyY = ny / maxR;
      }
    };
    const resetJoy = () => {
      activeTouchId = null;
      mouseDrag = false;
      fKnob.style.transform = 'translate(0,0)';
      a3d.freeCam.joyX = 0;
      a3d.freeCam.joyY = 0;
      a3d.driveJoyX = 0;
      a3d.driveJoyY = 0;
    };
    fJoy.ontouchstart = e => {
      e.stopPropagation(); e.preventDefault();
      if (activeTouchId === null && e.changedTouches.length) {
        const tch = e.changedTouches[0];
        activeTouchId = tch.identifier;
        setJoy(tch.clientX, tch.clientY);
      }
    };
    fJoy.ontouchmove = e => {
      e.stopPropagation(); e.preventDefault();
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === activeTouchId) {
          setJoy(e.touches[i].clientX, e.touches[i].clientY);
          break;
        }
      }
    };
    fJoy.ontouchend = e => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) { resetJoy(); break; }
      }
    };
    fJoy.ontouchcancel = resetJoy;
    fJoy.onmousedown = e => { e.stopPropagation(); e.preventDefault(); mouseDrag = true; setJoy(e.clientX, e.clientY); };
    window.addEventListener('mousemove', e => { if (mouseDrag) setJoy(e.clientX, e.clientY); });
    window.addEventListener('mouseup', () => { if (mouseDrag) resetJoy(); });
  }

  wireDriveDpad();

  // T12 J1/J3/D5/Q1: Right-side touch drive buttons (Brake, Gear R/D, Couple/Long-press Uncouple 3, Quick-Place, Camera)
  const drvBrake = document.getElementById('a3d-drv-brake');
  if (drvBrake) {
    const onB = e => { e.stopPropagation(); e.preventDefault(); a3d.keys.brake = true; drvBrake.classList.add('pressed'); };
    const offB = e => { e.stopPropagation(); a3d.keys.brake = false; drvBrake.classList.remove('pressed'); };
    drvBrake.ontouchstart = onB; drvBrake.ontouchend = offB; drvBrake.ontouchcancel = offB;
    drvBrake.onmousedown = onB; drvBrake.onmouseup = offB; drvBrake.onmouseleave = offB;
  }
  const drvGear = document.getElementById('a3d-drv-gear');
  if (drvGear) drvGear.onclick = e => {
    e.stopPropagation();
    a3d.driveGear = a3d.driveGear === 'R' ? 'D' : 'R';
    if (a3d.driveGear === 'R') triggerYubikoshi('rev');
    syncDriveHudInPlace();
  };
  const drvCouple = document.getElementById('a3d-drv-couple');
  if (drvCouple) {
    let holdTimer = null, didLong = false;
    const startHold = e => {
      e.stopPropagation();
      didLong = false;
      holdTimer = setTimeout(() => {
        didLong = true;
        toggleCoupleDolly(true); // D5: long-press detaches last 3 carts cleanly!
      }, 550);
    };
    const endHold = e => {
      e.stopPropagation();
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (!didLong) toggleCoupleDolly(false);
    };
    drvCouple.ontouchstart = startHold; drvCouple.ontouchend = endHold; drvCouple.ontouchcancel = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    drvCouple.onmousedown = startHold; drvCouple.onmouseup = endHold;
  }
  const drvQuick = document.getElementById('a3d-drv-quick');
  if (drvQuick) drvQuick.onclick = e => {
    e.stopPropagation();
    a3d.quickPlaceOpen = !a3d.quickPlaceOpen;
    syncDriveHudInPlace();
  };
  const drvCam = document.getElementById('a3d-drv-cam');
  if (drvCam) drvCam.onclick = e => {
    e.stopPropagation();
    const order = ['chase', 'cab', 'top'];
    const nxt = order[(order.indexOf(a3d.camMode) + 1) % order.length];
    a3d.camMode = nxt;
    syncDriveHudInPlace();
  };
  const qpClose = document.getElementById('a3d-qp-close');
  if (qpClose) qpClose.onclick = () => { a3d.quickPlaceOpen = false; syncDriveHudInPlace(); };
  mount.querySelectorAll('[data-qp]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.qp;
      if (id === 'spot_standby') {
        const sp = A3D_SPOTS.find(s => s.id === a3d.activeSpotId) || A3D_SPOTS[0];
        const sb = computeSpotStandbyPositions(sp);
        const slot = sb.dollyTrain || sb.tug || Object.values(sb)[0];
        if (slot) quickPlacePlayerGse(slot.x, slot.z, slot.yaw || 0, `${sp.id} Standby`);
      } else {
        const pt = NGO_GSE_QUICK_POINTS.find(p => p.id === id);
        if (pt) quickPlacePlayerGse(pt.x, pt.z, pt.yaw, pt.label[appState.lang] || pt.label.vi || pt.id);
      }
    };
  });
  const fMode = document.getElementById('a3d-free-mode-btn');
  if (fMode) fMode.onclick = () => {
    a3d.freeCam.mode = a3d.freeCam.mode === 'walk' ? 'drone' : 'walk';
    a3d.freeCam.y = a3d.freeCam.mode === 'walk' ? 1.7 : Math.max(8, a3d.freeCam.y);
    fMode.textContent = a3d.freeCam.mode === 'walk' ? '🚶' : '🚁';
  };
  const bindHold = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    const on = e => { e.preventDefault(); a3d.freeCam.keys[key] = true; };
    const off = () => { a3d.freeCam.keys[key] = false; };
    el.onmousedown = on; el.onmouseup = off; el.onmouseleave = off; el.ontouchstart = on; el.ontouchend = off;
  };
  bindHold('a3d-free-up', 'up');
  bindHold('a3d-free-dn', 'down');

  renderIncidentOverlay();
  // Touch orbit (1-finger >= 6px) + pinch zoom (2-finger) for iPhone / iPad
  let pinchDist = 0;
  let touchDown = false;
  let touchStart = { x: 0, y: 0 };
  canvas.ontouchstart = e => {
    if (e.touches.length === 1) {
      touchDown = true;
      a3d.dragging = false;
      touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      a3d.lastMouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      touchDown = false;
      a3d.dragging = false;
      pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  };
  canvas.ontouchmove = e => {
    if (e.touches.length === 1 && touchDown) {
      if (!a3d.dragging) {
        if (Math.hypot(e.touches[0].clientX - touchStart.x, e.touches[0].clientY - touchStart.y) < 6) return;
        a3d.dragging = true;
        if (a3d.camMode !== 'free') enterOrbitFromCurrentCamera();
        a3d.lastMouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        return;
      }
      const dx = e.touches[0].clientX - a3d.lastMouse.x;
      const dy = e.touches[0].clientY - a3d.lastMouse.y;
      a3d.lastMouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      if (a3d.camMode === 'free') {
        a3d.freeCam.yaw -= dx * 0.006;
        a3d.freeCam.pitch = Math.max(-1.35, Math.min(1.35, a3d.freeCam.pitch - dy * 0.005));
      } else {
        a3d.cam.yaw -= dx * 0.008;
        a3d.cam.pitch = Math.max(-1.2, Math.min(1.48, a3d.cam.pitch + dy * 0.006));
      }
    } else if (e.touches.length === 2 && pinchDist > 0) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = pinchDist / Math.max(10, d);
      pinchDist = d;
      enterOrbitFromCurrentCamera();
      const maxDist = (typeof window !== 'undefined' && window.innerWidth <= 900) ? 1500 : 3800;
      a3d.cam.dist = Math.max(8, Math.min(maxDist, a3d.cam.dist * ratio));
    }
  };
  canvas.ontouchend = () => { touchDown = false; a3d.dragging = false; pinchDist = 0; };

  startAirport3dLoop();
}

function renderIncidentOverlay() {
  const box = document.getElementById('a3d-incident-overlay');
  if (!box) return;
  const inc = a3d.incidentLock;
  if (!inc || (inc.revealAt && !inc.revealed)) {
    box.style.display = 'none';
    box.innerHTML = '';
    { const sb = document.getElementById('a3d-stage-box'); if (sb) sb.classList.remove('has-incident'); }
    return;
  }
  const steps = [
    {
      ja: '1. 緊急停止・駐車ブレーキ・ハザード点灯',
      vi: '1. Dừng khẩn cấp, kéo phanh tay & bật đèn cảnh báo Hazard',
      en: '1. Emergency Stop, Parking Brake & Hazard Lights ON'
    },
    {
      ja: inc.kind === 'person' ? '2. 負傷者救護・現場保存・輪止め設置' : '2. 現場保存・二次災害防止・輪止め設置',
      vi: inc.kind === 'person' ? '2. Kiểm tra sơ cứu người bị nạn & giữ nguyên hiện trường' : '2. Giữ nguyên hiện trường, đặt chèn bánh & cảnh báo xung quanh',
      en: inc.kind === 'person' ? '2. Check Injured Personnel & Preserve Incident Scene' : '2. Preserve Scene, Place Chocks & Secure Area'
    },
    {
      ja: '3. COC (0569-38-1500 / 内線3000) ＆ 運行管理へ即時通報',
      vi: '3. Báo cáo ngay COC (0569-38-1500 / nội bộ 3000) & Quản lý sân đỗ',
      en: '3. Report Immediately to COC (0569-38-1500 / Ext. 3000) & Duty Manager'
    },
    {
      ja: '4. 周囲安全確認・指差呼称 (安全よし！) で走行再開',
      vi: '4. Kiểm tra an toàn xung quanh & 指差呼称 (An toàn tốt!) để mở khóa xe',
      en: '4. Final Surround Check & Point-and-Call (All Clear!) to Resume'
    }
  ];
  const title = inc.kind === 'person'
    ? t('🚨 人身接触事故 — 必須処理手順', '🚨 SỰ CỐ VA CHẠM NGƯỜI — QUY TRÌNH BẮT BUỘC', '🚨 PERSONNEL STRIKE — MANDATORY PROCEDURE')
    : t('🚨 車両・施設接触事故 — 必須処理手順', '🚨 SỰ CỐ VA CHẠM GIAO THÔNG — QUY TRÌNH BẮT BUỘC', '🚨 COLLISION INCIDENT — MANDATORY PROCEDURE');

  box.style.display = 'flex';
  { const sb = document.getElementById('a3d-stage-box'); if (sb) sb.classList.add('has-incident'); }
  box.innerHTML = `
    <div style="max-width:440px;width:100%;background:var(--surface-1,#0f172a);border:2px solid #ef4444;border-radius:12px;padding:16px;color:var(--text-primary,#f8fafc);box-shadow:0 20px 45px rgba(0,0,0,0.55);">
      <div style="font-size:15px;font-weight:800;color:#fca5a5;margin-bottom:4px;">${title}</div>
      <div style="font-size:12.5px;color:#e2e8f0;margin-bottom:12px;">
        ${t('対象', 'Đối tượng', 'Target')}: <strong>${t(inc.nameJa, inc.nameVi, inc.nameEn)}</strong> (${inc.speedKmh} km/h) —
        ${t('以下の4手順を順番に完了するまで車両はロックされます。', 'Xe bị khóa cho đến khi hoàn thành tuần tự 4 bước quy trình an toàn:', 'Vehicle is locked until all 4 mandatory steps are completed in order:')}
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${steps.map((s, idx) => {
          const done = idx < inc.step;
          const active = idx === inc.step;
          return `<button class="btn ${done ? 'btn-ok' : (active ? 'btn-danger' : '')}" data-inc-step="${idx}" ${active ? '' : 'disabled'} style="justify-content:flex-start;text-align:left;height:auto;padding:9px 12px;opacity:${done || active ? 1 : 0.45};">
            ${done ? '✅ ' : (active ? '👉 ' : '🔒 ')}${t(s.ja, s.vi, s.en)}
          </button>`;
        }).join('')}
      </div>
    </div>
  `;
  box.querySelectorAll('[data-inc-step]').forEach(btn => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.incStep);
      if (!a3d.incidentLock || idx !== a3d.incidentLock.step) return;
      a3dAudio.playChirp();
      a3d.incidentLock.step += 1;
      if (a3d.incidentLock.step >= 4) {
        const prev = a3d.incidentLock.prevCam;
        a3d.incidentLock = null;
        if (prev) { a3d.camMode = prev.mode; a3d.cam = prev.cam; }
        triggerYubikoshi('fwd');
        logA3d(
          'ok',
          '✅ 事故処理4手順完了・指差呼称確認！周囲に注意して徐行発進してください。',
          '✅ Đã hoàn thành 4 bước xử lý sự cố & 指差呼称! Mở khóa xe — chú ý quan sát xung quanh.',
          '✅ 4-Step Incident Procedure & Point-and-Call Complete! Vehicle unlocked — proceed with caution.'
        );
      }
      renderIncidentOverlay();
    };
  });
}
