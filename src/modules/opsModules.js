// Modules A (Turnaround + Live Real-Geo 3D Engine), B (Passenger), C (Cargo & DGR), E (Safety & SMS)
import {
  JP_AIRPORTS, TA_STEPS, TA_EVENTS,
  PAX_SCENARIOS,
  ULD_CATALOG, EXPORT_STEPS, IMPORT_STEPS, DGR_CASES,
  SAFETY_CHECKLIST_GROUPS
} from '../data/airports.js';
import { renderDgrSvg } from '../data/quizVisuals.js';
import { AIRPORT_GEO_DATA } from '../data/airport_geo_data.js';
import { AIRCRAFT_3D_SPECS, AIRLINE_LIVERIES } from '../three3d/aircraft_3d_models.js';
import { renderUldBuildupUI, stopUldBuildup3D } from './uldBuildupModule.js';
import { appState, saveState, updateProgressBadges, t, bi } from '../core/state.js';
import { reshuffleOptions, shuffleInPlace } from '../core/drillUtil.js';
import { planStep, spanOf, criticalIds, turnaroundScore } from '../core/turnaroundPlan.js';

// Đáp án đúng trong dữ liệu gốc luôn đứng đầu: xáo mỗi lần mở app và mỗi khi làm lại
reshuffleOptions(PAX_SCENARIOS);
reshuffleOptions(DGR_CASES);
reshuffleOptions(TA_EVENTS);

// ============================================================
// MODULE A: TURNAROUND SIMULATOR + REAL-GEO 3D AIRPORT ENGINE
// ============================================================
export const taState = {
  airport: 'NGO',
  spotId: 'S07',
  aircraftType: 'B789',
  liveryId: appState.livery || 'ANA',
  cameraPreset: 'spot', // 'overview' | 'tower' | 'spot'
  showBlastZone: true,
  done: [],
  sched: {}, // { mã bước: { s: phút bắt đầu, e: phút xong } }
  delayMin: 0, // thời gian mất thêm do sự cố
  elapsedMin: 0,
  safetyScore: 100,
  activeEvent: null,
  eventResolved: {},
  maxCodeNotice: '',
  logs: []
};

const _TA_CODE_RANK = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6 };
function _taAcCode(wingspanM) {
  return wingspanM <= 24 ? 'B' : wingspanM <= 36 ? 'C' : wingspanM <= 52 ? 'D' : wingspanM <= 65 ? 'E' : 'F';
}
function _enforceStandMaxCode(geo, spotId) {
  const sp = (geo.spots || []).find(s => s.id === spotId) || (geo.spots && geo.spots[0]);
  if (!sp || !sp.maxCode) { taState.maxCodeNotice = ''; return false; }
  const maxRank = _TA_CODE_RANK[sp.maxCode] || 6;
  const curSpec = AIRCRAFT_3D_SPECS[taState.aircraftType] || AIRCRAFT_3D_SPECS.B789;
  const curRank = _TA_CODE_RANK[_taAcCode(curSpec.wingspanM || 36)] || 3;
  if (curRank <= maxRank) { taState.maxCodeNotice = ''; return false; }
  // Pick the largest permitted aircraft (by wingspanM) with ICAO code <= sp.maxCode
  const allowed = Object.values(AIRCRAFT_3D_SPECS)
    .filter(ac => (_TA_CODE_RANK[_taAcCode(ac.wingspanM || 36)] || 3) <= maxRank)
    .sort((a, b) => (b.wingspanM || 0) - (a.wingspanM || 0));
  if (!allowed.length) return false;
  const nextAc = allowed[0];
  const prevName = curSpec.shortName || taState.aircraftType;
  const standNo = sp.standNo || sp.id;
  taState.aircraftType = nextAc.id;
  taState.maxCodeNotice = t(
    `⚠ Stand ${standNo} は最大 Code ${sp.maxCode} のため、${prevName} → ${nextAc.shortName} に自動変更しました`,
    `⚠ Stand ${standNo} tối đa code ${sp.maxCode}: đã tự đổi ${prevName} → ${nextAc.shortName}`,
    `⚠ Stand ${standNo} max Code ${sp.maxCode}: auto-switched ${prevName} → ${nextAc.shortName}`
  );
  return true;
}

let taScene3d = null;
let taOpenWbCb = null;

// Tên ngắn của từng bước (bỏ phần trong ngoặc) cho nhật ký, biểu đồ và câu báo lỗi
function stepName(id) {
  const st = TA_STEPS.find(x => x.id === id);
  return st ? t(st.ja, st.vi, st.en).replace(/\s*[（(][^（）()]*[）)]\s*/g, ' ').trim() : id;
}

// Biểu đồ thời gian: việc nào chạy song song, việc nào nằm trên đường găng
function ganttHtml(targetMin) {
  const rows = taState.done.filter(id => taState.sched[id]);
  if (!rows.length) return '';
  const crit = criticalIds(taState.sched);
  const max = Math.max(targetMin, taState.elapsedMin, 10);
  return `<div class="card-title"><span class="ja">${t('作業タイムライン', 'Dòng thời gian', 'Timeline')}</span></div>
    <div class="ta-gantt" style="--goal:${(targetMin / max) * 100}%">
      ${rows.map(id => { const x = taState.sched[id]; return `<div class="ta-gantt-row"><span class="ja">${stepName(id)}</span><div><i class="${crit.has(id) ? 'crit' : ''}" style="left:${(x.s / max) * 100}%;width:${((x.e - x.s) / max) * 100}%"></i></div></div>`; }).join('')}
    </div>
    <p class="ta-gantt-note">${t('濃い色の作業が全体の時間を決めています。それ以外は並行して進められます。', 'Thanh đậm là chuỗi việc quyết định tổng thời gian. Các việc còn lại làm song song được.', 'Dark bars set the total time. The rest can run in parallel.')}</p>`;
}

export function setTurnaroundNavCallback(cb) {
  taOpenWbCb = cb;
}

export function stopTurnaround3D() {
  if (taScene3d) taScene3d.stop();
}

async function ensureTurnaround3D() {
  const canvas = document.getElementById('ta-3d-canvas');
  if (!canvas) return;
  if (!taScene3d || taScene3d.canvas !== canvas) {
    if (taScene3d) taScene3d.dispose();
    try {
      const { TurnaroundScene3D } = await import('../three3d/TurnaroundScene3D.js');
      taScene3d = new TurnaroundScene3D(canvas, {
        airportCode: taState.airport,
        spotId: taState.spotId,
        aircraftType: taState.aircraftType,
        liveryId: taState.liveryId
      });
      taScene3d.setCameraPreset(taState.cameraPreset, true);
      taScene3d.syncTurnaroundSteps(taState.done);
      taScene3d.start();
    } catch (err) {
      const overlay = document.getElementById('ta-3d-status');
      if (overlay) overlay.textContent = `3D Standby: ${err.message}`;
    }
  } else {
    if (taScene3d.airportCode !== taState.airport) {
      taScene3d.loadAirport(taState.airport, taState.spotId);
    } else if (taScene3d.spotId !== taState.spotId) {
      taScene3d.setSpot(taState.spotId);
    }
    if (taScene3d.aircraftType !== taState.aircraftType || taScene3d.liveryId !== taState.liveryId) {
      taScene3d.setAircraftAndLivery(taState.aircraftType, taState.liveryId);
    }
    taScene3d.syncTurnaroundSteps(taState.done);
    taScene3d.start();
  }
}

function resetTurnaround(airportCode) {
  if (airportCode && AIRPORT_GEO_DATA[airportCode]) {
    taState.airport = airportCode;
    taState.spotId = AIRPORT_GEO_DATA[airportCode].spots[0].id;
  }
  const geo = AIRPORT_GEO_DATA[taState.airport] || AIRPORT_GEO_DATA.NGO;
  _enforceStandMaxCode(geo, taState.spotId);
  taState.done = [];
  taState.sched = {};
  taState.delayMin = 0;
  taState.elapsedMin = 0;
  taState.safetyScore = 100;
  reshuffleOptions(TA_EVENTS);
  taState.activeEvent = null;
  taState.eventResolved = {};
  taState.logs = [];
  if (taScene3d) {
    if (airportCode) taScene3d.loadAirport(taState.airport, taState.spotId);
    taScene3d.setAircraftAndLivery(taState.aircraftType, taState.liveryId);
    taScene3d.syncTurnaroundSteps([]);
    taScene3d.setCameraPreset(taState.cameraPreset, false);
  }
  renderTurnaroundControlsAndChecklist();
}

function renderTurnaroundShell(mount) {
  if (mount.querySelector('#ta-3d-canvas')) return;
  mount.innerHTML = `
    <div id="ta-top-bar"></div>
    <div class="card ta-3d-card" style="margin-bottom:14px;padding:12px;">
      <div id="ta-3d-controls"></div>
      <div class="ta-3d-stage">
        <canvas id="ta-3d-canvas"></canvas>
        <div class="ta-3d-hud-top">
          <span class="ta-hud-pill" id="ta-3d-status"></span>
          <span class="ta-hud-pill" id="ta-3d-hint"></span>
        </div>
        <div class="ta-cam-bar" id="ta-cam-bar"></div>
      </div>
      <div id="ta-attach-strip" class="ta-attach-strip"></div>
    </div>
    <div id="ta-body-mount"></div>
  `;
}

function renderTurnaroundControlsAndChecklist() {
  const mount = document.getElementById('turnaround-mount');
  if (!mount) return;
  renderTurnaroundShell(mount);

  const ap = JP_AIRPORTS[taState.airport] || JP_AIRPORTS.NGO;
  const geo = AIRPORT_GEO_DATA[taState.airport] || AIRPORT_GEO_DATA.NGO;
  const spec = AIRCRAFT_3D_SPECS[taState.aircraftType] || AIRCRAFT_3D_SPECS.B789;
  const liv = AIRLINE_LIVERIES[taState.liveryId] || AIRLINE_LIVERIES.ANA;
  const finished = taState.done.length === TA_STEPS.length;
  const delayMin = Math.max(0, taState.elapsedMin - ap.targetMin);
  const finalScore = turnaroundScore(taState.safetyScore, taState.elapsedMin, ap.targetMin);

  // 1. Airport Selector + Timer Bar
  const topBar = document.getElementById('ta-top-bar');
  if (topBar) {
    topBar.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <div style="font-size:12px;color:var(--text-muted);">${t('空港選択（5大拠点・実測WGS84 3D同期）', 'Chọn sân bay Nhật Bản (5 sân bay thực tế · Đồng bộ 3D WGS84)', 'Select Japanese Airport (5 Real WGS84 3D Airports)')}</div>
            <div class="h-scroll-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
              ${Object.values(JP_AIRPORTS).map(a => `
                <button class="btn btn-sm ${taState.airport === a.code ? 'btn-primary' : ''}" data-ta-ap="${a.code}">${a.code} (${a.targetMin}m)</button>
              `).join('')}
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="badge ${delayMin ? 'badge-warn' : 'badge-accent'}">⏱ ${taState.elapsedMin} / ${ap.targetMin} ${t('分', 'phút', 'min')}</span>
            <span class="badge ${taState.safetyScore >= 85 ? 'badge-ok' : 'badge-danger'}">🛡 ${t('安全', 'An toàn', 'Safety')} ${taState.safetyScore}</span>
            <button class="btn btn-sm ${taState.showBlastZone ? 'btn-danger-outline' : ''}" id="ta-toggle-blast">🔥 ${t('ブラスト危険域', 'Vùng nguy hiểm sau máy bay', 'Jet Blast Zone')}</button>
            <button class="btn btn-sm" id="ta-sync-wb">⚖ ${t('W&Bへ同期', 'Mở W&B tàu bay này', 'Sync to W&B')}</button>
            <button class="btn btn-sm" id="ta-reset">↺ ${t('リセット', 'Làm lại', 'Reset')}</button>
          </div>
        </div>
        <div class="alert alert-info" style="margin-top:10px;margin-bottom:0;font-size:12.5px;">
          <strong class="ja">${bi(geo.nameJa, geo.nameVi, geo.nameEn)}</strong> ·
          <span style="font-family:var(--font-mono);font-size:11.5px;">RWY ${geo.runways.map(r => `${r.label} (${r.lengthM}m)`).join(' · ')} · Elev ${geo.origin.alt}m</span><br/>
          <span class="ja">${t(ap.ruleJa, ap.ruleVi, ap.ruleEn || geo.regionEn)}</span>
        </div>
      </div>
    `;
  }

  // 2. 3D Aircraft + Livery + Spot Toolbar (T10 R7: disable aircraft exceeding stand maxCode + trilingual note)
  const ctrlEl = document.getElementById('ta-3d-controls');
  if (ctrlEl) {
    const activeSpotObj = geo.spots.find(s => s.id === taState.spotId) || geo.spots[0];
    const spotMaxCode = activeSpotObj && activeSpotObj.maxCode;
    const spotNoLbl = (activeSpotObj && activeSpotObj.standNo) || (activeSpotObj && activeSpotObj.id) || '';
    const maxRank = spotMaxCode ? (_TA_CODE_RANK[spotMaxCode] || 6) : 6;
    const maxNote = spotMaxCode
      ? t(`Stand ${spotNoLbl}: 最大 Code ${spotMaxCode}`, `Stand ${spotNoLbl}: tối đa code ${spotMaxCode}`, `Stand ${spotNoLbl}: max Code ${spotMaxCode}`)
      : '';
    ctrlEl.innerHTML = `
      <div class="ta-3d-toolbar">
        <div class="ta-tool-grp">
          <span class="ta-tool-lbl">${t('機種 (3D実寸)', 'Tàu bay (Tỷ lệ thật)', 'Aircraft (1:1m)')}${maxNote ? ` <span style="font-size:11px;color:var(--text-muted);">(${maxNote})</span>` : ''}</span>
          <div class="h-scroll-row" style="display:flex;gap:4px;flex-wrap:wrap;">
            ${Object.values(AIRCRAFT_3D_SPECS).map(ac => {
              const acCode = _taAcCode(ac.wingspanM || 36);
              const over = Boolean(spotMaxCode && (_TA_CODE_RANK[acCode] || 3) > maxRank);
              const tip = over ? `${maxNote} (${ac.shortName}: Code ${acCode})` : `${ac.shortName} (Code ${acCode})`;
              return `<button class="btn btn-sm ${taState.aircraftType === ac.id ? 'btn-primary' : ''}" data-ta-ac="${ac.id}" title="${tip}" ${over ? 'disabled style="opacity:0.38;cursor:not-allowed;border-style:dashed;"' : ''}>${ac.shortName}</button>`;
            }).join('')}
          </div>
          ${taState.maxCodeNotice ? `<div style="margin-top:4px;font-size:11.5px;color:#fbbf24;">${taState.maxCodeNotice}</div>` : ''}
        </div>
        <div class="ta-tool-grp">
          <span class="ta-tool-lbl">${t('航空会社塗装', 'Màu sơn hãng (Livery)', 'Airline Livery')}</span>
          <div class="h-scroll-row" style="display:flex;gap:4px;flex-wrap:wrap;">
            ${Object.values(AIRLINE_LIVERIES).map(l => `
              <button class="btn btn-sm ${taState.liveryId === l.id ? 'btn-primary' : ''}" data-ta-liv="${l.id}" style="${taState.liveryId === l.id ? `background:${l.badgeColor};border-color:${l.badgeColor};color:#fff;` : ''}">${l.shortName}</button>
            `).join('')}
          </div>
        </div>
        <div class="ta-tool-grp">
          <span class="ta-tool-lbl">${t('駐機スポット', 'Vị trí đỗ (Spot)', 'Gate / Spot')}</span>
          <select id="ta-spot-sel" style="min-width:170px;height:30px;font-size:12px;">
            ${geo.spots.map(s => `<option value="${s.id}" ${s.id === taState.spotId ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </div>
      </div>
    `;
  }

  // 3. Camera Presets Overlay inside 3D Viewport
  const camBar = document.getElementById('ta-cam-bar');
  if (camBar) {
    const presets = [
      { id: 'overview', icon: '🌐', ja: '空港全体 (Overview)', vi: 'Toàn cảnh sân bay (Overview)', en: 'Airport Overview' },
      { id: 'tower', icon: '🗼', ja: '管制塔視点 (ATC Tower)', vi: 'Tháp không lưu (ATC Tower)', en: 'ATC Tower View' },
      { id: 'spot', icon: '✈', ja: 'スポット近接 (Apron)', vi: 'Cận cảnh sân đỗ (Apron/Spot)', en: 'Apron / Spot View' }
    ];
    camBar.innerHTML = presets.map(p => `
      <button class="btn btn-sm ${taState.cameraPreset === p.id ? 'btn-primary' : ''}" data-ta-cam="${p.id}">
        ${p.icon} ${t(p.ja, p.vi, p.en)}
      </button>
    `).join('');
  }

  const statusEl = document.getElementById('ta-3d-status');
  if (statusEl) {
    const hint = document.getElementById('ta-3d-hint');
    const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
    if (hint) hint.textContent = touch
      ? t('1本指で回転・2本指で拡大と移動', '1 ngón: xoay · 2 ngón: phóng to, dời', '1 finger: orbit · 2 fingers: zoom, pan')
      : t('ドラッグ：回転・ホイール：拡大・Shift+ドラッグ：移動', 'Kéo: xoay · Lăn chuột: phóng to · Shift+kéo: dời', 'Drag: orbit · Wheel: zoom · Shift+drag: pan');
    statusEl.textContent = `✈ ${geo.code} (${geo.icao}) · ${taState.spotId} · ${spec.shortName} [${liv.shortName}] · ${spec.lengthM}m × ${spec.wingspanM}m`;
  }

  // 4. Exact GSE Attach Points Telemetry Strip (proves zero clipping & exact meter coordinates!)
  const attEl = document.getElementById('ta-attach-strip');
  if (attEl) {
    const apPts = spec.attachPoints;
    const spotObj = geo.spots.find(s => s.id === taState.spotId) || geo.spots[0];
    const paxTag = spotObj.hasPbb !== false
      ? t('左舷L1: PBB搭乗橋', 'Cửa trái L1: Ống lồng PBB', 'Port L1: PBB Bridge')
      : t('左舷L1: ステップ車', 'Cửa trái L1: Xe thang', 'Port L1: Pax Stairs');
    const loaderTag = spec.gseCargoType === 'highloader'
      ? t(`ハイリフト (${spec.uldCode}) ＋ 後部ベルト`, `High-Loader (${spec.uldCode}) + Belt hầm Bulk`, `High-Loader (${spec.uldCode}) + Bulk Belt`)
      : t('ベルトローダー専用 (Bulk)', 'Chỉ dùng Belt Loader (Bulk)', 'Belt Loader Only (Bulk)');
    attEl.innerHTML = `
      <span><strong>${t('実機GSE配置・接続座標', 'Vị trí GSE chuẩn giáo trình (từ mũi tàu)', 'Textbook GSE Stations (from Nose)')}:</strong></span>
      <span class="badge badge-neutral">${paxTag} (${apPts.doorL1.metersFromNose}m)</span>
      <span class="badge badge-neutral">R1 Catering: ${apPts.doorR1.metersFromNose}m (-19cm)</span>
      <span class="badge badge-neutral">Cargo Fwd/Aft/Bulk: ${apPts.cargoFwd.metersFromNose}m / ${apPts.cargoAft.metersFromNose}m / ${apPts.bulkDoor.metersFromNose}m</span>
      <span class="badge badge-neutral">Hydrant Fuel: ${apPts.fuelPort.metersFromNose}m</span>
      <span class="badge badge-accent">${loaderTag}</span>
    `;
  }

  // 5. Turnaround Event + 12-Step Checklist + Log
  const body = document.getElementById('ta-body-mount');
  if (body) {
    body.innerHTML = `
      ${taState.activeEvent ? `
        <div class="card" style="margin-bottom:14px;border:2px solid var(--warn);">
          <div class="card-title"><span class="ja">⚡ ${bi(taState.activeEvent.titleJa, taState.activeEvent.titleVi, taState.activeEvent.titleEn)}</span><span class="badge badge-warn">${t('イレギュラー', 'Sự cố', 'Irregular')}</span></div>
          <p class="ja" style="font-size:13px;margin-top:0;">${t(taState.activeEvent.descJa, taState.activeEvent.descVi, taState.activeEvent.descEn)}</p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${taState.activeEvent.options.map((ch, idx) => `
              <button class="btn" data-ta-ev="${idx}" style="justify-content:flex-start;text-align:left;height:auto;padding:10px 12px;">
                <span class="ja">${bi(ch.ja, ch.vi, ch.en)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${finished ? `
        <div class="alert ${finalScore >= 80 ? 'alert-ok' : 'alert-warn'}" style="margin-bottom:14px;">
          <strong>🏁 ${t('オフブロック完了', 'Tàu bay đã rời bãi', 'Off-block complete')} · ${finalScore}/100</strong>
          <div>${t(`所要 ${taState.elapsedMin}分（目標 ${ap.targetMin}分${delayMin ? `・${delayMin}分遅れ` : '・定時'}）。1分遅れるごとに2点引かれます。`,
              `Mất ${taState.elapsedMin} phút (mục tiêu ${ap.targetMin} phút${delayMin ? `, trễ ${delayMin} phút` : ', đúng giờ'}). Mỗi phút trễ trừ 2 điểm.`,
              `Took ${taState.elapsedMin} min (target ${ap.targetMin} min${delayMin ? `, ${delayMin} min late` : ', on time'}). Each late minute costs 2 points.`)}</div>
        </div>
      ` : ''}

      <div class="workspace-grid">
        <div class="card">
          <div class="card-title">
            <span class="ja">${t('12ステップ ターンアラウンド手順（3D GSE自動出動）', '12 bước Turnaround (Xe GSE tự động di chuyển trên sân 3D)', '12-Step Turnaround (Auto-Dispatches 3D GSE on Service Road)')}</span>
            <span class="badge badge-neutral">${taState.done.length}/${TA_STEPS.length}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:7px;">
            ${TA_STEPS.map((st, idx) => {
              const isDone = taState.done.includes(st.id);
              const missingReqs = st.req.filter(r => !taState.done.includes(r));
              const ready = !isDone && missingReqs.length === 0;
              return `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;border:1px solid ${isDone ? 'var(--ok)' : (ready ? 'var(--accent)' : 'var(--border)')};background:${isDone ? 'var(--ok-soft)' : 'var(--surface-2)'};">
                  <div>
                    <div class="ja" style="font-size:13px;font-weight:700;">${idx + 1}. ${t(st.ja, st.vi, st.en)} <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">(${st.duration}m)</span></div>
                    <div class="ja" style="font-size:11.5px;color:var(--text-secondary);">${t(st.detailJa, st.detailVi, st.detailEn)}</div>
                  </div>
                  <button class="btn btn-sm ${isDone ? '' : (ready ? 'btn-primary' : '')}" data-ta-step="${st.id}" ${isDone || taState.activeEvent ? 'disabled' : ''}>
                    ${isDone ? '✓' : t('実行', 'Thực hiện', 'Execute')}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card">
          ${ganttHtml(ap.targetMin)}
          <div class="card-title"><span class="ja">${t('運用ログ', 'Nhật ký vận hành', 'Operations log')}</span></div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:540px;overflow-y:auto;">
            ${taState.logs.length === 0
              ? `<div style="font-size:12.5px;color:var(--text-muted);">${t('ステップ1「駐機誘導」から開始すると、3D画面上でGSE車両がサービスロードを通って自動接近します。', 'Bắt đầu từ bước 1 (Marshalling) — các xe GSE trên sân đỗ 3D sẽ tự động chạy theo đường dịch vụ tới đúng vị trí quanh tàu bay.', 'Start from Step 1 (Marshalling) to watch GSE vehicles drive along the 3D service road to exact aircraft attach points.')}</div>`
              : taState.logs.map(l => `<div class="alert alert-${l.type}" style="margin:0;padding:7px 10px;font-size:12px;">${l.msg}</div>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // Bind Listeners
  mount.querySelectorAll('[data-ta-ap]').forEach(b => { b.onclick = () => resetTurnaround(b.dataset.taAp); });
  mount.querySelectorAll('[data-ta-ac]').forEach(b => {
    b.onclick = () => {
      if (b.disabled) return;
      taState.maxCodeNotice = '';
      taState.aircraftType = b.dataset.taAc;
      if (taScene3d) taScene3d.setAircraftAndLivery(taState.aircraftType, taState.liveryId);
      renderTurnaroundControlsAndChecklist();
    };
  });
  mount.querySelectorAll('[data-ta-liv]').forEach(b => {
    b.onclick = () => {
      taState.liveryId = b.dataset.taLiv;
      appState.livery = taState.liveryId;
      saveState();
      if (taScene3d) taScene3d.setAircraftAndLivery(taState.aircraftType, taState.liveryId);
      renderTurnaroundControlsAndChecklist();
    };
  });
  mount.querySelectorAll('[data-ta-cam]').forEach(b => {
    b.onclick = () => {
      taState.cameraPreset = b.dataset.taCam;
      if (taScene3d) taScene3d.setCameraPreset(taState.cameraPreset, false);
      renderTurnaroundControlsAndChecklist();
    };
  });
  const spotSel = document.getElementById('ta-spot-sel');
  if (spotSel) {
    spotSel.onchange = () => {
      taState.spotId = spotSel.value;
      const changed = _enforceStandMaxCode(geo, taState.spotId);
      if (taScene3d) {
        taScene3d.setSpot(taState.spotId);
        if (changed) taScene3d.setAircraftAndLivery(taState.aircraftType, taState.liveryId);
      }
      renderTurnaroundControlsAndChecklist();
    };
  }
  const blastBtn = document.getElementById('ta-toggle-blast');
  if (blastBtn) {
    blastBtn.onclick = () => {
      taState.showBlastZone = !taState.showBlastZone;
      if (taScene3d) taScene3d.setShowBlastZone(taState.showBlastZone);
      renderTurnaroundControlsAndChecklist();
    };
  }
  const syncWbBtn = document.getElementById('ta-sync-wb');
  if (syncWbBtn) {
    syncWbBtn.onclick = () => {
      if (taOpenWbCb) taOpenWbCb(spec.wbId || 'B789', taState.airport, taState.liveryId);
    };
  }
  const rBtn = document.getElementById('ta-reset');
  if (rBtn) rBtn.onclick = () => resetTurnaround();

  mount.querySelectorAll('[data-ta-ev]').forEach(b => {
    b.onclick = () => {
      const ev = taState.activeEvent;
      const ch = ev.options[Number(b.dataset.taEv)];
      taState.delayMin += ch.timeDelta || 0;
      taState.elapsedMin = spanOf(taState.sched) + taState.delayMin;
      taState.safetyScore = Math.max(0, Math.min(100, taState.safetyScore + (ch.safetyDelta || 0)));
      taState.logs.unshift({
        type: ch.ok ? 'ok' : 'danger',
        msg: `⚡ ${t(ev.reasonJa, ev.reasonVi, ev.reasonEn)} (${t(`${ch.timeDelta || 0}分`, `+${ch.timeDelta || 0} phút`, `+${ch.timeDelta || 0} min`)}${ch.safetyDelta ? t(`・安全 ${ch.safetyDelta}点`, ` · an toàn ${ch.safetyDelta}đ`, ` · safety ${ch.safetyDelta}`) : ''})`
      });
      taState.eventResolved[ev.id] = true;
      taState.activeEvent = null;
      renderTurnaroundControlsAndChecklist();
    };
  });

  mount.querySelectorAll('[data-ta-step]').forEach(b => {
    b.onclick = () => {
      const st = TA_STEPS.find(s => s.id === b.dataset.taStep);
      if (!st) return;
      const missing = st.req.filter(r => !taState.done.includes(r));
      if (missing.length > 0) {
        taState.safetyScore = Math.max(0, taState.safetyScore - 15);
        taState.logs.unshift({
          type: 'danger',
          msg: `⚠ ${t('手順違反 (-15pt): 先に必要工程を完了してください → ', 'Vi phạm quy trình (-15đ): Phải hoàn thành bước trước → ', 'Sequence Violation (-15pt): Complete prerequisite step(s) first → ')}${missing.map(stepName).join(' · ')}`
        });
        renderTurnaroundControlsAndChecklist();
        return;
      }
      taState.sched[st.id] = planStep(st.id, taState.sched);
      taState.done.push(st.id);
      taState.elapsedMin = spanOf(taState.sched) + taState.delayMin;
      const { s: t0, e: t1 } = taState.sched[st.id];
      taState.logs.unshift({ type: 'ok', msg: `✓ ${stepName(st.id)} · ${t(`${t0}〜${t1}分`, `phút ${t0}–${t1}`, `min ${t0}–${t1}`)}` });
      if (taScene3d) taScene3d.syncTurnaroundSteps(taState.done);

      if ((taState.done.length === 5 || taState.done.length === 9) && TA_EVENTS.length > 0) {
        const pending = TA_EVENTS.filter(ev => !taState.eventResolved[ev.id]);
        if (pending.length > 0) {
          taState.activeEvent = pending[Math.floor(Math.random() * pending.length)];
        }
      }

      if (taState.done.length === TA_STEPS.length) {
        const score = turnaroundScore(taState.safetyScore, taState.elapsedMin, ap.targetMin);
        if (appState.taBestScore === null || score > appState.taBestScore) {
          appState.taBestScore = score;
          saveState();
          updateProgressBadges();
        }
        if (typeof window !== 'undefined' && window.__reportShiftTaskResult) window.__reportShiftTaskResult('turnaround', null, score, taState.safetyScore < 100 ? 1 : 0, null);
      }
      renderTurnaroundControlsAndChecklist();
    };
  });
}

export function renderTurnaroundModule() {
  renderTurnaroundControlsAndChecklist();
  ensureTurnaround3D();
}

// ============================================================
// MODULE B: PASSENGER SERVICE (Check-in, Baggage, PRM)
// ============================================================
const paxState = { idx: 0, picked: {} };
// Số đo ULD trong dữ liệu ghi kèm vài chữ Nhật: đổi sang ngôn ngữ đang dùng
const ULD_WORDS = [
  ['防水パン / ツナパン / バイクスキッド', 'Khay chống nước / Khay cá ngừ / Khung xe máy', 'Waterproof pan / Tuna pan / Motorbike skid'],
  ['LD3防水パン', 'Khay chống nước LD3', 'LD3 waterproof pan'], ['ツナパン', 'Khay cá ngừ', 'Tuna pan'], ['保冷・定温', 'giữ lạnh', 'temperature-controlled'],
  ['上幅', 'rộng phía trên', 'top width'], ['内寸', 'lọt lòng', 'usable'], ['LD高', 'cao hầm dưới ', 'lower-deck height '], ['MD高', 'cao tầng chính ', 'main-deck height '],
  ['横積み', 'xếp ngang ', 'crosswise '], ['縦積み', 'xếp dọc ', 'lengthwise '], ['上部テーパー', 'phần trên vát', 'tapered top'], ['最大 ', 'tối đa ', 'max '], ['高', 'cao ', 'height '],
  ['（', ' (', ' ('], ['）', ')', ')'], ['・', ', ', ', '], ['※', '*', '*']
];
const uldText = str => (appState.lang === 'ja' ? str : ULD_WORDS.reduce((s, [ja, vi, en]) => s.split(ja).join(t(ja, vi, en)), str || ''));
const PAX_SHORT = {
  P1: ['座席超過', 'Dư khách', 'Overbooking'],
  P2: ['旅券紛失', 'Mất hộ chiếu', 'Lost passport'],
  P3: ['36kgの手荷物', 'Vali 36 kg', '36 kg bag'],
  P4: ['ゲート預け', 'Gửi tại cửa', 'Gate check'],
  P5: ['電動車椅子', 'Xe lăn điện', 'Power wheelchair']
};
const paxShort = id => (PAX_SHORT[id] ? t(...PAX_SHORT[id]) : id);

// Nút làm lại dùng chung: xáo lại đáp án rồi cho trả lời từ đầu
function retryButton(attr, ok) {
  return ok ? '' : `<button class="btn btn-sm btn-primary" ${attr} style="margin-top:10px;">↺ ${t('もう一度', 'Làm lại câu này', 'Try again')}</button>`;
}

export function renderPaxModule() {
  const mount = document.getElementById('pax-mount');
  if (!mount) return;
  const sc = PAX_SCENARIOS[paxState.idx] || PAX_SCENARIOS[0];
  const pick = paxState.picked[sc.id];

  mount.innerHTML = `
    <div class="h-scroll-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
      ${PAX_SCENARIOS.map((s, i) => {
        const solved = appState.paxSolved.includes(s.id);
        return `<button class="btn btn-sm ${i === paxState.idx ? 'btn-primary' : ''}" data-pax-i="${i}">${solved ? '✓ ' : ''}${i + 1}. ${paxShort(s.id)}</button>`;
      }).join('')}
    </div>
    <div class="card">
      <div class="card-title">
        <span class="ja">${bi(sc.titleJa, sc.titleVi, sc.titleEn)}</span>
        <span class="badge ${appState.paxSolved.includes(sc.id) ? 'badge-ok' : 'badge-accent'}">${appState.paxSolved.includes(sc.id) ? t('✓ 達成', '✓ Đã đạt', '✓ Solved') : `${paxState.idx + 1}/${PAX_SCENARIOS.length}`}</span>
      </div>
      <div class="alert alert-info" style="font-size:13.5px;">${bi(sc.descJa, sc.descVi, sc.descEn)}</div>
      <div class="qz-opts-col" style="display:flex;flex-direction:column;gap:8px;">
        ${sc.options.map((ch, ci) => {
          const isPicked = pick === ci;
          const border = pick !== undefined ? (ch.ok ? 'var(--ok)' : (isPicked ? 'var(--danger)' : 'var(--border)')) : 'var(--border)';
          const bg = pick !== undefined ? (ch.ok ? 'var(--ok-soft)' : (isPicked ? 'var(--danger-soft)' : 'var(--surface-2)')) : 'var(--surface-2)';
          return `
            <button class="quiz-opt" data-pax-c="${ci}" ${pick !== undefined ? 'disabled' : ''} style="text-align:left;padding:11px 14px;border-radius:8px;border:1.5px solid ${border};background:${bg};cursor:pointer;color:var(--text-primary);font-size:13.5px;">
              <strong style="margin-right:8px;">${['A', 'B', 'C', 'D'][ci]}.</strong>
              <span class="ja">${bi(ch.ja, ch.vi, ch.en)}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${pick !== undefined ? `
        <div class="alert ${sc.options[pick].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:12px;margin-bottom:0;">
          <strong>${sc.options[pick].ok ? t('✓ 適切な対応です！', '✓ XỬ LÝ CHUẨN XÁC!', '✓ CORRECT PROCEDURE!') : t('✗ 見直しが必要です', '✗ CẦN ĐIỀU CHỈNH LẠI', '✗ NEEDS CORRECTION')}</strong>
          <div class="ja" style="margin-top:4px;font-size:13px;">${t(sc.expJa, sc.expVi, sc.expEn)}</div>
          ${retryButton('id="pax-retry"', sc.options[pick].ok)}
        </div>
      ` : ''}
    </div>
  `;

  mount.querySelectorAll('[data-pax-i]').forEach(b => { b.onclick = () => { paxState.idx = Number(b.dataset.paxI); renderPaxModule(); }; });
  const paxRetry = document.getElementById('pax-retry');
  if (paxRetry) paxRetry.onclick = () => { delete paxState.picked[sc.id]; reshuffleOptions([sc]); renderPaxModule(); };
  mount.querySelectorAll('[data-pax-c]').forEach(b => {
    b.onclick = () => {
      if (paxState.picked[sc.id] !== undefined) return;
      const ci = Number(b.dataset.paxC);
      paxState.picked[sc.id] = ci;
      if (sc.options[ci].ok && !appState.paxSolved.includes(sc.id)) {
        appState.paxSolved.push(sc.id);
        saveState();
        updateProgressBadges();
      }
      if (typeof window !== 'undefined' && window.__reportShiftTaskResult) {
        window.__reportShiftTaskResult('pax', null, sc.options[ci].ok ? 100 : 40, sc.options[ci].ok ? 0 : 1, null);
      }
      renderPaxModule();
    };
  });
}

// ============================================================
// MODULE C: CARGO, REALISTIC 3D ULD BUILDUP GAME & IATA DGR
// ============================================================
const DGR_SEG_PAIRS = [
  { id: 'S1', a: 'Class 3 (Flammable Liquid)', b: 'Class 5.1 (Oxidizer)', forbid: true,
    ja: 'Class 3（引火性液体）× Class 5.1（酸化性物質）', vi: 'Class 3 (Lỏng dễ cháy) × Class 5.1 (Chất oxy hóa)', en: 'Class 3 (Flammable Liquid) × Class 5.1 (Oxidizer)',
    expJa: '【隔離必須 (X)】酸化性物質が酸素を供給し引火性液体の燃焼を爆発的に激化させます（IATA DGR Table 9.3.A）。',
    expVi: '[BẮT BUỘC CÁCH LY (X)] Chất oxy hóa cung cấp oxy làm chất lỏng dễ cháy bùng cháy dữ dội (IATA DGR Table 9.3.A).',
    expEn: '[MUST SEGREGATE (X)] Oxidizers supply oxygen that violently intensifies flammable liquid fires (IATA DGR Table 9.3.A).' },
  { id: 'S2', a: 'Class 6.1 (Toxic)', b: 'AVI / Foodstuffs', forbid: true,
    ja: 'Class 6.1（毒物）× 生動物 (AVI) ・食料品', vi: 'Class 6.1 (Chất độc) × Động vật sống (AVI) / Thực phẩm', en: 'Class 6.1 (Toxic) × Live Animals (AVI) / Foodstuffs',
    expJa: '【隔離必須 (X)】毒物は生動物や食料品と同一ULD・隣接位置に搭載できません（汚染・中毒防止）。',
    expVi: '[BẮT BUỘC CÁCH LY (X)] Chất độc tuyệt đối không xếp chung ULD hoặc liền kề động vật sống (AVI) và thực phẩm.',
    expEn: '[MUST SEGREGATE (X)] Toxic substances must never share a ULD or be stowed adjacent to live animals or foodstuffs.' },
  { id: 'S3', a: 'Class 8 (Corrosive)', b: 'Division 4.3 (Dangerous When Wet)', forbid: true,
    ja: 'Class 8（腐食性物質）× 区分4.3（水反応性物質）', vi: 'Class 8 (Chất ăn mòn) × Nhóm 4.3 (Nguy hiểm khi ướt)', en: 'Class 8 (Corrosive) × Division 4.3 (Dangerous When Wet)',
    expJa: '【隔離必須 (X)】腐食性液体には水を含むものが多く、漏れると4.3が反応して可燃性ガスを出します（IATA DGR Table 9.3.A）。',
    expVi: '[BẮT BUỘC CÁCH LY (X)] Nhiều chất ăn mòn dạng lỏng có chứa nước. Nếu rò rỉ, nhóm 4.3 sẽ phản ứng và sinh khí dễ cháy (IATA DGR Table 9.3.A).',
    expEn: '[MUST SEGREGATE (X)] Many corrosive liquids contain water. If one leaks, Division 4.3 reacts and gives off flammable gas (IATA DGR Table 9.3.A).' },
  { id: 'S4', a: 'Class 9 (Dry Ice UN1845)', b: 'AVI (Live Animals)', forbid: true,
    ja: 'Class 9（ドライアイス UN1845）× 生動物 (AVI)', vi: 'Class 9 (Đá khô UN1845) × Động vật sống (AVI)', en: 'Class 9 (Dry Ice UN1845) × Live Animals (AVI)',
    expJa: '【隔離必須 (X)】昇華したCO2ガスは空気より重く下へ溜まり、生動物が窒息死する重大リスクがあります。',
    expVi: '[BẮT BUỘC CÁCH LY (X)] Khí CO2 từ đá khô nặng hơn không khí tích tụ phía dưới gây ngạt thở cho động vật sống.',
    expEn: '[MUST SEGREGATE (X)] Heavy sublimated CO2 gas sinks and can suffocate live animals in the same compartment.' },
  { id: 'S6', a: 'Class 3 (Flammable Liquid)', b: 'Class 8 (Corrosive)', forbid: false,
    ja: 'Class 3（引火性液体）× Class 8（腐食性物質）', vi: 'Class 3 (Lỏng dễ cháy) × Class 8 (Chất ăn mòn)', en: 'Class 3 (Flammable Liquid) × Class 8 (Corrosive)',
    expJa: '【混載可能 (OK)】Table 9.3.Aに、この組み合わせの隔離指定はありません。Class 8が隔離を求められるのは区分4.3です。',
    expVi: '[ĐƯỢC XẾP CHUNG (OK)] Bảng 9.3.A không yêu cầu cách ly cặp này. Class 8 chỉ phải cách ly với nhóm 4.3.',
    expEn: '[COMPATIBLE (OK)] Table 9.3.A does not require segregation for this pair. Class 8 must be kept from Division 4.3.' },
  { id: 'S5', a: 'Class 2.2 (Non-flammable Gas)', b: 'Class 9 (Magnetized / Misc)', forbid: false,
    ja: 'Class 2.2（非引火性ガス）× Class 9（一般雑品危険物）', vi: 'Class 2.2 (Khí không cháy) × Class 9 (Hàng nguy hiểm khác)', en: 'Class 2.2 (Non-flammable Gas) × Class 9 (Misc DG)',
    expJa: '【混載可能 (OK)】Table 9.3.A上、Class 2.2とClass 9間の必須隔離指定はありません（通常の固縛・点検は必須）。',
    expVi: '[ĐƯỢC XẾP CHUNG (OK)] Bảng 9.3.A không cấm cách ly giữa Class 2.2 và Class 9 (vẫn phải chằng buộc đúng chuẩn).',
    expEn: '[COMPATIBLE (OK)] No mandatory segregation applies between Class 2.2 and Class 9 under Table 9.3.A.' }
];

shuffleInPlace(DGR_SEG_PAIRS);

const NOTOC_AUDIT_ROWS = [
  { id: 'N1', pos: '11L (FWD)', un: 'UN1845', cls: '9 (Dry Ice)', detail: 'Dry Ice — Net Wt: MISSING (— kg)', bad: true,
    expJa: 'ドライアイス（UN1845）はNOTOCに必ず正味重量（Net Weight kg）を記載しなければなりません。',
    expVi: 'Lỗi 1: Đá khô UN1845 trên NOTOC BẮT BUỘC ghi rõ khối lượng tịnh (Net Weight kg).',
    expEn: 'Error 1: Dry Ice (UN1845) MUST declare Net Weight (kg) on the NOTOC.' },
  { id: 'N2', pos: '12R (FWD)', un: 'UN3480', cls: '9 (Li-Ion CAO)', detail: 'Standalone Lithium-Ion Batteries on PAX Flight NH205', bad: true,
    expJa: 'UN3480（リチウムイオン電池単体貨物）はCAO貨物専用機限定であり、旅客便（PAX）搭載厳禁です！',
    expVi: 'Lỗi 2: UN3480 (Pin Lithium-ion rời) là hàng CAO, CẤM tuyệt đối lên chuyến bay chở khách PAX!',
    expEn: 'Error 2: Standalone Li-ion cargo (UN3480) is CAO-only — strictly forbidden on passenger flight NH205!' },
  { id: 'N3', pos: '31L (AFT)', un: 'UN2915', cls: '7 (Radioactive)', detail: 'Medical Isotopes — Total Aircraft TI = 62.0', bad: true,
    expJa: '旅客機1機あたりの放射性物質合計輸送指数（TI）上限は「50以下」です（62.0は法令違反）！',
    expVi: 'Lỗi 3: Tổng chỉ số vận chuyển phóng xạ TI trên 1 tàu khách tối đa ≤ 50 (62.0 là vi phạm Luật Hàng không)!',
    expEn: 'Error 3: Total Radioactive Transport Index (TI) aboard a passenger aircraft cannot exceed 50 (62.0 violates law)!' },
  { id: 'N4', pos: '42L (AFT)', un: 'UN1266', cls: '3 (Perfumery)', detail: 'Perfumery Products — 12 L, Vent OK, DGD Signed', bad: false,
    expJa: '正常：UN1266（香料・Class 3）12Lは規定内・DGD署名済みで旅客便搭載可能です。',
    expVi: 'Hợp lệ: UN1266 (Nước hoa Class 3) 12 L có DGD ký hợp lệ được phép xếp.',
    expEn: 'Valid: UN1266 Perfumery (Class 3, 12 L) with signed DGD is compliant.' },
  { id: 'N5', pos: '5 (BULK)', un: 'UN2810 + AVI', cls: '6.1 + AVI', detail: 'Toxic Liquid loaded next to Live Dog Kennel (AVI)', bad: true,
    expJa: 'Class 6.1（毒物）と生動物（AVI）を同一バルク室に混載してはなりません（即時隔離必須）！',
    expVi: 'Lỗi 4: Xếp chung chất độc Class 6.1 cạnh lồng chó sống (AVI) trong hầm Bulk — vi phạm cách ly nghiêm trọng!',
    expEn: 'Error 4: Class 6.1 Toxic Liquid cannot be co-loaded with Live Animals (AVI) in the bulk hold!' }
];

const SAFETY_DRILLS = reshuffleOptions([
  { id: 'SD1', qJa: '到着機の赤いビーコンがまだ点滅している。定時出発を守ろうと、同僚が先に輪止めを入れようとしている。どうする？',
    qVi: 'Đèn beacon đỏ của tàu vừa đến vẫn đang chớp. Đồng nghiệp muốn vào chèn bánh trước cho kịp giờ. Bạn làm gì?',
    qEn: 'The arriving aircraft\'s red beacon is still flashing. To stay on time, a teammate moves in to place the chocks early. What do you do?',
    opts: [
      { ok: true, ja: '大声で止め、消灯を確認するまでERAの外で待たせる', vi: 'Hô to ngăn lại, bắt chờ ngoài vạch ERA tới khi đèn tắt', en: 'Shout to stop and hold outside the ERA until the light is off' },
      { ok: false, ja: 'ジェット機なので吸い込みは前だけと考え、後ろから入れさせる', vi: 'Nghĩ là chỉ phía trước mới hút nên cho vào từ phía sau', en: 'Assume only the front is dangerous and let him go in from behind' },
      { ok: false, ja: '自分が見張り役になり、短時間だけ作業させる', vi: 'Mình đứng canh để đồng nghiệp làm thật nhanh', en: 'Stand watch yourself while he does it quickly' }
    ],
    expJa: 'ビーコン点灯中はエンジンが動いているとみなします。前は吸い込み、後ろはブラストで、どちらも危険です。',
    expVi: 'Beacon còn sáng thì coi như động cơ đang chạy. Phía trước bị hút, phía sau bị thổi, cả hai đều nguy hiểm.',
    expEn: 'A lit beacon means the engines are treated as running: suction in front, blast behind. Both are dangerous.' },
  { id: 'SD2', qJa: '到着前の点検で、スポットの誘導線の上にボルトが1本落ちていた。どうする？',
    qVi: 'Kiểm tra bãi trước khi tàu vào, bạn thấy một con bu lông nằm trên vạch dẫn. Bạn làm gì?',
    qEn: 'On the pre-arrival check you find a bolt lying on the lead-in line. What do you do?',
    opts: [
      { ok: true, ja: 'その場で拾ってFOD箱に入れ、周りも見て回る', vi: 'Nhặt ngay bỏ vào thùng FOD và đi xem quanh đó', en: 'Pick it up, bin it as FOD and check the area around it' },
      { ok: false, ja: 'タイヤに踏まれない線の外側へ足でどける', vi: 'Lấy chân gạt ra ngoài vạch để bánh không cán phải', en: 'Kick it off the line so no wheel runs over it' },
      { ok: false, ja: '到着後の点検でまとめて拾うため、場所だけ覚える', vi: 'Nhớ vị trí để lát nữa kiểm tra xong nhặt một lượt', en: 'Remember where it is and collect it after arrival' }
    ],
    expJa: '小さな部品でもエンジンに吸い込まれると大きな損傷になります。見つけたその場で回収します。',
    expVi: 'Vật nhỏ bị hút vào động cơ cũng gây hỏng nặng. Thấy là nhặt ngay tại chỗ.',
    expEn: 'Even a small part can wreck an engine. Remove it the moment you see it.' },
  { id: 'SD3', qJa: 'PBBの回転灯が点いている。赤い斜線の中に、同僚の無線機が落ちている。どうする？',
    qVi: 'Đèn xoay của ống lồng PBB đang sáng. Bộ đàm của đồng nghiệp rơi trong ô gạch chéo đỏ. Bạn làm gì?',
    qEn: 'The boarding bridge rotating light is on. A teammate\'s radio has fallen inside the red hatched area. What do you do?',
    opts: [
      { ok: true, ja: '回転灯が消え、PBBが止まったのを確かめてから拾う', vi: 'Chờ đèn xoay tắt và ống lồng dừng hẳn rồi mới vào nhặt', en: 'Wait until the light is off and the bridge has stopped, then pick it up' },
      { ok: false, ja: 'PBBはゆっくり動くので、走って取りに行く', vi: 'Ống lồng chạy chậm nên chạy nhanh vào lấy rồi ra', en: 'The bridge moves slowly, so run in and grab it' },
      { ok: false, ja: 'トーイングトラクターで近づき、車の上から取る', vi: 'Lái xe kéo lại gần rồi với lấy từ trên xe', en: 'Drive a tractor up close and reach for it from the seat' }
    ],
    expJa: '回転灯が点いている間、人は赤い斜線の中に入れません。車両は灯火に関係なく常に進入禁止です。',
    expVi: 'Đèn xoay còn sáng thì người không được vào ô gạch chéo đỏ. Xe thì cấm vào mọi lúc, dù đèn sáng hay tắt.',
    expEn: 'While the light is on, nobody enters the red hatched area. Vehicles are never allowed in, light or not.' },
  { id: 'SD4', qJa: '給油中、ホースの接続部から燃料がしみ出しているのに気づいた。最初の行動は？',
    qVi: 'Đang tra dầu, bạn thấy nhiên liệu rỉ ra ở chỗ nối ống. Việc đầu tiên là gì?',
    qEn: 'During fuelling you notice fuel seeping from the hose connection. What comes first?',
    opts: [
      { ok: true, ja: '給油を止めさせ、人と火気を遠ざけて責任者へ知らせる', vi: 'Cho ngừng tra dầu, đưa người và nguồn lửa ra xa, báo phụ trách', en: 'Have fuelling stopped, keep people and ignition sources away, report it' },
      { ok: false, ja: 'ウエスを巻いて漏れを押さえ、給油が終わるまで待つ', vi: 'Quấn giẻ giữ chỗ rỉ và chờ tra xong mẻ dầu này', en: 'Wrap a rag around the leak and wait for fuelling to finish' },
      { ok: false, ja: '水をまいて燃料を流し、作業を続ける', vi: 'Dội nước cho trôi dầu rồi làm tiếp', en: 'Wash the fuel away with water and carry on' }
    ],
    expJa: '燃料の漏れは小さくても火災につながります。まず供給を止め、離れて、知らせる。この順番です。',
    expVi: 'Dầu rỉ ít cũng có thể gây cháy. Thứ tự là: ngắt nguồn dầu, tránh ra, rồi báo.',
    expEn: 'Even a small fuel leak can start a fire. Stop the flow, move away, then report.' },
  { id: 'SD5', qJa: '燃料ハイドラントピットのふたの上に、空のドーリーが停まっている。どうする？',
    qVi: 'Một dolly trống đang đậu ngay trên nắp hố tiếp nhiên liệu ngầm. Bạn làm gì?',
    qEn: 'An empty dolly is parked on top of a fuel hydrant pit cover. What do you do?',
    opts: [
      { ok: true, ja: 'すぐに決められた置き場へ移し、周りの人にも伝える', vi: 'Chuyển ngay về chỗ quy định và nhắc những người xung quanh', en: 'Move it to its proper place at once and tell the others' },
      { ok: false, ja: '空で軽いので、給油車が来るまではそのままにする', vi: 'Xe trống nhẹ nên cứ để đó tới khi xe dầu đến', en: 'It is empty and light, so leave it until the fueller arrives' },
      { ok: false, ja: '輪止めをかけて、動かないようにしておく', vi: 'Chèn bánh để xe không trôi đi là được', en: 'Chock it so it cannot roll' }
    ],
    expJa: '緊急のときに遮断弁へすぐ手が届かなければなりません。ピットの上には短時間でも物を置きません。',
    expVi: 'Khi khẩn cấp phải với tới van ngắt ngay lập tức. Không được để bất cứ thứ gì trên hố, dù chỉ một lúc.',
    expEn: 'In an emergency the shut-off valve must be reachable at once. Nothing is parked on a pit, not even briefly.' },
  { id: 'SD6', qJa: '同僚が高視認性ベストを着ないまま、夜のランプへ出ようとしている。どうする？',
    qVi: 'Đồng nghiệp định ra sân đỗ ban đêm mà không mặc áo phản quang. Bạn làm gì?',
    qEn: 'A teammate is about to walk onto the ramp at night without a hi-vis vest. What do you do?',
    opts: [
      { ok: true, ja: '呼び止めて、着てから一緒に出る', vi: 'Gọi lại, chờ mặc áo rồi cùng ra', en: 'Call him back and go out together once he is wearing it' },
      { ok: false, ja: '自分が着ているので、後ろに付いてもらう', vi: 'Mình có mặc rồi nên bảo đi sát phía sau', en: 'You are wearing one, so have him walk behind you' },
      { ok: false, ja: 'ランプは照明が明るいので、今回は見送る', vi: 'Sân đỗ có đèn sáng nên lần này bỏ qua', en: 'The ramp is well lit, so let it go this time' }
    ],
    expJa: '夜の運転席からは、反射材のない人がほとんど見えません。気づいた人が止めるのがルールです。',
    expVi: 'Ban đêm, người lái xe gần như không thấy ai không có vật phản quang. Ai nhận ra thì phải nhắc.',
    expEn: 'At night a driver can barely see anyone without reflective gear. Whoever notices must speak up.' }
], 'opts');
shuffleInPlace(SAFETY_DRILLS);

export const cargoState = { tab: 'buildup', dgrSub: 'cases', dgrIdx: 0, dgrPicked: {}, segIdx: 0, segPicked: null, segScore: 0, notocSel: {}, notocChecked: false, safDrillIdx: 0, safDrillPicked: null, safDrillScore: 0 };

export function openCargoSubtab(tabId = 'buildup') {
  cargoState.tab = tabId;
  renderCargoModule();
}

export function stopCargo3D() {
  stopUldBuildup3D();
}

export function renderCargoModule() {
  const mount = document.getElementById('cargo-mount');
  if (!mount) return;

  if (cargoState.tab !== 'buildup') {
    stopUldBuildup3D();
  }

  let content = '';
  if (cargoState.tab === 'buildup') {
    content = `<div id="uld-buildup-host"></div>`;
  } else if (cargoState.tab === 'uld') {
    content = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(265px,1fr));gap:12px;">
        ${ULD_CATALOG.map(u => `
          <div class="card" style="padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-family:var(--font-mono);font-size:14.5px;color:var(--accent);">${uldText(u.code)}</strong>
              <span class="badge badge-neutral" style="font-family:var(--font-sans);">${t('自重', 'Vỏ', 'Tare')} ${u.tare} kg</span>
            </div>
            <div style="font-size:12px;font-family:var(--font-mono);color:var(--text-primary);margin-top:5px;">
              ${uldText(u.dimsCm)}
            </div>
            <div style="font-size:12.5px;color:var(--ok);font-weight:700;margin-top:4px;">
              ${t('最大総重量', 'Tổng tối đa', 'Max gross')} ${u.maxGross.toLocaleString('en-US')} kg${u.maxGrossMain ? t(`（メインデッキ ${u.maxGrossMain.toLocaleString('en-US')} kg）`, ` (tầng chính ${u.maxGrossMain.toLocaleString('en-US')} kg)`, ` (main deck ${u.maxGrossMain.toLocaleString('en-US')} kg)`) : ''}
            </div>
            <div style="font-size:11.5px;color:var(--text-secondary);margin-top:3px;">✈ ${uldText(u.ac)}</div>
            <div class="ja" style="font-size:12px;margin-top:6px;color:var(--text-secondary);">${bi(u.noteJa, u.noteVi, u.noteEn)}</div>
          </div>
        `).join('')}
      </div>
    `;
  } else if (cargoState.tab === 'flow') {
    content = `
      <div class="workspace-grid">
        <div class="card">
          <div class="card-title"><span class="ja">🛫 ${t('輸出貨物フロー (Export AWB → NACCS → ULD Build-up → Ramp)', 'Quy trình Hàng Xuất khẩu (Export → NACCS → Đóng ULD → Sân đỗ)', 'Export Cargo Flow (Acceptance → NACCS → ULD Build-up → Ramp)')}</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
            ${EXPORT_STEPS.map(s => `<div style="padding:8px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);"><strong class="ja">${bi(s.ja, s.vi, s.en)}</strong><div class="ja" style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${t(s.descJa, s.descVi, s.descEn)}</div></div>`).join('')}
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span class="ja">🛬 ${t('輸入貨物フロー (Ramp → 保税蔵置場 → Breakdown → 通関 → 引渡し)', 'Quy trình Hàng Nhập khẩu (Dỡ tàu → Kho ngoại quan → Breakdown → Giao hàng)', 'Import Cargo Flow (Offload → Bonded Shed → Breakdown → Customs → Delivery)')}</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
            ${IMPORT_STEPS.map(s => `<div style="padding:8px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--border);"><strong class="ja">${bi(s.ja, s.vi, s.en)}</strong><div class="ja" style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${t(s.descJa, s.descVi, s.descEn)}</div></div>`).join('')}
          </div>
        </div>
      </div>
    `;
  } else {
    const dgrSubTabs = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        <button class="btn btn-sm ${cargoState.dgrSub === 'cases' ? 'btn-primary' : ''}" data-dsub="cases">☢ ${t('6ケース DGR実践', '6 Ca DGR thực tế', '6 DGR Cases')}</button>
        <button class="btn btn-sm ${cargoState.dgrSub === 'seg' ? 'btn-primary' : ''}" data-dsub="seg">🧪 ${t('隔離判定テスト', `Bài tập cách ly (${DGR_SEG_PAIRS.length} cặp)`, `Segregation Drill (${DGR_SEG_PAIRS.length})`)}</button>
        <button class="btn btn-sm ${cargoState.dgrSub === 'notoc' ? 'btn-primary' : ''}" data-dsub="notoc">📋 ${t('NOTOC 誤記監査 (4つの違反発見)', 'Soi lỗi phiếu NOTOC (4 lỗi)', 'NOTOC Audit Drill (4 Errors)')}</button>
      </div>
    `;
    if (cargoState.dgrSub === 'seg') {
      const sp = DGR_SEG_PAIRS[cargoState.segIdx % DGR_SEG_PAIRS.length];
      content = dgrSubTabs + `
        <div class="workspace-grid">
          <div class="card">
            <div class="card-title">
              <span class="ja">🧪 ${t('IATA DGR 隔離表 (Table 9.3.A) 判定ドリル', 'Kiểm tra Cách ly Hàng nguy hiểm (IATA Table 9.3.A)', 'IATA DGR Table 9.3.A Segregation Check')}</span>
              <span class="badge badge-accent">${(cargoState.segIdx % DGR_SEG_PAIRS.length) + 1}/${DGR_SEG_PAIRS.length}</span>
            </div>
            <div style="padding:14px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border-strong);margin-bottom:12px;text-align:center;">
              <strong class="ja" style="font-size:15px;color:var(--accent);">${t(sp.ja, sp.vi, sp.en)}</strong>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button class="btn ${cargoState.segPicked === true ? (sp.forbid ? 'btn-ok' : 'btn-danger') : 'btn-danger-outline'}" data-segans="forbid" ${cargoState.segPicked !== null ? 'disabled' : ''} style="height:auto;padding:12px;">
                🚫 ${t('隔離必須 (X — 混載禁止)', 'CẤM XẾP CHUNG (X — Phải cách ly)', 'MUST SEGREGATE (X)')}
              </button>
              <button class="btn ${cargoState.segPicked === false ? (!sp.forbid ? 'btn-ok' : 'btn-danger') : ''}" data-segans="allow" ${cargoState.segPicked !== null ? 'disabled' : ''} style="height:auto;padding:12px;">
                ✅ ${t('混載可能 (OK — 隔離規定なし)', 'ĐƯỢC XẾP CHUNG (OK)', 'COMPATIBLE (OK)')}
              </button>
            </div>
            ${cargoState.segPicked !== null ? `
              <div class="alert ${cargoState.segPicked === sp.forbid ? 'alert-ok' : 'alert-danger'}" style="margin-top:12px;">
                ${t(sp.expJa, sp.expVi, sp.expEn)}
              </div>
              <button class="btn btn-sm btn-primary" id="dgr-seg-next">${t('次の組み合わせ →', 'Cặp tiếp theo →', 'Next Pair →')}</button>
            ` : ''}
          </div>
          <div class="card">
            <div class="card-title"><span>${t('隔離判定スコア', 'Điểm Cách ly DGR', 'Segregation Score')}</span></div>
            <div class="kpi-grid">
              <div class="kpi-box ok"><div class="kpi-label">${t('スコア', 'Hiện tại', 'Score')}</div><div class="kpi-val">${cargoState.segScore}/${DGR_SEG_PAIRS.length}</div></div>
              <div class="kpi-box"><div class="kpi-label">${t('最高記録', 'Cao nhất', 'Best')}</div><div class="kpi-val">${appState.dgrSegBest || 0}/${DGR_SEG_PAIRS.length}</div></div>
            </div>
          </div>
        </div>
      `;
    } else if (cargoState.dgrSub === 'notoc') {
      const badIds = NOTOC_AUDIT_ROWS.filter(r => r.bad).map(r => r.id);
      const pickedIds = Object.keys(cargoState.notocSel).filter(k => cargoState.notocSel[k]);
      const allCorrect = cargoState.notocChecked && badIds.length === pickedIds.length && badIds.every(id => cargoState.notocSel[id]);
      content = dgrSubTabs + `
        <div class="card">
          <div class="card-title">
            <span class="ja">📋 ${t('機長宛特別搭載通知書 (NOTOC) 出発前監査 — 違反行をすべてチェックせよ', 'Kiểm tra phiếu NOTOC trước khi giao Cơ trưởng — Chọn tất cả 4 dòng vi phạm', 'Pre-Departure NOTOC Audit — Flag All 4 Non-Compliant Lines')}</span>
            <span class="badge ${allCorrect ? 'badge-ok' : 'badge-danger'}">${allCorrect ? 'PASS' : 'FLIGHT NH205 (PAX)'}</span>
          </div>
          <div class="table-wrap" style="margin-bottom:12px;">
            <table>
              <thead><tr><th>${t('違反', 'Lỗi', 'Flag')}</th><th>POS</th><th>UN</th><th>CLASS</th><th>${t('搭載詳細', 'Chi tiết hàng hóa', 'Details')}</th></tr></thead>
              <tbody>
                ${NOTOC_AUDIT_ROWS.map(r => {
                  const sel = !!cargoState.notocSel[r.id];
                  const rowBg = cargoState.notocChecked
                    ? (r.bad === sel ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.14)')
                    : (sel ? 'rgba(245,158,11,0.12)' : 'transparent');
                  return `
                    <tr style="background:${rowBg};">
                      <td><input type="checkbox" data-notoc="${r.id}" ${sel ? 'checked' : ''} /></td>
                      <td class="mono">${r.pos}</td>
                      <td class="mono" style="font-weight:700;">${r.un}</td>
                      <td>${r.cls}</td>
                      <td>
                        <div>${r.detail}</div>
                        ${cargoState.notocChecked ? `<div class="ja" style="font-size:11.5px;color:${r.bad ? 'var(--danger)' : 'var(--ok)'};margin-top:3px;">${t(r.expJa, r.expVi, r.expEn)}</div>` : ''}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button class="btn btn-sm btn-primary" id="notoc-verify">✅ ${t('NOTOC監査を判定する', 'Chấm điểm kiểm tra NOTOC', 'Verify NOTOC Audit')}</button>
            <button class="btn btn-sm" id="notoc-reset">↺ ${t('やり直し', 'Làm lại', 'Reset')}</button>
            ${cargoState.notocChecked ? `<span class="badge ${allCorrect ? 'badge-ok' : 'badge-danger'}">${allCorrect ? t('🎉 全4件の違反を正確に摘出！', '🎉 Đã phát hiện chính xác cả 4 lỗi NOTOC!', '🎉 All 4 NOTOC violations detected!') : t('⚠ 見落としまたは誤判定があります', '⚠ Còn sót hoặc đánh dấu nhầm dòng hợp lệ', '⚠ Missed or misflagged rows — review red lines')}</span>` : ''}
          </div>
        </div>
      `;
    } else {
    const c = DGR_CASES[cargoState.dgrIdx] || DGR_CASES[0];
    const pick = cargoState.dgrPicked[c.id];
    content = dgrSubTabs + `
      <div class="h-scroll-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        ${DGR_CASES.map((dc, i) => `
          <button class="btn btn-sm ${i === cargoState.dgrIdx ? 'btn-primary' : ''}" data-dgr-i="${i}">
            ${appState.cargoSolved.includes(dc.id) ? '✓ ' : ''}${dc.id}
          </button>
        `).join('')}
      </div>
      <div class="card">
        <div class="card-title"><span class="ja">☢ ${bi(c.titleJa, c.titleVi, c.titleEn)}</span><span class="badge badge-danger">IATA DGR</span></div>
        <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
          <div style="flex-shrink:0;">${renderDgrSvg(c.labelType)}</div>
          <div style="flex:1;min-width:220px;" class="ja">${bi(c.descJa, c.descVi, c.descEn)}</div>
        </div>
        <div class="qz-opts-col" style="display:flex;flex-direction:column;gap:8px;">
          ${c.options.map((ch, ci) => {
            const isPicked = pick === ci;
            const border = pick !== undefined ? (ch.ok ? 'var(--ok)' : (isPicked ? 'var(--danger)' : 'var(--border)')) : 'var(--border)';
            const bg = pick !== undefined ? (ch.ok ? 'var(--ok-soft)' : (isPicked ? 'var(--danger-soft)' : 'var(--surface-2)')) : 'var(--surface-2)';
            return `
              <button class="quiz-opt" data-dgr-c="${ci}" ${pick !== undefined ? 'disabled' : ''} style="text-align:left;padding:10px 14px;border-radius:8px;border:1.5px solid ${border};background:${bg};cursor:pointer;color:var(--text-primary);font-size:13.5px;">
                <span class="ja">${bi(ch.ja, ch.vi, ch.en)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${pick !== undefined ? `
          <div class="alert ${c.options[pick].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:12px;margin-bottom:0;">
            <strong>${c.options[pick].ok ? t('✓ 正解です！', '✓ CHÍNH XÁC!', '✓ CORRECT!') : t('✗ 不正解（DGR規定違反）', '✗ CHƯA ĐÚNG (Sai quy định DGR)', '✗ INCORRECT (DGR Violation)')}</strong>
            <div class="ja" style="margin-top:4px;font-size:13px;">${t(c.expJa, c.expVi, c.expEn || c.expVi)}</div>
            ${retryButton('id="dgr-retry"', c.options[pick].ok)}
          </div>
        ` : ''}
      </div>
    `;
    }
  }

  mount.innerHTML = `
    <div class="seg-tabs" style="margin-bottom:12px;">
      <button class="seg-tab ${cargoState.tab === 'buildup' ? 'active' : ''}" data-ctab="buildup">🏗 ${t('3D ULDビルドアップ実技ゲーム', 'Trò chơi Đóng hàng ULD 3D thực tế', '3D ULD Build-up Simulator')}</button>
      <button class="seg-tab ${cargoState.tab === 'uld' ? 'active' : ''}" data-ctab="uld">📦 ${t('ULD規格図鑑 (ANA/JEAE 11種)', 'Danh mục chuẩn ULD (PMC/PLA/PGA/AKE/AKH)', 'ULD Specs Guide (11 Types)')}</button>
      <button class="seg-tab ${cargoState.tab === 'dgr' ? 'active' : ''}" data-ctab="dgr">☢ ${t('IATA 危険物 (DGR / TI) 実践', 'Hàng nguy hiểm IATA DGR & TI (6 Case)', 'IATA DGR & TI Cases (6)')}</button>
      <button class="seg-tab ${cargoState.tab === 'flow' ? 'active' : ''}" data-ctab="flow">🔄 ${t('輸出入・NACCS業務フロー', 'Quy trình Xuất/Nhập khẩu & NACCS', 'Export/Import & NACCS Flow')}</button>
    </div>
    ${content}
  `;

  if (cargoState.tab === 'buildup') {
    renderUldBuildupUI();
  }

  mount.querySelectorAll('[data-ctab]').forEach(b => { b.onclick = () => { cargoState.tab = b.dataset.ctab; renderCargoModule(); }; });
  mount.querySelectorAll('[data-dsub]').forEach(b => { b.onclick = () => { cargoState.dgrSub = b.dataset.dsub; renderCargoModule(); }; });
  mount.querySelectorAll('[data-segans]').forEach(b => {
    b.onclick = () => {
      const sp = DGR_SEG_PAIRS[cargoState.segIdx % DGR_SEG_PAIRS.length];
      const chosenForbid = b.dataset.segans === 'forbid';
      cargoState.segPicked = chosenForbid;
      if (chosenForbid === sp.forbid) {
        cargoState.segScore = Math.min(DGR_SEG_PAIRS.length, cargoState.segScore + 1);
        if (cargoState.segScore > (appState.dgrSegBest || 0)) { appState.dgrSegBest = cargoState.segScore; saveState(); }
      }
      renderCargoModule();
    };
  });
  const segNext = document.getElementById('dgr-seg-next');
  if (segNext) segNext.onclick = () => {
    if (cargoState.segIdx < DGR_SEG_PAIRS.length - 1) cargoState.segIdx += 1;
    else { cargoState.segIdx = 0; cargoState.segScore = 0; shuffleInPlace(DGR_SEG_PAIRS); }
    cargoState.segPicked = null;
    renderCargoModule();
  };
  mount.querySelectorAll('[data-notoc]').forEach(cb => {
    cb.onchange = () => { cargoState.notocSel[cb.dataset.notoc] = cb.checked; };
  });
  const nv = document.getElementById('notoc-verify');
  if (nv) nv.onclick = () => {
    cargoState.notocChecked = true;
    const badIds = NOTOC_AUDIT_ROWS.filter(r => r.bad).map(r => r.id);
    const pickedIds = Object.keys(cargoState.notocSel).filter(k => cargoState.notocSel[k]);
    if (badIds.length === pickedIds.length && badIds.every(id => cargoState.notocSel[id])) {
      appState.notocAuditDone = true;
      saveState();
      updateProgressBadges();
    }
    renderCargoModule();
  };
  const nr = document.getElementById('notoc-reset');
  if (nr) nr.onclick = () => { cargoState.notocSel = {}; cargoState.notocChecked = false; renderCargoModule(); };
  mount.querySelectorAll('[data-dgr-i]').forEach(b => { b.onclick = () => { cargoState.dgrIdx = Number(b.dataset.dgrI); renderCargoModule(); }; });
  const dgrRetry = document.getElementById('dgr-retry');
  if (dgrRetry) dgrRetry.onclick = () => { const c = DGR_CASES[cargoState.dgrIdx]; delete cargoState.dgrPicked[c.id]; reshuffleOptions([c]); renderCargoModule(); };
  mount.querySelectorAll('[data-dgr-c]').forEach(b => {
    b.onclick = () => {
      const c = DGR_CASES[cargoState.dgrIdx];
      if (cargoState.dgrPicked[c.id] !== undefined) return;
      const ci = Number(b.dataset.dgrC);
      cargoState.dgrPicked[c.id] = ci;
      if (c.options[ci].ok && !appState.cargoSolved.includes(c.id)) {
        appState.cargoSolved.push(c.id);
        saveState();
        updateProgressBadges();
      }
      if (typeof window !== 'undefined' && window.__reportShiftTaskResult) {
        window.__reportShiftTaskResult('cargo', 'dgr', c.options[ci].ok ? 100 : 40, c.options[ci].ok ? 0 : 1, null);
      }
      renderCargoModule();
    };
  });
}

// ============================================================
// MODULE E: COMPLIANCE, FOD & SAFETY (JCAB / SMS)
// ============================================================
const safetySessionTicks = new Set();
export function resetSafetyShiftSession() {
  safetySessionTicks.clear();
}

export function renderSafetyModule() {
  const mount = document.getElementById('safety-mount');
  if (!mount) return;
  const sh = appState.activeShift;
  const activeSafetyTask = (sh && sh.phase === 'active')
    ? (sh.tasks || []).find(tk => tk.id === sh.currentTaskId && tk.mod === 'safety' && tk.status !== 'done_ontime' && tk.status !== 'done_late')
    : null;
  const isShiftSafety = !!activeSafetyTask;
  const total = SAFETY_CHECKLIST_GROUPS.reduce((s, g) => s + g.items.length, 0);
  const done = Object.values(appState.safetyChecked || {}).filter(Boolean).length;
  const sessionDone = safetySessionTicks.size;

  const sd = SAFETY_DRILLS[cargoState.safDrillIdx % SAFETY_DRILLS.length];
  mount.innerHTML = `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-title">
        <span class="ja">🛡 ${t('現場安全・FOD 瞬時判断ドリル', 'Bài tập phản xạ An toàn & FOD tại hiện trường', 'Live Ramp Safety & FOD Reflex Drill')}</span>
        <span class="badge badge-accent">${(cargoState.safDrillIdx % SAFETY_DRILLS.length) + 1}/${SAFETY_DRILLS.length} · ${t('最高', 'Cao nhất', 'Best')} ${Math.min(SAFETY_DRILLS.length, appState.safetyDrillBest || 0)}/${SAFETY_DRILLS.length}</span>
      </div>
      <div class="alert alert-warn" style="font-size:13px;margin-bottom:10px;">${t(sd.qJa, sd.qVi, sd.qEn)}</div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${sd.opts.map((o, idx) => {
          const cls = cargoState.safDrillPicked !== null ? (o.ok ? 'correct' : (cargoState.safDrillPicked === idx ? 'wrong' : '')) : '';
          return `<button class="quiz-opt ${cls}" data-sdrill="${idx}" ${cargoState.safDrillPicked !== null ? 'disabled' : ''}>${String.fromCharCode(65 + idx)}. ${t(o.ja, o.vi, o.en)}</button>`;
        }).join('')}
      </div>
      ${cargoState.safDrillPicked !== null ? `
        <div class="alert ${sd.opts[cargoState.safDrillPicked].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:10px;margin-bottom:8px;">${t(sd.expJa, sd.expVi, sd.expEn)}</div>
        <button class="btn btn-sm btn-primary" id="sdrill-next">${t('次の問題 →', 'Tình huống tiếp →', 'Next Case →')}</button>
      ` : ''}
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div>
          <strong class="ja">${t('ランプ安全・FOD・航空法コンプライアンス チェックリスト (JCAB / SMS)', 'Checklist An toàn Sân đỗ, FOD & Luật Hàng không Nhật Bản (JCAB / SMS)', 'Ramp Safety, FOD & Japan Civil Aeronautics Act Checklist (JCAB / SMS)')}</strong>
          <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
            ${isShiftSafety
              ? t('今回のシフト点検用チェックリストです（前回のチェック状態は引き継ぎません）。4項目を指差呼称で確認してください。',
                  'Danh sách kiểm tra riêng cho lượt ca này (không dùng lại trạng thái tick cũ). Hãy chỉ tay xác nhận 4 hạng mục.',
                  'Fresh per-task checklist for this shift inspection (previous ticks are not reused). Verify 4 items to complete.')
              : t('指差呼称（指さし確認）を行いながら各項目をチェックしてください。', 'Thực hiện chỉ tay hô xác nhận cho từng hạng mục an toàn.', 'Verify each safety item using point-and-call confirmation.')}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          ${isShiftSafety
            ? `<span class="badge ${sessionDone >= 4 ? 'badge-ok' : 'badge-warn'}">${t('今回シフト点検', 'Lượt kiểm tra ca này', 'This Shift Check')}: ${Math.min(4, sessionDone)} / 4</span>`
            : `<span class="badge ${done >= total ? 'badge-ok' : 'badge-accent'}">${done} / ${total}</span>`}
        </div>
      </div>
      <div class="progress-bar-wrap" style="margin-top:10px;"><div class="progress-bar-fill" style="width:${isShiftSafety ? Math.min(100, Math.round((sessionDone / 4) * 100)) : Math.round((done / Math.max(1, total)) * 100)}%"></div></div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;">
      ${SAFETY_CHECKLIST_GROUPS.map(g => `
        <div class="card">
          <div class="card-title"><span class="ja">${bi(g.groupJa, g.groupVi, g.groupEn)}</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${g.items.map(it => {
              const checked = isShiftSafety ? safetySessionTicks.has(it.id) : !!appState.safetyChecked[it.id];
              return `
                <label style="display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-radius:8px;border:1px solid ${checked ? 'var(--ok)' : 'var(--border)'};background:${checked ? 'var(--ok-soft)' : 'var(--surface-2)'};cursor:pointer;">
                  <input type="checkbox" data-saf="${it.id}" ${checked ? 'checked' : ''} style="margin-top:3px;accent-color:var(--ok);" />
                  <span class="ja" style="font-size:13px;">${bi(it.ja, it.vi, it.en)}</span>
                </label>
              `;
            }).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;

  mount.querySelectorAll('[data-sdrill]').forEach(b => {
    b.onclick = () => {
      const idx = Number(b.dataset.sdrill);
      const sdCur = SAFETY_DRILLS[cargoState.safDrillIdx % SAFETY_DRILLS.length];
      cargoState.safDrillPicked = idx;
      if (sdCur.opts[idx].ok) {
        cargoState.safDrillScore = Math.min(SAFETY_DRILLS.length, cargoState.safDrillScore + 1);
        if (cargoState.safDrillScore > (appState.safetyDrillBest || 0)) { appState.safetyDrillBest = cargoState.safDrillScore; saveState(); }
      }
      renderSafetyModule();
    };
  });
  const sdn = document.getElementById('sdrill-next');
  if (sdn) sdn.onclick = () => {
    if (cargoState.safDrillIdx < SAFETY_DRILLS.length - 1) cargoState.safDrillIdx += 1;
    else { cargoState.safDrillIdx = 0; cargoState.safDrillScore = 0; reshuffleOptions(shuffleInPlace(SAFETY_DRILLS), 'opts'); }
    cargoState.safDrillPicked = null;
    renderSafetyModule();
  };
  mount.querySelectorAll('[data-saf]').forEach(cb => {
    cb.onchange = () => {
      if (isShiftSafety) {
        if (cb.checked) {
          safetySessionTicks.add(cb.dataset.saf);
          appState.safetyChecked[cb.dataset.saf] = true;
        } else {
          safetySessionTicks.delete(cb.dataset.saf);
        }
      } else {
        appState.safetyChecked[cb.dataset.saf] = cb.checked;
        if (cb.checked) safetySessionTicks.add(cb.dataset.saf);
        else safetySessionTicks.delete(cb.dataset.saf);
      }
      saveState();
      updateProgressBadges();
      // T08 L4: Complete shift safety task once 4 fresh items are confirmed in this task session
      if (cb.checked && safetySessionTicks.size >= 4 && typeof window !== 'undefined' && window.__reportShiftTaskResult) {
        window.__reportShiftTaskResult('safety', null, 100, 0, null);
        safetySessionTicks.clear();
      }
      renderSafetyModule();
    };
  });
}
