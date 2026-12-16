// T18 — Phần học: ngân hàng câu hỏi, bộ máy thi/ôn ngắt quãng, lịch Turnaround, 14 ca cân bằng tải, tổng tiến độ.
// Chỉ chạy bằng Node (cần dynamic import sau khi giả lập localStorage).
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const R = new URL('../src/', import.meta.url);
const load = p => import(new URL(p, R));
const errs = [], ok = (c, m) => { if (!c) errs.push(m); };
const VI = /[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/;

// ---------- 1. Ngân hàng câu hỏi ----------
const banks = {
  TG1: (await load('data/quizBank.js')).QUIZ_BANK, P1: (await load('data/quizBankPractical.js')).QUIZ_BANK_P1,
  TG2: (await load('data/quizBankTg2.js')).QUIZ_BANK_TG2, S2: (await load('data/quizBankS2Official.js')).QUIZ_BANK_S2, NGO: (await load('data/centrairNgo.js')).NGO_DRIVING_QUIZ
};
const ids = new Set(), V = await load('data/quizVisuals.js');
let total = 0;
for (const [name, bank] of Object.entries(banks)) for (const q of bank) {
  total++;
  const at = `${name} ${q.id}`;
  ok(!ids.has(q.id), `${at}: trùng mã câu`); ids.add(q.id);
  for (const l of ['Ja', 'Vi', 'En']) {
    ok(q['q' + l] && q['exp' + l], `${at}: thiếu câu hỏi hoặc giải thích ${l}`);
    const o = q['opts' + l];
    ok(Array.isArray(o) && o.length >= 3 && o.length === q.optsJa.length, `${at}: số đáp án ${l} lệch`);
    ok(new Set((o || []).map(x => x.trim())).size === (o || []).length, `${at}: đáp án ${l} trùng nhau`);
  }
  ok(Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.optsJa.length, `${at}: đáp án đúng nằm ngoài danh sách`);
  const en = [q.qEn, q.expEn, ...(q.optsEn || [])].join(' ').replace(/[“"'「『(][^”"'」』)]*[”"'」』)]/g, '');
  ok(!VI.test(en), `${at}: tiếng Anh lẫn tiếng Việt`);
  if (q.visual) ok(/<svg/.test((q.visual.startsWith('ngo_') ? V.renderNgoVisualSvg(q.visual, ja => ja) : V.renderQuizVisualSvg(q.visual)) || ''), `${at}: hình "${q.visual}" không vẽ được`);
}

// ---------- 2. Bộ máy thi và ôn ngắt quãng ----------
const S = await load('core/state.js'), E = await load('core/quizEngine.js');
const reset = () => S.resetState();
const pool = [...banks.TG1.filter(q => ['turnaround', 'cargo', 'safety', 'pax'].includes(q.topic))], byId = Object.fromEntries(pool.map(q => [q.id, q]));
for (const id of ['ssw1_w', 'sprint']) {
  reset();
  const p = E.EXAM_PRESETS[id], a = E.startExam(id, pool, 0).ids;
  ok(a.length === p.n && new Set(a).size === p.n, `${id}: đề phải có đúng ${p.n} câu khác nhau`);
  const n = {}; a.forEach(x => { n[byId[x].topic] = (n[byId[x].topic] || 0) + 1; });
  ok(Object.entries(p.mix).every(([tp, k]) => n[tp] === k), `${id}: sai tỉ lệ chủ đề ${JSON.stringify(n)}`);
}
{ // đúng 20/30 thì đỗ, 19/30 thì trượt; dừng giờ và làm tiếp
  for (const right of [20, 19]) {
    reset(); const run = E.startExam('ssw1_w', pool, 0);
    run.ids.forEach((q, i) => { run.ans[q] = i < right ? byId[q].ans : (byId[q].ans + 1) % byId[q].optsJa.length; });
    const r = E.finishExam(byId, 60000); ok(r.ok === (right >= 20) && r.c === right, `thi thử: ${right}/30 phải ${right >= 20 ? 'đỗ' : 'trượt'}`);
  }
  reset(); E.startExam('ssw1_w', pool, 0); E.pauseExam(10 * 60000); ok(E.examLeftMs(undefined, 99 * 60000) === 35 * 60000, 'dừng giờ không giữ đúng thời gian còn lại');
  E.resumeExam(100 * 60000); ok(E.examLeftMs(undefined, 105 * 60000) === 30 * 60000, 'làm tiếp sai thời gian');
}
{ // câu sai: ôn ngay, rồi 1 → 3 → 7 → 14 ngày, đúng đủ thì rời danh sách
  reset(); let day = 100; E.recordAnswer('X', false, day); ok(E.dueIds(day).includes('X'), 'câu sai phải vào danh sách ôn ngay');
  for (const gap of [1, 3, 7, 14]) { const r = E.recordAnswer('X', true, day); ok(r.days === gap, `ôn ngắt quãng: cần chờ ${gap} ngày, đang ${r.days}`); ok(!E.dueIds(day).includes('X'), 'câu vừa đúng không được đến hạn ngay'); day += gap; }
  ok(E.recordAnswer('X', true, day).retired, 'đúng đủ các lần thì phải rời danh sách ôn');
}

// ---------- 3. Turnaround: làm đúng thứ tự thì kịp giờ mục tiêu ----------
const T = await load('core/turnaroundPlan.js'), A = await load('data/airports.js');
{
  const sched = {}; let left = [...A.TA_STEPS];
  while (left.length) {
    const ready = left.filter(s => s.req.every(r => sched[r]));
    ok(ready.length > 0, 'Turnaround: có bước không bao giờ làm được'); if (!ready.length) break;
    const pick = ready.map(s => ({ s, p: T.planStep(s.id, sched) })).sort((a, b) => a.p.s - b.p.s || b.s.duration - a.s.duration)[0];
    sched[pick.s.id] = pick.p; left = left.filter(s => s !== pick.s);
  }
  const span = T.spanOf(sched);
  for (const ap of Object.values(A.JP_AIRPORTS)) ok(T.turnaroundScore(100, span, ap.targetMin) >= 90, `Turnaround ${ap.code}: làm đúng hết (${span} phút) vẫn chỉ ${T.turnaroundScore(100, span, ap.targetMin)} điểm`);
  ok(T.criticalIds(sched).size >= 3, 'Turnaround: không tìm thấy chuỗi việc quyết định thời gian');
}

// ---------- 4. W&B: 14 ca, lời giải mẫu phải đạt, bài gốc thì chưa ----------
const { WB_SCENARIOS, AIRCRAFT_PROFILES } = await load('data/aircraft.js'), W = await load('engines/wbEngine.js'), J = await load('core/wbScenario.js');
for (const sc of WB_SCENARIOS) {
  const p = AIRCRAFT_PROFILES[sc.aircraft], full = i => ({ dow: p.dow, dowArm: p.dowArm, stdPaxWt: 75, ...i });
  const judge = input => J.judgeLoad({ id: sc.id, aircraft: sc.aircraft, input: sc.input, ref: sc.solutionInput || sc.input }, { aircraftId: sc.aircraft, input, dow: p.dow, dowArm: p.dowArm, stdPaxWt: 75, simError: null }, p, W.calculateWeightAndBalance(full(input), p));
  const r = judge(sc.solutionInput || sc.input);
  ok(r.ok, `W&B ${sc.id}: lời giải mẫu không đạt (${r.issues.map(i => i.vi).join('; ')})`);
  if (sc.solutionInput) { const empty = { ...sc.solutionInput, holds: Object.fromEntries(Object.entries(sc.solutionInput.holds || {}).map(([k]) => [k, { bag: 0, cargo: 0 }])) }; ok(!judge(empty).ok, `W&B ${sc.id}: bỏ hết hàng mà vẫn đạt`); }
}

// ---------- 5. Tổng tiến độ ----------
const P = await load('core/progress.js'), U = await load('data/uldBuildData.js'), D = await load('data/ngoDriveScenarios.js');
ok(P.TOTALS.uld === U.ULD_MISSIONS.length && P.TOTALS.drive === D.DRIVE_SCENARIO_IDS.length, 'tổng số bài trên trang chủ lệch với dữ liệu');
reset(); ok(P.computeOverallProgress() === 0, 'máy mới phải bắt đầu ở 0%');

if (errs.length) { console.log(`FAIL (${errs.length}):\n  ` + errs.slice(0, 40).join('\n  ')); process.exit(1); }
console.log(`✓ Learning OK — ${total} câu hỏi, đề thi, ôn ngắt quãng, Turnaround 5 sân bay, ${WB_SCENARIOS.length} ca W&B`);
process.exit(0);
