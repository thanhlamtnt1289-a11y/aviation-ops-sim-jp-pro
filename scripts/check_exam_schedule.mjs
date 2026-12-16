// T19 — Lịch thi và hạn đăng ký ở đầu trang chủ: dữ liệu đủ và đúng thứ tự, trạng thái đúng từng giờ theo giờ Nhật, đủ 3 ngôn ngữ.
import * as D from '../src/data/examSchedule.js';
import { jstMs, roundState, nextRound, firstDay, lastDay } from '../src/core/examCalendar.js';

const errs = [], ok = (c, m) => { if (!c) errs.push(m); };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const real = s => { const d = s.slice(0, 10); return new Date(jstMs(d) + 9 * 3600000).toISOString().slice(0, 10) === d; }; // không có ngày 31/2
const three = (a, at) => ok(Array.isArray(a) && a.length === 3 && a.every(x => typeof x === 'string' && x.trim()), `${at}: thiếu một trong 3 ngôn ngữ`);

// ---------- 1. Dữ liệu ----------
const all = [...D.EXAM_ROUNDS, ...D.EXAM_ABROAD], seen = new Set();
for (const r of all) {
  const at = `?p=${r.p}`;
  ok(Number.isInteger(r.p) && !seen.has(r.p), `${at}: số thông báo trùng hoặc sai`); seen.add(r.p);
  ok(TIME_RE.test(r.open) && TIME_RE.test(r.close) && real(r.open) && real(r.close), `${at}: giờ mở/đóng sai dạng`);
  ok(r.days.length > 0 && r.days.every(d => DAY_RE.test(d[0]) && real(d[0])), `${at}: ngày thi sai dạng`);
  ok(r.days.every((d, i) => !i || d[0] > r.days[i - 1][0]), `${at}: ngày thi phải xếp từ sớm đến muộn`);
  ok(jstMs(r.open) < jstMs(r.close) && jstMs(r.close) < jstMs(firstDay(r)), `${at}: phải là mở đơn < hạn nộp < ngày thi đầu tiên`);
  if (r.result) ok(real(r.result) && r.result > lastDay(r), `${at}: ngày có kết quả phải sau ngày thi cuối`);
  if (r.ticket) ok(r.ticket > r.close.slice(0, 10) && r.ticket < firstDay(r), `${at}: phiếu dự thi phải gửi giữa hạn nộp và ngày thi`);
  if (r.closeAlt) ok(r.closeAlt > r.close.slice(0, 10), `${at}: hai hạn khác nhau thì "close" phải là ngày sớm hơn`);
  ok(firstDay(r) >= `${D.EXAM_YEAR}-04-01` && lastDay(r) <= `${D.EXAM_YEAR + 1}-03-31`, `${at}: không thuộc năm ${D.EXAM_YEAR} (4/${D.EXAM_YEAR} – 3/${D.EXAM_YEAR + 1})`);
}
for (const r of D.EXAM_ROUNDS) {
  ok(r.lv === 1 || r.lv === 2, `?p=${r.p}: cấp phải là 1 hoặc 2`); ok(r.result, `?p=${r.p}: thiếu ngày có kết quả`);
  for (const [d, c, v, seats] of r.days) {
    ok(D.EXAM_CITY[c], `?p=${r.p} ${d}: không có thành phố "${c}"`);
    if (v !== undefined) ok(D.EXAM_VENUE[v] && Number.isInteger(seats) && seats > 0, `?p=${r.p} ${d}: nơi thi hoặc số chỗ sai`);
  }
}
D.EXAM_ABROAD.forEach(r => ok(D.EXAM_COUNTRY[r.c], `?p=${r.p}: không có nước "${r.c}"`));
[['thành phố', D.EXAM_CITY], ['nơi thi', D.EXAM_VENUE], ['nước', D.EXAM_COUNTRY]].forEach(([n, o]) => Object.entries(o).forEach(([k, v]) => three(v, `${n} ${k}`)));
ok(DAY_RE.test(D.EXAM_CHECKED) && real(D.EXAM_CHECKED), 'EXAM_CHECKED sai dạng');

// ---------- 2. Trạng thái theo giờ Nhật, máy đặt múi giờ nào cũng ra như nhau ----------
const R = { open: '2027-01-21T10:00', close: '2027-02-04T12:00', result: '2027-03-15', days: [['2027-02-18'], ['2027-03-05']] };
const L = { open: '2027-04-20T10:00', close: '2027-04-27T12:00', result: '2027-06-01', days: [['2027-05-20']] };
const CASES = [ // [giờ Nhật, trạng thái, số ngày]
  ['2026-12-16T22:00', 'soon', 36], ['2027-01-20T00:00', 'soon', 1], ['2027-01-21T09:59', 'soon', 0], ['2027-01-21T10:00', 'open', 14],
  ['2027-02-04T00:00', 'open', 0], ['2027-02-04T11:59', 'open', 0], ['2027-02-04T12:00', 'closed', 14], ['2027-02-17T23:59', 'closed', 1],
  ['2027-02-18T00:00', 'exam', 0], ['2027-03-05T23:59', 'exam', 0], ['2027-03-06T00:00', 'wait', 9], ['2027-03-14T23:59', 'wait', 1], ['2027-03-15T00:00', 'done', 0]
];
const clock = at => Date.parse(`${at}:00+09:00`); // giờ Nhật, tính độc lập với mã của app
const env = typeof process !== 'undefined' ? process.env : null, tz0 = env && env.TZ;
for (const tz of env ? ['Asia/Tokyo', 'Asia/Ho_Chi_Minh', 'America/Los_Angeles'] : ['']) {
  if (env) env.TZ = tz;
  for (const [at, key, days] of CASES) { const s = roundState(R, clock(at)); ok(s.key === key && s.days === days, `${tz} ${at}: cần ${key}/${days}, ra ${s.key}/${s.days}`); }
  const pick = at => nextRound([L, R], clock(at));
  ok(pick('2026-12-16T22:00') === R, `${tz}: kỳ tới phải là kỳ sớm nhất còn nộp được`);
  ok(pick('2027-02-10T00:00') === L, `${tz}: hết hạn kỳ này thì chỉ sang kỳ sau còn nộp được`);
  ok(nextRound([R], clock('2027-02-10T00:00')) === R && nextRound([R], clock('2027-03-10T00:00')) === R, `${tz}: chưa có kỳ sau thì giữ kỳ đang chờ thi hoặc chờ kết quả`);
  ok(nextRound([R, L], clock('2027-07-01T00:00')) === null, `${tz}: hết kỳ thì không chỉ kỳ nào`);
}
if (env) { if (tz0 === undefined) delete env.TZ; else env.TZ = tz0; }

// ---------- 3. Hiển thị: đủ 3 ngôn ngữ, mọi thời điểm trong năm, không lẫn tiếng Việt ----------
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { appState } = await import('../src/core/state.js'), U = await import('../src/modules/examCalendarUI.js');
const VI = /[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/;
let screens = 0;
U.openExamCalendar();
for (const lang of ['ja', 'vi', 'en']) for (const stage of ['tg1', 'tg2']) for (const at of ['2026-12-16T22:00', '2027-01-15T12:00', '2027-01-20T11:00', '2027-01-21T09:00', '2027-02-08T09:00', '2027-03-03T09:00', '2027-03-12T09:00', '2027-06-01T09:00']) {
  Object.assign(appState, { lang, activeStage: stage, examDate: '2027-03-05' });
  const html = U.examCalendarHtml(79, clock(at)), text = html.replace(/<[^>]+>/g, ' ');
  screens++;
  ok(!/undefined|NaN|null|\[object/.test(html), `${lang} ${stage} ${at}: có chữ hỏng trong giao diện`);
  if (lang !== 'vi') ok(!VI.test(text), `${lang} ${stage} ${at}: lẫn tiếng Việt: ${(text.match(new RegExp(`.{0,20}${VI.source}.{0,20}`)) || [''])[0]}`);
}
const links = [...U.examCalendarHtml(null, clock('2026-12-16T22:00')).matchAll(/href="([^"]+)"([^>]*)/g)];
ok(links.length > 0 && links.every(m => m[1].startsWith(D.EXAM_HOME) && /rel="noopener"/.test(m[2])), 'liên kết phải trỏ về trang JAEA và mở thẻ mới an toàn');

if (errs.length) { console.error('FAIL check_exam_schedule:\n- ' + errs.join('\n- ')); throw new Error('check_exam_schedule FAILED'); }
console.log(`✓ Lịch thi OK — ${D.EXAM_ROUNDS.length} kỳ trong nước, ${D.EXAM_ABROAD.length} kỳ ở nước ngoài, ${CASES.length} mốc giờ, ${screens} màn hình`);

// ---------- 4. Nhắc cập nhật (chỉ báo, không làm hỏng kiểm tra) ----------
const age = Math.floor((Date.now() - jstMs(D.EXAM_CHECKED)) / 86400000);
const none = [1, 2].filter(lv => !D.EXAM_ROUNDS.some(r => r.lv === lv && Date.now() < jstMs(r.close)));
if (age > 30 || none.length) console.log(`  [NHẮC] Đối chiếu lại với ${D.EXAM_HOME}: lần cuối ${D.EXAM_CHECKED} (${age} ngày trước)${none.length ? `, không còn kỳ nào nộp được cho Số ${none.join(', Số ')}` : ''}`);
