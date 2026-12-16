// Module F: Ôn thi — luyện theo chủ đề · ôn ngắt quãng · câu đã lưu · thi thử đúng cấu trúc đề 1号/2号
// Phần tính toán (lịch ôn, rút đề, chấm điểm, giờ thi) nằm ở src/core/quizEngine.js; file này chỉ lo giao diện.
import { QUIZ_BANK } from '../data/quizBank.js';
import { renderQuizVisualSvg, renderNgoVisualSvg } from '../data/quizVisuals.js';
import { QUIZ_BANK_P1 } from '../data/quizBankPractical.js';
import { QUIZ_BANK_TG2 } from '../data/quizBankTg2.js';
import { QUIZ_BANK_S2 } from '../data/quizBankS2Official.js';
import { NGO_DRIVING_QUIZ, NGO_EXTRA_DICTIONARY } from '../data/centrairNgo.js';
import { OPS_DICTIONARY } from '../data/dictionary.js';
import { appState, saveState, updateProgressBadges, t } from '../core/state.js';
import {
  EXAM_PRESETS, passMark, startExam, finishExam, dropExam, pauseExam, resumeExam, examLeftMs,
  recordAnswer, dueIds, queueIds, nextDueIn, learnRec, listProgress, firstOpenIndex
} from '../core/quizEngine.js';
import { speakJapaneseTerm } from '../engines/audioEngine.js';

// Đáp án đúng trong dữ liệu gốc phần lớn nằm ở ô A: xáo một lần theo mã câu, nên vị trí trải đều
// và không đổi giữa các lần mở (bài đang làm dở vẫn khớp đáp án đã chọn).
function hashId(id) { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function shuffleOptions(q) {
  if (!Array.isArray(q.optsJa) || q.optsJa.length < 2) return q;
  let seed = hashId(q.id);
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const order = q.optsJa.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const pick = arr => (Array.isArray(arr) ? order.map(i => arr[i]) : arr);
  return { ...q, optsJa: pick(q.optsJa), optsVi: pick(q.optsVi), optsEn: pick(q.optsEn), ans: order.indexOf(q.ans) };
}
const BANK_TG1 = [...QUIZ_BANK, ...QUIZ_BANK_P1].map(shuffleOptions);
const BANK_S2 = QUIZ_BANK_S2.map(shuffleOptions);
const BANK_TG2 = QUIZ_BANK_TG2.map(shuffleOptions);
const BANK_NGO = NGO_DRIVING_QUIZ.map(shuffleOptions);
export const ALL_QUESTIONS = [...BANK_TG1, ...BANK_S2, ...BANK_TG2, ...BANK_NGO];
export const QUESTION_BY_ID = Object.fromEntries(ALL_QUESTIONS.map(q => [q.id, q]));

const STAGE_TOPICS = {
  stage_tg1: ['turnaround', 'pax', 'cargo', 'safety'],
  stage_tg2: ['s2_ramp', 's2_load', 's2_gse', 's2_safety', 's2_quality', 's2_rules', 's2_pax', 's2_fuel', 'tg2_loadcontrol', 'tg2_leadership', 'tg2_safety_sms', 'tg2_irregular', 'tg2_winter_wx', 'tg2_dgr_advanced', 'wb'],
  stage_cargo: ['cargo', 's2_load', 'tg2_dgr_advanced']
};

// Nhóm câu dùng để rút đề. 実技 = câu phải nhìn hình hoặc xử lý tình huống.
const isSituation = q => !!q.visual || String(q.id).startsWith('PR');
export const EXAM_POOLS = {
  ssw1_written: BANK_TG1.filter(q => STAGE_TOPICS.stage_tg1.includes(q.topic) && !isSituation(q)),
  ssw1_practical: BANK_TG1.filter(q => STAGE_TOPICS.stage_tg1.includes(q.topic) && isSituation(q)),
  ssw2_written: BANK_S2,
  ssw2_practical: BANK_TG2,
  ngo: BANK_NGO,
  cargo: ALL_QUESTIONS.filter(q => STAGE_TOPICS.stage_cargo.includes(q.topic))
};

const UNIFIED_TOPICS = {
  all: { ja: '全分野', vi: 'Tất cả', en: 'All topics' },
  stage_tg1: { ja: '① 特定技能1号', vi: '① Kỹ năng đặc định số 1', en: '① SSW (i)' },
  ngo_driving: { ja: '② NGO構内運転', vi: '② Bằng lái sân đỗ NGO', en: '② NGO airside driving' },
  stage_cargo: { ja: '③ 貨物・搭載・危険物', vi: '③ Hàng hóa, xếp dỡ & DGR', en: '③ Cargo, loading & DGR' },
  stage_tg2: { ja: '④ 特定技能2号', vi: '④ Kỹ năng đặc định số 2', en: '④ SSW (ii)' },
  turnaround: { ja: 'ターンアラウンド・GSE', vi: 'Turnaround & GSE', en: 'Turnaround & GSE' },
  pax: { ja: '旅客サービス', vi: 'Dịch vụ hành khách', en: 'Passenger service' },
  cargo: { ja: '貨物・ULD・危険物', vi: 'Hàng hóa, ULD & DGR', en: 'Cargo, ULD & DGR' },
  safety: { ja: '法令・安全', vi: 'Pháp luật & An toàn', en: 'Law & safety' },
  wb: { ja: '重量重心 (W&B)', vi: 'Cân bằng tải (W&B)', en: 'Weight & Balance' },
  s2_ramp: { ja: 'ランプイン・アウト（誘導）', vi: 'Dẫn tàu vào/ra', en: 'Ramp in/out' },
  s2_load: { ja: '搭載・取り降ろし', vi: 'Xếp dỡ & kế hoạch tải', en: 'Loading & load planning' },
  s2_gse: { ja: '客室・GSE器材', vi: 'Khoang khách & GSE', en: 'Cabin work & GSE' },
  s2_safety: { ja: '安全管理', vi: 'Quản lý an toàn', en: 'Safety management' },
  s2_quality: { ja: '品質管理', vi: 'Quản lý chất lượng', en: 'Quality management' },
  s2_rules: { ja: '制限区域安全管理規程', vi: 'Quy định khu hạn chế', en: 'Restricted area rules' },
  s2_pax: { ja: '旅客サービス（vol.2）', vi: 'Phục vụ hành khách (vol.2)', en: 'Passenger service (vol.2)' },
  s2_fuel: { ja: '燃料搭載（vol.2）', vi: 'Tra nạp nhiên liệu (vol.2)', en: 'Fueling (vol.2)' },
  tg2_loadcontrol: { ja: 'ロードコントロール・LIR', vi: 'Load Control & LIR', en: 'Load control & LIR' },
  tg2_leadership: { ja: '作業責任者・現場統括', vi: 'Trưởng nhóm (作業責任者)', en: 'Ramp supervision' },
  tg2_safety_sms: { ja: 'SMS・ヒヤリハット', vi: 'SMS & suýt xảy ra sự cố', en: 'SMS & near-miss' },
  tg2_irregular: { ja: 'イレギュラー・緊急対応', vi: 'Bất thường & khẩn cấp', en: 'Irregular ops & emergency' },
  tg2_winter_wx: { ja: '防除雪氷・悪天候', vi: 'Băng tuyết & thời tiết xấu', en: 'De-icing & weather' },
  tg2_dgr_advanced: { ja: '危険物 (DGR) 実務', vi: 'DGR nâng cao & NOTOC', en: 'Advanced DGR & NOTOC' }
};

const TOPIC_GROUPS = [
  { ja: '試験別', vi: 'Theo kỳ thi', en: 'By exam', ids: ['all', 'stage_tg1', 'ngo_driving', 'stage_cargo', 'stage_tg2'] },
  { ja: '1号 分野別', vi: 'Số 1 theo chủ đề', en: 'SSW (i) topics', ids: ['turnaround', 'pax', 'cargo', 'safety'] },
  { ja: '2号 公式テキスト', vi: 'Số 2 · giáo trình', en: 'SSW (ii) · textbook', ids: ['s2_ramp', 's2_load', 's2_gse', 's2_safety', 's2_quality', 's2_rules', 's2_pax', 's2_fuel'] },
  { ja: '2号 応用・事例', vi: 'Số 2 · tình huống', en: 'SSW (ii) · applied', ids: ['tg2_loadcontrol', 'tg2_leadership', 'tg2_safety_sms', 'tg2_irregular', 'tg2_winter_wx', 'tg2_dgr_advanced', 'wb'] }
];
const topicName = id => { const tp = UNIFIED_TOPICS[id]; return tp ? t(tp.ja, tp.vi, tp.en) : id; };

const EXAM_NAMES = {
  ssw1_w: { ja: '1号 学科試験', vi: 'Số 1 · Lý thuyết (学科)', en: 'SSW (i) · Written' },
  ssw1_p: { ja: '1号 実技試験', vi: 'Số 1 · Thực hành (実技)', en: 'SSW (i) · Practical' },
  ssw2_w: { ja: '2号 学科試験', vi: 'Số 2 · Lý thuyết (学科)', en: 'SSW (ii) · Written' },
  ssw2_p: { ja: '2号 実技試験', vi: 'Số 2 · Thực hành (実技)', en: 'SSW (ii) · Practical' },
  ngo: { ja: 'NGO構内運転 模擬試験', vi: 'Bằng lái sân đỗ NGO', en: 'NGO airside driving' },
  ngo_all: { ja: 'NGO構内運転 全問', vi: 'Bằng lái NGO · toàn bộ câu', en: 'NGO driving · full set' },
  cargo: { ja: '貨物・搭載 模擬試験', vi: 'Hàng hóa & xếp dỡ', en: 'Cargo & loading' },
  sprint: { ja: '15分ミニテスト', vi: 'Đề nhanh 15 phút', en: '15-minute mini test' }
};
const examName = id => t(EXAM_NAMES[id].ja, EXAM_NAMES[id].vi, EXAM_NAMES[id].en);

export const quizState = {
  mode: 'practice', // 'practice' | 'review' | 'bookmarks' | 'exam'
  topic: 'all',
  idx: 0,
  bmIdx: 0,
  picks: {}, // câu đã trả lời trong lượt luyện này (khoá lại, không chấm hai lần)
  after: {}, // lịch ôn mới của câu vừa trả lời
  review: null, // { ids, i, picks, after }
  examFocus: null, // 'tg1' | 'gse' | 'cargo' | 'tg2'
  examConfirm: false,
  examShowAll: false,
  examView: 'menu' // 'menu' | 'result'
};

// ---------- Điều hướng từ ngoài ----------
let ticker = null;
export function stopQuizTimer() {
  // Chỉ dừng việc vẽ đồng hồ. Giờ thi tính theo mốc kết thúc đã lưu nên vẫn chạy đúng khi quay lại.
  if (ticker) { clearInterval(ticker); ticker = null; }
}
const toTop = () => { if (typeof window !== 'undefined') window.scrollTo(0, 0); };

export function questionsForTopic(tp) {
  if (tp === 'all') return ALL_QUESTIONS;
  if (STAGE_TOPICS[tp]) return ALL_QUESTIONS.filter(q => STAGE_TOPICS[tp].includes(q.topic));
  return ALL_QUESTIONS.filter(q => q.topic === tp);
}
function setTopic(topic) {
  quizState.topic = UNIFIED_TOPICS[topic] ? topic : 'all';
  quizState.idx = firstOpenIndex(questionsForTopic(quizState.topic));
}
export function openQuizTopic(topic = 'all') {
  quizState.mode = 'practice';
  setTopic(topic);
  renderQuizModule();
  toTop();
}
export function openQuizExam(stage = null) {
  quizState.mode = 'exam';
  quizState.examView = 'menu';
  quizState.examFocus = stage;
  renderQuizModule();
  toTop();
}
export function openNgoExamMode() { openQuizExam('gse'); }
export function openQuizReview() {
  quizState.mode = 'review';
  const due = dueIds().filter(id => QUESTION_BY_ID[id]);
  quizState.review = due.length ? { ids: due, i: 0, picks: {}, after: {} } : null;
  renderQuizModule();
  toTop();
}

// ---------- Nội dung câu hỏi ----------
function renderVisual(key) {
  if (!key) return '';
  return key.startsWith('ngo_') ? renderNgoVisualSvg(key) : renderQuizVisualSvg(key);
}
const qText = (q, lang = appState.lang) => (lang === 'ja' ? q.qJa : lang === 'en' ? (q.qEn || q.qVi) : q.qVi);
const qOpts = (q, lang = appState.lang) => (lang === 'ja' ? q.optsJa : lang === 'en' ? (q.optsEn || q.optsVi) : q.optsVi);
function qExp(q) {
  const exp = t(q.expJa, q.expVi, q.expEn || q.expVi);
  return q.src ? `${exp}<span class="q-src">📖 ${t('出典', 'Nguồn', 'Source')}: ${q.src}</span>` : exp;
}
const isForeign = () => appState.lang !== 'ja';

// Từ vựng trong câu: so khớp từ điển 3 ngôn ngữ của app với câu tiếng Nhật
const GLOSS = [...OPS_DICTIONARY, ...NGO_EXTRA_DICTIONARY].flatMap(d => {
  const base = d.ja.replace(/[（(].*?[）)]/g, '').trim();
  const inner = [...d.ja.matchAll(/[（(](.*?)[）)]/g)].map(m => m[1].trim());
  return [base, ...inner]
    .filter(w => /[一-龠々]/.test(w) ? w.length >= 2 : (/^[ァ-ヶー・]{4,}$/.test(w) || /^[A-Z]{3,}$/.test(w)))
    .map(w => ({ w, d }));
}).sort((a, b) => b.w.length - a.w.length);
function glossFor(q) {
  const text = [q.qJa, ...q.optsJa, q.expJa].join(' ');
  const out = [];
  for (const g of GLOSS) {
    if (out.length >= 8) break;
    if (text.includes(g.w) && !out.some(o => o.d === g.d || o.w.includes(g.w))) out.push(g);
  }
  return out;
}
function glossHtml(q) {
  const list = glossFor(q);
  if (!list.length) return '';
  return `<details class="qz-gloss"><summary>📖 ${t(`用語（${list.length}）`, `Từ vựng trong câu (${list.length})`, `Vocabulary (${list.length})`)}</summary>
    <dl>${list.map(({ w, d }) => `<div><dt class="ja" lang="ja">${w}<small>${d.kana}</small></dt><dd>${appState.lang === 'en' ? d.en : appState.lang === 'ja' ? d.en : d.vi}</dd></div>`).join('')}</dl>
  </details>`;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
// Thẻ câu hỏi dùng chung cho luyện tập, ôn lại, câu đã lưu và đề thi.
//   picked = lựa chọn đã bấm (undefined nếu chưa) · graded = hiện đúng/sai
function questionBody(q, { picked, graded, attr, lang = appState.lang }) {
  const withJa = isForeign() && lang !== 'ja' && appState.quizShowJa;
  const opts = qOpts(q, lang);
  return `
    ${q.visual ? `<div class="quiz-visual-box">${renderVisual(q.visual)}</div>` : ''}
    <div class="ja qz-question-text" ${lang === 'ja' ? 'lang="ja"' : ''}>${qText(q, lang)}</div>
    ${withJa ? `<div class="ja qz-ja-line" lang="ja">${q.qJa}</div>` : ''}
    <div class="qz-opts-col">
      ${opts.map((txt, oi) => {
        const cls = graded ? (oi === q.ans ? 'correct' : (oi === picked ? 'wrong' : 'dimmed')) : (oi === picked ? 'selected' : '');
        return `<button class="quiz-opt ${cls}" ${attr}="${oi}" ${graded ? 'disabled' : ''} aria-pressed="${oi === picked}">
          <span class="qz-letter">${graded && oi === q.ans ? '✓' : graded && oi === picked ? '✗' : LETTERS[oi]}</span>
          <span class="ja qz-opt-txt" ${lang === 'ja' ? 'lang="ja"' : ''}>${txt}${withJa ? `<small class="qz-ja-line" lang="ja">${q.optsJa[oi]}</small>` : ''}</span>
        </button>`;
      }).join('')}
    </div>`;
}

function nextSeenText(after) {
  if (!after) return '';
  if (after.retired) return t('この問題は卒業です。復習リストから外れました。', 'Đã nhớ chắc câu này, bỏ khỏi danh sách ôn.', 'Mastered. Removed from your review list.');
  if (!after.inQueue) return '';
  if (after.days <= 0) return t('今日の復習にもう一度出ます。', 'Câu này sẽ quay lại trong phần ôn hôm nay.', 'This one returns in today\'s review.');
  return t(`次は${after.days}日後に出ます。`, `Gặp lại câu này sau ${after.days} ngày.`, `You will see it again in ${after.days} day(s).`);
}
function feedbackHtml(q, picked, after) {
  const ok = picked === q.ans;
  const next = nextSeenText(after);
  return `<div class="alert ${ok ? 'alert-ok' : 'alert-danger'} qz-feedback">
    <strong>${ok ? t('✓ 正解', '✓ Đúng', '✓ Correct') : t(`✗ 不正解。正解は ${LETTERS[q.ans]}`, `✗ Sai. Đáp án đúng là ${LETTERS[q.ans]}`, `✗ Incorrect. The answer is ${LETTERS[q.ans]}`)}</strong>
    <div class="ja">${qExp(q)}</div>
    ${next ? `<div class="qz-next-seen">${next}</div>` : ''}
  </div>`;
}

function cardTools(q) {
  const bm = !!(appState.quizBookmarks && appState.quizBookmarks[q.id]);
  return `<div class="qz-tools">
    ${isForeign() ? `<button class="btn btn-sm qz-tool ${appState.quizShowJa ? 'on' : ''}" id="qz-ja-toggle" aria-pressed="${!!appState.quizShowJa}" title="${t('日本語', 'Kèm tiếng Nhật', 'Show Japanese')}">日本語</button>` : ''}
    <button class="btn btn-sm qz-tool" id="qz-speak" title="${t('読み上げ', 'Nghe câu hỏi tiếng Nhật', 'Listen in Japanese')}" aria-label="${t('読み上げ', 'Nghe câu hỏi tiếng Nhật', 'Listen in Japanese')}">🔊</button>
    <button class="btn btn-sm qz-tool ${bm ? 'on' : ''}" id="qz-bm-btn" aria-pressed="${bm}" title="${t('保存', 'Lưu câu này', 'Save question')}" aria-label="${t('保存', 'Lưu câu này', 'Save question')}">${bm ? '★' : '☆'}</button>
  </div>`;
}

// ---------- Luyện tập · Câu đã lưu ----------
function listView(list, idxKey, emptyHtml) {
  if (!list.length) return emptyHtml;
  if (quizState[idxKey] >= list.length) quizState[idxKey] = 0;
  const i = quizState[idxKey];
  const q = list[i];
  const picked = quizState.picks[q.id];
  const graded = picked !== undefined;
  const rec = learnRec(q.id);
  return `
    <div class="card qz-card">
      <div class="qz-card-head">
        <span class="qz-count">${t(`${i + 1} / ${list.length}問`, `Câu ${i + 1} / ${list.length}`, `Question ${i + 1} / ${list.length}`)}</span>
        <span class="qz-hist">${!graded && rec && rec.n ? (rec.l ? t('前回 正解', 'lần trước đúng', 'last time: correct') : t('前回 不正解', 'lần trước sai', 'last time: wrong')) : ''}</span>
        ${cardTools(q)}
      </div>
      ${questionBody(q, { picked, graded, attr: 'data-popt' })}
      ${graded ? feedbackHtml(q, picked, quizState.after[q.id]) : ''}
      ${glossHtml(q)}
    </div>
    <div class="qz-nav">
      <button class="btn" id="qz-prev" ${i === 0 ? 'disabled' : ''}>◀ ${t('前へ', 'Trước', 'Prev')}</button>
      <button class="btn qz-nav-mid" id="qz-rand" title="${t('ランダム', 'Câu ngẫu nhiên', 'Random question')}" aria-label="${t('ランダム', 'Câu ngẫu nhiên', 'Random question')}">🎲</button>
      <button class="btn ${graded ? 'btn-primary' : ''}" id="qz-next" ${i >= list.length - 1 ? 'disabled' : ''}>${t('次へ', 'Tiếp', 'Next')} ▶</button>
    </div>`;
}

function practiceHtml() {
  const list = questionsForTopic(quizState.topic);
  const pr = listProgress(list);
  const chips = (cls) => g => g.ids.map(id => {
    const n = questionsForTopic(id).length;
    const p = listProgress(questionsForTopic(id));
    return `<button class="btn ${cls} ${quizState.topic === id ? 'btn-primary' : ''}" data-qtop="${id}"><span>${topicName(id)}</span><span class="qz-chip-n">${p.done}/${n}</span></button>`;
  }).join('');
  return `
    <div class="qz-mobile-topic-bar">
      <button class="btn qz-mobile-topic-btn" id="qz-mobile-topic-btn"><span class="qz-mobile-topic-name">${topicName(quizState.topic)}</span><span>▾</span></button>
    </div>
    <div class="qz-topic-groups">
      ${TOPIC_GROUPS.map(g => `<div class="qz-topic-row"><span class="qz-topic-label">${t(g.ja, g.vi, g.en)}</span><div class="qz-topic-chips">${chips('btn-sm qz-topic-chip')(g)}</div></div>`).join('')}
    </div>
    <div class="sheet-backdrop" id="qz-topic-sheet-backdrop" role="dialog" aria-modal="true" aria-hidden="true">
      <div class="bottom-sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-head"><strong>${t('分野を選ぶ', 'Chọn chủ đề', 'Choose a topic')}</strong><button class="sheet-close-btn" id="qz-topic-sheet-close" aria-label="Close">✕</button></div>
        <div class="sheet-body">
          ${TOPIC_GROUPS.map(g => `<div class="qz-sheet-group"><div class="qz-sheet-group-lbl">${t(g.ja, g.vi, g.en)}</div><div class="qz-sheet-chips">${chips('qz-sheet-chip')(g)}</div></div>`).join('')}
        </div>
      </div>
    </div>
    <div class="qz-progress" aria-label="${t('進み具合', 'Tiến độ', 'Progress')}">
      <div class="qz-progress-bar"><i class="ok" style="width:${(pr.ok / pr.total) * 100}%"></i><i class="ng" style="width:${((pr.done - pr.ok) / pr.total) * 100}%"></i></div>
      <span>${t(`学習済み ${pr.done}/${pr.total}問${pr.done ? `・正解 ${Math.round((pr.ok / pr.done) * 100)}%` : ''}`,
        `Đã làm ${pr.done}/${pr.total} câu${pr.done ? ` · đúng ${Math.round((pr.ok / pr.done) * 100)}%` : ''}`,
        `${pr.done}/${pr.total} done${pr.done ? ` · ${Math.round((pr.ok / pr.done) * 100)}% correct` : ''}`)}</span>
    </div>
    ${listView(list, 'idx', '')}`;
}

function bookmarkList() { const bm = appState.quizBookmarks || {}; return ALL_QUESTIONS.filter(q => bm[q.id]); }
function bookmarksHtml() {
  return listView(bookmarkList(), 'bmIdx', `<div class="card qz-empty"><strong>${t('保存した問題はまだありません', 'Chưa có câu nào được lưu', 'No saved questions yet')}</strong>
    <p>${t('問題カードの ☆ を押すと、ここに集まります。', 'Bấm ☆ trên thẻ câu hỏi để gom câu khó vào đây.', 'Tap ☆ on a question card to collect it here.')}</p></div>`);
}

// ---------- Ôn lại (ngắt quãng) ----------
function reviewHtml() {
  const r = quizState.review;
  const due = dueIds().filter(id => QUESTION_BY_ID[id]);
  const queue = queueIds().filter(id => QUESTION_BY_ID[id]);
  const how = t('間違えた問題はその日のうちに、その後は 1・3・7・14日後に出ます。すべて正解すると卒業です。',
    'Câu sai quay lại ngay trong ngày, rồi sau 1, 3, 7 và 14 ngày. Đúng đủ các lần thì coi như đã nhớ chắc.',
    'Missed questions return the same day, then after 1, 3, 7 and 14 days. Answer them all correctly and they are mastered.');
  if (r && r.i < r.ids.length) {
    const q = QUESTION_BY_ID[r.ids[r.i]];
    const picked = r.picks[q.id];
    const graded = picked !== undefined;
    return `
      <div class="card qz-card">
        <div class="qz-card-head">
          <span class="qz-count">${t(`復習 ${r.i + 1} / ${r.ids.length}`, `Ôn lại ${r.i + 1} / ${r.ids.length}`, `Review ${r.i + 1} / ${r.ids.length}`)}</span>
          <span class="qz-hist">${topicName(q.topic)}</span>
          ${cardTools(q)}
        </div>
        <div class="qz-progress-bar thin"><i class="ok" style="width:${((r.i + (graded ? 1 : 0)) / r.ids.length) * 100}%"></i></div>
        ${questionBody(q, { picked, graded, attr: 'data-ropt' })}
        ${graded ? feedbackHtml(q, picked, r.after[q.id]) : ''}
        ${glossHtml(q)}
      </div>
      <div class="qz-nav">
        <button class="btn" id="qz-review-stop">${t('ここまで', 'Dừng ôn', 'Stop here')}</button>
        <button class="btn btn-primary" id="qz-review-next" ${graded ? '' : 'disabled'}>${r.i >= r.ids.length - 1 ? t('結果を見る', 'Xem kết quả', 'See result') : t('次へ', 'Tiếp', 'Next')} ▶</button>
      </div>`;
  }
  if (r) {
    const done = Object.keys(r.picks).length;
    const ok = r.ids.filter(id => r.picks[id] === QUESTION_BY_ID[id].ans).length;
    return `<div class="card qz-empty">
      <div class="qz-big">${ok} / ${done}</div>
      <strong>${t('今回の復習が終わりました', 'Xong lượt ôn này', 'Review finished')}</strong>
      <p>${due.length ? t(`まだ ${due.length}問 残っています。`, `Còn ${due.length} câu cần ôn trong hôm nay.`, `${due.length} question(s) still due today.`) : t('今日の分はすべて終わりました。', 'Đã hết câu cần ôn hôm nay.', 'Nothing more is due today.')}</p>
      <div class="qz-actions">
        ${due.length ? `<button class="btn btn-primary" id="qz-review-start">${t(`残り ${due.length}問 を復習`, `Ôn tiếp ${due.length} câu`, `Review ${due.length} more`)}</button>` : ''}
        <button class="btn ${due.length ? '' : 'btn-primary'}" data-qmode="practice">${t('新しい問題を解く', 'Luyện câu mới', 'Practise new questions')}</button>
      </div></div>`;
  }
  const nd = nextDueIn();
  return `<div class="card qz-empty">
    <div class="qz-big">${due.length}</div>
    <strong>${due.length ? t('今日復習する問題', 'câu cần ôn hôm nay', 'questions due today') : t('今日の復習はありません', 'Hôm nay không có câu nào cần ôn', 'Nothing due today')}</strong>
    <p>${how}</p>
    <div class="qz-actions">
      ${due.length ? `<button class="btn btn-primary" id="qz-review-start">${t('復習を始める', 'Bắt đầu ôn', 'Start review')}</button>` : `<button class="btn btn-primary" data-qmode="practice">${t('新しい問題を解く', 'Luyện câu mới', 'Practise new questions')}</button>`}
      ${!due.length && queue.length ? `<button class="btn" id="qz-review-ahead">${t(`先に復習する（${queue.length}問）`, `Ôn trước hạn (${queue.length} câu)`, `Review ahead (${queue.length})`)}</button>` : ''}
    </div>
    ${queue.length ? `<p class="qz-note">${t(`リスト全体 ${queue.length}問${nd ? `・次の復習は ${nd}日後` : ''}`, `Trong danh sách: ${queue.length} câu${nd ? ` · đợt kế tiếp sau ${nd} ngày` : ''}`, `${queue.length} in your list${nd ? ` · next batch in ${nd} day(s)` : ''}`)}</p>` : ''}
  </div>`;
}

// ---------- Thi thử ----------
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const examLang = () => (isForeign() && appState.examInJa ? 'ja' : appState.lang);

function examRow(id) {
  const p = EXAM_PRESETS[id], pool = EXAM_POOLS[p.pool], n = Math.min(p.n, pool.length), best = (appState.examBest || {})[id];
  return `<div class="qz-exam-row">
    <div class="qz-exam-info">
      <strong>${examName(id)}</strong>
      <span>${t(`${n}問・${p.min}分・合格 ${passMark(id, n)}問`, `${n} câu · ${p.min} phút · đỗ từ ${passMark(id, n)} câu`, `${n} Q · ${p.min} min · pass ${passMark(id, n)}`)}</span>
      ${best ? `<span class="qz-exam-best ${best.ok ? 'ok' : 'ng'}">${best.ok ? '✓ ' : ''}${t(`最高 ${best.c}/${best.n}`, `Cao nhất ${best.c}/${best.n}`, `Best ${best.c}/${best.n}`)}</span>` : ''}
    </div>
    <button class="btn btn-primary" data-exam-start="${id}">${t('始める', 'Làm bài', 'Start')}</button>
  </div>`;
}

function examMenuHtml() {
  const groups = [
    { id: 'tg1', title: t('① 特定技能1号', '① Kỹ năng đặc định số 1', '① SSW (i)'), rows: ['ssw1_w', 'ssw1_p'], topic: 'stage_tg1', official: true },
    { id: 'gse', title: t('② NGO構内運転', '② Bằng lái sân đỗ NGO', '② NGO airside driving'), rows: ['ngo', 'ngo_all'], topic: 'ngo_driving',
      note: t('合格ラインは本アプリの目標値（80%）です。', 'Mốc đỗ 80% là mục tiêu do app đặt ra.', 'The 80% pass line is this app\'s own target.') },
    { id: 'cargo', title: t('③ 搭載・ULD・危険物', '③ Xếp hàng, ULD & DGR', '③ Loading, ULD & DGR'), rows: ['cargo'], topic: 'stage_cargo',
      note: t('合格ラインは本アプリの目標値（70%）です。', 'Mốc đỗ 70% là mục tiêu do app đặt ra.', 'The 70% pass line is this app\'s own target.') },
    { id: 'tg2', title: t('④ 特定技能2号', '④ Kỹ năng đặc định số 2', '④ SSW (ii)'), rows: ['ssw2_w', 'ssw2_p'], topic: 'stage_tg2', official: true }
  ];
  if (quizState.examFocus) groups.sort((a, b) => (b.id === quizState.examFocus) - (a.id === quizState.examFocus));
  const officialNote = t('問題数・時間・合格点は国土交通省の試験実施要領（2026年8月1日適用）と同じです。学科と実技の両方に合格が必要です。',
    'Số câu, thời gian và mốc đỗ theo quy định thi của Bộ MLIT áp dụng từ 1/8/2026. Phải đỗ cả lý thuyết lẫn thực hành.',
    'Question count, time and pass mark follow the MLIT exam guidelines in force since 1 Aug 2026. Both parts must be passed.');
  const hist = (appState.examHistory || []).slice(0, 5);
  return `
    ${isForeign() ? `<label class="qz-switch card"><input type="checkbox" id="qz-exam-ja" ${appState.examInJa ? 'checked' : ''}/><span><strong>${t('日本語で受ける', 'Làm đề bằng tiếng Nhật', 'Take the exam in Japanese')}</strong><small>${t('本番は日本語のみです。', 'Đề thật chỉ có tiếng Nhật. Lời giải sau khi nộp vẫn có tiếng Việt.', 'The real exam is in Japanese only. Explanations after submitting stay in English.')}</small></span></label>` : ''}
    <div class="qz-exam-grid">
      ${groups.map(g => `<section class="card qz-exam-card ${quizState.examFocus === g.id ? 'focus' : ''}">
        <h3 class="ja">${g.title}</h3>
        ${g.rows.map(examRow).join('')}
        <p class="qz-note">${g.official ? officialNote : g.note}</p>
        <button class="btn btn-sm qz-link" data-qtop-open="${g.topic}">${t(`分野の問題を練習（${questionsForTopic(g.topic).length}問）`, `Luyện câu hỏi phần này (${questionsForTopic(g.topic).length} câu)`, `Practise these questions (${questionsForTopic(g.topic).length})`)}</button>
      </section>`).join('')}
    </div>
    <section class="card qz-exam-card">
      ${examRow('sprint')}
      ${hist.length ? `<h3 class="ja">${t('最近の結果', 'Kết quả gần đây', 'Recent results')}</h3>
        <ul class="qz-hist-list">${hist.map(h => `<li><span>${new Date(h.t).toLocaleDateString(appState.lang === 'ja' ? 'ja-JP' : appState.lang === 'vi' ? 'vi-VN' : 'en-GB', { day: '2-digit', month: '2-digit' })}</span><span>${EXAM_NAMES[h.p] ? examName(h.p) : h.p}</span><strong class="${h.ok ? 'ok' : 'ng'}">${h.c}/${h.n}</strong></li>`).join('')}</ul>
        ${appState.examLast ? `<button class="btn btn-sm qz-link" id="qz-last-result">${t('前回の答案を見直す', 'Xem lại bài thi gần nhất', 'Review the last exam')}</button>` : ''}` : ''}
    </section>`;
}

function navigatorHtml(run) {
  return `<div class="qz-navigator" role="group" aria-label="${t('問題一覧', 'Danh sách câu', 'Question list')}">
    ${run.ids.map((id, i) => `<button class="${i === run.i ? 'cur' : ''} ${run.ans[id] !== undefined ? 'done' : ''} ${run.flag[id] ? 'flag' : ''}" data-goto="${i}" aria-label="${i + 1}">${i + 1}</button>`).join('')}
  </div>`;
}

function examRunHtml(run) {
  const total = run.ids.length, answered = run.ids.filter(id => run.ans[id] !== undefined).length;
  const head = `<div class="qz-exam-head">
      <span class="qz-exam-name">${examName(run.p)}</span>
      <span class="qz-clock ${examLeftMs(run) < 300000 ? 'low' : ''}">⏱ <span id="quiz-exam-clock">${mmss(examLeftMs(run))}</span></span>
      ${run.left != null ? '' : `<button class="btn btn-sm" id="qz-pause" aria-label="${t('一時停止', 'Tạm dừng', 'Pause')}" title="${t('一時停止', 'Tạm dừng', 'Pause')}">⏸</button>
      <button class="btn btn-sm btn-primary" id="qz-finish-exam">${t('提出', 'Nộp bài', 'Submit')}</button>`}
    </div>`;
  if (run.left != null) {
    return `<div class="card qz-card">${head}<div class="qz-empty">
      <strong>${t('一時停止中', 'Đang tạm dừng', 'Paused')}</strong>
      <p>${t(`残り ${mmss(run.left)}・${answered}/${total}問 回答済み。本番の試験は一時停止できません。`, `Còn ${mmss(run.left)} · đã làm ${answered}/${total} câu. Thi thật thì không được dừng.`, `${mmss(run.left)} left · ${answered}/${total} answered. The real exam cannot be paused.`)}</p>
      <div class="qz-actions"><button class="btn btn-primary" id="qz-resume">${t('続ける', 'Làm tiếp', 'Continue')}</button><button class="btn" id="qz-drop">${t('この試験をやめる', 'Bỏ bài này', 'Abandon exam')}</button></div>
    </div></div>`;
  }
  if (quizState.examConfirm) {
    const blank = run.ids.map((id, i) => (run.ans[id] === undefined ? i : -1)).filter(i => i >= 0);
    const flagged = run.ids.map((id, i) => (run.flag[id] ? i : -1)).filter(i => i >= 0);
    const jump = list => list.map(i => `<button class="btn btn-sm" data-goto="${i}">${i + 1}</button>`).join('');
    return `<div class="card qz-card">${head}<div class="qz-empty">
      <strong>${blank.length ? t(`未回答が ${blank.length}問 あります`, `Còn ${blank.length} câu chưa trả lời`, `${blank.length} unanswered`) : t('すべて回答済みです', 'Đã trả lời hết các câu', 'All questions answered')}</strong>
      ${blank.length ? `<div class="qz-jump">${jump(blank)}</div>` : ''}
      ${flagged.length ? `<p>${t('見直しマーク', 'Câu đã đánh dấu xem lại', 'Flagged for review')}</p><div class="qz-jump">${jump(flagged)}</div>` : ''}
      <div class="qz-actions"><button class="btn" id="qz-confirm-back">${t('戻る', 'Làm tiếp', 'Keep working')}</button><button class="btn btn-primary" id="qz-confirm-submit">${t('提出して採点', 'Nộp bài và chấm', 'Submit and grade')}</button></div>
    </div></div>`;
  }
  const q = QUESTION_BY_ID[run.ids[run.i]];
  const lang = examLang();
  return `
    <div class="card qz-card">
      ${head}
      <div class="qz-card-head">
        <span class="qz-count">${t(`${run.i + 1} / ${total}問`, `Câu ${run.i + 1} / ${total}`, `Question ${run.i + 1} / ${total}`)}</span>
        <span class="qz-hist">${t(`回答済み ${answered}`, `đã làm ${answered}`, `${answered} answered`)}</span>
        <button class="btn btn-sm qz-tool ${run.flag[q.id] ? 'on' : ''}" id="qz-flag" aria-pressed="${!!run.flag[q.id]}">🚩 ${t('見直す', 'Xem lại sau', 'Flag')}</button>
      </div>
      ${questionBody(q, { picked: run.ans[q.id], graded: false, attr: 'data-eopt', lang })}
    </div>
    <div class="qz-nav">
      <button class="btn" id="qz-prev" ${run.i === 0 ? 'disabled' : ''}>◀ ${t('前へ', 'Trước', 'Prev')}</button>
      <button class="btn ${run.ans[q.id] !== undefined ? 'btn-primary' : ''}" id="qz-next">${run.i >= total - 1 ? t('提出へ', 'Nộp bài', 'Finish') : t('次へ', 'Tiếp', 'Next')} ▶</button>
    </div>
    ${navigatorHtml(run)}`;
}

function examResultHtml(last) {
  const r = last.res;
  const qs = last.ids.map(id => QUESTION_BY_ID[id]).filter(Boolean);
  const wrong = qs.filter(q => last.ans[q.id] !== q.ans);
  const shown = quizState.examShowAll ? qs : wrong;
  const rows = Object.entries(r.topics).map(([id, s]) => ({ id, ...s, pct: Math.round((s.ok / s.total) * 100) })).sort((a, b) => a.pct - b.pct);
  const st = EXAM_PRESETS[r.p].stage;
  const other = { ssw1_w: 'ssw1_p', ssw1_p: 'ssw1_w', ssw2_w: 'ssw2_p', ssw2_p: 'ssw2_w' }[r.p];
  const otherBest = other && (appState.examBest || {})[other];
  const min = Math.floor(r.sec / 60);
  return `
    <div class="card qz-card qz-result ${r.ok ? 'ok' : 'ng'}">
      <div class="qz-big">${r.c} / ${r.n}</div>
      <strong>${r.ok ? t('合格ラインに達しました', 'Đạt mốc đỗ', 'Pass mark reached') : t(`合格まであと ${r.pass - r.c}問`, `Còn thiếu ${r.pass - r.c} câu để đỗ`, `${r.pass - r.c} short of passing`)}</strong>
      <p>${examName(r.p)} · ${t(`合格 ${r.pass}問・所要 ${min}分`, `mốc đỗ ${r.pass} câu · làm trong ${min} phút`, `pass ${r.pass} · took ${min} min`)}</p>
      ${other ? `<p class="qz-note">${otherBest && otherBest.ok && r.ok ? t('学科・実技とも合格ラインです。', 'Đã đạt cả lý thuyết lẫn thực hành.', 'Both parts are at pass level.') : t(`次は「${examName(other)}」も確認しましょう。`, `Làm tiếp phần “${examName(other)}” để đủ cả hai phần.`, `Next, try “${examName(other)}” to cover both parts.`)}</p>` : ''}
      <div class="qz-actions">
        ${wrong.length ? `<button class="btn btn-primary" id="qz-go-review">${t(`間違えた ${wrong.length}問 を復習`, `Ôn ngay ${wrong.length} câu sai`, `Review ${wrong.length} missed`)}</button>` : ''}
        ${other && !(otherBest && otherBest.ok) ? `<button class="btn" data-exam-start="${other}">${examName(other)}</button>` : ''}
        <button class="btn" id="qz-back-menu">${t('試験一覧へ', 'Về danh sách đề', 'Back to exams')}</button>
      </div>
    </div>
    ${rows.length > 1 ? `<section class="card qz-exam-card"><h3 class="ja">${t('分野別', 'Theo chủ đề', 'By topic')}</h3>
      ${rows.map(x => `<button class="qz-topic-score" data-qtop-open="${x.id}"><span class="ja">${topicName(x.id)}</span><span class="qz-progress-bar"><i class="${x.pct >= 65 ? 'ok' : 'ng'}" style="width:${x.pct}%"></i></span><strong>${x.ok}/${x.total}</strong></button>`).join('')}</section>` : ''}
    <div class="qz-list-head"><h3 class="ja">${quizState.examShowAll ? t(`全問題（${qs.length}）`, `Tất cả câu (${qs.length})`, `All questions (${qs.length})`) : t(`間違えた問題（${wrong.length}）`, `Câu sai (${wrong.length})`, `Missed questions (${wrong.length})`)}</h3>
      <button class="btn btn-sm" id="qz-toggle-all">${quizState.examShowAll ? t('間違いだけ', 'Chỉ câu sai', 'Missed only') : t('すべて表示', 'Xem tất cả', 'Show all')}</button></div>
    ${shown.map(q => {
      const pick = last.ans[q.id], ok = pick === q.ans, opts = qOpts(q);
      return `<article class="card qz-review-item ${ok ? 'ok' : 'ng'}">
        <div class="qz-hist">${t('問', 'Câu', 'Q')} ${last.ids.indexOf(q.id) + 1} · ${topicName(q.topic)}</div>
        ${q.visual ? `<div class="quiz-visual-box">${renderVisual(q.visual)}</div>` : ''}
        <div class="ja qz-question-text">${qText(q)}</div>
        ${isForeign() && appState.quizShowJa ? `<div class="ja qz-ja-line" lang="ja">${q.qJa}</div>` : ''}
        ${ok ? '' : `<div class="qz-ans-line ng"><b>✗</b><span class="ja">${pick !== undefined ? opts[pick] : t('未回答', 'Chưa trả lời', 'Not answered')}</span></div>`}
        <div class="qz-ans-line ok"><b>✓</b><span class="ja">${opts[q.ans]}${isForeign() && appState.quizShowJa ? `<small class="qz-ja-line" lang="ja">${q.optsJa[q.ans]}</small>` : ''}</span></div>
        <div class="ja qz-exp">${qExp(q)}</div>
      </article>`;
    }).join('') || `<div class="card qz-empty"><strong>${t('全問正解です', 'Đúng hết tất cả các câu', 'Every answer was correct')}</strong></div>`}`;
}

function submitExam() {
  const res = finishExam(QUESTION_BY_ID);
  quizState.examConfirm = false;
  quizState.examShowAll = false;
  quizState.examView = 'result';
  quizState.mode = 'exam';
  if (res && typeof window !== 'undefined' && window.__reportShiftTaskResult) window.__reportShiftTaskResult('quiz', null, res.pct, 0, null);
  updateProgressBadges();
  renderQuizModule();
  toTop();
}

function ensureTicker() {
  stopQuizTimer();
  const run = appState.examRun;
  if (!run || run.left != null) return;
  ticker = setInterval(() => {
    const cur = appState.examRun;
    if (!cur || cur.left != null) { stopQuizTimer(); return; }
    const left = examLeftMs(cur);
    document.querySelectorAll('#quiz-exam-clock, [data-exam-clock]').forEach(el => { el.textContent = mmss(left); });
    if (left <= 0) submitExam();
  }, 500);
}

// ---------- Vẽ toàn màn hình ----------
export function renderQuizModule() {
  const mount = document.getElementById('quiz-mount');
  if (!mount) return;
  // Hết giờ khi đang ở màn hình khác: chấm ngay lúc quay lại
  if (appState.examRun && examLeftMs() <= 0) { submitExam(); return; }

  const run = appState.examRun;
  const due = dueIds().filter(id => QUESTION_BY_ID[id]).length;
  const bm = bookmarkList().length;
  const tab = (id, label, n) => `<button class="seg-tab ${quizState.mode === id ? 'active' : ''}" data-qmode="${id}">${label}${n ? ` <span class="qz-tab-n">${n}</span>` : ''}</button>`;
  let body;
  if (quizState.mode === 'exam') {
    body = run ? examRunHtml(run) : (quizState.examView === 'result' && appState.examLast ? examResultHtml(appState.examLast) : examMenuHtml());
  } else if (quizState.mode === 'review') body = reviewHtml();
  else if (quizState.mode === 'bookmarks') body = bookmarksHtml();
  else body = practiceHtml();

  mount.innerHTML = `
    <div class="seg-tabs qz-tabs">
      ${tab('practice', t('練習', 'Luyện tập', 'Practice'))}
      ${tab('review', t('復習', 'Ôn lại', 'Review'), due)}
      ${tab('exam', t('模擬試験', 'Thi thử', 'Mock exam'))}
      ${tab('bookmarks', t('保存', 'Đã lưu', 'Saved'), bm)}
    </div>
    ${run && quizState.mode !== 'exam' ? `<button class="qz-running" id="qz-back-exam"><span>${examName(run.p)} · ${run.left != null ? t('一時停止中', 'đang tạm dừng', 'paused') : t('実施中', 'đang làm dở', 'in progress')} · <b data-exam-clock>${mmss(examLeftMs(run))}</b></span><span>${t('試験に戻る', 'Quay lại bài thi', 'Back to exam')} ▶</span></button>` : ''}
    <div class="qz-body">${body}</div>`;

  bind(mount);
  ensureTicker();
}

function bind(mount) {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  const each = (sel, fn) => mount.querySelectorAll(sel).forEach(b => { b.onclick = () => fn(b); });
  const go = () => { renderQuizModule(); toTop(); };

  each('[data-qmode]', b => {
    const m = b.dataset.qmode;
    quizState.mode = m;
    if (m === 'review') quizState.review = null;
    if (m === 'exam' && !appState.examRun) quizState.examView = 'menu';
    go();
  });
  each('[data-qtop]', b => { setTopic(b.dataset.qtop); go(); });
  each('[data-qtop-open]', b => openQuizTopic(b.dataset.qtopOpen));
  on('qz-back-exam', () => { quizState.mode = 'exam'; go(); });

  // Công cụ trên thẻ câu hỏi
  const run = appState.examRun;
  const cur = quizState.mode === 'exam' ? (run ? QUESTION_BY_ID[run.ids[run.i]] : null)
    : quizState.mode === 'review' ? (quizState.review ? QUESTION_BY_ID[quizState.review.ids[quizState.review.i]] : null)
      : quizState.mode === 'bookmarks' ? bookmarkList()[quizState.bmIdx] : questionsForTopic(quizState.topic)[quizState.idx];
  on('qz-ja-toggle', () => { appState.quizShowJa = !appState.quizShowJa; saveState(); renderQuizModule(); });
  on('qz-speak', () => { if (cur) speakJapaneseTerm(cur.qJa.replace(/^【[^】]*】/, '')); });
  on('qz-bm-btn', () => {
    if (!cur) return;
    if (appState.quizBookmarks[cur.id]) delete appState.quizBookmarks[cur.id]; else appState.quizBookmarks[cur.id] = true;
    saveState();
    renderQuizModule();
  });

  // Luyện tập · câu đã lưu
  if (quizState.mode === 'practice' || quizState.mode === 'bookmarks') {
    const key = quizState.mode === 'practice' ? 'idx' : 'bmIdx';
    const list = quizState.mode === 'practice' ? questionsForTopic(quizState.topic) : bookmarkList();
    const step = i => { quizState[key] = Math.max(0, Math.min(list.length - 1, i)); go(); };
    on('qz-prev', () => step(quizState[key] - 1));
    on('qz-next', () => step(quizState[key] + 1));
    on('qz-rand', () => step(Math.floor(Math.random() * list.length)));
    each('[data-popt]', b => {
      if (!cur || quizState.picks[cur.id] !== undefined) return;
      const oi = Number(b.dataset.popt);
      quizState.picks[cur.id] = oi;
      quizState.after[cur.id] = recordAnswer(cur.id, oi === cur.ans);
      saveState();
      renderQuizModule();
      revealFeedback();
    });
  }

  // Ôn lại
  const startReview = ids => { quizState.review = { ids, i: 0, picks: {}, after: {} }; go(); };
  on('qz-review-start', () => startReview(dueIds().filter(id => QUESTION_BY_ID[id])));
  on('qz-review-ahead', () => startReview(queueIds().filter(id => QUESTION_BY_ID[id])));
  on('qz-review-stop', () => { if (Object.keys(quizState.review.picks).length) quizState.review.i = quizState.review.ids.length; else quizState.review = null; go(); });
  on('qz-review-next', () => { quizState.review.i += 1; go(); });
  each('[data-ropt]', b => {
    const r = quizState.review;
    if (!r || !cur || r.picks[cur.id] !== undefined) return;
    const oi = Number(b.dataset.ropt);
    r.picks[cur.id] = oi;
    r.after[cur.id] = recordAnswer(cur.id, oi === cur.ans);
    saveState();
    renderQuizModule();
    revealFeedback();
  });

  // Thi thử
  const jaSw = document.getElementById('qz-exam-ja');
  if (jaSw) jaSw.onchange = () => { appState.examInJa = jaSw.checked; saveState(); };
  each('[data-exam-start]', b => {
    const id = b.dataset.examStart;
    startExam(id, EXAM_POOLS[EXAM_PRESETS[id].pool]);
    quizState.examConfirm = false;
    quizState.mode = 'exam';
    go();
  });
  on('qz-last-result', () => { quizState.examView = 'result'; go(); });
  on('qz-back-menu', () => { quizState.examView = 'menu'; go(); });
  on('qz-toggle-all', () => { quizState.examShowAll = !quizState.examShowAll; renderQuizModule(); });
  on('qz-go-review', openQuizReview);
  if (run && quizState.mode === 'exam') {
    const move = i => { run.i = Math.max(0, Math.min(run.ids.length - 1, i)); quizState.examConfirm = false; saveState(); go(); };
    on('qz-prev', () => move(run.i - 1));
    on('qz-next', () => { if (run.i >= run.ids.length - 1) { quizState.examConfirm = true; go(); } else move(run.i + 1); });
    on('qz-flag', () => { if (run.flag[cur.id]) delete run.flag[cur.id]; else run.flag[cur.id] = 1; saveState(); renderQuizModule(); });
    on('qz-finish-exam', () => { quizState.examConfirm = true; go(); });
    on('qz-confirm-back', () => { quizState.examConfirm = false; go(); });
    on('qz-confirm-submit', submitExam);
    on('qz-pause', () => { pauseExam(); renderQuizModule(); });
    on('qz-resume', () => { resumeExam(); renderQuizModule(); });
    on('qz-drop', () => { dropExam(); quizState.examView = 'menu'; go(); });
    each('[data-goto]', b => move(Number(b.dataset.goto)));
    each('[data-eopt]', b => { run.ans[cur.id] = Number(b.dataset.eopt); saveState(); renderQuizModule(); });
  }

  // Bảng chọn chủ đề trên điện thoại
  const sheet = document.getElementById('qz-topic-sheet-backdrop');
  const toggleSheet = open => { if (sheet) { sheet.classList.toggle('open', open); sheet.setAttribute('aria-hidden', open ? 'false' : 'true'); } };
  on('qz-mobile-topic-btn', () => toggleSheet(true));
  on('qz-topic-sheet-close', () => toggleSheet(false));
  if (sheet) sheet.onclick = e => { if (e.target === sheet) toggleSheet(false); };
}

// Lời giải nằm dưới các lựa chọn: cuộn vừa đủ để thấy mà không nhảy trang
function revealFeedback() {
  const el = document.querySelector('#quiz-mount .qz-feedback');
  if (!el || typeof window === 'undefined') return;
  const nav = document.querySelector('#quiz-mount .qz-nav');
  const limit = window.innerHeight - (nav && getComputedStyle(nav).position === 'sticky' ? nav.offsetHeight + 80 : 24);
  const over = el.getBoundingClientRect().bottom - limit;
  if (over > 0) window.scrollBy({ top: Math.min(over, el.getBoundingClientRect().top - 120), behavior: 'smooth' });
}

// Bàn phím trên máy tính: 1–4 chọn đáp án, ← → chuyển câu
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', e => {
    if (appState.activeModule !== 'quiz' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (document.querySelector('.cmdk-backdrop.open, .sheet-backdrop.open')) return;
    const root = document.getElementById('quiz-mount');
    if (!root) return;
    if (/^[1-5]$/.test(e.key)) {
      const opt = root.querySelectorAll('.quiz-opt')[Number(e.key) - 1];
      if (opt && !opt.disabled) { e.preventDefault(); opt.click(); }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const btn = e.key === 'ArrowRight' ? (root.querySelector('#qz-next') || root.querySelector('#qz-review-next')) : root.querySelector('#qz-prev');
      if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
    }
  });
}
