// Giao diện bài xếp ULD 3D (T18). Dữ liệu: data/uldBuildData.js · Bộ tính: core/uldBuild.js · Cảnh 3D: three3d/UldBuildupScene3D.js
// Bố cục: cảnh 3D + thanh nút luôn ở trên; bên dưới (hoặc bên phải trên máy tính) là 3 bước Xếp → Cố định → Kiểm tra.
import { appState, saveState, updateProgressBadges, t } from '../core/state.js';
import { isPro } from '../core/roadmap.js';
import { UldBuildupScene3D } from '../three3d/UldBuildupScene3D.js';
import { ULD_SIM_SPECS, BASE_PALLET_CATALOG, SPREADER_TYPES, STRAP_TYPES, CARGO_TEMPLATES, MARK_LABELS, ULD_MISSIONS } from '../data/uldBuildData.js';
import {
  uldSimState as S, initUldMission, activeTemplateId, selectQueueItem, placeItem, undoLast, applyHint, buildDemo, blockReason, touchBuild,
  previewItem, freeSpot, itemDims, spreaderFit, floorPressure, getEffectiveFloorLimit, calcStrapRestraint, strapCountsFor, heavyKg, analyzeUldBuild, missionOf, ULD_PASS_SCORE
} from '../core/uldBuild.js';

const L = o => t(o.ja, o.vi, o.en);
const name = o => t(o.nameJa, o.nameVi, o.nameEn);
const num = n => Number(n).toLocaleString(appState.lang === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 });
const uldNow = () => ULD_SIM_SPECS[S.uldId];
const $ = id => document.getElementById(id);

let scene = null;   // giữ nguyên một cảnh 3D trong suốt thời gian ở trang Đóng hàng

export function stopUldBuildup3D() {
  scene?.dispose();
  scene = null;
}

// ---------------------------------------------------------------- Thao tác
function say(type, ja, vi, en) { S.alert = { type, ja, vi, en }; }
const toFreeSpot = () => { const p = freeSpot(); if (p) { S.cursorXCm = p.x; S.cursorZCm = p.z; } };

function restart(id) {
  initUldMission(id);
  scene?.syncAll();
  scene?.setCameraView('iso');
  render();
}

function place() {
  const c = CARGO_TEMPLATES[activeTemplateId()], why = blockReason();
  if (why === 'done') { S.step = 'secure'; render(); return; }
  if (why === 'container') say('danger', '重量物はフォークリフトが要るので、コンテナには積めません。パレットを使います。', 'Hàng nặng phải dùng xe nâng nên không xếp được vào thùng. Hãy chọn mâm.', 'Heavy cargo needs a forklift, so it cannot go into a container. Use a pallet.');
  else if (why === 'spreader') say('danger', 'この補強板はULDより大きくて置けません。', 'Tấm ván này lớn hơn ULD, không đặt được.', 'This board is larger than the ULD.');
  else if (c.mode === 'forklift' && S.baseId === 'NONE' && S.spreaderId === 'NONE') say('warn', '先にパレットか補強板を選びます。直置きだとフォークの爪が抜けません。', 'Chọn đế kê hoặc ván phân tải trước. Đặt thẳng lên mâm thì càng nâng không rút ra được.', 'Choose a pallet or board first. Straight on the deck, the forks cannot be pulled out.');
  else {
    const it = placeItem(), left = S.queue.filter(q => !q.placed).length, rep = analyzeUldBuild();
    if (it.contour.overhang) say('danger', '許容枠からはみ出しました。「戻す」で置き直します。', 'Kiện nhô ra ngoài khung cho phép. Bấm Hoàn tác để đặt lại.', 'It sticks out of the contour. Undo and place it again.');
    else if (it.support < 0.62) say('warn', `底の${Math.round(it.support * 100)}%しか支えがなく不安定です。置き直しましょう。`, `Chỉ ${Math.round(it.support * 100)}% đáy được đỡ, dễ sập. Nên đặt lại.`, `Only ${Math.round(it.support * 100)}% of the base is supported. Place it again.`);
    else if (it.yBottomCm < 0.5 && rep.floorExceeded) say('danger', `床荷重が ${num(rep.peakFloorKgM2)} kg/m²。上限 ${num(rep.floorLimitKgM2)} kg/m² を超えています。`, `Tải sàn ${num(rep.peakFloorKgM2)} kg/m², vượt giới hạn ${num(rep.floorLimitKgM2)} kg/m².`, `Floor load ${num(rep.peakFloorKgM2)} kg/m², over the ${num(rep.floorLimitKgM2)} kg/m² limit.`);
    else if (S.missionId !== 'FREE' && !left) { say('ok', 'すべて積みました。次は固定です。', 'Đã xếp hết. Giờ đến bước cố định.', 'All loaded. Next, secure it.'); S.step = 'secure'; }
    else say('ok', S.missionId === 'FREE' ? '置きました。' : `置きました。残り${left}個。`, S.missionId === 'FREE' ? 'Đã đặt.' : `Đã đặt. Còn ${left} kiện.`, S.missionId === 'FREE' ? 'Placed.' : `Placed. ${left} to go.`);
    toFreeSpot();
    scene?.syncAll();
    scene?.animatePlacement(it);
  }
  render();
}

function undo() {
  if (!undoLast()) return;
  S.alert = null; S.step = 'load';
  scene?._finishAnims();
  scene?.syncAll();
  render();
}

function rotate() { S.rot90 = !S.rot90; nudge(0, 0); render(); }
function nudge(dx, dz) { const x = S.cursorXCm + dx, z = S.cursorZCm + dz; S.cursorXCm = x; S.cursorZCm = z; scene?.syncGhost(); renderCursor(); }

function demo() {
  buildDemo();
  say('info', '手本です。点数にはなりません。「やり直す」で自分でも積んでみましょう。', 'Đây là bản mẫu, không tính điểm. Bấm Làm lại để tự xếp.', 'This is the model answer and does not count. Press Restart to try it yourself.');
  scene?.syncAll();
  scene?.setCameraView('iso');
  render();
}

function grade() {
  const r = analyzeUldBuild();
  S.gradeReport = r;
  if (!S.isDemo) {
    if (r.passed && S.missionId !== 'FREE' && !(appState.uldSolved || []).includes(S.missionId)) {
      appState.uldSolved = [...(appState.uldSolved || []), S.missionId];
      saveState(); updateProgressBadges();
    }
    if (S.missionId !== 'FREE') window.__reportShiftTaskResult?.('cargo', 'buildup', r.passed ? r.score : Math.min(55, r.score), r.passed ? 0 : 1, null);
  }
  if (S.isDemo) S.alert = null;
  else say(r.passed ? 'ok' : 'danger', `${r.score}点 · ${r.passed ? '合格' : '不合格'}`, `${r.score} điểm · ${r.passed ? 'Đạt' : 'Chưa đạt'}`, `${r.score} points · ${r.passed ? 'Passed' : 'Not passed'}`);
  scene?.syncAll();
  render();
  if (innerWidth <= 1024) $('ub-panel').scrollIntoView({ block: 'center', behavior: 'smooth' }); // điện thoại: đưa bảng điểm vào tầm mắt
}

const nextMission = () => {
  const i = ULD_MISSIONS.findIndex(m => m.id === S.missionId), order = [...ULD_MISSIONS.slice(i + 1), ...ULD_MISSIONS.slice(0, i)];
  return order.find(m => !(appState.uldSolved || []).includes(m.id)) || order[0];
};

// ---------------------------------------------------------------- Các khối giao diện
function headHtml() {
  const m = missionOf(), done = appState.uldSolved || [];
  return `
    <div class="ub-chips" role="tablist">
      ${ULD_MISSIONS.map((x, i) => `<button class="ub-chip ${S.missionId === x.id ? 'on' : ''}" data-ub-m="${x.id}" role="tab" aria-selected="${S.missionId === x.id}"><b>${i + 1}</b>${ULD_SIM_SPECS[x.uldId].code}${done.includes(x.id) ? '<i aria-label="done">✓</i>' : ''}</button>`).join('')}
      <button class="ub-chip ${m ? '' : 'on'}" data-ub-m="FREE" role="tab" aria-selected="${!m}">${t('自由に積む', 'Xếp tự do', 'Free build')}</button>
    </div>
    <div class="ub-title">
      <strong>${m ? t(m.titleJa, m.titleVi, m.titleEn) : t('ULDと荷物を自由に選んで積む', 'Tự chọn ULD và hàng để xếp', 'Pick any ULD and cargo')}</strong>
      <div class="ub-title-btns">
        ${m ? `<button class="btn btn-sm" id="ub-demo">${t('手本を見る', 'Xem bản mẫu', 'Model answer')}</button>` : ''}
        <button class="btn btn-sm" id="ub-restart">${t('やり直す', 'Làm lại', 'Restart')}</button>
      </div>
    </div>
    ${m ? `<ol class="ub-goals">${m.goals.map(g => `<li>${L(g)}</li>`).join('')}</ol>` : `
    <div class="ub-chips ub-ulds">${Object.values(ULD_SIM_SPECS).map(u => `<button class="ub-chip ${S.uldId === u.id ? 'on' : ''}" data-ub-uld="${u.id}">${name(u)}</button>`).join('')}</div>`}`;
}

function hudHtml(rep) {
  const u = uldNow(), bad = rep.overhangCount > 0;
  return `<span class="ub-pill"><b>${u.code}</b> ${u.baseL}×${u.baseW}×${u.kind === 'pallet' ? u.maxH : u.extH} cm</span>
    <span class="ub-pill ${bad ? 'bad' : 'ok'}">${bad ? t(`はみ出し ${rep.overhangCount}個`, `Nhô khung: ${rep.overhangCount}`, `Out of contour: ${rep.overhangCount}`) : t('枠内', 'Trong khung', 'Within contour')}</span>`;
}

const VIEWS = [['iso', ['ななめ', 'Chéo', 'Angle']], ['front', ['正面', 'Trước', 'Front']], ['top', ['上から', 'Trên', 'Top']]];
function viewsHtml() {
  return VIEWS.map(([id, l]) => `<button data-ub-view="${id}" class="${scene?.view === id ? 'on' : ''}">${t(...l)}</button>`).join('')
    + (uldNow().kind === 'pallet' ? `<button id="ub-contour" class="${S.showContour ? 'on' : ''}" aria-pressed="${S.showContour}">${t('枠', 'Khung', 'Contour')}</button>` : '');
}

function barHtml() {
  const c = CARGO_TEMPLATES[activeTemplateId()];
  const main = S.step === 'check' ? ['ub-grade', t('採点する', 'Chấm điểm', 'Grade it')]
    : S.step === 'secure' ? ['ub-next', t('検査へ進む', 'Sang bước kiểm tra', 'Go to the check')]
    : c ? ['ub-place', c.mode === 'forklift' ? t('フォークで置く', 'Dùng xe nâng đặt', 'Place by forklift') : t('ここに置く', 'Đặt vào đây', 'Place here')]
    : ['ub-next', t('固定へ進む', 'Sang bước cố định', 'Go to securing')];
  return `<button class="btn" id="ub-undo" ${S.placedItems.length ? '' : 'disabled'}>${t('戻す', 'Hoàn tác', 'Undo')}</button>
    <button class="btn" id="ub-rot" ${c && S.step === 'load' ? '' : 'disabled'}>${t('90°回す', 'Xoay 90°', 'Turn 90°')}</button>
    <button class="btn btn-primary" id="${main[0]}">${main[1]}</button>`;
}

function kpiHtml(rep) {
  const u = rep.uld, cg = rep.cgPct, has = S.placedItems.length > 0;
  const cell = (label, val, unit, ok, sub) => `<div class="ub-kpi ${ok ? '' : 'bad'}"><span>${label}</span><b>${val}<small>${unit}</small></b><em>${sub}</em></div>`;
  return cell(t('総重量', 'Tổng trọng lượng', 'Gross weight'), num(rep.grossKg), 'kg', rep.grossKg <= u.maxGrossKg, t(`上限 ${num(u.maxGrossKg)}`, `Tối đa ${num(u.maxGrossKg)}`, `Max ${num(u.maxGrossKg)}`))
    + cell(t('床荷重', 'Tải sàn', 'Floor load'), num(rep.peakFloorKgM2), 'kg/m²', !rep.floorExceeded, t(`上限 ${num(rep.floorLimitKgM2)}`, `Tối đa ${num(rep.floorLimitKgM2)}`, `Max ${num(rep.floorLimitKgM2)}`))
    + cell(t('重心ズレ 縦 / 横', 'Lệch tâm dọc / ngang', 'CG offset L / W'), has ? `${num(cg.x)} / ${num(cg.z)}` : '0 / 0', '%', rep.cgOk, t(`上限 ${u.cgLimitPct.x} / ${u.cgLimitPct.z}`, `Tối đa ${u.cgLimitPct.x} / ${u.cgLimitPct.z}`, `Max ${u.cgLimitPct.x} / ${u.cgLimitPct.z}`))
    + cell(t('容積', 'Thể tích', 'Volume'), rep.volPct, '%', true, t(`レンガ積み ${rep.brickPairs}個`, `Xếp gối gạch: ${rep.brickPairs}`, `Bridging boxes: ${rep.brickPairs}`));
}

const marks = c => c.marks.length ? `<div class="ub-marks">${c.marks.map(m => `<span class="${['FRAGILE', 'NO_TOP', 'HEAVY'].includes(m) ? 'red' : ''}">${L(MARK_LABELS[m])}</span>`).join('')}</div>` : '';

function loadHtml() {
  const id = activeTemplateId(), c = CARGO_TEMPLATES[id], u = uldNow(), free = S.missionId === 'FREE';
  const pick = free ? `<label class="ub-field"><span>${t('荷物', 'Kiện hàng', 'Cargo')}</span><select id="ub-free">${Object.values(CARGO_TEMPLATES).filter(x => u.kind === 'pallet' || x.mode === 'hand').map(x => `<option value="${x.tpl}" ${x.tpl === S.freeTpl ? 'selected' : ''}>${L(x)} · ${num(x.wtKg)} kg</option>`).join('')}</select></label>` : '';
  let now = '';
  if (c) {
    const opt = (o, sel) => `<option value="${o.id}" ${sel ? 'selected' : ''}>${L(o)}${o.lCm ? ` · ${o.lCm}×${o.wCm} · ${o.wtKg} kg` : ''}</option>`;
    let base = '';
    if (c.mode === 'forklift') {
      const d = itemDims(S.uldId, id, { ...S, spreaderId: 'NONE' }), p = floorPressure({ loadKg: c.wtKg + BASE_PALLET_CATALOG[S.baseId].wtKg, footM2: d.lCm * d.wCm / 1e4, spreaderId: S.spreaderId }), lim = getEffectiveFloorLimit(u), over = p.kgM2 > lim;
      const none = S.baseId === 'NONE' && S.spreaderId === 'NONE';
      base = `
        <label class="ub-field"><span>${t('パレット・スキッド', 'Đế kê', 'Pallet or skid')}</span><select id="ub-base">${Object.values(BASE_PALLET_CATALOG).map(o => opt(o, o.id === S.baseId)).join('')}</select></label>
        <label class="ub-field"><span>${t('補強板（荷重分散）', 'Ván phân tải', 'Load spreader')}</span><select id="ub-spr">${Object.values(SPREADER_TYPES).map(o => opt(o, o.id === S.spreaderId)).join('')}</select></label>
        ${S.spreaderId !== 'NONE' && !spreaderFit(u, S.spreaderId, S.rot90) ? `<p class="ub-note bad">${t('この板はULDに入りません。', 'Tấm này không vừa ULD.', 'This board does not fit the ULD.')}</p>` : `
        <div class="ub-press ${over ? 'bad' : ''}">
          <div><span>${t('床荷重', 'Tải sàn', 'Floor load')}</span><b>${num(p.kgM2)} / ${num(lim)} kg/m²</b></div>
          <i><u style="width:${Math.min(100, p.kgM2 / lim * 62).toFixed(1)}%"></u></i>
          <small>${num(p.kg)} kg ÷ ${p.areaM2.toLocaleString(appState.lang === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 2 })} m²${none ? t('（直置き）', ' (đặt thẳng)', ' (no base)') : ''}</small>
        </div>`}`;
    }
    now = `
      <div class="ub-now">
        <div class="ub-now-h"><strong>${L(c)}</strong><span>${c.mode === 'forklift' ? t('フォークリフト', 'Xe nâng', 'Forklift') : t('手積み', 'Xếp tay', 'By hand')}</span></div>
        <div class="ub-dim">${c.lCm}×${c.wCm}×${c.hCm} cm · ${num(c.wtKg)} kg</div>
        ${marks(c)}
        ${base}
        <div class="ub-pos">
          <div class="ub-pad" role="group" aria-label="${t('位置の微調整', 'Chỉnh vị trí', 'Nudge')}">
            ${[['←', -5, 0], ['→', 5, 0], ['↑', 0, -5], ['↓', 0, 5]].map(([s, x, z]) => `<button class="btn btn-sm" data-ub-nudge="${x},${z}" aria-label="${s} 5 cm">${s}</button>`).join('')}
          </div>
          <span id="ub-cursor"></span>
        </div>
        <div class="ub-mini">
          ${c.mode === 'hand' ? `<button class="btn btn-sm ${S.laidDown ? 'btn-primary' : ''}" id="ub-lay" aria-pressed="${S.laidDown}">${t('横に倒す', 'Đặt nằm', 'Lay on its side')}</button>` : ''}
          ${free ? '' : `<button class="btn btn-sm" id="ub-hint">${t('ヒント（−5点）', 'Gợi ý (−5 điểm)', 'Hint (−5 points)')}</button>`}
        </div>
      </div>`;
  }
  const list = free ? '' : `<div class="ub-list">${S.queue.map((q, i) => {
    const x = CARGO_TEMPLATES[q.tpl], on = q.id === S.selectedQueueId && !q.placed;
    return `<button class="ub-item ${on ? 'on' : ''}" data-ub-q="${q.id}" ${q.placed ? 'disabled' : ''}><i>${q.placed ? '✓' : i + 1}</i><span>${L(x)}</span><b>${num(x.wtKg)} kg</b></button>`;
  }).join('')}</div>`;
  const all = !c && !free ? `<p class="ub-note">${t('すべて積みました。「固定」に進みます。', 'Đã xếp hết kiện hàng. Sang bước Cố định.', 'Everything is loaded. Go to Secure.')}</p>` : '';
  const m = missionOf();
  return (m && !S.placedItems.length ? `<ol class="ub-goals ub-only-m">${m.goals.map(g => `<li>${L(g)}</li>`).join('')}</ol>` : '') + pick + now + all + list + `<p class="ub-note">${t(u.noteJa, u.noteVi, u.noteEn)} ${t(u.acJa, u.acVi, u.acEn)}${t('。', '.', '.')}</p>`;
}

function strapHtml(rep) {
  const kg = rep.heavyKg;
  if (!kg) return `<p class="ub-note">${t('150kg以上の荷物がないので、ベルトは任意です。', 'Không có kiện nào từ 150 kg nên dây chằng là tuỳ chọn.', 'No piece of 150 kg or more, so straps are optional.')}</p>`;
  const r = calcStrapRestraint({ cargoKg: kg, strapId: S.strapId, counts: S.strapCounts, angleDeg: S.strapAngleDeg });
  const dir = { fwd: t('前 1.5G', 'Trước 1,5g', 'Forward 1.5g'), aft: t('後 1.5G', 'Sau 1,5g', 'Aft 1.5g'), lat: t('左右 1.5G', 'Ngang 1,5g', 'Sideways 1.5g'), up: t('上 2.0G', 'Lên 2,0g', 'Up 2.0g') };
  if (!isPro()) return `<p class="ub-note ok">${t(`重量物 ${num(kg)} kg に必要な本数を自動で計算し、合計${r.totalStraps}本掛けました。`, `App đã tính đủ số dây cho ${num(kg)} kg hàng nặng: tổng ${r.totalStraps} dây.`, `The app worked out enough straps for ${num(kg)} kg of heavy cargo: ${r.totalStraps} in total.`)}</p>`;
  return `
    <div class="ub-strap">
      <label class="ub-field"><span>${t('種類', 'Loại dây', 'Strap type')}</span><select id="ub-strap">${Object.values(STRAP_TYPES).map(s => `<option value="${s.id}" ${s.id === S.strapId ? 'selected' : ''}>${L(s)}</option>`).join('')}</select></label>
      <div class="ub-field"><span>${t('角度', 'Góc dây', 'Strap angle')}</span><div class="ub-seg">${[30, 45, 60].map(a => `<button class="${S.strapAngleDeg === a ? 'on' : ''}" data-ub-ang="${a}">${a}°</button>`).join('')}</div></div>
      <table><thead><tr><th>${t('方向', 'Hướng', 'Direction')}</th><th>${t('本数', 'Số dây', 'Straps')}</th><th>${t('保持力 / 必要（kg）', 'Giữ được / cần (kg)', 'Holds / needs (kg)')}</th></tr></thead><tbody>
        ${['fwd', 'aft', 'lat', 'up'].map(k => { const d = r.dirs[k]; return `<tr class="${d.ok ? '' : 'bad'}"><td>${dir[k]}</td><td><div class="ub-step"><button data-ub-s="${k},-1" aria-label="−">−</button><b>${d.count}</b><button data-ub-s="${k},1" aria-label="+">+</button></div></td><td><b>${num(d.haveKg)}</b> / ${num(d.needKg)}</td></tr>`; }).join('')}
      </tbody></table>
      <p class="ub-note">${t(`対象は150kg以上の荷物、合計 ${num(kg)} kg。倍率は訓練用の参考値で、実務では機種のWBMに従います。`, `Tính cho các kiện từ 150 kg, tổng ${num(kg)} kg. Hệ số g là số tập huấn, thực tế theo WBM của từng loại tàu bay.`, `For pieces of 150 kg or more, ${num(kg)} kg in total. The g factors are training values; in real work follow the aircraft WBM.`)}</p>
    </div>`;
}

function secureHtml(rep) {
  const u = uldNow(), pal = u.kind === 'pallet';
  const row = (id, on, title, sub) => `<label class="ub-switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span><b>${title}</b><small>${sub}</small></span></label>`;
  return row('ub-wp', S.waterproof, pal ? t('防水シートを掛ける', 'Phủ bạt chống nước', 'Cover with plastic sheet') : t('ビニールシートを敷く', 'Lót bạt nilon', 'Line with plastic sheet'), pal ? t('水濡れ厳禁の荷物や鮮魚があるとき', 'Khi có hàng kỵ nước hoặc hải sản', 'When there is keep-dry or wet cargo') : t('鮮魚など水が出る荷物があるとき', 'Khi có hải sản hoặc hàng chảy nước', 'When there is fish or other wet cargo'))
    + (pal ? row('ub-td', S.tiedown, t('ベルトで固縛する', 'Chằng dây đai', 'Strap it down'), t('150kg以上の荷物は、ネットとは別に固定する', 'Kiện từ 150 kg phải chằng riêng, ngoài lưới', 'Pieces of 150 kg or more need straps besides the net')) + (S.tiedown ? strapHtml(rep) : '') : '')
    + row('ub-net', S.netOrDoor, pal ? t('ネットを掛けて金具を留める', 'Phủ lưới và cài khoá', 'Put on the net and latch it') : t('扉を閉めてロックする', 'Đóng và khoá cửa', 'Close and lock the door'), pal ? t('縁のレールに全部の金具をはめる', 'Cài hết khớp lưới vào rãnh viền mâm', 'Seat every fitting in the edge rail') : t('ロックが全部かかったか指差し確認', 'Chỉ tay kiểm tra từng chốt', 'Point and check every latch'));
}

function checkHtml() {
  const r = S.gradeReport;
  if (!r) return `<p class="ub-lead">${t('正面で高さと枠、上から重心の位置を見てから採点します。', 'Nhìn từ trước để kiểm tra chiều cao và khung, nhìn từ trên để xem trọng tâm, rồi chấm điểm.', 'Check height and contour from the front and the centre of gravity from the top, then grade it.')}</p>
    <button class="btn btn-primary ub-wide" data-ub-grade>${t('採点する', 'Chấm điểm', 'Grade it')}</button>
    <p class="ub-note">${t(`合格は${ULD_PASS_SCORE}点以上。はみ出し・過積載・固縛不足があると不合格です。`, `Đạt từ ${ULD_PASS_SCORE} điểm. Nhô khung, quá tải hoặc chằng buộc thiếu thì không đạt.`, `Pass mark ${ULD_PASS_SCORE}. Overhang, overload or missing restraint fails the build.`)}</p>`;
  const m = missionOf(), ok = r.passed && !S.isDemo;
  const head = S.isDemo ? t('手本（採点なし）', 'Bản mẫu (không tính điểm)', 'Model answer (not graded)') : r.passed ? t('合格。機側へ搬出できます', 'Đạt. Được kéo ra tàu bay', 'Passed. Ready for the aircraft') : t('不合格。直してから搬出します', 'Chưa đạt, cần sửa lại', 'Not passed. Fix it before it leaves');
  return `
    <div class="ub-result ${S.isDemo ? '' : r.passed ? 'ok' : 'bad'}"><b>${r.score}</b><strong>${head}</strong></div>
    ${r.faults.length ? `<ul class="ub-faults">${r.faults.map(f => `<li class="${f.critical ? 'crit' : ''}"><span>${L(f)}</span><b>−${f.pts}</b></li>`).join('')}</ul>` : `<p class="ub-note ok">${t('重量、床荷重、重心、積み方、固定のすべてが基準どおりです。', 'Trọng lượng, tải sàn, trọng tâm, cách xếp và cố định đều đúng chuẩn.', 'Weight, floor load, balance, stacking and securing are all within limits.')}</p>`}
    <div class="ub-mini">
      ${ok ? '' : `<button class="btn btn-sm" data-ub-restart>${t('最初からやり直す', 'Làm lại từ đầu', 'Start over')}</button>`}
      ${m && (ok || S.isDemo) ? `<button class="btn btn-sm ${ok ? 'btn-primary' : ''}" id="ub-nextm">${t('次の課題へ', 'Bài tiếp theo', 'Next exercise')}</button>` : ''}
    </div>`;
}

function panelHtml(rep) {
  const steps = [['load', t('積む', 'Xếp hàng', 'Load')], ['secure', t('固定', 'Cố định', 'Secure')], ['check', t('検査', 'Kiểm tra', 'Check')]];
  return `<div class="ub-steps" role="tablist">${steps.map(([id, l], i) => `<button class="${S.step === id ? 'on' : ''}" data-ub-step="${id}" role="tab" aria-selected="${S.step === id}"><i>${i + 1}</i>${l}</button>`).join('')}</div>
    <div class="ub-body">${S.step === 'load' ? loadHtml() : S.step === 'secure' ? secureHtml(rep) : checkHtml()}</div>`;
}

function renderCursor() {
  const el = $('ub-cursor'), it = previewItem();
  if (!el || !it) return;
  const why = it.contour.overhang ? t('枠の外', 'Ngoài khung', 'Out of contour') : it.support < 0.62 ? t('支え不足', 'Thiếu chỗ đỡ', 'Poor support') : t('置けます', 'Đặt được', 'Good spot');
  el.className = it.contour.overhang ? 'bad' : it.support < 0.62 ? 'warn' : 'ok';
  el.innerHTML = `${why}<small>${t('上面の高さ', 'Đỉnh cao', 'Top at')} ${num(it.yBottomCm + it.hCm)} cm</small>`;
}

// ---------------------------------------------------------------- Gắn vào trang
export function renderUldBuildupUI() {
  const host = $('uld-buildup-host');
  if (!host) return;
  if (!$('ub-stage')) {
    host.innerHTML = `
      <div class="ub">
        <div class="card ub-head" id="ub-head"></div>
        <div class="ub-main">
          <div class="ub-left">
            <div class="ub-stage" id="ub-stage" tabindex="0" aria-label="3D">
              <div class="ub-hud" id="ub-hud"></div>
              <div class="ub-views" id="ub-views"></div>
              <div class="ub-toast" id="ub-toast" role="status" aria-live="polite"></div>
            </div>
            <div class="ub-bar" id="ub-bar"></div>
            <div class="ub-kpis" id="ub-kpis"></div>
          </div>
          <div class="card ub-panel" id="ub-panel"></div>
        </div>
      </div>`;
    const stage = $('ub-stage');
    let canvas = scene?.canvas;
    if (!canvas) { canvas = document.createElement('canvas'); canvas.className = 'ub-canvas'; }
    stage.prepend(canvas);
    if (!scene) {
      // Đợi khung hình đầu tiên có kích thước rồi mới dựng cảnh, để phần chữ hiện ra ngay
      requestAnimationFrame(() => {
        if (!canvas.isConnected || scene) return;
        scene = new UldBuildupScene3D({ canvas, onPlace: place, onCursor: renderCursor });
        render();
      });
    }
    stage.onkeydown = e => {
      const k = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k) { nudge(...k); e.preventDefault(); } else if (e.key === 'Enter') { place(); e.preventDefault(); } else if (e.key === 'r' || e.key === 'R') rotate(); else if (e.key === 'Backspace') { undo(); e.preventDefault(); }
    };
  }
  scene?.syncAll();
  render();
}

function render() {
  if (!$('ub-stage')) return;
  const rep = analyzeUldBuild();
  $('ub-head').innerHTML = headHtml();
  $('ub-hud').innerHTML = hudHtml(rep);
  $('ub-views').innerHTML = viewsHtml();
  $('ub-bar').innerHTML = barHtml();
  $('ub-kpis').innerHTML = kpiHtml(rep);
  $('ub-panel').innerHTML = panelHtml(rep);
  const toast = $('ub-toast'), a = S.alert || (activeTemplateId() && S.step === 'load' && !S.placedItems.length ? (matchMedia('(pointer: fine)').matches
    ? { type: 'info', ja: 'マウスで位置を決め、クリックで置きます。ドラッグで視点が回ります。', vi: 'Rê chuột để chọn vị trí, bấm để đặt. Giữ và kéo để xoay góc nhìn.', en: 'Move the mouse to aim, click to place. Drag to turn the view.' }
    : { type: 'info', ja: '荷物を指で動かし、下のボタンで置きます。', vi: 'Dùng ngón tay kéo kiện hàng, rồi bấm nút bên dưới để đặt.', en: 'Drag the item with your finger, then press the button below.' }) : null);
  toast.className = `ub-toast ${a ? a.type : 'hide'}`;
  toast.textContent = a ? L(a) : '';
  renderCursor();
  bind();
}

function change(fn, { scene3d = true } = {}) { fn(); touchBuild(); S.alert = null; if (scene3d) scene?.syncAll(); render(); }

function bind() {
  const host = $('uld-buildup-host'), on = (id, ev, fn) => { const e = $(id); if (e) e[ev] = fn; }, each = (sel, fn) => host.querySelectorAll(sel).forEach(fn);
  each('[data-ub-m]', b => { b.onclick = () => restart(b.dataset.ubM); });
  each('[data-ub-uld]', b => { b.onclick = () => { S.uldId = b.dataset.ubUld; restart('FREE'); }; });
  each('[data-ub-view]', b => { b.onclick = () => { scene?.setCameraView(b.dataset.ubView); $('ub-views').innerHTML = viewsHtml(); bind(); }; });
  each('[data-ub-step]', b => { b.onclick = () => { S.step = b.dataset.ubStep; render(); }; });
  each('[data-ub-q]', b => { b.onclick = () => { if (selectQueueItem(b.dataset.ubQ)) { S.alert = null; toFreeSpot(); scene?.syncGhost(); render(); } }; });
  each('[data-ub-nudge]', b => { b.onclick = () => nudge(...b.dataset.ubNudge.split(',').map(Number)); });
  each('[data-ub-grade]', b => { b.onclick = grade; });
  each('[data-ub-restart]', b => { b.onclick = () => restart(S.missionId); });
  each('[data-ub-ang]', b => { b.onclick = () => change(() => { S.strapAngleDeg = Number(b.dataset.ubAng); }); });
  each('[data-ub-s]', b => { b.onclick = () => change(() => { const [k, d] = b.dataset.ubS.split(','); S.strapCounts = { ...S.strapCounts, [k]: Math.max(0, Math.min(12, S.strapCounts[k] + Number(d))) }; }); });
  on('ub-demo', 'onclick', demo); on('ub-restart', 'onclick', () => restart(S.missionId)); on('ub-nextm', 'onclick', () => restart(nextMission().id));
  on('ub-undo', 'onclick', undo); on('ub-rot', 'onclick', rotate); on('ub-place', 'onclick', place); on('ub-grade', 'onclick', grade);
  on('ub-next', 'onclick', () => { S.step = S.step === 'secure' ? 'check' : 'secure'; S.alert = null; render(); });
  on('ub-contour', 'onclick', () => { S.showContour = !S.showContour; scene?.syncAll(); $('ub-views').innerHTML = viewsHtml(); bind(); });
  on('ub-free', 'onchange', e => { S.freeTpl = e.target.value; S.baseId = S.spreaderId = 'NONE'; S.laidDown = false; scene?.syncGhost(); render(); });
  on('ub-base', 'onchange', e => { S.baseId = e.target.value; S.alert = null; scene?.syncGhost(); render(); });
  on('ub-spr', 'onchange', e => { S.spreaderId = e.target.value; S.alert = null; scene?.syncGhost(); render(); });
  on('ub-lay', 'onclick', () => { S.laidDown = !S.laidDown; scene?.syncGhost(); render(); });
  on('ub-hint', 'onclick', () => { if (applyHint()) { say('info', '手本と同じ位置と台を選びました。', 'Đã chọn vị trí và đế kê giống bản mẫu.', 'Position and base set as in the model answer.'); scene?.syncGhost(); render(); } });
  on('ub-wp', 'onchange', e => change(() => { S.waterproof = e.target.checked; }));
  on('ub-td', 'onchange', e => change(() => { S.tiedown = e.target.checked; if (S.tiedown && !isPro() && heavyKg()) S.strapCounts = strapCountsFor(heavyKg(), S.strapId, S.strapAngleDeg); }));
  on('ub-net', 'onchange', e => change(() => { S.netOrDoor = e.target.checked; }));
  on('ub-strap', 'onchange', e => change(() => { S.strapId = e.target.value; }));
}
