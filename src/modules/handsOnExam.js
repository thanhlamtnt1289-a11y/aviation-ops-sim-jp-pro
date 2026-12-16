// Bài "Thực hành 3D": đón máy bay tại Spot 7. Người học chạm vào vật trên khung 3D hoặc bấm nút trong danh sách.
// Quy tắc: phải chờ phi công tắt đèn chống va chạm, chèn bánh xong mới nối PBB và đưa xe nâng vào.
import { t } from '../core/state.js';

const BEACON_WAIT = 9; // giây: máy bay vừa dừng, động cơ đang tắt dần
export const HANDS_ON_PASS = 80;

export function makeInitialHandsOn() {
  return {
    beaconOn: true, beaconLeft: BEACON_WAIT,
    chocksOn: false, conesOn: false,
    pbbExt: 0, pbbTo: 0, loaderH: 0, loaderTo: 0, uldLoaded: false,
    fods: [
      { id: 'F1', x: -5.5, z: 24.5, ja: '金属ボルト（前輪の前）', vi: 'Bu-lông (trước bánh mũi)', en: 'Metal bolt (ahead of the nose gear)', cleared: false },
      { id: 'F2', x: -13.0, z: 12.0, ja: 'ビニール袋（右エンジンの前）', vi: 'Túi nilon (trước động cơ phải)', en: 'Plastic bag (ahead of the right engine)', cleared: false },
      { id: 'F3', x: 7.5, z: -2.0, ja: '手荷物ベルト（左主翼の近く）', vi: 'Dây đai hành lý (gần cánh trái)', en: 'Baggage strap (near the left wing)', cleared: false }
    ],
    faults: [],       // { ja, vi, en }
    violations: 0,    // giữ tên cũ: ô trạng thái trên khung 3D và bản ghi ca trực đọc số này
    msg: null, result: null
  };
}

// Máy bay vừa vào bến: đèn tắt sau vài giây; ống lồng và sàn xe nâng chạy êm tới vị trí đích. Trả về 'beacon' khi đèn vừa tắt.
export function tickHandsOn(ho, dt) {
  const to = (cur, tgt, rate) => (Math.abs(tgt - cur) <= rate * dt ? tgt : cur + Math.sign(tgt - cur) * rate * dt);
  ho.pbbExt = to(ho.pbbExt, ho.pbbTo, 0.35);
  ho.loaderH = to(ho.loaderH, ho.loaderTo, 0.22);
  if (ho.beaconOn) {
    ho.beaconLeft -= dt;
    if (ho.beaconLeft <= 0) {
      ho.beaconOn = false;
      ho.msg = { ok: true, ja: '衝突防止灯が消えました。輪止めを設置します。', vi: 'Đèn đỏ đã tắt. Đặt chèn bánh trước.', en: 'The red light is off. Place the chocks first.' };
      return 'beacon';
    }
  }
  return null;
}

const DONE = {
  chocks: ['輪止めを設置しました', 'Đã chèn bánh', 'Chocks placed'],
  cones: ['コーンを設置しました', 'Đã đặt cọc tiêu', 'Cones placed'],
  fod: ['FODを回収しました', 'Đã nhặt FOD', 'FOD collected'],
  pbb: ['PBBをL1ドアへ装着中', 'Đang nối ống lồng vào cửa L1', 'Docking the bridge at door L1'],
  loader: ['ハイリフトローダーを上昇中', 'Đang nâng sàn xe High-Loader', 'Raising the high-lift loader'],
  uld: ['AKHを搭載しました', 'Đã đưa thùng AKH vào khoang', 'AKH loaded']
};

// Làm một thao tác. Trả về { ok, ja, vi, en } để hiện thông báo. Thao tác sai quy tắc bị chặn và ghi lỗi.
export function handsOnAct(ho, action, arg = null) {
  const say = (ok, [ja, vi, en]) => (ho.msg = { ok, ja, vi, en });
  if (ho.result) return say(false, ['採点済みです。「やり直す」で再挑戦できます。', 'Bài đã chấm. Bấm "Làm lại" để thử lần nữa.', 'Already graded. Press "Try again".']);
  const fault = (txt) => { ho.faults.push({ ja: txt[0], vi: txt[1], en: txt[2] }); ho.violations = ho.faults.length; return say(false, txt); };
  if (ho.beaconOn) return fault(['赤い衝突防止灯の点灯中に近づいた', 'Vào làm khi đèn đỏ còn nháy', 'Approached while the red light was on']);
  if (['pbb', 'loader', 'uld'].includes(action) && !ho.chocksOn) return fault(['輪止めの前に機材を接近させた', 'Đưa thiết bị vào khi chưa chèn bánh', 'Moved equipment in before the chocks']);
  if (action === 'chocks') { if (ho.chocksOn) return say(true, DONE.chocks); ho.chocksOn = true; }
  else if (action === 'cones') ho.conesOn = true;
  else if (action === 'fod') { const f = ho.fods.find(x => x.id === arg); if (f) f.cleared = true; }
  else if (action === 'pbb') ho.pbbTo = 1;
  else if (action === 'loader') ho.loaderTo = 1;
  else if (action === 'uld') {
    if (ho.loaderH < 0.98) return say(false, ['ローダーが上がりきるまで待ちます。', 'Chờ sàn xe nâng lên hết rồi mới đẩy thùng vào.', 'Wait until the loader is fully raised.']);
    ho.uldLoaded = true;
  }
  return say(true, DONE[action]);
}

export function handsOnScore(ho) {
  const fod = ho.fods.filter(f => f.cleared).length;
  const early = ho.faults.some(f => /灯/.test(f.ja));
  const rows = [
    { pts: early ? 0 : 15, max: 15, ja: '消灯まで待機', vi: 'Chờ đèn đỏ tắt', en: 'Waited for the red light to go off' },
    { pts: ho.chocksOn ? 10 : 0, max: 10, ja: '輪止め', vi: 'Chèn bánh', en: 'Chocks' },
    { pts: ho.conesOn ? 10 : 0, max: 10, ja: 'コーン', vi: 'Cọc tiêu', en: 'Cones' },
    { pts: fod * 10, max: 30, ja: `FOD回収 ${fod}/3`, vi: `Nhặt FOD ${fod}/3`, en: `FOD collected ${fod}/3` },
    { pts: ho.pbbTo === 1 ? 15 : 0, max: 15, ja: 'PBB装着', vi: 'Nối ống lồng PBB', en: 'Bridge docked' },
    { pts: ho.uldLoaded ? 20 : 0, max: 20, ja: 'AKH搭載', vi: 'Đưa thùng AKH vào', en: 'AKH loaded' }
  ];
  const minus = ho.faults.length * 10;
  return { rows, minus, score: Math.max(0, rows.reduce((s, r) => s + r.pts, 0) - minus) };
}
export const handsOnComplete = ho => !ho.beaconOn && ho.chocksOn && ho.conesOn && ho.fods.every(f => f.cleared) && ho.pbbTo === 1 && ho.uldLoaded;

const tr = o => t(o.ja, o.vi, o.en);
export function renderHandsOn(el, ho, on) {
  const r = ho.result;
  const step = (done, label, btns) => `<li class="ho-step ${done ? 'done' : ''}"><span class="ho-tick">${done ? '✓' : ''}</span><span class="ho-lbl">${label}</span>${btns ? `<span class="ho-btns">${btns}</span>` : ''}</li>`;
  const btn = (act, label, dis = false, arg = '') => `<button class="btn btn-sm" data-ho="${act}" data-arg="${arg}" ${dis || r ? 'disabled' : ''}>${label}</button>`;
  el.innerHTML = `
    ${r ? '' : `<p class="dc-note ho-intro">${t('到着機がSpot 7に停止しました。順番に作業してください。3D画面の物を直接タップしてもできます。', 'Máy bay vừa dừng ở Spot 7. Làm lần lượt từng việc. Bạn cũng có thể chạm thẳng vào vật trên khung 3D.', 'An aircraft has just stopped on Spot 7. Do the jobs in order. You can also tap objects in the 3D view.')}</p>`}
    ${ho.msg ? `<div class="alert ${ho.msg.ok ? 'alert-ok' : 'alert-danger'} ho-msg">${tr(ho.msg)}</div>` : ''}
    ${r ? `
      <div class="dcard-res ${r.score >= HANDS_ON_PASS ? 'ok' : 'ng'}"><b>${r.score >= HANDS_ON_PASS ? `✓ ${t('合格', 'Đạt', 'Passed')}` : `✗ ${t('不合格', 'Chưa đạt', 'Not passed')}`}</b><span>${r.score}/100</span></div>
      <ul class="dcard-faults ho-rows">${r.rows.map(x => `<li class="${x.pts === x.max ? '' : 'miss'}"><span>${tr(x)}</span><b>${x.pts}/${x.max}</b></li>`).join('')}
        ${ho.faults.map(f => `<li class="miss"><span>${tr(f)}</span><b>−10</b></li>`).join('')}</ul>` : ''}
    ${r ? '' : `<ol class="ho-list">
      ${step(!ho.beaconOn, ho.beaconOn ? t('赤い衝突防止灯が消えるまで待つ', 'Chờ đèn đỏ chống va chạm tắt', 'Wait for the red anti-collision light to go off') : t('赤い衝突防止灯：消灯', 'Đèn đỏ chống va chạm: đã tắt', 'Red anti-collision light: off'), '')}
      ${step(ho.chocksOn, t('輪止めを設置', 'Chèn bánh', 'Place the chocks'), ho.chocksOn ? '' : btn('chocks', t('設置', 'Chèn', 'Place')))}
      ${step(ho.conesOn, t('コーンを設置', 'Đặt cọc tiêu', 'Place the cones'), ho.conesOn ? '' : btn('cones', t('設置', 'Đặt', 'Place')))}
      ${ho.fods.map(f => step(f.cleared, `FOD ${f.id}: ${tr(f)}`, f.cleared ? '' : btn('fod', t('回収', 'Nhặt', 'Collect'), false, f.id))).join('')}
      ${step(ho.pbbTo === 1, t('PBBをL1ドアへ装着', 'Nối ống lồng vào cửa L1', 'Dock the bridge at door L1'), ho.pbbTo === 1 ? '' : btn('pbb', t('装着', 'Nối', 'Dock')))}
      ${step(ho.uldLoaded, t('ローダーを上げてAKHを搭載', 'Nâng xe High-Loader rồi đưa thùng AKH vào', 'Raise the loader, then load the AKH'), ho.uldLoaded ? '' : (ho.loaderTo === 1 ? btn('uld', t('搭載', 'Đưa vào', 'Load')) : btn('loader', t('上昇', 'Nâng', 'Raise'))))}
    </ol>`}
    <div class="ho-actions">
      ${r ? '' : `<button class="btn btn-primary" data-ho="grade">${t('採点する', 'Chấm điểm', 'Grade')}</button>`}
      <button class="btn ${r ? 'btn-primary' : ''}" data-ho="reset">↺ ${t('やり直す', 'Làm lại', 'Try again')}</button>
    </div>`;
  el.querySelectorAll('[data-ho]').forEach(b => { b.onclick = () => on(b.dataset.ho, b.dataset.arg || null); });
}
