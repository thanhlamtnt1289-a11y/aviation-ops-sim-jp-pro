// Module D: Weight & Balance / Load Planning + Next-Gen EFB + LIVE Split-Screen Three.js 3D Preview
import { AIRCRAFT_PROFILES, WB_SCENARIOS } from '../data/aircraft.js';
import {
  calculateWeightAndBalance,
  analyzeWbConsequences,
  makeBalancedDefaultInput,
  renderWbRadialGaugeSvg,
  renderCgEnvelopeSvg,
  renderConsequenceAircraftSvg,
  runWbUnitTests,
  fmtWeight,
  kgToLb,
  lbToKg
} from '../engines/wbEngine.js';
import { appState, saveState, updateProgressBadges, t } from '../core/state.js';
import { judgeLoad } from '../core/wbScenario.js';

export const wbState = {
  aircraftId: 'A320',
  scenarioId: 'S01',
  input: JSON.parse(JSON.stringify(WB_SCENARIOS[0].input)),
  dow: AIRCRAFT_PROFILES.A320.dow,
  dowArm: AIRCRAFT_PROFILES.A320.dowArm,
  stdPaxWt: 75,
  env: { airport: 'NGO', oatC: 15, windKt: 0, surface: 'DRY' },
  simError: { unreportedAftKg: 0, unreportedFwdKg: 0 },
  activeFaultPreset: 'normal',
  base: null, // bài đang nạp (kịch bản hoặc chuyến của ca trực), dùng để chấm
  split3dOpen: typeof window !== 'undefined' ? window.innerWidth > 900 : true, // điện thoại: mở khi cần để đỡ nặng máy
  lastResult: null,
  lastConseq: null,
  lmcIdx: 0,
  lmcPicked: null,
  lmcScore: 0
};

const WB_LMC_CASES = [
  {
    id: 'LMC1', underloadKg: 1850, tolKg: 500, deltaKg: +240,
    sitJa: 'Load Sheet確定後（残搭載余裕 1,850kg / LMC許容 ±500kg）：ゲートで乗客2名（+150kg）とベビーカー・手荷物（+90kg）を後部バルクへ追加（合計 +240kg）。',
    sitVi: 'Sau khi chốt Load Sheet (Underload 1.850 kg / Ngưỡng LMC ±500 kg): Phút chót thêm 2 hành khách (+150 kg) và 90 kg hành lý vào hầm Bulk (tổng +240 kg).',
    sitEn: 'After final Load Sheet (Underload 1,850 kg / LMC limit ±500 kg): Late addition of 2 pax (+150 kg) and 90 kg gate-check bags in Aft Bulk (total +240 kg).',
    ans: 'lmc',
    expJa: '合計+240kgはLMC許容（±500kg）および残搭載余裕（1,850kg）内のため、Load SheetのLMC欄へ手書き追記し機長へ報告すれば出発可能です。',
    expVi: 'Tổng +240 kg nằm trong ngưỡng LMC (±500 kg) và dưới Underload (1.850 kg) → Ghi bổ sung vào mục LMC trên Load Sheet và báo Cơ trưởng.',
    expEn: '+240 kg is within both the ±500 kg LMC tolerance and 1,850 kg underload — record as an LMC entry and notify the Captain.'
  },
  {
    id: 'LMC2', underloadKg: 2400, tolKg: 500, deltaKg: +1150,
    sitJa: 'Load Sheet確定後（残搭載余裕 2,400kg / LMC許容 ±500kg）：急遽、後部貨物室に緊急医療貨物コンテナ1基（+1,150kg）を追加搭載する要請が入った。',
    sitVi: 'Sau khi chốt Load Sheet (Underload 2.400 kg / Ngưỡng LMC ±500 kg): Có yêu cầu xếp gấp thêm 1 container hàng y tế nặng +1.150 kg vào hầm sau.',
    sitEn: 'After final Load Sheet (Underload 2,400 kg / LMC limit ±500 kg): Urgent request to load 1 extra medical cargo ULD (+1,150 kg) in the aft hold.',
    ans: 'reissue',
    expJa: '残搭載余裕内ですが、+1,150kgはLMC許容値（±500kg）を大幅に超えてCG・THSトリムが大きく変わるため、Load SheetおよびLIRの再作成が必須です。',
    expVi: 'Dù dưới Underload nhưng +1.150 kg vượt xa ngưỡng LMC (±500 kg), làm thay đổi lớn %MAC và THS Trim → BẮT BUỘC lập lại Load Sheet & LIR mới!',
    expEn: 'Although below underload, +1,150 kg exceeds the ±500 kg LMC limit and shifts CG/THS trim — a brand-new Load Sheet and LIR must be re-issued.'
  },
  {
    id: 'LMC3', underloadKg: 320, tolKg: 500, deltaKg: +450,
    sitJa: 'Load Sheet確定後（残搭載余裕 320kg / LMC許容 ±500kg）：貨物係から +450kg の追加荷物搭載を依頼された。',
    sitVi: 'Sau khi chốt Load Sheet (Underload chỉ còn 320 kg / Ngưỡng LMC ±500 kg): Kho hàng đề nghị chất thêm +450 kg hàng bổ sung.',
    sitEn: 'After final Load Sheet (Underload only 320 kg / LMC limit ±500 kg): Cargo requests loading an additional +450 kg shipment.',
    ans: 'refuse',
    expJa: '+450kgはLMC枠（500kg）より小さく見えても、残搭載余裕（320kg）を超過するためMZFW/MTOW違反となります！搭載拒否（または130kg以上オフロード）が必要です。',
    expVi: 'Dù +450 kg nhỏ hơn ngưỡng LMC 500 kg nhưng VƯỢT QUÁ Underload (320 kg) → Sẽ làm quá tải MZFW/MTOW! Phải từ chối nhận thêm hoặc dỡ bớt tải.',
    expEn: 'Even though +450 kg is under the 500 kg LMC cap, it exceeds the 320 kg Underload (causing MZFW/MTOW exceedance) — must refuse or offload!'
  },
  {
    id: 'LMC4', underloadKg: 1500, tolKg: 500, deltaKg: -680,
    sitJa: 'Load Sheet確定後（残搭載余裕 1,500kg / LMC許容 ±500kg）：団体客8名がNo-showとなり、乗客と手荷物（合計 -680kg）を取り降ろした。',
    sitVi: 'Sau khi chốt Load Sheet (Underload 1.500 kg / Ngưỡng LMC ±500 kg): Một đoàn 8 khách No-show, phải dỡ cả khách và hành lý (tổng -680 kg).',
    sitEn: 'After final Load Sheet (Underload 1,500 kg / LMC limit ±500 kg): A group of 8 passengers No-Show; passengers and bags totaling -680 kg are offloaded.',
    ans: 'reissue',
    expJa: '重量が減る場合でも絶対値680kgがLMC許容（±500kg）を超えているため、CG変化とV速度更新のためLoad Sheet再作成が必要です。',
    expVi: 'Ngay cả khi GIẢM tải, độ lệch |-680 kg| vẫn vượt ngưỡng LMC (±500 kg) làm đổi trọng tâm → Bắt buộc lập lại Load Sheet mới!',
    expEn: 'Even for weight reductions, |-680 kg| exceeds the ±500 kg LMC tolerance — a new Load Sheet must be issued to update CG and V-speeds.'
  }
];

let splitScene = null;
let splitRaf = null;
let wbActions = null;

function toDisp(kg) {
  return appState.unit === 'lb' ? Math.round(kgToLb(kg)) : Math.round(kg);
}
function fromDisp(val) {
  const num = Number(val) || 0;
  return appState.unit === 'lb' ? lbToKg(num) : num;
}

export function stopWbSplit3D() {
  if (splitRaf) { cancelAnimationFrame(splitRaf); splitRaf = null; }
  // Điện thoại: trả lại bộ nhớ đồ hoạ khi rời màn hình
  if (splitScene && typeof window !== 'undefined' && window.innerWidth <= 900) { splitScene.dispose(); splitScene = null; }
}

export async function ensureWbSplit3D() {
  // Trước đây hàm này chạy cả khi mở app ở màn hình khác, nên lần nào mở app cũng dựng ngầm một sân bay 3D
  if (appState.activeModule !== 'wb') return;
  const wrap = document.getElementById('wb-split-3d-wrap');
  const canvas = document.getElementById('wb-split-3d-canvas');
  if (!wrap || !canvas) return;
  wrap.style.display = wbState.split3dOpen ? 'block' : 'none';
  if (!wbState.split3dOpen) {
    stopWbSplit3D();
    return;
  }
  if (!splitScene) {
    try {
      const { AirportScene3D } = await import('../three3d/AirportScene3D.js');
      if (splitScene || appState.activeModule !== 'wb' || !wbState.split3dOpen) return;
      splitScene = new AirportScene3D(canvas, null, { compact: true });
    } catch (err) {
      wrap.innerHTML = `<div style="padding:18px;font-size:12px;color:#94A3B8;font-family:var(--font-mono);">Three.js preview standby (${err.message}).</div>`;
      return;
    }
  }
  if (!splitRaf && appState.activeModule === 'wb') {
    const loop = now => {
      if (!wbState.split3dOpen || appState.activeModule !== 'wb') { splitRaf = null; return; }
      splitScene.renderFrame({
        subtab: 'flight',
        airportId: wbState.env.airport || 'NGO',
        fleetAircraftId: wbState.aircraftId,
        liveryId: appState.livery || 'ANA',
        weather: wbState.env.surface === 'SNOW' ? 'snow' : (wbState.env.surface === 'WET' ? 'rain' : 'clear'),
        timeOfDay: appState.theme === 'dark' ? 'sunset' : 'day',
        gfxQuality: 'med',
        aiTime: now * 0.001,
        wbConseq: wbState.lastConseq,
        syncWbFailure: true
      }, now);
      splitRaf = requestAnimationFrame(loop);
    };
    splitRaf = requestAnimationFrame(loop);
  }
}

export function initWbModule(actions) {
  wbActions = actions;
  const acSel = document.getElementById('wb-aircraft');
  const scSel = document.getElementById('wb-scenario');
  if (!acSel || !scSel) return;

  acSel.innerHTML = Object.values(AIRCRAFT_PROFILES).map(p => `<option value="${p.id}">${t(p.name, p.nameVi || p.name, p.nameEn || p.name)}</option>`).join('');
  scSel.innerHTML = WB_SCENARIOS.map(s => `<option value="${s.id}">${t(s.titleJa, s.titleVi, s.titleEn)}</option>`).join('');

  acSel.onchange = () => selectWbAircraft(acSel.value);
  scSel.onchange = () => { wbState.scenarioId = scSel.value; renderWbScenarioInfo(); };

  const rAft = document.getElementById('wb-err-aft');
  const rFwd = document.getElementById('wb-err-fwd');
  if (rAft) rAft.oninput = () => { wbState.simError.unreportedAftKg = Number(rAft.value) || 0; wbState.activeFaultPreset = 'custom'; recalcAndRenderWb(); };
  if (rFwd) rFwd.oninput = () => { wbState.simError.unreportedFwdKg = Number(rFwd.value) || 0; wbState.activeFaultPreset = 'custom'; recalcAndRenderWb(); };

  document.getElementById('wb-open-3d-btn').onclick = () => {
    if (wbActions && wbActions.openWbIn3D) wbActions.openWbIn3D();
  };
  const splitBtn = document.getElementById('wb-toggle-split3d');
  if (splitBtn) {
    splitBtn.onclick = () => {
      wbState.split3dOpen = !wbState.split3dOpen;
      splitBtn.classList.toggle('active', wbState.split3dOpen);
      ensureWbSplit3D();
    };
  }

  document.getElementById('wb-load-scenario').onclick = () => loadWbScenario(wbState.scenarioId, false);
  document.getElementById('wb-apply-solution').onclick = () => loadWbScenario(wbState.scenarioId, true);
  document.getElementById('wb-show-solution').onclick = () => {
    const box = document.getElementById('wb-solution-box');
    const sc = WB_SCENARIOS.find(s => s.id === wbState.scenarioId);
    box.style.display = box.style.display === 'none' ? 'block' : 'none';
    box.innerHTML = `<strong>${t('解答例:', 'Lời giải tham khảo:', 'Reference Solution:')}</strong> ${t(sc.solutionNoteJa, sc.solutionNoteVi, sc.solutionNoteEn || sc.solutionNoteVi)}`;
  };
  document.getElementById('wb-verify-scenario').onclick = verifyLoad;
  document.getElementById('wb-unit-toggle').onclick = () => {
    appState.unit = appState.unit === 'kg' ? 'lb' : 'kg';
    saveState();
    renderWbInputs();
    recalcAndRenderWb();
  };
  document.getElementById('wb-btn-print').onclick = () => window.print();
  document.getElementById('wb-btn-tests').onclick = () => {
    const card = document.getElementById('wb-tests-card');
    card.style.display = 'block';
    const tests = runWbUnitTests();
    const passed = tests.filter(x => x.pass).length;
    const sum = document.getElementById('wb-test-summary');
    sum.textContent = `${passed} / ${tests.length} PASS`;
    sum.className = `badge ${passed === tests.length ? 'badge-ok' : 'badge-danger'}`;
    document.getElementById('wb-test-tbody').innerHTML = tests.map((x, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>${x.name}</td>
        <td><span class="badge ${x.pass ? 'badge-ok' : 'badge-danger'}">${x.pass ? 'PASS' : 'FAIL'}</span></td>
        <td style="font-family:var(--font-mono);font-size:11.5px;">${x.detail}</td>
      </tr>
    `).join('');
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  loadWbScenario('S01', false);
}

// Chấm bài đang nạp: giới hạn trọng lượng / trọng tâm và phải giữ đúng khách, hàng, nhiên liệu của chuyến
function verifyLoad() {
  const prof = AIRCRAFT_PROFILES[wbState.aircraftId];
  const base = wbState.base;
  const judge = judgeLoad(base, wbState, prof, calculateWeightAndBalance(getCurrentWbInputKg(), prof));
  const report = (score, errs) => { if (typeof window !== 'undefined' && window.__reportShiftTaskResult) window.__reportShiftTaskResult('wb', null, score, errs, null); };
  const box = document.getElementById('wb-solution-box');
  box.style.display = 'block';
  if (judge.ok) {
    box.className = 'alert alert-ok';
    if (base.auto) {
      box.innerHTML = t('これは解答例です。「シナリオ読込」から自分で調整すると達成になります。', 'Đây là lời giải mẫu. Bấm “Tải kịch bản” rồi tự điều chỉnh để được tính.', 'This is the reference solution. Use “Load Case” and solve it yourself to get credit.');
      return;
    }
    if (base.id !== 'SHIFT' && !appState.wbSolved.includes(base.id)) {
      appState.wbSolved.push(base.id);
      saveState();
      updateProgressBadges();
    }
    report(100, 0);
    box.innerHTML = `<strong>${t('✓ 合格', '✓ Đạt', '✓ Passed')}</strong> ${t('すべての制限内で、旅客・貨物・燃料も計画どおりです。', 'Mọi giới hạn đều đạt, khách, hàng và nhiên liệu vẫn đúng kế hoạch.', 'All limits are met and the passengers, cargo and fuel match the plan.')}`;
    renderWbScenarioInfo();
  } else {
    if (base) report(Math.max(20, 70 - judge.issues.length * 15), judge.issues.length);
    box.className = 'alert alert-danger';
    box.innerHTML = `<strong>${t('✗ まだ合格ではありません', '✗ Chưa đạt', '✗ Not yet')}</strong><ul style="margin:6px 0 0;padding-left:18px;">${judge.issues.map(i => `<li class="ja">${t(i.ja, i.vi, i.en)}</li>`).join('')}</ul>`;
  }
}

export function selectWbAircraft(acId) {
  if (!AIRCRAFT_PROFILES[acId]) return;
  wbState.base = null;
  wbState.aircraftId = acId;
  const p = AIRCRAFT_PROFILES[acId];
  wbState.dow = p.dow;
  wbState.dowArm = p.dowArm;
  wbState.simError = { unreportedAftKg: 0, unreportedFwdKg: 0 };
  wbState.activeFaultPreset = 'normal';
  wbState.input = makeBalancedDefaultInput(p);
  const acSel = document.getElementById('wb-aircraft');
  if (acSel) acSel.value = acId;
  renderWbInputs();
  recalcAndRenderWb();
}

export function loadWbScenario(scId, useSolution = false) {
  const sc = WB_SCENARIOS.find(s => s.id === scId) || WB_SCENARIOS[0];
  wbState.scenarioId = sc.id;
  wbState.aircraftId = sc.aircraft;
  const p = AIRCRAFT_PROFILES[sc.aircraft];
  wbState.dow = p.dow;
  wbState.dowArm = p.dowArm;
  wbState.stdPaxWt = 75;
  wbState.simError = { unreportedAftKg: 0, unreportedFwdKg: 0 };
  wbState.activeFaultPreset = 'normal';
  wbState.input = JSON.parse(JSON.stringify(useSolution ? sc.solutionInput : sc.input));
  wbState.base = { id: sc.id, aircraft: sc.aircraft, input: sc.input, ref: sc.solutionInput, auto: useSolution };

  const acSel = document.getElementById('wb-aircraft');
  const scSel = document.getElementById('wb-scenario');
  if (acSel) acSel.value = wbState.aircraftId;
  if (scSel) scSel.value = wbState.scenarioId;
  const solBox = document.getElementById('wb-solution-box');
  if (solBox) solBox.style.display = 'none';
  renderWbScenarioInfo();
  renderWbInputs();
  recalcAndRenderWb();
}

// Standard checked baggage weight per piece (training estimate / 訓練用目安: 14 kg/pc)
export const SHIFT_STD_BAG_KG = 14;

function packHoldsDirectional(profile, totalBagKg, totalCargoKg, order) {
  const holds = {};
  profile.holds.forEach(h => { holds[h.id] = { bag: 0, cargo: 0 }; });
  let remBag = Math.max(0, Math.round(totalBagKg));
  let remCargo = Math.max(0, Math.round(totalCargoKg));
  for (const h of order) {
    const cap = Math.max(0, h.maxWeight || 0);
    const putBag = Math.min(cap, remBag);
    remBag -= putBag;
    const putCargo = Math.min(cap - putBag, remCargo);
    remCargo -= putCargo;
    holds[h.id] = { bag: putBag, cargo: putCargo };
  }
  return holds;
}

function packPaxDirectional(profile, totalPax, order) {
  const pax = {};
  profile.paxZones.forEach(z => { pax[z.id] = 0; });
  let rem = Math.max(0, Math.round(totalPax));
  for (const z of order) {
    const put = Math.min(z.maxPax || 0, rem);
    pax[z.id] = put;
    rem -= put;
  }
  return pax;
}

function evalWbInput(inp, profile) {
  return calculateWeightAndBalance({
    dow: profile.dow,
    dowArm: profile.dowArm,
    stdPaxWt: 75,
    pax: inp.pax,
    holds: inp.holds,
    ulds: inp.ulds,
    fuel: inp.fuel
  }, profile);
}

// Pure solver: redistributes ONLY existing pax & hold mass (conserving exact ZFW/totals) to find a PASS layout
export function findShiftWbSolution(baseInp, profile) {
  const totalPax = profile.paxZones.reduce((s, z) => s + (baseInp.pax[z.id] || 0), 0);
  const totalBag = profile.holds.reduce((s, h) => s + ((baseInp.holds[h.id] && baseInp.holds[h.id].bag) || 0), 0);
  const totalCargo = profile.holds.reduce((s, h) => s + ((baseInp.holds[h.id] && baseInp.holds[h.id].cargo) || 0), 0);
  const targetArm = profile.lemac + profile.mac * 0.28;

  const tryFuelScales = [1.0, 0.75, 0.55, 0.4];
  for (const fScale of tryFuelScales) {
    const fuel = {
      block: Math.round(baseInp.fuel.block * fScale),
      taxi: baseInp.fuel.taxi,
      trip: Math.round(baseInp.fuel.trip * fScale)
    };
    const ulds = {};
    profile.uldPositions.forEach(pos => { ulds[pos.id] = 0; });

    // Start proportional across pax zones & holds sorted by proximity to targetArm
    const paxByCenter = [...profile.paxZones].sort((a, b) => Math.abs(a.arm - targetArm) - Math.abs(b.arm - targetArm));
    const holdsByCenter = [...profile.holds].sort((a, b) => Math.abs(a.arm - targetArm) - Math.abs(b.arm - targetArm));

    const cand = {
      pax: packPaxDirectional(profile, totalPax, paxByCenter),
      holds: packHoldsDirectional(profile, totalBag, totalCargo, holdsByCenter),
      ulds,
      fuel
    };

    // Iteratively shift pax/holds fwd or aft to steer CG straight into the middle of the MAC envelope
    for (let iter = 0; iter < 40; iter++) {
      const res = evalWbInput(cand, profile);
      if (res.status === 'PASS') return { solved: true, input: cand, res };
      const zfwMac = res.zfwMac;
      const towMac = res.towMac;
      const envMid = (res.zfwLimits.fwdMac + res.zfwLimits.aftMac) * 0.5;
      const tooAft = (zfwMac > envMid) || (towMac > envMid);

      // Move 1 step of cargo/bag or pax toward fwd (if tooAft) or aft (if tooFwd)
      const holdsSorted = [...profile.holds].sort((a, b) => a.arm - b.arm);
      const srcH = tooAft ? holdsSorted[holdsSorted.length - 1] : holdsSorted[0];
      const dstH = tooAft ? holdsSorted[0] : holdsSorted[holdsSorted.length - 1];
      let moved = false;
      for (let si = holdsSorted.length - 1; si >= 0 && !moved; si--) {
        const sIdx = tooAft ? si : (holdsSorted.length - 1 - si);
        const sh = holdsSorted[sIdx];
        const sObj = cand.holds[sh.id];
        if ((sObj.bag + sObj.cargo) <= 0) continue;
        for (let di = 0; di < holdsSorted.length && !moved; di++) {
          const dIdx = tooAft ? di : (holdsSorted.length - 1 - di);
          if (dIdx === sIdx) continue;
          const dh = holdsSorted[dIdx];
          if ((tooAft && dh.arm >= sh.arm) || (!tooAft && dh.arm <= sh.arm)) continue;
          const dObj = cand.holds[dh.id];
          const free = (dh.maxWeight || 0) - (dObj.bag + dObj.cargo);
          if (free < 20) continue;
          const step = Math.min(free, 250);
          if (sObj.cargo > 0) {
            const mv = Math.min(sObj.cargo, step);
            sObj.cargo -= mv; dObj.cargo += mv; moved = true;
          } else if (sObj.bag > 0) {
            const mv = Math.min(sObj.bag, step);
            sObj.bag -= mv; dObj.bag += mv; moved = true;
          }
        }
      }
      if (!moved && profile.paxZones.length >= 2) {
        const zs = [...profile.paxZones].sort((a, b) => a.arm - b.arm);
        const sz = tooAft ? zs[zs.length - 1] : zs[0];
        const dz = tooAft ? zs[0] : zs[zs.length - 1];
        const mv = Math.min(cand.pax[sz.id] || 0, Math.max(0, (dz.maxPax || 0) - (cand.pax[dz.id] || 0)), 8);
        if (mv > 0) {
          cand.pax[sz.id] -= mv; cand.pax[dz.id] += mv; moved = true;
        }
      }
      if (!moved && srcH && dstH) break;
    }
  }
  return { solved: false, input: baseInp, res: evalWbInput(baseInp, profile) };
}

// T08 H1: Pure builder for shift-flight W&B load (conserves exact bag+cargo mass, zero NaN, guaranteed FAIL & solvable)
export function buildShiftWbInput(flightInfo) {
  const acId = (flightInfo && AIRCRAFT_PROFILES[flightInfo.acType]) ? flightInfo.acType : 'A320';
  const p = AIRCRAFT_PROFILES[acId];
  const base = makeBalancedDefaultInput(p);
  const ulds = {};
  p.uldPositions.forEach(pos => { ulds[pos.id] = 0; });

  const ld = (flightInfo && flightInfo.load) || { pax: 150, bagPcs: 110, cargoKg: 1200, uld: [] };
  const totalPax = Math.min(p.paxZones.reduce((s, z) => s + (z.maxPax || 0), 0), Math.max(0, Math.round(ld.pax || 0)));
  const maxHoldCap = p.holds.reduce((s, h) => s + (h.maxWeight || 0), 0);
  let totalBagKg = Math.max(0, Math.round((ld.bagPcs || 0) * SHIFT_STD_BAG_KG));
  let totalCargoKg = Math.max(0, Math.round(ld.cargoKg || 0));
  if (totalBagKg + totalCargoKg > maxHoldCap && (totalBagKg + totalCargoKg) > 0) {
    const ratio = maxHoldCap / (totalBagKg + totalCargoKg);
    totalBagKg = Math.floor(totalBagKg * ratio);
    totalCargoKg = Math.max(0, maxHoldCap - totalBagKg);
  }

  const paxAsc = [...p.paxZones].sort((a, b) => a.arm - b.arm);
  const paxDesc = [...paxAsc].reverse();
  const holdsAsc = [...p.holds].sort((a, b) => a.arm - b.arm);
  const holdsDesc = [...holdsAsc].reverse();

  // Candidate 1: aft-heavy; Candidate 2: fwd-heavy (shift-only, NEVER adds phantom weight)
  const aftInp = {
    pax: packPaxDirectional(p, totalPax, paxDesc),
    holds: packHoldsDirectional(p, totalBagKg, totalCargoKg, holdsDesc),
    ulds,
    fuel: { ...base.fuel }
  };
  const fwdInp = {
    pax: packPaxDirectional(p, totalPax, paxAsc),
    holds: packHoldsDirectional(p, totalBagKg, totalCargoKg, holdsAsc),
    ulds: { ...ulds },
    fuel: { ...base.fuel }
  };

  // Pick a FAIL starting state that is verified solvable with exact same total mass!
  let chosen = aftInp;
  let res = evalWbInput(chosen, p);
  if (res.status === 'PASS') {
    const fwdRes = evalWbInput(fwdInp, p);
    if (fwdRes.status !== 'PASS') {
      chosen = fwdInp;
      res = fwdRes;
    } else if (holdsDesc.length >= 2 && (totalBagKg + totalCargoKg) > 0) {
      // High-load narrowbody where max aft & fwd CG both fit: concentrate all flight deadload into aftmost hold
      // (real LIR hold-overload error; conserves 100% exact flight mass, learner redistributes across holds to PASS)
      const overInp = {
        pax: { ...aftInp.pax },
        holds: {},
        ulds: { ...ulds },
        fuel: { ...base.fuel }
      };
      p.holds.forEach(h => { overInp.holds[h.id] = { bag: 0, cargo: 0 }; });
      overInp.holds[holdsDesc[0].id] = { bag: totalBagKg, cargo: totalCargoKg };
      const overRes = evalWbInput(overInp, p);
      if (overRes.status !== 'PASS') {
        chosen = overInp;
        res = overRes;
      } else if (paxDesc.length >= 2 && totalPax > 0) {
        // Light-cargo flight where even aftmost hold is within limit: shift 12 pax from fwd zone to aft zone
        // (conserves 100% exact totalPax & ZFW; learner re-balances pax/holds to PASS)
        const mv = Math.min(overInp.pax[paxAsc[0].id] || 0, 12);
        if (mv > 0) {
          overInp.pax[paxAsc[0].id] -= mv;
          overInp.pax[paxDesc[0].id] += mv;
          chosen = overInp;
          res = evalWbInput(overInp, p);
        }
      }
    }
  }
  const sol = findShiftWbSolution(chosen, p);
  if (sol.solved && sol.input.fuel.block !== chosen.fuel.block) {
    // Align fuel with solvable fuel envelope while keeping CG unbalanced
    chosen.fuel = { ...sol.input.fuel };
    res = evalWbInput(chosen, p);
    if (res.status === 'PASS') {
      fwdInp.fuel = { ...sol.input.fuel };
      if (evalWbInput(fwdInp, p).status !== 'PASS') {
        chosen = fwdInp;
        res = evalWbInput(chosen, p);
      }
    }
  }
  return { acId, profile: p, input: chosen, initialRes: res, solution: sol, expectedBagKg: totalBagKg, expectedCargoKg: totalCargoKg };
}

// Pure trilingual briefing message builder for shift W&B flights (T08 R1 — tested by check_wb_shift.mjs)
export function buildShiftWbMessage(built, flightInfo = {}) {
  const acId = (built && built.acId) || (flightInfo && flightInfo.acType) || '';
  const paxObj = (built && built.input && built.input.pax) || {};
  const totalPax = Object.values(paxObj).reduce((s, v) => s + (Number(v) || 0), 0);
  const ld = (flightInfo && flightInfo.load) || {};
  const bagPcs = Number(ld.bagPcs) || 0;
  const cargoKg = Number(ld.cargoKg) || 0;
  const fltNo = (flightInfo && (flightInfo.flightNo || flightInfo.fltNo)) || '';
  return {
    ja: `📋 <strong>シフト任務 ${fltNo} (${acId})</strong>：旅客 ${totalPax}名・手荷物 ${bagPcs}個・貨物 ${cargoKg}kg。初期搭載は重心（CG）が不均衡です。貨物室・客室配分を調整してPASSさせてください。`,
    vi: `📋 <strong>Nhiệm vụ ca ${fltNo} (${acId})</strong>: ${totalPax} khách · ${bagPcs} kiện hành lý · ${cargoKg} kg hàng. Tải ban đầu đang lệch CG — hãy tự phân bổ lại LIR/LMC rồi bấm Kiểm tra để đạt PASS!`,
    en: `📋 <strong>Shift Flight ${fltNo} (${acId})</strong>: ${totalPax} pax · ${bagPcs} bags · ${cargoKg} kg cargo. Initial load is out of CG trim — rebalance holds/cabin and Verify to PASS.`
  };
}

// T06c #3 + T08 H1/R1: Build a flight-specific unbalanced LIR/LMC load from shift rotation's real rot.load
// so learner MUST actively redistribute pax/cargo to pass CG envelope (never auto-PASS on click).
export function loadWbFromShiftFlight(flightInfo) {
  const built = buildShiftWbInput(flightInfo);
  const { acId, profile: p, input: inp } = built;
  wbState.aircraftId = acId;
  wbState.dow = p.dow;
  wbState.dowArm = p.dowArm;
  wbState.stdPaxWt = 75;
  wbState.simError = { unreportedAftKg: 0, unreportedFwdKg: 0 };
  wbState.activeFaultPreset = 'normal';
  wbState.input = inp;
  wbState.base = { id: 'SHIFT', aircraft: acId, input: JSON.parse(JSON.stringify(inp)), ref: built.solution && built.solution.solved ? built.solution.input : null, auto: false };

  const acSel = document.getElementById('wb-aircraft');
  if (acSel) acSel.value = acId;
  renderWbScenarioInfo();
  renderWbInputs();
  recalcAndRenderWb();

  const solBox = document.getElementById('wb-solution-box');
  if (solBox) {
    const msg = buildShiftWbMessage(built, flightInfo);
    solBox.style.display = 'block';
    solBox.className = 'alert alert-warn';
    solBox.innerHTML = t(msg.ja, msg.vi, msg.en);
  }
}

export function applyWbFaultPreset(presetId) {
  const p = AIRCRAFT_PROFILES[wbState.aircraftId];
  wbState.base = null;
  wbState.activeFaultPreset = presetId;
  if (presetId === 'normal') {
    wbState.simError = { unreportedAftKg: 0, unreportedFwdKg: 0 };
    wbState.input = makeBalancedDefaultInput(p);
  } else if (presetId === 'lmc_aft') {
    wbState.input = makeBalancedDefaultInput(p);
    wbState.simError = { unreportedAftKg: Math.min(6000, Math.round(p.mzfw * 0.035 / 250) * 250 || 1500), unreportedFwdKg: 0 };
  } else if (presetId === 'tail_tip') {
    wbState.simError = { unreportedAftKg: 0, unreportedFwdKg: 0 };
    const inp = makeBalancedDefaultInput(p);
    if (!p.isFreighter) inp.pax = { A: Math.round(p.paxZones[0].maxPax * 0.05), B: Math.round(p.paxZones[1].maxPax * 0.35), C: p.paxZones[2].maxPax };
    p.holds.forEach((h, i) => { inp.holds[h.id] = i === 0 ? { bag: 0, cargo: 0 } : { bag: p.isFreighter ? 0 : Math.round(h.maxWeight * 0.45), cargo: Math.round(h.maxWeight * 0.52) }; });
    p.uldPositions.forEach(pos => { const isFwd = pos.holdId === p.holds[0].id || pos.holdId === 'H1'; inp.ulds[pos.id] = isFwd ? 0 : Math.round(pos.maxWeight * 0.92); });
    wbState.input = inp;
  } else if (presetId === 'nose_heavy') {
    wbState.simError = { unreportedAftKg: 0, unreportedFwdKg: 0 };
    const inp = makeBalancedDefaultInput(p);
    if (!p.isFreighter) inp.pax = { A: p.paxZones[0].maxPax, B: Math.round(p.paxZones[1].maxPax * 0.3), C: 0 };
    p.holds.forEach((h, i) => { inp.holds[h.id] = i === 0 ? { bag: p.isFreighter ? 0 : Math.round(h.maxWeight * 0.5), cargo: Math.round(h.maxWeight * 0.45) } : { bag: 0, cargo: 0 }; });
    p.uldPositions.forEach(pos => { const isFwd = pos.holdId === p.holds[0].id || pos.holdId === 'H1'; inp.ulds[pos.id] = isFwd ? Math.round(pos.maxWeight * 0.95) : 0; });
    wbState.input = inp;
  } else if (presetId === 'over_mtow') {
    wbState.simError = { unreportedAftKg: 0, unreportedFwdKg: 0 };
    const inp = makeBalancedDefaultInput(p);
    if (!p.isFreighter) inp.pax = { A: p.paxZones[0].maxPax, B: p.paxZones[1].maxPax, C: p.paxZones[2].maxPax };
    p.holds.forEach(h => { inp.holds[h.id] = { bag: p.isFreighter ? 0 : Math.round(h.maxWeight * 0.4), cargo: Math.round(h.maxWeight * 0.5) }; });
    inp.fuel.block = Math.round(p.maxFuel * 0.96);
    inp.fuel.trip = Math.round(p.maxFuel * 0.45);
    wbState.input = inp;
  }
  const rAft = document.getElementById('wb-err-aft');
  const rFwd = document.getElementById('wb-err-fwd');
  if (rAft) rAft.value = wbState.simError.unreportedAftKg;
  if (rFwd) rFwd.value = wbState.simError.unreportedFwdKg;
  renderWbInputs();
  recalcAndRenderWb();
}

export function renderWbScenarioInfo() {
  const sc = WB_SCENARIOS.find(s => s.id === wbState.scenarioId) || WB_SCENARIOS[0];
  const solved = appState.wbSolved.includes(sc.id);
  document.getElementById('wb-solved-count').textContent = t(`達成 ${appState.wbSolved.length}/${WB_SCENARIOS.length}`, `Đã đạt ${appState.wbSolved.length}/${WB_SCENARIOS.length}`, `Solved ${appState.wbSolved.length}/${WB_SCENARIOS.length}`);
  document.getElementById('wb-scenario-box').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <strong>${t(sc.titleJa, sc.titleVi, sc.titleEn)}</strong>
      <span class="badge ${solved ? 'badge-ok' : 'badge-neutral'}" style="font-family:var(--font-sans);">${solved ? t('✓ 達成', '✓ Đã đạt', '✓ Solved') : t('未達成', 'Chưa đạt', 'Not yet')}</span>
    </div>
    <div style="margin-top:4px;font-size:12.5px;">${t(sc.descJa, sc.descVi, sc.descEn)}</div>
  `;
}

export function renderWbInputs() {
  const p = AIRCRAFT_PROFILES[wbState.aircraftId];
  const u = appState.unit;
  document.querySelectorAll('.wb-u').forEach(el => { el.textContent = u; });
  document.getElementById('wb-unit-badge').textContent = `${u} · m`;
  document.getElementById('wb-unit-toggle').textContent = `${t('単位', 'Đơn vị', 'Unit')}: ${u.toUpperCase()} ⇄ ${u === 'kg' ? 'LB' : 'KG'}`;

  const specBar = document.getElementById('wb-fleet-spec');
  if (specBar) {
    specBar.innerHTML = `
      <span class="efb-chip">${p.category}</span>
      <span class="efb-chip">GSE: ${t(p.gseType, p.gseType, p.gseTypeEn || p.gseType)}</span>
      <span class="efb-chip">TAIL-STRIKE: ${p.perf.tailStrikePitchDeg}°</span>
      <span class="efb-chip">MAX FUEL: ${fmtWeight(p.maxFuel, u)} ${u}</span>
    `;
  }

  const bindNum = (el, cb) => { el.oninput = () => { cb(el.value); recalcAndRenderWb(); }; };
  const dowEl = document.getElementById('wb-dow');
  const armEl = document.getElementById('wb-dow-arm');
  const paxWtEl = document.getElementById('wb-pax-wt');
  dowEl.value = toDisp(wbState.dow);
  armEl.value = wbState.dowArm.toFixed(2);
  paxWtEl.value = toDisp(wbState.stdPaxWt);
  document.getElementById('wb-dow-hint').textContent = `MZFW ${fmtWeight(p.mzfw, u)} / MTOW ${fmtWeight(p.mtow, u)} ${u}`;
  bindNum(dowEl, v => { wbState.dow = fromDisp(v); });
  bindNum(armEl, v => { wbState.dowArm = Number(v) || p.dowArm; });
  bindNum(paxWtEl, v => { wbState.stdPaxWt = Math.max(10, fromDisp(v)); });

  const paxWrap = document.getElementById('wb-pax-inputs');
  paxWrap.innerHTML = p.paxZones.map(z => `
    <div class="field">
      <label class="ja">${t(z.labelJa, z.labelVi, z.labelEn)}</label>
      <input type="number" min="0" max="${z.maxPax + 20}" value="${(wbState.input.pax && wbState.input.pax[z.id]) || 0}" data-pax="${z.id}" ${z.maxPax === 0 ? 'disabled' : ''} />
      <span class="field-hint">Max ${z.maxPax} | Arm ${z.arm}m</span>
    </div>
  `).join('');
  paxWrap.querySelectorAll('input').forEach(inp => {
    inp.oninput = () => { wbState.input.pax = wbState.input.pax || {}; wbState.input.pax[inp.dataset.pax] = Math.max(0, Number(inp.value) || 0); recalcAndRenderWb(); };
  });

  const holdWrap = document.getElementById('wb-hold-inputs');
  holdWrap.innerHTML = p.holds.map(h => {
    const hv = (wbState.input.holds && wbState.input.holds[h.id]) || { bag: 0, cargo: 0 };
    return `
      <div class="form-grid-2" style="margin-bottom:8px;padding:8px 10px;background:var(--bg-canvas);border:1px solid var(--border);border-radius:6px;">
        <div class="field">
          <label class="ja">${t(h.labelJa, h.labelVi, h.labelEn)} — ${t('手荷物', 'Hành lý', 'Baggage')} (${u})</label>
          <input type="number" min="0" step="50" value="${toDisp(hv.bag)}" data-hold="${h.id}" data-kind="bag" />
        </div>
        <div class="field">
          <label class="ja">${t('バラ貨物', 'Hàng rời', 'Loose Cargo')} (${u}) <span style="color:var(--text-muted);font-weight:400;">[Max ${fmtWeight(h.maxWeight, u)} ${u} | Arm ${h.arm}m]</span></label>
          <input type="number" min="0" step="50" value="${toDisp(hv.cargo)}" data-hold="${h.id}" data-kind="cargo" />
        </div>
      </div>
    `;
  }).join('');
  holdWrap.querySelectorAll('input').forEach(inp => {
    inp.oninput = () => {
      const hid = inp.dataset.hold;
      wbState.input.holds = wbState.input.holds || {};
      wbState.input.holds[hid] = wbState.input.holds[hid] || { bag: 0, cargo: 0 };
      wbState.input.holds[hid][inp.dataset.kind] = Math.max(0, fromDisp(inp.value));
      recalcAndRenderWb();
    };
  });

  const uldWrap = document.getElementById('wb-uld-inputs');
  if (p.uldPositions.length === 0) {
    uldWrap.innerHTML = `<div style="grid-column:1/-1;font-size:12px;color:var(--text-secondary);padding:8px 10px;background:var(--bg-canvas);border:1px dashed var(--border-strong);border-radius:6px;">${t('バルク専用機（ULD非搭載・ベルトローダー対応）', 'Tàu bay xếp rời Bulk-only (dùng Belt Loader, không dùng ULD)', 'Bulk-Only Aircraft (Belt Loader Only — No ULDs)')}</div>`;
  } else {
    uldWrap.innerHTML = p.uldPositions.map(pos => `
      <div class="field">
        <label>${pos.id} (${pos.type} / ${pos.holdId}) (${u})</label>
        <input type="number" min="0" step="50" value="${toDisp((wbState.input.ulds && wbState.input.ulds[pos.id]) || 0)}" data-uld="${pos.id}" />
        <span class="field-hint">Max ${fmtWeight(pos.maxWeight, u)} ${u} | ${pos.arm}m</span>
      </div>
    `).join('');
    uldWrap.querySelectorAll('input').forEach(inp => {
      inp.oninput = () => { wbState.input.ulds = wbState.input.ulds || {}; wbState.input.ulds[inp.dataset.uld] = Math.max(0, fromDisp(inp.value)); recalcAndRenderWb(); };
    });
  }

  const fBlock = document.getElementById('wb-fuel-block');
  const fTaxi = document.getElementById('wb-fuel-taxi');
  const fTrip = document.getElementById('wb-fuel-trip');
  fBlock.value = toDisp((wbState.input.fuel && wbState.input.fuel.block) || 0);
  fTaxi.value = toDisp((wbState.input.fuel && wbState.input.fuel.taxi) || 0);
  fTrip.value = toDisp((wbState.input.fuel && wbState.input.fuel.trip) || 0);
  bindNum(fBlock, v => { wbState.input.fuel.block = Math.max(0, fromDisp(v)); });
  bindNum(fTaxi, v => { wbState.input.fuel.taxi = Math.max(0, fromDisp(v)); });
  bindNum(fTrip, v => { wbState.input.fuel.trip = Math.max(0, fromDisp(v)); });

  const eAp = document.getElementById('wb-env-airport');
  const eOat = document.getElementById('wb-env-oat');
  const eWind = document.getElementById('wb-env-wind');
  const eSurf = document.getElementById('wb-env-surface');
  if (eAp) { eAp.value = wbState.env.airport; eAp.onchange = () => { wbState.env.airport = eAp.value; recalcAndRenderWb(); }; }
  if (eOat) { eOat.value = wbState.env.oatC; eOat.oninput = () => { wbState.env.oatC = Number(eOat.value) || 0; recalcAndRenderWb(); }; }
  if (eWind) { eWind.value = wbState.env.windKt; eWind.oninput = () => { wbState.env.windKt = Number(eWind.value) || 0; recalcAndRenderWb(); }; }
  if (eSurf) { eSurf.value = wbState.env.surface; eSurf.onchange = () => { wbState.env.surface = eSurf.value; recalcAndRenderWb(); }; }
}

export function getCurrentWbInputKg() {
  return {
    dow: wbState.dow,
    dowArm: wbState.dowArm,
    stdPaxWt: wbState.stdPaxWt,
    pax: wbState.input.pax,
    holds: wbState.input.holds,
    ulds: wbState.input.ulds,
    fuel: wbState.input.fuel,
    env: wbState.env
  };
}

export function recalcAndRenderWb() {
  const p = AIRCRAFT_PROFILES[wbState.aircraftId];
  const inpKg = getCurrentWbInputKg();
  const res = calculateWeightAndBalance(inpKg, p);
  const conseq = analyzeWbConsequences(inpKg, res, p, wbState.simError);
  wbState.lastResult = res;
  wbState.lastConseq = conseq;
  const u = appState.unit;

  document.getElementById('wb-doi-hint').textContent = `DOI: ${res.doi.toFixed(1)} | LEMAC ${p.lemac}m`;
  const badge = document.getElementById('wb-overall-status');
  badge.textContent = res.status === 'PASS' ? t('制限内', 'Trong giới hạn', 'Within limits') : t(`制限超過 ${res.violations.length}件`, `Vượt ${res.violations.length} giới hạn`, `${res.violations.length} limit(s) exceeded`);
  badge.className = `badge ${res.status === 'PASS' ? 'badge-ok' : 'badge-danger'}`;
  const pulseEl = document.getElementById('wb-efb-pulse');
  if (pulseEl) pulseEl.className = `efb-pulse ${res.status === 'PASS' ? '' : 'err'}`;

  const zfwOk = res.zfw <= p.mzfw && res.zfwMac >= res.zfwLimits.fwdMac && res.zfwMac <= res.zfwLimits.aftMac;
  const towOk = res.tow <= p.mtow && res.towMac >= res.towLimits.fwdMac && res.towMac <= res.towLimits.aftMac;
  const lwOk = res.lw <= p.mlw && res.lwMac >= res.lwLimits.fwdMac && res.lwMac <= res.lwLimits.aftMac;

  document.getElementById('wb-kpi-grid').innerHTML = [
    renderWbRadialGaugeSvg('ZFW / MZFW', res.zfw, p.mzfw, res.zfwMac, zfwOk, u),
    renderWbRadialGaugeSvg('TOW / MTOW', res.tow, p.mtow, res.towMac, towOk, u),
    renderWbRadialGaugeSvg('LW / MLW', res.lw, p.mlw, res.lwMac, lwOk, u)
  ].join('');

  const pf = res.performance;
  document.getElementById('wb-perf-strip').innerHTML = `
    <div class="efb-stat"><div class="efb-stat-lbl">V1 / VR / V2</div><div class="efb-stat-val">${pf.v1Kt}/${pf.vrKt}/${pf.v2Kt}</div><div class="efb-stat-sub">KT (${pf.surface})</div></div>
    <div class="efb-stat ${conseq.hasHiddenErr ? 'err' : ''}"><div class="efb-stat-lbl">STAB TRIM (THS)</div><div class="efb-stat-val">${pf.stabTrimLabel}</div><div class="efb-stat-sub">${conseq.hasHiddenErr ? `ACT ${conseq.actualRes.performance.stabTrimLabel}` : `MAC ${res.towMac.toFixed(1)}%`}</div></div>
    <div class="efb-stat ${res.underloadBeforeLmc < 0 ? 'err' : ''}"><div class="efb-stat-lbl">UNDERLOAD</div><div class="efb-stat-val">${fmtWeight(res.underloadBeforeLmc, u)} ${u}</div><div class="efb-stat-sub">PAY ${fmtWeight(res.payload, u)} ${u}</div></div>
    <div class="efb-stat ${pf.tailStrikeRisk === 'CRITICAL' || pf.tailTippingRisk === 'CRITICAL' ? 'err' : (pf.tailStrikeRisk === 'HIGH' ? 'warn' : '')}"><div class="efb-stat-lbl">TAIL RISK</div><div class="efb-stat-val">${pf.tailTippingRisk === 'CRITICAL' ? 'TIPPING!' : pf.tailStrikeRisk}</div><div class="efb-stat-sub">LIM ${pf.tailStrikePitchDeg}°</div></div>
  `;

  const rwyPct = Math.min(100, (pf.requiredRunwayM / pf.runwayLengthM) * 100);
  const rwyOver = pf.runwayMarginM < 0;
  const fillBg = rwyOver ? 'linear-gradient(90deg,#F43F5E,#BE123C)' : (rwyPct > 85 ? 'linear-gradient(90deg,#F59E0B,#EA580C)' : 'linear-gradient(90deg,#0284C7,#38BDF8)');
  document.getElementById('wb-runway-bar').innerHTML = `
    <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;gap:6px;flex-wrap:wrap;">
      <span style="color:#7DD3FC;">${pf.airportCode} RWY (${pf.runwayLengthM.toLocaleString()}m) · ${pf.surface} · OAT ${pf.oatC}°C · WIND ${pf.windKt >= 0 ? '+' : ''}${pf.windKt}kt</span>
      <strong style="color:${rwyOver ? '#FDA4AF' : '#6EE7B7'};">${pf.requiredRunwayM.toLocaleString()}m (${pf.runwayMarginM >= 0 ? '+' : ''}${pf.runwayMarginM.toLocaleString()}m)</strong>
    </div>
    <div class="efb-runway-track"><div class="efb-runway-fill" style="width:${rwyPct.toFixed(1)}%;background:${fillBg};"></div></div>
    <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:10px;color:#94A3B8;">
      <span>PERF-LIM MTOW: ${fmtWeight(pf.effectiveMtow, u)} ${u}</span>
      <span>${pf.envPenaltyM !== 0 ? `WX ${pf.envPenaltyM > 0 ? '+' : ''}${pf.envPenaltyM}m` : 'ISA DRY'}</span>
    </div>
  `;

  document.getElementById('wb-mac-live-tag').textContent = `TOW ${res.towMac.toFixed(1)}% MAC (${res.towLimits.fwdMac.toFixed(1)}–${res.towLimits.aftMac.toFixed(1)}%)`;
  const svgWrap = document.getElementById('wb-svg-wrap');
  svgWrap.innerHTML = renderCgEnvelopeSvg(res, p, conseq, u);
  // T05 Part D: on narrow screens where #wb-svg-wrap scrolls horizontally, center the TOW point
  if (svgWrap.scrollWidth > svgWrap.clientWidth) {
    const svgEl = svgWrap.querySelector('svg');
    const towTxt = svgEl && [...svgEl.querySelectorAll('text')].find(el => (el.textContent || '').trim().startsWith('TOW'));
    const vbW = svgEl && svgEl.viewBox && svgEl.viewBox.baseVal ? svgEl.viewBox.baseVal.width : 480;
    const tx = towTxt ? parseFloat(towTxt.getAttribute('x') || '0') : vbW * 0.5;
    if (vbW > 0 && tx > 0) {
      const targetScroll = (tx / vbW) * svgEl.clientWidth - svgWrap.clientWidth * 0.5;
      svgWrap.scrollLeft = Math.max(0, Math.min(svgWrap.scrollWidth - svgWrap.clientWidth, targetScroll));
    }
  }

  document.getElementById('wb-err-aft-val').textContent = `+${fmtWeight(wbState.simError.unreportedAftKg, u)} ${u}`;
  document.getElementById('wb-err-fwd-val').textContent = `+${fmtWeight(wbState.simError.unreportedFwdKg, u)} ${u}`;

  const presets = [
    { id: 'normal', ja: '✓ 標準', vi: '✓ Chuẩn', en: '✓ Nominal', danger: false },
    { id: 'lmc_aft', ja: '⚠ 未報告LMC', vi: '⚠ Quên báo LMC', en: '⚠ Unreported LMC', danger: true },
    { id: 'tail_tip', ja: '🔴 尻もち', vi: '🔴 Sập đuôi', en: '🔴 Tail-Tipping', danger: true },
    { id: 'nose_heavy', ja: '🔴 機首重', vi: '🔴 Nặng mũi', en: '🔴 Nose-Heavy', danger: true },
    { id: 'over_mtow', ja: '🔴 MTOW超過', vi: '🔴 Vượt MTOW', en: '🔴 Over MTOW', danger: true }
  ];
  const prEl = document.getElementById('wb-fault-presets');
  prEl.innerHTML = presets.map(pr => `<button class="efb-btn ${pr.danger ? 'danger' : ''} ${wbState.activeFaultPreset === pr.id ? 'active' : ''}" data-preset="${pr.id}">${t(pr.ja, pr.vi, pr.en)}</button>`).join('');
  prEl.querySelectorAll('button').forEach(b => { b.onclick = () => applyWbFaultPreset(b.dataset.preset); });

  const cb = document.getElementById('wb-conseq-badge');
  cb.textContent = conseq.overallRisk;
  cb.className = `badge ${conseq.overallRisk === 'SAFE' ? 'badge-ok' : (conseq.overallRisk === 'SEVERE' ? 'badge-warn' : 'badge-danger')}`;
  document.getElementById('wb-conseq-svg-wrap').innerHTML = renderConsequenceAircraftSvg(p, conseq);

  document.getElementById('wb-conseq-list').innerHTML = conseq.consequences.length === 0
    ? `<div class="conseq-card ok"><strong class="ja">${t('✓ 異常・誤計算リスクなし', '✓ An toàn — Không có nguy cơ tính sai', '✓ Nominal — No Miscalculation or CG Hazard')}</strong></div>`
    : conseq.consequences.map(c => `
      <div class="conseq-card ${c.severity === 'SEVERE' ? 'warn' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong style="font-size:12px;font-family:var(--font-mono);">${c.id}</strong>
          <span class="badge ${c.severity === 'CRITICAL' ? 'badge-danger' : 'badge-warn'}">${c.severity}</span>
        </div>
        <div class="ja" style="font-size:12.5px;">${t(c.ja, c.vi, c.en)}</div>
        <div class="ja" style="font-size:11.5px;margin-top:5px;opacity:0.9;">🛡 ${t(c.sopJa, c.sopVi, c.sopEn)}</div>
      </div>
    `).join('');

  document.getElementById('wb-alerts').innerHTML = res.violations.length === 0
    ? `<div class="alert alert-ok">${t('すべての重量・貨物室・CG制限を満たしています。', 'Tất cả giới hạn trọng lượng, hầm hàng & CG đều hợp lệ.', 'All structural weight, hold, ULD, and CG envelope limits are satisfied.')}</div>`
    : res.violations.map(v => `<div class="alert alert-danger"><strong>⚠ </strong>${t(v.ja, v.vi, v.en)}</div>`).join('');

  document.getElementById('wb-suggestions').innerHTML = res.suggestions.length > 0
    ? `<div class="alert alert-warn"><strong>${t('調整アドバイス:', 'Gợi ý điều chỉnh:', 'Load Adjustment Advice:')}</strong><ul style="margin:6px 0 0 18px;padding:0;">${res.suggestions.map(s => `<li>${t(s.ja, s.vi, s.en)}</li>`).join('')}</ul></div>`
    : '';

  const holdRows = Object.values(res.holdSummary).map(h => {
    const over = h.totalWeight > h.maxWeight;
    const uldStr = h.ulds.filter(x => x.weight > 0).map(x => `${x.id}:${fmtWeight(x.weight, u)}`).join(', ') || '—';
    return `<tr class="${over ? 'row-error' : ''}"><td>${h.id}</td><td class="num">${fmtWeight(h.bag, u)}</td><td class="num">${fmtWeight(h.cargo, u)}</td><td class="num">${fmtWeight(h.uldWeight, u)}</td><td class="num">${fmtWeight(h.totalWeight, u)} / ${fmtWeight(h.maxWeight, u)}</td><td style="font-family:var(--font-mono);font-size:11px;">${uldStr}</td></tr>`;
  }).join('');

  document.getElementById('wb-loadsheet-content').innerHTML = `
    <div style="font-size:12px;color:var(--text-secondary);margin-bottom:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
      <span><strong>AC:</strong> ${t(p.name, p.nameVi || p.name, p.nameEn || p.name)}</span>
      <span><strong>PAX:</strong> ${res.totalPaxCount}</span>
      <span><strong>THS:</strong> ${pf.stabTrimLabel} · <strong>V1/VR/V2:</strong> ${pf.v1Kt}/${pf.vrKt}/${pf.v2Kt}kt</span>
      <span><strong>STATUS:</strong> ${res.status}</span>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Item</th><th class="num">Actual (${u})</th><th class="num">Limit (${u})</th><th class="num">Arm</th><th class="num">%MAC</th><th class="num">Allowed</th></tr></thead><tbody>
      <tr class="${!zfwOk ? 'row-error' : ''}"><td><strong>ZFW</strong></td><td class="num"><strong>${fmtWeight(res.zfw, u)}</strong></td><td class="num">${fmtWeight(p.mzfw, u)}</td><td class="num">${res.zfwCgArm.toFixed(2)}</td><td class="num"><strong>${res.zfwMac.toFixed(1)}%</strong></td><td class="num">${res.zfwLimits.fwdMac.toFixed(1)}–${res.zfwLimits.aftMac.toFixed(1)}%</td></tr>
      <tr class="${!towOk ? 'row-error' : ''}"><td><strong>TOW</strong></td><td class="num"><strong>${fmtWeight(res.tow, u)}</strong></td><td class="num">${fmtWeight(p.mtow, u)}</td><td class="num">${res.towCgArm.toFixed(2)}</td><td class="num"><strong>${res.towMac.toFixed(1)}%</strong></td><td class="num">${res.towLimits.fwdMac.toFixed(1)}–${res.towLimits.aftMac.toFixed(1)}%</td></tr>
      <tr class="${!lwOk ? 'row-error' : ''}"><td><strong>LW</strong></td><td class="num"><strong>${fmtWeight(res.lw, u)}</strong></td><td class="num">${fmtWeight(p.mlw, u)}</td><td class="num">${res.lwCgArm.toFixed(2)}</td><td class="num"><strong>${res.lwMac.toFixed(1)}%</strong></td><td class="num">${res.lwLimits.fwdMac.toFixed(1)}–${res.lwLimits.aftMac.toFixed(1)}%</td></tr>
    </tbody></table></div>
    <div class="section-label" style="margin-top:12px;">LIR — Load Instruction / Report</div>
    <div class="table-wrap"><table><thead><tr><th>Hold</th><th class="num">Bag</th><th class="num">Cargo</th><th class="num">ULD</th><th class="num">Total/Max</th><th>Positions</th></tr></thead><tbody>${holdRows}</tbody></table></div>
    ${(() => {
      const lc = WB_LMC_CASES[wbState.lmcIdx % WB_LMC_CASES.length];
      const opts = [
        { id: 'lmc', ja: '✍ LMC欄へ追記・機長報告で出発OK', vi: '✍ Ghi bổ sung mục LMC & báo Cơ trưởng', en: '✍ Record LMC Entry & Notify Captain' },
        { id: 'reissue', ja: '🔄 LMC許容超過 — Load Sheet再作成必須', vi: '🔄 Vượt ngưỡng LMC — Bắt buộc lập lại Load Sheet', en: '🔄 Exceeds LMC Cap — Re-issue Load Sheet' },
        { id: 'refuse', ja: '🚫 残搭載余裕超過 — 追加搭載拒否（MTOW/MZFW保護）', vi: '🚫 Vượt Underload — Từ chối nhận thêm tải', en: '🚫 Exceeds Underload — Refuse Extra Load' }
      ];
      return `
        <div class="no-print" style="margin-top:14px;padding:12px;border-radius:10px;border:1px solid var(--border-strong);background:var(--surface-2);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <strong class="ja" style="font-size:13px;">⏱ ${t('直前変更 (LMC) 判断トレーニング', 'Thực hành xử lý LMC giờ chót (4 tình huống)', 'Last Minute Change (LMC) Decision Drill (4)')}</strong>
            <span class="badge badge-accent">${(wbState.lmcIdx % WB_LMC_CASES.length) + 1}/${WB_LMC_CASES.length} · Best ${appState.wbLmcBest || 0}/${WB_LMC_CASES.length}</span>
          </div>
          <div class="ja" style="font-size:12.5px;margin-bottom:10px;">${t(lc.sitJa, lc.sitVi, lc.sitEn)}</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${opts.map(o => {
              const cls = wbState.lmcPicked !== null ? (o.id === lc.ans ? 'correct' : (o.id === wbState.lmcPicked ? 'wrong' : '')) : '';
              return `<button class="quiz-opt ${cls}" data-lmcans="${o.id}" ${wbState.lmcPicked !== null ? 'disabled' : ''}>${t(o.ja, o.vi, o.en)}</button>`;
            }).join('')}
          </div>
          ${wbState.lmcPicked !== null ? `
            <div class="alert ${wbState.lmcPicked === lc.ans ? 'alert-ok' : 'alert-danger'}" style="margin-top:8px;margin-bottom:6px;font-size:12.5px;">${t(lc.expJa, lc.expVi, lc.expEn)}</div>
            <button class="btn btn-sm btn-primary" id="wb-lmc-next">${t('次のLMCケース →', 'Ca LMC tiếp theo →', 'Next LMC Case →')}</button>
          ` : ''}
        </div>
      `;
    })()}
  `;

  document.querySelectorAll('[data-lmcans]').forEach(b => {
    b.onclick = () => {
      const lc = WB_LMC_CASES[wbState.lmcIdx % WB_LMC_CASES.length];
      wbState.lmcPicked = b.dataset.lmcans;
      if (b.dataset.lmcans === lc.ans) {
        wbState.lmcScore = Math.min(WB_LMC_CASES.length, wbState.lmcScore + 1);
        if (wbState.lmcScore > (appState.wbLmcBest || 0)) { appState.wbLmcBest = wbState.lmcScore; saveState(); }
      }
      recalcAndRenderWb();
    };
  });
  const lmcN = document.getElementById('wb-lmc-next');
  if (lmcN) lmcN.onclick = () => {
    if (wbState.lmcIdx < WB_LMC_CASES.length - 1) wbState.lmcIdx += 1;
    else { wbState.lmcIdx = 0; wbState.lmcScore = 0; }
    wbState.lmcPicked = null;
    recalcAndRenderWb();
  };

  ensureWbSplit3D();
}
