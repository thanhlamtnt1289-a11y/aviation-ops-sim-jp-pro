// Đầu trang chủ: hạn đăng ký và ngày thi kỳ tới (Số 1, Số 2); mở ra thì có lịch cả năm, nơi thi và việc cần chuẩn bị
import { appState, saveState, t } from '../core/state.js';
import { EXAM_ROUNDS, EXAM_ABROAD, EXAM_CHECKED, EXAM_YEAR, EXAM_HOME, EXAM_FEE, EXAM_CITY, EXAM_VENUE, EXAM_COUNTRY, examUrl } from '../data/examSchedule.js';
import { roundState, nextRound, inOrder, firstDay, lastDay, jstMs } from '../core/examCalendar.js';

let open = false, pickedLevel = 0; // chỉ nhớ trong lần mở app này, lần sau trang chủ lại gọn
const level = () => pickedLevel || (appState.activeStage === 'tg2' ? 2 : 1);

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEK = [['日', 'CN', 'Sun'], ['月', 'T2', 'Mon'], ['火', 'T3', 'Tue'], ['水', 'T4', 'Wed'], ['木', 'T5', 'Thu'], ['金', 'T6', 'Fri'], ['土', 'T7', 'Sat']];
const ymd = s => s.slice(0, 10).split('-').map(Number);
const tt = a => t(a[0], a[1], a[2]);
const md = s => { const [, m, d] = ymd(s); return t(`${m}/${d}`, `${d}/${m}`, `${d} ${MON[m - 1]}`); };
const fullDate = s => { const [y, m, d] = ymd(s); return t(`${y}/${m}/${d}`, `${d}/${m}/${y}`, `${d} ${MON[m - 1]} ${y}`); };
const joinRange = (a, b) => `<span class="exs-nb">${a}${t('〜', ' –', ' –')}</span>${t('', ' ', ' ')}<span class="exs-nb">${b}</span>`; // chỗ hẹp thì xuống dòng sau dấu nối
const range = (a, b) => (a === b ? md(a) : joinRange(md(a), md(b)));
// Giờ mở và đóng đơn, chỉ ghi năm một lần: JA "2027/1/21 10:00〜2/4 12:00", VI "21/1 10:00 – 4/2/2027 12:00"
const windowText = r => {
  const same = r.open.slice(0, 4) === r.close.slice(0, 4), ja = appState.lang === 'ja';
  return joinRange(`${(ja || !same ? fullDate : md)(r.open)} ${r.open.slice(11)}`, `${(!ja || !same ? fullDate : md)(r.close)} ${r.close.slice(11)}`);
};
const weekday = s => tt(WEEK[new Date(jstMs(s) + 9 * 3600000).getUTCDay()]);
const comma = list => list.join(t('・', ', ', ', '));
const cities = r => comma([...new Set(r.days.map(d => d[1]))].map(c => tt(EXAM_CITY[c])));
const months = r => {
  const m = [...new Set(r.days.map(d => ymd(d[0])[1]))];
  return t(`${m.join('・')}月`, `Tháng ${m.join('–')}`, m.map(x => MON[x - 1]).join('–'));
};
const siteLink = (text, cls = '') => `<a ${cls ? `class="${cls}" ` : ''}href="${EXAM_HOME}" target="_blank" rel="noopener">${text}</a>`;
const lvShort = lv => t(`${lv}号`, `Số ${lv}`, lv === 1 ? 'SSW (i)' : 'SSW (ii)');
const enDays = n => `${n} day${n === 1 ? '' : 's'}`;

// Dòng trạng thái dưới khoảng ngày đăng ký, và dưới khoảng ngày thi (sau khi hết hạn đăng ký)
function applyState(r, now) {
  const { key, days: n } = roundState(r, now), from = r.open.slice(11), to = r.close.slice(11);
  if (key === 'soon') {
    if (n === 0) return ['soon', t(`本日${from}受付開始`, `Mở hôm nay lúc ${from}`, `Opens today at ${from}`)];
    if (n === 1) return ['soon', t(`明日${from}受付開始`, `Mở ngày mai lúc ${from}`, `Opens tomorrow at ${from}`)];
    return ['soon one', t(`あと${n}日で受付開始`, `Mở sau ${n} ngày`, `Opens in ${n} days`)];
  }
  if (key === 'open') {
    if (n === 0) return ['last', t(`本日${to}締切`, `Hết hạn hôm nay lúc ${to}`, `Closes today at ${to}`)];
    return [`${n <= 3 ? 'last' : 'open'} one`, t(`受付中・あと${n}日`, `Còn ${n} ngày để nộp`, `Open, ${enDays(n)} left`)];
  }
  return ['shut', t('受付終了', 'Đã hết hạn', 'Closed')];
}
function examState(r, now) {
  const { key, days: n } = roundState(r, now);
  if (key === 'closed') return t(`試験まで${n}日`, `${n} ngày nữa thi`, `In ${enDays(n)}`);
  if (key === 'exam') return t('試験期間中', 'Đang trong đợt thi', 'Under way');
  if (key === 'wait') return t(`結果発表 ${md(r.result)}`, `Chờ kết quả ${md(r.result)}`, `Results ${md(r.result)}`);
  return '';
}

const rowsOf = lv => inOrder(EXAM_ROUNDS.filter(r => r.lv === lv));
const head = first => `<thead><tr><th scope="col">${first}</th><th scope="col">${t('申込期間', 'Đăng ký', 'Apply')}</th><th scope="col">${t('試験日', 'Ngày thi', 'Exam')}</th></tr></thead>`;

function summaryRow(lv, now) {
  const r = nextRound(rowsOf(lv), now);
  if (!r) return `<tr><th scope="row">${lvShort(lv)}</th><td colspan="2">${siteLink(t('最新の日程はJAEAのサイトで確認 ↗', 'Xem lịch mới trên trang JAEA ↗', 'See JAEA’s site for new dates ↗'))}</td></tr>`;
  const [cls, text] = applyState(r, now), exam = examState(r, now);
  return `<tr><th scope="row">${lvShort(lv)}</th>
    <td><b>${range(r.open, r.close)}</b><small class="no-phrase-wrap exs-${cls.replace(' ', ' exs-')}">${text}</small></td>
    <td><b>${range(firstDay(r), lastDay(r))}</b>${exam ? `<small class="exs-soon">${exam}</small>` : ''}<small class="ja">${cities(r)}</small></td></tr>`;
}

const row = (r, next, now, name, tag, place) => `<tr class="${roundState(r, now).key === 'done' ? 'past' : ''} ${r === next ? 'next' : ''}"><th scope="row">${name}${tag ? `<small>${tag}</small>` : ''}</th>
      <td>${range(r.open, r.close)}</td><td>${range(firstDay(r), lastDay(r))}${place ? `<small class="ja">${place}</small>` : ''}</td></tr>`;
const yearRows = (rounds, next, now) => rounds.map(r => row(r, next, now, months(r),
  roundState(r, now).key === 'done' ? t('終了', 'Đã qua', 'Finished') : r === next ? t('次回', 'Kỳ tới', 'Next') : '', cities(r))).join('');
const abroadRows = now => { const list = inOrder(EXAM_ABROAD), next = nextRound(list, now); return list.map(r => row(r, next, now, tt(EXAM_COUNTRY[r.c]), '')).join(''); };

function venues(r) {
  return `<ul class="exs-venues">${r.days.map(([d, c, v, seats]) => {
    const on = appState.examDate === d;
    return `<li><span><b>${md(d)} (${weekday(d)}) ${tt(EXAM_CITY[c])}</b>${v ? `<small class="ja">${tt(EXAM_VENUE[v])}${seats ? t(`・${seats}名`, `, ${seats}\u00a0chỗ`, `, ${seats}\u00a0seats`) : ''}</small>` : ''}</span>
      <button class="btn btn-sm ${on ? 'on' : ''}" data-exs-date="${d}" aria-pressed="${on}">${on ? t('✓ 設定済み', '✓ Đã chọn', '✓ Selected') : t('選ぶ', 'Chọn', 'Select')}</button></li>`;
  }).join('')}</ul>`;
}

function howTo(r) {
  const yen = EXAM_FEE[r.lv];
  const rows = [
    [t('受付期間', 'Thời gian', 'Window'), `${windowText(r)}${t('（日本時間）。定員に達すると早く締め切られます。', ' (giờ Nhật). Hết chỗ là đóng sớm.', ' (Japan time). Closes early once full.')}`],
    r.closeAlt && [t('注意', 'Lưu ý', 'Note'), t(`JAEAの案内には締切が${md(r.close)}と${md(r.closeAlt)}の2通り書かれています。ここでは早い方を載せています。`,
      `Thông báo của JAEA ghi hai hạn khác nhau: ${md(r.close)} và ${md(r.closeAlt)}. App lấy ngày sớm hơn.`,
      `JAEA’s notice gives two deadlines, ${md(r.close)} and ${md(r.closeAlt)}. This app shows the earlier one.`)],
    [t('受験料', 'Lệ phí', 'Fee'), t(`${yen.toLocaleString('en-US')}円。チケット販売サイトSTORESで支払い、続けて受験登録をします。納付後の変更・キャンセルはできません。`,
      `${yen.toLocaleString('de-DE')} yên. Trả trên STORES (trang bán vé của JAEA), rồi điền thông tin dự thi. Trả rồi thì không đổi hay hủy được.`,
      `${yen.toLocaleString('en-US')} yen. Pay on STORES (JAEA’s ticket shop), then register your details. No changes or cancellations once paid.`)],
    [t('用意するもの', 'Cần có', 'You need'), r.lv === 2
      ? t('技能進度確認票（会社が記入し、すべて「優良」）、3か月以内の顔写真、在留カードの写真', 'Phiếu xác nhận tay nghề 技能進度確認票 (công ty ghi, mọi mục phải “優良”), ảnh chân dung chụp trong 3 tháng, ảnh thẻ cư trú', 'A Skills Progress Record (技能進度確認票) filled in by your company with every item “優良”, a portrait taken within 3 months, a photo of your residence card')
      : t('3か月以内の顔写真、在留カードの写真', 'Ảnh chân dung chụp trong 3 tháng, ảnh thẻ cư trú', 'A portrait taken within 3 months and a photo of your residence card')],
    r.ticket && [t('受験票', 'Phiếu dự thi', 'Voucher'), t(`${md(r.ticket)}からメールで届きます`, `Gửi qua email từ ${md(r.ticket)}`, `By email from ${md(r.ticket)}`)],
    [t('結果', 'Kết quả', 'Results'), t(`${fullDate(r.result)}からメールで届きます`, `Gửi qua email từ ${fullDate(r.result)}`, `By email from ${fullDate(r.result)}`)]
  ].filter(Boolean);
  return `<dl class="exs-how">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd class="ja">${v}</dd></div>`).join('')}</dl>
    <a class="btn btn-primary" href="${examUrl(r.p)}" target="_blank" rel="noopener">${t('JAEAの案内を開く ↗', 'Mở thông báo của JAEA ↗', 'Open JAEA’s notice ↗')}</a>`;
}

// Dưới danh sách nơi thi: đã chọn ngày thì báo còn bao nhiêu ngày
function pickHint(r, left) {
  const d = appState.examDate;
  if (left === null || left < 0 || !r.days.some(x => x[0] === d)) return t('受ける会場を選ぶと、試験日までの残り日数を表示します。', 'Chọn nơi bạn định thi để đếm ngược tới ngày thi.', 'Select where you will sit the exam to start a countdown.');
  return left === 0 ? t('試験日は今日です。', 'Ngày thi của bạn là hôm nay.', 'Your exam is today.')
    : t(`試験日を${fullDate(d)}に設定しました。あと${left}日です。`, `Ngày thi của bạn: ${fullDate(d)}, còn ${left} ngày.`, `Your exam date: ${fullDate(d)}, ${enDays(left)} left.`);
}

function detail(now, left) {
  const lv = level(), rounds = rowsOf(lv), next = nextRound(rounds, now);
  return `<div class="exs-detail" id="exs-detail">
    <div class="seg-tabs" role="group" aria-label="${t('試験の種類', 'Loại thi', 'Exam level')}">${[1, 2].map(n => `<button class="seg-tab ${n === lv ? 'active' : ''}" data-exs-lv="${n}" aria-pressed="${n === lv}">${t(`特定技能${n}号`, `Đặc định số ${n}`, n === 1 ? 'SSW (i)' : 'SSW (ii)')}</button>`).join('')}</div>
    <div class="exs-cols">
      <div><h3 class="ja">${t(`${EXAM_YEAR}年度の全日程`, `Cả năm ${EXAM_YEAR} (4/${EXAM_YEAR} – 3/${EXAM_YEAR + 1})`, `All of FY${EXAM_YEAR} (Apr ${EXAM_YEAR} – Mar ${EXAM_YEAR + 1})`)}</h3>
        <table class="exs-t exs-year">${head(t('時期', 'Kỳ', 'Round'))}<tbody>${yearRows(rounds, next, now)}</tbody></table></div>
      ${next ? `<div><h3 class="ja">${t('会場', 'Nơi thi', 'Venues')}</h3>${venues(next)}<p class="exs-hint ja">${pickHint(next, left)}</p></div>` : ''}
    </div>
    ${next ? `<h3 class="ja">${now < jstMs(next.close) ? t('次回の申込', 'Đăng ký kỳ tới', 'Applying for the next round') : t('今回の案内', 'Thông tin kỳ này', 'About this round')}</h3>${howTo(next)}` : siteLink(t('JAEAのサイトを開く ↗', 'Mở trang JAEA ↗', 'Open JAEA’s site ↗'), 'btn btn-primary exs-site')}
    ${lv === 1 ? `<details class="exs-abroad"><summary class="ja">${t(`海外での試験（1号、${EXAM_ABROAD.length}回）`, `Thi ở nước ngoài (Số 1, ${EXAM_ABROAD.length} đợt)`, `Exams outside Japan, ${EXAM_ABROAD.length} rounds`)}</summary>
      <table class="exs-t exs-year">${head(t('国', 'Nước', 'Country'))}<tbody>${abroadRows(now)}</tbody></table></details>` : ''}
    <p class="exs-src ja">${t(`出典：日本航空技術協会 (JAEA)。${fullDate(EXAM_CHECKED)}に確認。日程は変わることがあるので、申込の前に`, `Nguồn: Hiệp hội Kỹ thuật Hàng không Nhật Bản (JAEA), kiểm tra ngày ${fullDate(EXAM_CHECKED)}. Lịch có thể đổi, trước khi nộp hãy xem lại `, `Source: Japan Aeronautical Engineers’ Association (JAEA), checked ${fullDate(EXAM_CHECKED)}. Dates can change, so before applying check `)}${siteLink(t('公式サイト', 'trang chính thức', 'the official site'))}${t('を見てください。', '.', '.')}</p>
  </div>`;
}

// left: số ngày còn lại tới ngày thi người học đã chọn (null nếu chưa chọn)
export function examCalendarHtml(left, now = Date.now()) {
  return `<section class="card exs" id="exam-cal" aria-labelledby="exs-title">
    <div class="exs-head"><h2 class="ja" id="exs-title">${t('試験日程と申込期限', 'Lịch thi và hạn đăng ký', 'Exam dates and deadlines')}</h2><span>${t(`${md(EXAM_CHECKED)}更新`, `Cập nhật ${md(EXAM_CHECKED)}`, `Updated ${md(EXAM_CHECKED)}`)}</span></div>
    <table class="exs-t exs-next">${head(t('区分', 'Loại', 'Level'))}<tbody>${summaryRow(1, now)}${summaryRow(2, now)}</tbody></table>
    <button class="exs-toggle" aria-expanded="${open}" aria-controls="exs-detail"><span>${open ? t('閉じる', 'Thu gọn', 'Show less') : t(`${EXAM_YEAR}年度の全日程と会場`, `Lịch cả năm ${EXAM_YEAR} và nơi thi`, `Full ${EXAM_YEAR} calendar and venues`)}</span><span aria-hidden="true">${open ? '▴' : '▾'}</span></button>
    ${open ? detail(now, left) : ''}
  </section>`;
}

export function openExamCalendar() { open = true; }

// rerender: vẽ lại trang chủ (đổi ngày thi thì thẻ "hôm nay" cũng đổi theo)
export function bindExamCalendar(root, rerender) {
  const redraw = focusSel => { rerender(); const el = document.querySelector(`#exam-cal ${focusSel}`); if (el) el.focus({ preventScroll: true }); };
  root.querySelector('.exs-toggle').onclick = () => { open = !open; redraw('.exs-toggle'); };
  root.querySelectorAll('[data-exs-lv]').forEach(b => { b.onclick = () => { pickedLevel = Number(b.dataset.exsLv); redraw(`[data-exs-lv="${pickedLevel}"]`); }; });
  root.querySelectorAll('[data-exs-date]').forEach(b => {
    b.onclick = () => { const d = b.dataset.exsDate; appState.examDate = appState.examDate === d ? '' : d; saveState(); redraw(`[data-exs-date="${d}"]`); };
  });
}
