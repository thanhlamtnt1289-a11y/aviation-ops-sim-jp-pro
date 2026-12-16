// =====================================================================
// T06 PART B — FLIGHT SCHEDULE BOARD (FIDS · SPOT GANTT · FLIGHT DETAIL)
// =====================================================================
import { appState, saveState, t } from '../core/state.js';
import {
  SCHEDULE_DAYS, SHIFT_DEFS, getScheduleDay,
  parseTimeMin, formatTimeMin, computeFlightStatus, computeTurnaroundMilestones
} from '../data/flightSchedule.js';
import { AIRCRAFT_PROFILES } from '../data/aircraft.js';

export const scheduleUI = {
  tab: 'fids',          // 'fids' | 'gantt' | 'detail'
  terminal: 'ALL',      // 'ALL' | 'T1' | 'T2' | 'Cargo'
  scope: 'ALL',         // 'ALL' | 'dom' | 'intl'
  spot: 'ALL',
  selectedId: null,
  filtersOpen: false,
  timerId: null
};

let _actions = null;

export function initScheduleModule(actions) {
  _actions = actions;
}

export function ensureShiftClock() {
  if (!appState.shiftClock || typeof appState.shiftClock !== 'object') {
    appState.shiftClock = { dayId: 'DAY1', clockMin: 360, speed: 5, paused: false };
  }
  const c = appState.shiftClock;
  if (!c.dayId) c.dayId = 'DAY1';
  if (typeof c.clockMin !== 'number' || Number.isNaN(c.clockMin)) c.clockMin = 360;
  if (![1, 5, 20, 60].includes(c.speed)) c.speed = 5;
  return c;
}

function updateScheduleTickDOM() {
  const clk = ensureShiftClock();
  const clkEl = document.getElementById('sched-clock-readout');
  if (clkEl) clkEl.textContent = formatTimeMin(clk.clockMin);

  // Move Gantt vertical red "NOW" line in-place without touching .gantt-scroll.scrollLeft
  const nowLines = document.querySelectorAll('.gantt-now-line');
  if (nowLines.length) {
    const startH = 6, endH = 29, pxPerMin = 1.6;
    const trackW = Math.round((endH - startH) * 60 * pxPerMin);
    const nowX = Math.max(0, Math.min(trackW, (clk.clockMin - startH * 60) * pxPerMin));
    nowLines.forEach(el => { el.style.left = `${Math.round(nowX)}px`; });
  }

  // Update FIDS status badges in-place
  const statusCells = document.querySelectorAll('[data-fids-status]');
  if (statusCells.length) {
    const day = getScheduleDay(clk.dayId);
    const rots = getEffectiveRotations(day);
    const byId = new Map(rots.map(r => [r.id, r]));
    statusCells.forEach(cell => {
      const r = byId.get(cell.dataset.fidsStatus);
      if (!r) return;
      const st = computeFlightStatus(r, clk.clockMin);
      if (cell.dataset.curSt !== st) {
        cell.dataset.curSt = st;
        cell.innerHTML = statusLabel(st);
      }
    });
  }

  // Update Detail milestones in-place
  document.querySelectorAll('.sched-ms-row[data-ms-min]').forEach(row => {
    const done = clk.clockMin >= Number(row.dataset.msMin);
    row.classList.toggle('done', done);
    const dot = row.querySelector('.sched-ms-dot');
    if (dot) dot.textContent = done ? '✓' : '○';
  });
}

export function startScheduleClockLoop(onTick) {
  stopScheduleClockLoop();
  const c = ensureShiftClock();
  scheduleUI.timerId = setInterval(() => {
    if (c.paused) return;
    const prevMin = Math.floor(c.clockMin);
    c.clockMin += c.speed / 60;
    if (c.clockMin >= 30 * 60) c.clockMin = 6 * 60;
    if (Math.floor(c.clockMin) !== prevMin) {
      saveState();
      if (typeof onTick === 'function') onTick();
      else if (appState.activeModule === 'schedule') updateScheduleTickDOM();
    } else {
      updateScheduleTickDOM();
    }
  }, 1000);
}

export function stopScheduleClockLoop() {
  if (scheduleUI.timerId) {
    clearInterval(scheduleUI.timerId);
    scheduleUI.timerId = null;
  }
}

export function statusLabel(st) {
  const map = {
    scheduled: { cls: 'badge-neutral', ja: '定刻',   vi: 'Đúng giờ',   en: 'On time' },
    approach:  { cls: 'badge-info',    ja: '接近中', vi: 'Đang vào',   en: 'Approach' },
    onblock:   { cls: 'badge-ok',      ja: '到着済', vi: 'Đã đến',     en: 'Arrived' },
    boarding:  { cls: 'badge-info',    ja: '搭乗中', vi: 'Đang lên tàu', en: 'Boarding' },
    closed:    { cls: 'badge-warn',    ja: '締切',   vi: 'Đóng cửa',   en: 'Closed' },
    pushback:  { cls: 'badge-warn',    ja: '出発準備', vi: 'Đẩy lùi',   en: 'Pushback' },
    departed:  { cls: 'badge-neutral', ja: '出発済', vi: 'Đã bay',     en: 'Departed' },
    delayed:   { cls: 'badge-warn',    ja: '遅延',   vi: 'Trễ giờ',    en: 'Delayed' },
    cancelled: { cls: 'badge-danger',  ja: '欠航',   vi: 'Hủy chuyến', en: 'Cancelled' }
  };
  const item = map[st] || map.scheduled;
  return `<span class="badge ${item.cls}">${t(item.ja, item.vi, item.en)}</span>`;
}

function getEffectiveRotations(day) {
  const active = appState.activeShift;
  const overrides = (active && active.dayId === day.id && active.flightOverrides) ? active.flightOverrides : {};
  return day.rotations.map(r => overrides[r.id] ? { ...r, ...overrides[r.id] } : r);
}

function filterRotations(list) {
  return list.filter(r => {
    if (scheduleUI.terminal !== 'ALL' && r.terminal !== scheduleUI.terminal) return false;
    if (scheduleUI.scope === 'dom' && r.intl) return false;
    if (scheduleUI.scope === 'intl' && !r.intl) return false;
    if (scheduleUI.spot !== 'ALL' && r.spot !== scheduleUI.spot) return false;
    return true;
  });
}

export function openScheduleFlight(rotId) {
  scheduleUI.selectedId = rotId;
  scheduleUI.tab = 'detail';
  renderScheduleModule();
}

export function renderScheduleModule() {
  const mount = document.getElementById('schedule-mount');
  if (!mount) return;
  const prevGanttScroll = mount.querySelector('.gantt-scroll')?.scrollLeft || 0;
  const prevWinY = typeof window !== 'undefined' ? window.scrollY : 0;
  const clk = ensureShiftClock();
  const day = getScheduleDay(clk.dayId);
  const allRots = getEffectiveRotations(day);
  const filtered = filterRotations(allRots);
  const spots = [...new Set(allRots.map(r => r.spot))].sort((a, b) => Number(a) - Number(b));

  if (!scheduleUI.selectedId || !allRots.some(r => r.id === scheduleUI.selectedId)) {
    scheduleUI.selectedId = (filtered[0] || allRots[0]).id;
  }
  const selRot = allRots.find(r => r.id === scheduleUI.selectedId) || allRots[0];

  const clockBar = `
    <div class="card sched-top-card">
      <div class="sched-top-row">
        <div class="sched-clock-box">
          <span class="badge badge-warn">${t('訓練用データ', 'Dữ liệu tập huấn', 'Training data')}</span>
          <span class="sched-clock-time" id="sched-clock-readout">${formatTimeMin(clk.clockMin)}</span>
          <span class="sched-wx-pill">🌤 ${t(day.weather.ja, day.weather.vi, day.weather.en)}</span>
        </div>
        <div class="sched-clock-ctrls">
          <button class="btn btn-sm ${clk.paused ? 'btn-primary' : ''}" id="sched-toggle-pause">${clk.paused ? '▶ ' + t('再開', 'Chạy', 'Play') : '⏸ ' + t('一時停止', 'Tạm dừng', 'Pause')}</button>
          <span class="sched-speed" role="group" aria-label="${t('時計の速さ', 'Tốc độ đồng hồ', 'Clock speed')}">${[1, 5, 20, 60].map(sp => `<button class="${clk.speed === sp ? 'on' : ''}" data-spd="${sp}" aria-pressed="${clk.speed === sp}">×${sp}</button>`).join('')}</span>
          <button class="btn btn-sm sched-filter-toggle ${scheduleUI.filtersOpen ? 'btn-primary' : ''}" id="sched-toggle-filters">⚙ ${t('絞込', 'Bộ lọc', 'Filters')}</button>
          <button class="btn btn-sm btn-primary" id="sched-go-shift">👷 ${t('この日のシフト実習へ', 'Vào ca trực ngày này', 'Start Shift Duty')}</button>
        </div>
      </div>
      <div class="sched-filter-row ${scheduleUI.filtersOpen ? 'open' : ''}">
        <select class="select" id="sched-day-sel" aria-label="${t('運航日', 'Ngày bay', 'Day')}">
          ${SCHEDULE_DAYS.map(d => `<option value="${d.id}" ${d.id === day.id ? 'selected' : ''}>${t(d.ja, d.vi, d.en)}</option>`).join('')}
        </select>
        <div class="sched-jump-grp">
          ${Object.values(SHIFT_DEFS).map(sh => `<button class="btn btn-sm" data-jump="${sh.startMin}">${t(sh.ja.split(' ')[0], sh.vi.split(' (')[0], sh.en.split(' (')[0])} ${formatTimeMin(sh.startMin)}</button>`).join('')}
        </div>
        <select class="select" id="sched-term-sel" aria-label="Terminal">
          <option value="ALL" ${scheduleUI.terminal === 'ALL' ? 'selected' : ''}>${t('全ターミナル', 'Mọi nhà ga', 'All Terminals')}</option>
          <option value="T1" ${scheduleUI.terminal === 'T1' ? 'selected' : ''}>T1 (FSC)</option>
          <option value="T2" ${scheduleUI.terminal === 'T2' ? 'selected' : ''}>T2 (LCC)</option>
          <option value="Cargo" ${scheduleUI.terminal === 'Cargo' ? 'selected' : ''}>Cargo</option>
        </select>
        <select class="select" id="sched-scope-sel" aria-label="Scope">
          <option value="ALL" ${scheduleUI.scope === 'ALL' ? 'selected' : ''}>${t('国内＋国際', 'Nội địa + Quốc tế', 'Dom + Intl')}</option>
          <option value="dom" ${scheduleUI.scope === 'dom' ? 'selected' : ''}>${t('国内線', 'Nội địa', 'Domestic')}</option>
          <option value="intl" ${scheduleUI.scope === 'intl' ? 'selected' : ''}>${t('国際線', 'Quốc tế', 'International')}</option>
        </select>
        <select class="select" id="sched-spot-sel" aria-label="Spot">
          <option value="ALL" ${scheduleUI.spot === 'ALL' ? 'selected' : ''}>${t('全スポット', 'Mọi Spot', 'All Spots')}</option>
          ${spots.map(sp => `<option value="${sp}" ${scheduleUI.spot === sp ? 'selected' : ''}>Spot ${sp}</option>`).join('')}
        </select>
      </div>
    </div>
  `;

  const subtabs = `
    <div class="subtabs">
      <button class="subtab ${scheduleUI.tab === 'fids' ? 'active' : ''}" data-stab="fids">${t('到着・出発', 'Đến · Đi', 'Arrivals · Departures')}</button>
      <button class="subtab ${scheduleUI.tab === 'gantt' ? 'active' : ''}" data-stab="gantt">${t('スポット別', 'Theo vị trí đỗ', 'By stand')}</button>
      <button class="subtab ${scheduleUI.tab === 'detail' ? 'active' : ''}" data-stab="detail">${t('便の詳細', 'Chi tiết chuyến', 'Flight detail')}</button>
    </div>
  `;

  let bodyHtml = '';
  if (scheduleUI.tab === 'fids') {
    bodyHtml = renderFidsTab(filtered, clk.clockMin);
  } else if (scheduleUI.tab === 'gantt') {
    bodyHtml = renderGanttTab(filtered, clk.clockMin);
  } else {
    bodyHtml = renderDetailTab(selRot, clk.clockMin);
  }

  mount.innerHTML = clockBar + subtabs + bodyHtml;
  const newGantt = mount.querySelector('.gantt-scroll');
  if (newGantt && prevGanttScroll > 0) newGantt.scrollLeft = prevGanttScroll;
  if (typeof window !== 'undefined' && prevWinY > 0) window.scrollTo(0, prevWinY);

  // Bind controls
  mount.querySelectorAll('[data-stab]').forEach(b => {
    b.onclick = () => { scheduleUI.tab = b.dataset.stab; renderScheduleModule(); };
  });
  mount.querySelector('#sched-toggle-pause').onclick = () => {
    clk.paused = !clk.paused;
    saveState();
    renderScheduleModule();
  };
  mount.querySelectorAll('[data-spd]').forEach(b => {
    b.onclick = () => { clk.speed = Number(b.dataset.spd); saveState(); renderScheduleModule(); };
  });
  mount.querySelectorAll('[data-jump]').forEach(b => {
    b.onclick = () => { clk.clockMin = Number(b.dataset.jump); saveState(); renderScheduleModule(); };
  });
  mount.querySelector('#sched-day-sel').onchange = e => {
    clk.dayId = e.target.value;
    scheduleUI.spot = 'ALL';
    saveState();
    renderScheduleModule();
  };
  mount.querySelector('#sched-term-sel').onchange = e => { scheduleUI.terminal = e.target.value; renderScheduleModule(); };
  mount.querySelector('#sched-scope-sel').onchange = e => { scheduleUI.scope = e.target.value; renderScheduleModule(); };
  mount.querySelector('#sched-spot-sel').onchange = e => { scheduleUI.spot = e.target.value; renderScheduleModule(); };
  mount.querySelector('#sched-go-shift').onclick = () => {
    if (_actions && _actions.openShift) _actions.openShift();
  };
  const fBtn = mount.querySelector('#sched-toggle-filters');
  if (fBtn) fBtn.onclick = () => { scheduleUI.filtersOpen = !scheduleUI.filtersOpen; renderScheduleModule(); };
  mount.querySelectorAll('[data-open-rot]').forEach(el => {
    el.onclick = () => openScheduleFlight(el.dataset.openRot);
  });

  const btn3d = mount.querySelector('#sched-open-3d');
  if (btn3d) btn3d.onclick = () => {
    if (_actions && _actions.open3DWithFlight) _actions.open3DWithFlight(selRot);
  };
  const btnWb = mount.querySelector('#sched-open-wb');
  if (btnWb && selRot.linkWb) btnWb.onclick = () => {
    if (_actions && _actions.openWbScenario) _actions.openWbScenario(selRot.linkWb);
  };
  const btnShift = mount.querySelector('#sched-open-shift-rot');
  if (btnShift) btnShift.onclick = () => {
    if (_actions && _actions.openShift) _actions.openShift();
  };

  startScheduleClockLoop();
}

function renderFidsTab(list, clockMin) {
  const arrSorted = [...list].sort((a, b) => parseTimeMin(a.sta) - parseTimeMin(b.sta));
  const depSorted = [...list].sort((a, b) => parseTimeMin(a.std) - parseTimeMin(b.std));

  const renderRows = (rows, isDep) => rows.map(r => {
    const st = computeFlightStatus(r, clockMin);
    const sched = isDep ? r.std : r.sta;
    const est = (isDep ? r.etd : r.eta).replace(/^\+/, '');
    const isLate = parseTimeMin(isDep ? r.etd : r.eta) > parseTimeMin(sched);
    const timeCell = isLate
      ? `<span>${sched}</span><br><span class="fids-late">→${est}</span>`
      : `<span>${sched}</span>`;
    const fltNo = isDep ? r.depNo : r.arrNo;
    const city = isDep ? `→ ${r.to}` : `← ${r.from}`;
    return `
      <tr class="fids-row ${st === 'delayed' ? 'is-delayed' : ''}" data-open-rot="${r.id}" tabindex="0" role="button">
        <td class="mono fids-col-flt"><strong>${fltNo}</strong></td>
        <td class="mono">${timeCell}</td>
        <td class="mono">${city}</td>
        <td class="mono">${r.acType}</td>
        <td class="mono">S${r.spot}</td>
        <td data-fids-status="${r.id}" data-cur-st="${st}">${statusLabel(st)}</td>
      </tr>
    `;
  }).join('');

  const head = (isDep) => `
    <thead>
      <tr>
        <th class="fids-col-flt">${t('便名', 'Chuyến', 'Flight')}</th>
        <th>${isDep ? 'STD/ETD' : 'STA/ETA'}</th>
        <th>${isDep ? t('行先', 'Đến', 'To') : t('出発地', 'Từ', 'From')}</th>
        <th>${t('機種', 'Tàu bay', 'A/C')}</th>
        <th>Spot</th>
        <th>${t('状況', 'Trạng thái', 'Status')}</th>
      </tr>
    </thead>
  `;

  return `
    <div class="fids-grid">
      <div class="card fids-panel">
        <div class="card-title"><span class="ja">${t('到着便', 'Chuyến đến', 'Arrivals')}</span><span class="badge badge-accent">${arrSorted.length}</span></div>
        <div class="fids-table-wrap">
          <table class="fids-table">${head(false)}<tbody>${renderRows(arrSorted, false)}</tbody></table>
        </div>
      </div>
      <div class="card fids-panel">
        <div class="card-title"><span class="ja">${t('出発便', 'Chuyến đi', 'Departures')}</span><span class="badge badge-accent">${depSorted.length}</span></div>
        <div class="fids-table-wrap">
          <table class="fids-table">${head(true)}<tbody>${renderRows(depSorted, true)}</tbody></table>
        </div>
      </div>
    </div>
  `;
}

function renderGanttTab(list, clockMin) {
  const startH = 6;   // 06:00
  const endH = 29;    // 05:00+1 (23 hours span)
  const totalMin = (endH - startH) * 60;
  const pxPerMin = 1.6;
  const trackW = Math.round(totalMin * pxPerMin);

  const bySpot = new Map();
  list.forEach(r => {
    if (!bySpot.has(r.spot)) bySpot.set(r.spot, []);
    bySpot.get(r.spot).push(r);
  });
  const spotKeys = [...bySpot.keys()].sort((a, b) => Number(a) - Number(b));

  const nowX = Math.max(0, Math.min(trackW, (clockMin - startH * 60) * pxPerMin));
  const hours = [];
  for (let h = startH; h <= endH; h++) {
    const lbl = h >= 24 ? `${String(h - 24).padStart(2, '0')}:00+1` : `${String(h).padStart(2, '0')}:00`;
    hours.push(`<div class="gantt-hour" style="left:${Math.round((h - startH) * 60 * pxPerMin)}px;">${lbl}</div>`);
  }

  const rowsHtml = spotKeys.map(sp => {
    const items = bySpot.get(sp).sort((a, b) => parseTimeMin(a.eta) - parseTimeMin(b.eta));
    const bars = items.map((r, idx) => {
      const a = parseTimeMin(r.eta);
      const d = parseTimeMin(r.etd);
      const isDelayed = (parseTimeMin(r.etd) - parseTimeMin(r.std) >= 15) || (parseTimeMin(r.eta) - parseTimeMin(r.sta) >= 15);
      const prevEnd = idx > 0 ? parseTimeMin(items[idx - 1].etd) : -999;
      const conflict = idx > 0 && (a - prevEnd < 10);
      const left = Math.max(0, Math.round((a - startH * 60) * pxPerMin));
      const width = Math.max(46, Math.round((d - a) * pxPerMin));
      const cls = conflict ? 'is-conflict' : (isDelayed ? 'is-delayed' : '');
      const barInner = width < 70
        ? `<span class="mono gantt-lbl"><strong>${r.arrNo}</strong></span>`
        : (width < 115
          ? `<span class="mono gantt-lbl"><strong>${r.arrNo}</strong></span><span class="mono gantt-sub">${r.from}→${r.to}</span>`
          : `<span class="mono gantt-lbl"><strong>${r.arrNo}</strong> · ${r.acType}</span><span class="mono gantt-sub">${r.from}→${r.to}</span>`);
      return `
        <button class="gantt-bar ${cls} ${width < 70 ? 'is-narrow' : ''}" style="left:${left}px;width:${width}px;" data-open-rot="${r.id}" title="${r.arrNo}/${r.depNo} ${r.acType} (${r.eta}–${r.etd})">
          ${barInner}
        </button>
      `;
    }).join('');
    return `
      <div class="gantt-row">
        <div class="gantt-spot-lbl mono">Spot ${sp}</div>
        <div class="gantt-track" style="width:${trackW}px;">
          <div class="gantt-now-line" style="left:${Math.round(nowX)}px;"></div>
          ${bars}
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="card">
      <div class="card-title">📊 ${t('スポット占有タイムライン（赤線＝現在時刻・橙枠＝遅延・赤枠＝競合）', 'Biểu đồ chiếm dụng Spot (Vạch đỏ = Hiện tại · Viền cam = Trễ · Viền đỏ = Xung đột)', 'Spot Occupancy Timeline (Red line = Now · Orange = Delayed · Red = Conflict)')}</div>
      <div class="gantt-scroll">
        <div class="gantt-inner" style="width:${trackW + 92}px;">
          <div class="gantt-head">
            <div class="gantt-spot-lbl mono">SPOT</div>
            <div class="gantt-hours" style="width:${trackW}px;">${hours.join('')}</div>
          </div>
          ${rowsHtml}
        </div>
      </div>
    </div>
  `;
}

function renderDetailTab(rot, clockMin) {
  if (!rot) return `<div class="card">${t('便を選択してください。', 'Hãy chọn một chuyến bay.', 'Select a flight.')}</div>`;
  const st = computeFlightStatus(rot, clockMin);
  const ac = AIRCRAFT_PROFILES[rot.acType];
  const milestones = computeTurnaroundMilestones(rot);

  return `
    <div class="card">
      <div class="sched-detail-head">
        <div>
          <div class="mono" style="font-size:18px;font-weight:800;">${rot.airline} · ${rot.arrNo} / ${rot.depNo} · ${rot.acType} (${rot.reg})</div>
          <div style="color:var(--text-secondary);margin-top:4px;">
            ${rot.from} → <strong>NGO (Spot ${rot.spot} / ${rot.terminal})</strong> → ${rot.to} · ${rot.intl ? t('国際線', 'Quốc tế', 'International') : t('国内線', 'Nội địa', 'Domestic')}
            ${ac ? ` · ${t(ac.name, ac.nameVi || ac.name, ac.nameEn || ac.name)}` : ''}
          </div>
        </div>
        <div>${statusLabel(st)}</div>
      </div>

      <div class="sched-kpi-grid">
        <div class="sched-kpi"><div class="sched-kpi-lbl">STA / ETA</div><div class="mono sched-kpi-val">${rot.sta} / ${rot.eta}</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">STD / ETD</div><div class="mono sched-kpi-val">${rot.std} / ${rot.etd}</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('旅客・手荷物', 'Khách / Hành lý', 'Pax / Bags')}</div><div class="mono sched-kpi-val">${rot.load.pax} / ${rot.load.bagPcs} pcs</div></div>
        <div class="sched-kpi"><div class="sched-kpi-lbl">${t('貨物・ULD', 'Hàng hóa / ULD', 'Cargo / ULD')}</div><div class="mono sched-kpi-val">${rot.load.cargoKg.toLocaleString()} kg · ${rot.load.uld.join(', ')}</div></div>
      </div>

      ${rot.special && rot.special.length ? `
        <div style="margin:10px 0;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <span style="font-weight:700;font-size:13px;">⚠ ${t('特別取扱 (Special Load / Pax):', 'Lưu ý đặc biệt:', 'Special Handling:')}</span>
          ${rot.special.map(sp => `<span class="badge badge-warn">${sp}</span>`).join('')}
        </div>
      ` : ''}

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0;align-items:center;">
        <button class="btn btn-primary" id="sched-open-3d">▶ ${t('この便を3Dで見る', 'Xem chuyến này ở 3D', 'View Flight in 3D')} (${rot.acType})</button>
        ${(rot.acType === 'DHC8' || rot.acType === 'B773') ? `<span class="badge badge-neutral">${t('※3Dは代替機体モデルで表示', '※3D dùng mô hình tàu bay thay thế', '※3D uses substitute airframe model')}</span>` : ''}
        ${rot.linkWb ? `<button class="btn" id="sched-open-wb">⚖ ${t('この便のW&Bを作成', 'Làm W&B chuyến này', 'Open W&B Scenario')} (${rot.linkWb})</button>` : ''}
        <button class="btn" id="sched-open-shift-rot">👷 ${t('シフト任務へ進む', 'Vào ca trực', 'Go to Shift Duty')}</button>
      </div>

      <div class="card-title" style="margin-top:12px;">⏱ ${t('ターンアラウンド主要タイムスタンプ', 'Mốc thời gian Turnaround', 'Turnaround Milestones')}</div>
      <div class="sched-milestones">
        ${milestones.map(ms => {
          const done = clockMin >= ms.min;
          return `
            <div class="sched-ms-row ${done ? 'done' : ''}" data-ms-min="${ms.min}">
              <span class="mono sched-ms-time">${formatTimeMin(ms.min)}</span>
              <span class="sched-ms-dot">${done ? '✓' : '○'}</span>
              <span class="ja">${t(ms.ja, ms.vi, ms.en)}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}
