// Modules A (Turnaround + Live Real-Geo 3D Engine), B (Passenger), C (Cargo & DGR), E (Safety & SMS)
import {
  JP_AIRPORTS, TA_STEPS, TA_EVENTS,
  PAX_SCENARIOS,
  ULD_CATALOG, EXPORT_STEPS, IMPORT_STEPS, DGR_CASES, renderDgrSvg,
  SAFETY_CHECKLIST_GROUPS
} from '../data/airports.js';
import { AIRPORT_GEO_DATA } from '../data/airport_geo_data.js';
import { AIRCRAFT_3D_SPECS, AIRLINE_LIVERIES } from '../three3d/aircraft_3d_models.js';
import { renderUldBuildupUI, stopUldBuildup3D } from './uldBuildupModule.js';
import { appState, saveState, updateProgressBadges, t, bi } from '../core/state.js';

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
  taState.elapsedMin = 0;
  taState.safetyScore = 100;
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
          <span class="ta-hud-pill" id="ta-3d-status">✈ 3D GEO ENGINE LIVE</span>
          <span class="ta-hud-pill" id="ta-3d-hint">🖱 Drag: Orbit · Wheel: Zoom · Shift+Drag: Pan</span>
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
            <span class="badge badge-accent">⏱ ${taState.elapsedMin} / ${ap.targetMin} min</span>
            <span class="badge ${taState.safetyScore >= 85 ? 'badge-ok' : 'badge-danger'}">🛡 Safety ${taState.safetyScore}pt</span>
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
          <div class="card-title"><span class="ja">⚡ ${bi(taState.activeEvent.titleJa, taState.activeEvent.titleVi, taState.activeEvent.titleEn)}</span><span class="badge badge-warn">ABNORMAL EVENT</span></div>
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
        <div class="alert ${taState.safetyScore >= 80 && delayMin <= 5 ? 'alert-ok' : 'alert-warn'}" style="margin-bottom:14px;">
          <strong>🏁 OFF-BLOCK COMPLETE!</strong>
          ${t(`総時間: ${taState.elapsedMin}分（遅延 ${delayMin}分） / 安全スコア: ${taState.safetyScore}点`,
              `Tổng thời gian: ${taState.elapsedMin} phút (Trễ ${delayMin} phút) / Điểm an toàn: ${taState.safetyScore}đ`,
              `Total time: ${taState.elapsedMin} min (Delay ${delayMin} min) / Safety Score: ${taState.safetyScore}pt`)}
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
                    ${isDone ? '✓ DONE' : t('実行', 'Thực hiện', 'Execute')}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span class="ja">${t('運用ログ（安全違反・GSE出動・遅延履歴）', 'Nhật ký vận hành, GSE 3D & An toàn', 'Operations, 3D GSE & Safety Log')}</span></div>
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
      taState.elapsedMin += ch.timeDelta || 0;
      taState.safetyScore = Math.max(0, Math.min(100, taState.safetyScore + (ch.safetyDelta || 0)));
      taState.logs.unshift({
        type: ch.ok ? 'ok' : 'danger',
        msg: `⚡ ${t(ev.reasonJa, ev.reasonVi, ev.reasonEn)} (${ch.timeDelta ? '+' + ch.timeDelta + 'm' : '0m'}, Safety ${ch.safetyDelta >= 0 ? '+' : ''}${ch.safetyDelta})`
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
          msg: `⚠ ${t('手順違反 (-15pt): 先に必要工程を完了してください → ', 'Vi phạm quy trình (-15đ): Phải hoàn thành bước trước → ', 'Sequence Violation (-15pt): Complete prerequisite step(s) first → ')}${missing.join(', ')}`
        });
        renderTurnaroundControlsAndChecklist();
        return;
      }
      taState.done.push(st.id);
      taState.elapsedMin += st.duration;
      taState.logs.unshift({ type: 'ok', msg: `✓ ${t(st.ja, st.vi, st.en)} (+${st.duration}m)` });
      if (taScene3d) taScene3d.syncTurnaroundSteps(taState.done);

      if ((taState.done.length === 5 || taState.done.length === 9) && TA_EVENTS.length > 0) {
        const pending = TA_EVENTS.filter(ev => !taState.eventResolved[ev.id]);
        if (pending.length > 0) {
          taState.activeEvent = pending[Math.floor(Math.random() * pending.length)];
        }
      }

      if (taState.done.length === TA_STEPS.length) {
        const finalScore = Math.max(0, taState.safetyScore - Math.max(0, taState.elapsedMin - ap.targetMin) * 2);
        if (appState.taBestScore === null || finalScore > appState.taBestScore) {
          appState.taBestScore = finalScore;
          saveState();
          updateProgressBadges();
        }
        if (typeof window !== 'undefined' && window.__reportShiftTaskResult) window.__reportShiftTaskResult('turnaround', null, finalScore, taState.safetyScore < 100 ? 1 : 0, null);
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

export function renderPaxModule() {
  const mount = document.getElementById('pax-mount');
  if (!mount) return;
  const sc = PAX_SCENARIOS[paxState.idx] || PAX_SCENARIOS[0];
  const pick = paxState.picked[sc.id];

  mount.innerHTML = `
    <div class="h-scroll-row" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
      ${PAX_SCENARIOS.map((s, i) => {
        const solved = appState.paxSolved.includes(s.id);
        return `<button class="btn btn-sm ${i === paxState.idx ? 'btn-primary' : ''}" data-pax-i="${i}">${solved ? '✓ ' : ''}${s.id}: ${t(s.titleJa, s.titleVi, s.titleEn).slice(0, 22)}…</button>`;
      }).join('')}
    </div>
    <div class="card">
      <div class="card-title">
        <span class="ja">${bi(sc.titleJa, sc.titleVi, sc.titleEn)}</span>
        <span class="badge ${appState.paxSolved.includes(sc.id) ? 'badge-ok' : 'badge-accent'}">${appState.paxSolved.includes(sc.id) ? 'SOLVED' : sc.id}</span>
      </div>
      <div class="alert alert-info" style="font-size:13.5px;">${bi(sc.descJa, sc.descVi, sc.descEn)}</div>
      <div class="qz-opts-col" style="display:flex;flex-direction:column;gap:8px;">
        ${sc.options.map((ch, ci) => {
          const isPicked = pick === ci;
          const border = pick !== undefined ? (ch.ok ? 'var(--ok)' : (isPicked ? 'var(--danger)' : 'var(--border)')) : 'var(--border)';
          const bg = pick !== undefined ? (ch.ok ? 'var(--ok-soft)' : (isPicked ? 'var(--danger-soft)' : 'var(--surface-2)')) : 'var(--surface-2)';
          return `
            <button class="quiz-opt" data-pax-c="${ci}" style="text-align:left;padding:11px 14px;border-radius:8px;border:1.5px solid ${border};background:${bg};cursor:pointer;color:var(--text-primary);font-size:13.5px;">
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
        </div>
      ` : ''}
    </div>
  `;

  mount.querySelectorAll('[data-pax-i]').forEach(b => { b.onclick = () => { paxState.idx = Number(b.dataset.paxI); renderPaxModule(); }; });
  mount.querySelectorAll('[data-pax-c]').forEach(b => {
    b.onclick = () => {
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
  { id: 'S3', a: 'Class 8 (Corrosive)', b: 'Class 4.1 (Flammable Solid)', forbid: true,
    ja: 'Class 8（腐食性物質）× Class 4.1（可燃性固体）', vi: 'Class 8 (Chất ăn mòn) × Class 4.1 (Chất rắn dễ cháy)', en: 'Class 8 (Corrosive) × Class 4.1 (Flammable Solid)',
    expJa: '【隔離必須 (X)】酸・アルカリ漏洩が可燃性固体と反応し発熱・発火する危険があります。',
    expVi: '[BẮT BUỘC CÁCH LY (X)] Axit/kiềm rò rỉ phản ứng với chất rắn dễ cháy gây sinh nhiệt và bốc cháy.',
    expEn: '[MUST SEGREGATE (X)] Leaking acids/alkalis react exothermically with flammable solids and can ignite them.' },
  { id: 'S4', a: 'Class 9 (Dry Ice UN1845)', b: 'AVI (Live Animals)', forbid: true,
    ja: 'Class 9（ドライアイス UN1845）× 生動物 (AVI)', vi: 'Class 9 (Đá khô UN1845) × Động vật sống (AVI)', en: 'Class 9 (Dry Ice UN1845) × Live Animals (AVI)',
    expJa: '【隔離必須 (X)】昇華したCO2ガスは空気より重く下へ溜まり、生動物が窒息死する重大リスクがあります。',
    expVi: '[BẮT BUỘC CÁCH LY (X)] Khí CO2 từ đá khô nặng hơn không khí tích tụ phía dưới gây ngạt thở cho động vật sống.',
    expEn: '[MUST SEGREGATE (X)] Heavy sublimated CO2 gas sinks and can suffocate live animals in the same compartment.' },
  { id: 'S5', a: 'Class 2.2 (Non-flammable Gas)', b: 'Class 9 (Magnetized / Misc)', forbid: false,
    ja: 'Class 2.2（非引火性ガス）× Class 9（一般雑品危険物）', vi: 'Class 2.2 (Khí không cháy) × Class 9 (Hàng nguy hiểm khác)', en: 'Class 2.2 (Non-flammable Gas) × Class 9 (Misc DG)',
    expJa: '【混載可能 (OK)】Table 9.3.A上、Class 2.2とClass 9間の必須隔離指定はありません（通常の固縛・点検は必須）。',
    expVi: '[ĐƯỢC XẾP CHUNG (OK)] Bảng 9.3.A không cấm cách ly giữa Class 2.2 và Class 9 (vẫn phải chằng buộc đúng chuẩn).',
    expEn: '[COMPATIBLE (OK)] No mandatory segregation applies between Class 2.2 and Class 9 under Table 9.3.A.' }
];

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

const SAFETY_DRILLS = [
  { id: 'SD1', qJa: '到着機の赤色ビーコンがまだ点滅中ですが、定時性確保のため輪止めを先に入れようとする同僚がいます。どう対応する？',
    qVi: 'Đèn chống va chạm Beacon đỏ của máy bay vừa dừng vẫn đang chớp, nhưng đồng nghiệp định chạy vào đặt chèn bánh trước cho kịp giờ. Bạn xử lý thế nào?',
    qEn: 'An arriving aircraft\'s red anti-collision beacon is still flashing, yet a teammate moves in early to place chocks. What do you do?',
    opts: [
      { ok: true, ja: '直ちに大声で制止し、エンジン停止・赤ビーコン消灯確認までERA外で待機させる', vi: 'Lập tức hô to ngăn lại, yêu cầu đứng chờ ngoài vạch đỏ ERA tới khi động cơ dừng & Beacon đỏ TẮT hẳn', en: 'Immediately shout STOP and hold outside the red ERA line until engines spool down and red beacon is OFF' },
      { ok: false, ja: 'プロペラ機でなければ問題ないのでそのまま任せる', vi: 'Không phải máy bay cánh quạt nên cứ để đồng nghiệp làm cho nhanh', en: 'Let them proceed since it is not a turboprop' }
    ],
    expJa: '赤ビーコン点灯中はエンジン稼働中（吸込・ブラスト危険）のため例外なく接近厳禁です。',
    expVi: 'Beacon đỏ còn sáng = động cơ đang chạy/có lực hút cực mạnh, tuyệt đối không tiếp cận.',
    expEn: 'Flashing red beacon means active engine suction/blast hazard — zero exceptions.' },
  { id: 'SD2', qJa: 'エプロン点検中、駐機スポット7の誘導線上に金属ボルト（FOD）1本を発見しました。正しい対応は？',
    qVi: 'Khi đi kiểm tra sân đỗ trước khi đón tàu bay tại Spot 7, bạn thấy 1 con ốc kim loại (FOD) nằm trên vạch dẫn. Xử lý đúng là gì?',
    qEn: 'During a pre-arrival walkaround at Spot 7, you spot a single metal bolt (FOD) on the lead-in line. What is the right action?',
    opts: [
      { ok: true, ja: '直ちに拾い上げて所定のFODボックスへ廃棄し、周辺も追加点検する', vi: 'Nhặt ngay lập tức bỏ vào thùng FOD chuyên dụng và rà soát thêm xung quanh trước khi máy bay vào', en: 'Pick it up immediately, dispose of it in the designated FOD bin, and inspect the surrounding stand' },
      { ok: false, ja: 'タイヤの脇へ足で蹴ってどかすだけにする', vi: 'Dùng chân đá sang lề bên cạnh cho khuất mắt', en: 'Kick it to the edge of the stand with your boot' }
    ],
    expJa: '小さなボルト1本でもジェットエンジン吸込で数億円規模の損傷・欠航を引き起こします。FODは必ず回収廃棄します。',
    expVi: 'Chỉ 1 con ốc nhỏ bị hút vào động cơ phản lực có thể phá hủy cánh quạt gây thiệt hại hàng triệu USD — luôn nhặt bỏ thùng FOD.',
    expEn: 'Even one loose bolt ingested into a turbofan causes catastrophic blade damage; always collect and bin FOD.' }
];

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
              <strong style="font-family:var(--font-mono);font-size:14.5px;color:var(--accent);">${u.code}</strong>
              <span class="badge badge-neutral">Tare: ${u.tare} kg</span>
            </div>
            <div style="font-size:12px;font-family:var(--font-mono);color:var(--text-primary);margin-top:5px;">
              📏 ${u.dimsCm || ''}
            </div>
            <div style="font-size:12.5px;color:var(--ok);font-weight:700;margin-top:4px;">
              Max Gross: ${u.maxGross.toLocaleString()} kg ${u.maxGrossMain ? `(Main Deck: ${u.maxGrossMain.toLocaleString()} kg)` : ''}
            </div>
            <div style="font-size:11.5px;color:var(--text-secondary);margin-top:3px;">✈ ${u.ac}</div>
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
        <button class="btn btn-sm ${cargoState.dgrSub === 'seg' ? 'btn-primary' : ''}" data-dsub="seg">🧪 ${t('隔離表テスト (Segregation)', 'Test Bảng Cách Ly (5 cặp)', 'Segregation Drill (5)')}</button>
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
              <button class="quiz-opt" data-dgr-c="${ci}" style="text-align:left;padding:10px 14px;border-radius:8px;border:1.5px solid ${border};background:${bg};cursor:pointer;color:var(--text-primary);font-size:13.5px;">
                <span class="ja">${bi(ch.ja, ch.vi, ch.en)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${pick !== undefined ? `
          <div class="alert ${c.options[pick].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:12px;margin-bottom:0;">
            <strong>${c.options[pick].ok ? t('✓ 正解です！', '✓ CHÍNH XÁC!', '✓ CORRECT!') : t('✗ 不正解（DGR規定違反）', '✗ CHƯA ĐÚNG (Sai quy định DGR)', '✗ INCORRECT (DGR Violation)')}</strong>
            <div class="ja" style="margin-top:4px;font-size:13px;">${t(c.expJa, c.expVi, c.expEn || c.expVi)}</div>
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
    else { cargoState.segIdx = 0; cargoState.segScore = 0; }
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
  mount.querySelectorAll('[data-dgr-c]').forEach(b => {
    b.onclick = () => {
      const c = DGR_CASES[cargoState.dgrIdx];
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
        <span class="badge badge-accent">${(cargoState.safDrillIdx % SAFETY_DRILLS.length) + 1}/${SAFETY_DRILLS.length} · Best ${appState.safetyDrillBest || 0}/${SAFETY_DRILLS.length}</span>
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
            : `<span class="badge ${done >= total ? 'badge-ok' : 'badge-accent'}">${done} / ${total} CHECKED</span>`}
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
    else { cargoState.safDrillIdx = 0; cargoState.safDrillScore = 0; }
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
