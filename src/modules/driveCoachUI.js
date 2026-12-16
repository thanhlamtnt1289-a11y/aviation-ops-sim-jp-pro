// Phần hướng dẫn của bài lái xe NGO (T18): thanh nhiệm vụ trên khung 3D, thẻ câu hỏi trước khi lái,
// thẻ kết quả và danh sách bài. Luật và cách chấm nằm ở core/driveScenario.js, nội dung ở data/ngoDriveScenarios.js.
import { appState, t } from '../core/state.js';
import { DRIVE_PASS_SCORE, DRIVE_SCENARIOS, driveScenario } from '../data/ngoDriveScenarios.js';
import { driveHazard } from '../core/driveScenario.js';
import { glueUnits } from '../core/jaPhraseWrap.js';

const tr = o => (o ? t(o.ja, o.vi, o.en) : '');
export const scenarioNo = id => DRIVE_SCENARIOS.findIndex(s => s.id === id) + 1;
export const scenarioTitle = id => { const d = driveScenario(id); return d ? tr(d.title) : t('自由運転', 'Lái tự do', 'Free drive'); };
const isDone = id => appState.airport3dSolved.includes(id);

// Bài nên làm tiếp: bài đầu tiên chưa đạt sau bài hiện tại (quay vòng); null nếu đã xong hết
export function nextScenarioId(curId = null) {
  const ids = DRIVE_SCENARIOS.map(s => s.id), from = Math.max(0, ids.indexOf(curId) + 1);
  for (let i = 0; i < ids.length; i++) { const id = ids[(from + i) % ids.length]; if (!isDone(id) && id !== curId) return id; }
  return null;
}

// ---- Danh sách bài (bảng bên phải / bên dưới khung 3D) ----
export function scenarioListHtml(curId) {
  const row = (id, icon, title, on, st) => `
    <button class="dc-item ${on ? 'on' : ''}" data-ngosc="${id}" aria-pressed="${on}">
      <span class="dc-ic" aria-hidden="true">${icon}</span><span class="dc-name">${title}</span>${st}
    </button>`;
  const items = DRIVE_SCENARIOS.map((s, i) => {
    const best = (appState.driveBest || {})[s.id];
    const st = isDone(s.id)
      ? `<span class="dc-st ok">✓${best != null ? ` ${best}` : ''}</span>`
      : (best != null ? `<span class="dc-st">${best}</span>` : '');
    return row(s.id, s.icon, `${i + 1}. ${tr(s.title)}`, curId === s.id, st);
  });
  return `<div class="dc-list">${items.join('')}${row('FREE', '🧭', t('自由運転', 'Lái tự do', 'Free drive'), curId === 'FREE', '')}</div>`;
}

export function scenarioSelectHtml(curId) {
  const opt = (id, txt) => `<option value="${id}" ${curId === id ? 'selected' : ''}>${txt}</option>`;
  return `<select id="a3d-sc-sel" class="a3d-select a3d-sc-sel" aria-label="${t('課題を選ぶ', 'Chọn bài', 'Choose a drill')}">
    ${DRIVE_SCENARIOS.map((s, i) => opt(s.id, `${isDone(s.id) ? '✓ ' : ''}${i + 1}. ${tr(s.title)}`)).join('')}
    ${opt('FREE', t('自由運転', 'Lái tự do', 'Free drive'))}
  </select>`;
}

// ---- Thanh nhiệm vụ: bước hiện tại, tình trạng máy bay, hướng và khoảng cách tới đích ----
const setText = (el, raw) => { const s = glueUnits(raw); if (el && el.textContent !== s) el.textContent = s; };
export function syncDriveTask(a3d, dims, force = false) {
  const bar = document.getElementById('a3d-task');
  if (!bar) return;
  const run = a3d.subtab === 'drive' ? a3d.run : null;
  const def = run && driveScenario(run.id);
  const show = !!(def && run.phase === 'drive');
  if (bar.hidden === show) bar.hidden = !show;
  if (!show) return;
  const now = performance.now();
  if (!force && now - (syncDriveTask._t || 0) < 120) return;
  syncDriveTask._t = now;
  const st = def.steps[Math.min(run.step, def.steps.length - 1)];
  const $ = s => bar.querySelector(s);
  let txt = tr(st), no = `${Math.min(run.step + 1, def.steps.length)}/${def.steps.length}`;
  let sub = '', tone = '';
  if (run.id === 'SC5') [txt, sub, tone, no] = backingLine(a3d);
  if (run.id === 'SC6') [txt, sub, tone, no] = sweepLine(a3d);
  setText($('.dt-n'), no);
  setText($('.dt-txt'), txt);

  if (def.hazard) {
    const h = driveHazard(def, run, dims);
    if (h.blocked) {
      tone = 'stop';
      if (def.hazard.kind === 'pushback') sub = run.hzState === 'ready' ? t('出発準備中', 'Máy bay sắp lùi', 'About to push back') : t('プッシュバック中', 'Máy bay đang lùi', 'Pushback in progress');
      else if (def.hazard.kind === 'taxi') sub = h.passed ? t(`後方 ${h.gap} m / 100 m`, `Đã cách ${h.gap} / 100 m`, `${h.gap} / 100 m behind`) : t('航空機が接近中', 'Máy bay đang tới', 'Aircraft approaching');
      else sub = run.hzState === 'active' ? t(`試運転中 あと約${h.left}秒`, `Đang thử động cơ, còn ~${h.left} giây`, `Run-up, about ${h.left} s left`) : t('エンジン試運転中', 'Đang thử động cơ', 'Engine run-up');
    } else { tone = 'go'; sub = t('進行よし', 'Được đi', 'Clear to go'); }
  }
  if (bar.dataset.tone !== tone) bar.dataset.tone = tone;
  setText($('.dt-sub'), sub);

  const tgt = a3d.drive && a3d.drive.target;
  const dir = $('.dt-dir');
  const showDir = !!tgt && st.k !== 'clear' && run.id !== 'SC5';
  if (dir.hidden === showDir) dir.hidden = !showDir;
  if (showDir) {
    const dx = tgt.x - a3d.veh.x, dz = tgt.z - a3d.veh.z;
    const rel = Math.atan2(dz, dx) - a3d.veh.heading; // + = bên phải
    $('.dt-arrow').style.transform = `rotate(${(rel * 180 / Math.PI).toFixed(0)}deg)`;
    setText($('.dt-m'), `${Math.max(0, Math.round(Math.hypot(dx, dz)))} m`);
  }
}
// SC5: nói ngay nên đánh lái về bên nào (core/driveScenario.js → backingCoach)
function backingLine(a3d) {
  const b = a3d.backingStatus || {}, c = b.steerHint || 0;
  const lat = Math.abs(b.latErr || 0).toFixed(1);
  const sub = t(`折れ角 ${b.hitchDeg}°・横ずれ ${lat} m・進入 ${b.depthPct}%`, `Gập ${b.hitchDeg}° · lệch ${lat.replace('.', ',')} m · vào ô ${b.depthPct}%`, `Hitch ${b.hitchDeg}° · off ${lat} m · in ${b.depthPct}%`);
  if (b.parked) return [t('枠内に停止しました', 'Đã đỗ thẳng trong ô', 'Parked inside the bay'), sub, 'go', '✓'];
  if (b.jackknife) return [t('折れすぎ。前進して直す', 'Gập quá mức: tiến lên cho thẳng', 'Folded too far: pull forward'), sub, 'stop', '⬆'];
  if (b.alignedInBay) return [t('枠に入りました。停止する', 'Đã vào ô: phanh dừng hẳn', 'Inside the bay: stop now'), sub, 'go', '■'];
  if (c > 0.13) return [t('後退しながら右へ切る', 'Lùi, đánh lái sang PHẢI', 'Reverse, steer RIGHT'), sub, '', '▶'];
  if (c < -0.13) return [t('後退しながら左へ切る', 'Lùi, đánh lái sang TRÁI', 'Reverse, steer LEFT'), sub, '', '◀'];
  return [t('まっすぐゆっくり後退', 'Giữ thẳng lái, lùi chậm', 'Hold straight, reverse slowly'), sub, '', '⬇'];
}

// SC6: bước tiếp theo tuỳ theo đang kéo bao nhiêu dolly và đang ở đâu
function sweepLine(a3d) {
  const sw = a3d.dollySweep, cnt = a3d.coupledDolly ? a3d.coupledDolly.count : 0;
  const left = a3d.worldDollies.some(d => d.sweep && !d.coupled);
  const inPool = Math.hypot(a3d.veh.x - sw.pool.x, a3d.veh.z - sw.pool.z) <= sw.pool.r;
  const sub = t(`牽引 ${cnt}/6台・返却 ${sw.deposited}/${sw.total}台`, `Đang kéo ${cnt}/6 · đã trả ${sw.deposited}/${sw.total}`, `Towing ${cnt}/6 · returned ${sw.deposited}/${sw.total}`);
  if (!cnt) {
    return a3d.nearbyDolly
      ? [t('「連結」を押す', 'Bấm "Nối" để nối đoàn dolly', 'Press "Couple"'), sub, 'go', '🔗']
      : [t('ドーリーの先頭へ後退する', 'Lùi lại gần đầu đoàn dolly', 'Reverse to the front of the dollies'), sub, '', '1/3'];
  }
  if (inPool) return [t('停止して「切離」を押す', 'Dừng lại rồi bấm "Tháo"', 'Stop and press "Uncouple"'), sub, 'go', '3/3'];
  if (left && cnt < 6 && a3d.nearbyDolly) return [t('もう一度「連結」で 3＋3台', 'Bấm "Nối" lần nữa: 3 + 3 xe', 'Press "Couple" again: 3 + 3'), sub, 'go', '🔗'];
  return [t('西側の返却場所へ（15km/h以下）', 'Kéo về ô trả ở bãi Tây, tối đa 15 km/h', 'Tow to the west pool, 15 km/h at most'), sub, '', '2/3'];
}

export const driveTaskShell = () => `
  <div class="a3d-task" id="a3d-task" role="status" hidden>
    <span class="dt-n"></span>
    <span class="dt-main"><b class="dt-txt"></b><span class="dt-sub"></span></span>
    <span class="dt-dir" hidden><i class="dt-arrow" aria-hidden="true">⬆</i><span class="dt-m"></span></span>
  </div>`;

// ---- Thẻ trước khi lái / kết quả ----
export function renderDriveCard(a3d, act) {
  const box = document.getElementById('a3d-dcard');
  if (!box) return;
  const run = a3d.subtab === 'drive' ? a3d.run : null;
  const def = run && driveScenario(run.id);
  const list = a3d.subtab === 'drive' && a3d.ui.drillList;
  const open = list || (!!def && run.phase !== 'drive');
  box.hidden = !open;
  const stage = document.getElementById('a3d-stage-box');
  if (stage) stage.classList.toggle('has-dcard', open);
  if (!open) { box.innerHTML = ''; return; }
  if (list) {
    box.innerHTML = `<div class="dcard-top"><span class="dcard-no">${t('課題を選ぶ', 'Chọn bài lái', 'Choose a drill')}</span>
      <button class="dcard-x" data-dc="closeList" aria-label="${t('閉じる', 'Đóng', 'Close')}">✕</button></div>${scenarioListHtml(a3d.ngoDriveScenario)}`;
  } else box.innerHTML = run.phase === 'brief' ? briefHtml(run, def) : resultHtml(run, def);
  box.scrollTop = 0;
  box.querySelectorAll('[data-ngosc]').forEach(b => { b.onclick = () => act.pick(b.dataset.ngosc); });
  box.querySelectorAll('[data-dq]').forEach(b => { b.onclick = () => act.answer(Number(b.dataset.dq)); });
  box.querySelectorAll('[data-dc]').forEach(b => { b.onclick = () => act[b.dataset.dc](); });
}

const head = def => `
  <div class="dcard-top">
    <span class="dcard-no">${t('課題', 'Bài', 'Drill')} ${scenarioNo(def.id)}/${DRIVE_SCENARIOS.length}</span>
    ${def.src ? `<span class="dcard-src" title="${t('中部国際空港 車両運転講習', 'Giáo trình lái xe sân bay Centrair', 'Centrair airside driving course')}">${t('教材', 'Giáo trình', 'Course')} ${def.src}</span>` : ''}
    <button class="dcard-x" data-dc="free" aria-label="${t('閉じて自由運転', 'Đóng, chuyển sang lái tự do', 'Close and drive freely')}">✕</button>
  </div>
  <h3 class="dcard-h">${tr(def.title)}</h3>`;

function briefHtml(run, def) {
  const q = def.quiz, answered = run.quizOk !== null || !q;
  const order = run.optOrder || (q ? q.opts.map((_, i) => i) : []);
  const body = q ? `
    <p class="dcard-q">${tr(q.q)}</p>
    <div class="dcard-opts">
      ${order.filter(i => !answered || q.opts[i].ok || i === run.quizPick).map(i => {
        const o = q.opts[i];
        return `<button class="dcard-opt ${!answered ? '' : (o.ok ? 'ok' : 'ng')}" data-dq="${i}" ${answered ? 'disabled' : ''}>${answered ? `<b>${o.ok ? '✓' : '✗'}</b> ` : ''}${tr(o)}</button>`;
      }).join('')}
    </div>` : '';
  return `${head(def)}${body}
    ${answered ? `
      ${q ? `<p class="dcard-why">${tr(q.why)}</p>` : ''}
      <p class="dcard-rule">${tr(def.rule)}</p>
      <button class="btn btn-primary dcard-go" data-dc="go">▶ ${t('運転を始める', 'Bắt đầu lái', 'Start driving')}</button>` : ''}`;
}

function resultHtml(run, def) {
  const ok = run.phase === 'pass';
  const groups = [];
  run.faults.forEach(f => { const g = groups.find(x => x.code === f.code); if (g) { g.n += 1; g.sum += f.pts; } else groups.push({ ...f, n: 1, sum: f.pts }); });
  const nxt = ok ? nextScenarioId(def.id) : null;
  const mins = Math.floor(run.t / 60), secs = Math.round(run.t % 60);
  return `${head(def)}
    <div class="dcard-res ${ok ? 'ok' : 'ng'}">
      <b>${ok ? `✓ ${t('合格', 'Đạt', 'Passed')}` : `✗ ${t('不合格', 'Chưa đạt', 'Not passed')}`}</b>
      <span>${run.failMsg ? '' : `${run.score}/100 · `}${mins ? `${mins}:${String(secs).padStart(2, '0')}` : `${secs} ${t('秒', 'giây', 's')}`}</span>
    </div>
    ${run.failMsg ? `<p class="dcard-why">${tr(run.failMsg)}</p>` : ''}
    ${groups.length ? `<ul class="dcard-faults">${groups.map(g => `<li><span>${tr(g)}${g.n > 1 ? ` ×${g.n}` : ''}</span><b>−${g.sum}</b></li>`).join('')}</ul>` : (ok ? `<p class="dcard-why">${t('違反なし。よくできました。', 'Không mắc lỗi nào. Rất tốt!', 'No faults. Well done.')}</p>` : '')}
    ${!ok ? `<p class="dcard-rule">${!run.failMsg ? `${t(`合格には${DRIVE_PASS_SCORE}点必要です。`, `Cần ${DRIVE_PASS_SCORE} điểm để đạt. `, `You need ${DRIVE_PASS_SCORE} points to pass. `)}` : ''}${tr(def.rule)}</p>` : ''}
    <div class="dcard-btns">
      <button class="btn ${ok ? '' : 'btn-primary'}" data-dc="retry">↺ ${t('やり直す', 'Làm lại', 'Try again')}</button>
      ${nxt ? `<button class="btn btn-primary" data-dc="next">${t('次の課題', 'Bài tiếp theo', 'Next drill')} ▸</button>` : ''}
      <button class="btn" data-dc="free">${t('自由運転', 'Lái tự do', 'Free drive')}</button>
    </div>
    ${ok && !nxt && DRIVE_SCENARIOS.every(s => isDone(s.id)) ? `<p class="dcard-why">🎉 ${t('6つの課題をすべて合格しました。', 'Bạn đã đạt cả 6 bài lái xe.', 'You have passed all 6 drills.')}</p>` : ''}`;
}

