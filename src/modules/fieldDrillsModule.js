// Module H: Marshalling, Headset Pushback, Interactive Light Gun Drill, MCA Radio + Phonetic, NGO Rules & 92-Term Trilingual Dictionary
import { OPS_DICTIONARY, OPS_MARSHALLING_SIGNALS, OPS_PUSHBACK_STEPS } from '../data/dictionary.js';
import {
  NGO_LIGHT_GUN_SIGNALS, ICAO_PHONETIC_CODE, NGO_MCA_RADIO_DRILLS,
  NGO_QUICK_REFERENCE, NGO_EXTRA_DICTIONARY
} from '../data/centrairNgo.js';
import { renderQuizVisualSvg, renderNgoVisualSvg } from '../data/quizVisuals.js';
import { a3dAudio, speakJapaneseTerm } from '../engines/audioEngine.js';
import { appState, saveState, t } from '../core/state.js';
import { newRound, roundIndex, roundIsLast, answerRound, nextInRound, pickDistractors, reshuffleOptions, shuffled, escapeHtml } from '../core/drillUtil.js';

export const FULL_DICTIONARY = [...OPS_DICTIONARY, ...NGO_EXTRA_DICTIONARY];

const PHONETIC_CHALLENGES = [
  { code: 'JA819A', focus: '9', promptJa: '機体記号「JA819A」の正しいフォネティック読み（特に9）は？', promptVi: 'Cách đọc ICAO Phonetic chuẩn cho số đăng bạ tàu bay "JA819A" (chú ý số 9) là gì?', promptEn: 'Which is the correct ICAO phonetic readback for aircraft registration "JA819A" (note 9)?',
    opts: [
      { ok: true, txt: 'Juliett – Alfa – Eight – One – Niner – Alfa' },
      { ok: false, txt: 'Japan – Apple – Eight – One – Nine – Alfa' },
      { ok: false, txt: 'Juliett – Alfa – Eight – One – Nine – America' }
    ],
    expJa: 'J＝Juliett、A＝Alfa、9＝Niner（ナイナー）と発音し「5（Five）」との聞き間違いを防ぎます。',
    expVi: 'J = Juliett, A = Alfa, và số 9 luôn đọc là Niner (ナイナー) để tránh nghe nhầm trên sóng vô tuyến.',
    expEn: 'J = Juliett, A = Alfa, and 9 = Niner to prevent radio confusion.' },
  { code: 'TWY-C9', focus: 'C', promptJa: '誘導路「C9」を管制塔へ復唱するときの正しい読み方は？', promptVi: 'Khi nhắc lại tên đường lăn "C9" với Đài kiểm soát, cách đọc chuẩn là gì?', promptEn: 'What is the correct ATC readback for Taxiway "C9"?',
    opts: [
      { ok: true, txt: 'Taxiway Charlie Niner' },
      { ok: false, txt: 'Taxiway Canada Nine' },
      { ok: false, txt: 'Taxiway Control Niner' }
    ],
    expJa: 'C＝Charlie、9＝Niner。地名や一般単語（Canada等）に置き換えてはいけません。',
    expVi: 'C đọc là Charlie và 9 đọc là Niner; tuyệt đối không tự chế từ khác như Canada.',
    expEn: 'C = Charlie and 9 = Niner; never substitute non-standard words.' },
  { code: 'NGO-W4', focus: 'W', promptJa: 'コールサイン「NGO-W4」の「N」「W」を含む正しい読み方は？', promptVi: 'Cách đọc chuẩn cho mã gọi "NGO-W4" (chú ý chữ N và W) là gì?', promptEn: 'Which is the correct phonetic readback for callsign "NGO-W4"?',
    opts: [
      { ok: true, txt: 'November – Golf – Oscar – Whiskey – Four' },
      { ok: false, txt: 'Nancy – Golf – Oscar – Water – Four' },
      { ok: false, txt: 'North – Green – Oscar – Wind – Four' }
    ],
    expJa: 'N＝November、G＝Golf、O＝Oscar、W＝Whiskey。NGO構内運転試験でも頻出の組み合わせです。',
    expVi: 'N = November, G = Golf, O = Oscar, W = Whiskey — cụm chữ rất hay ra trong đề thi lái xe NGO.',
    expEn: 'N = November, G = Golf, O = Oscar, W = Whiskey — frequently tested in NGO airside driving exams.' },
  { code: 'SPOT-14J', focus: 'J', promptJa: '「SPOT 14J」を無線で明確に伝えるときの読み方は？', promptVi: 'Cách đọc qua bộ đàm rõ ràng nhất cho "SPOT 14J" là gì?', promptEn: 'How should "SPOT 14J" be pronounced clearly over MCA radio?',
    opts: [
      { ok: true, txt: 'Spot One – Four – Juliett' },
      { ok: false, txt: 'Spot Fourteen – Japan' },
      { ok: false, txt: 'Spot One – Four – Jumbo' }
    ],
    expJa: '数字は原則1桁ずつ「One – Four」、Jは「Juliett」と読みます。',
    expVi: 'Số đọc từng chữ số rời "One – Four" và J đọc là "Juliett".',
    expEn: 'Digits are spoken individually ("One – Four") and J is "Juliett".' }
];

const PAX_COUNTER_DRILLS = [
  {
    id: 'PAX1', badge: '32kg LIMIT',
    titleJa: 'ケース1：預け入れ手荷物 1個 36kg', titleVi: 'Ca 1: Hành lý ký gửi 1 kiện nặng 36 kg', titleEn: 'Case 1: Single 36 kg Checked Suitcase',
    sitJa: '国際線チェックインカウンターで旅客が36kgのスーツケース1個を預けようとしています（手荷物上限は単体32kg）。',
    sitVi: 'Tại quầy check-in quốc tế, hành khách đặt 1 vali nặng 36 kg lên cân (ngưỡng an toàn lao động tối đa 32 kg/kiện).',
    sitEn: 'At international check-in, a passenger places a single 36 kg suitcase on the scale (occupational safety cap is 32 kg per piece).',
    opts: [
      { ok: true, ja: '32kg上限を丁寧に説明し、2個へ分割（リパック）または航空貨物（Cargo）扱いを案内する', vi: 'Giải thích lịch sự giới hạn 32 kg/kiện, đề nghị khách chia thành 2 kiện (repack) hoặc gửi đường Hàng hóa (Cargo)', en: 'Politely explain the 32 kg single-piece cap and ask to repack into 2 bags or ship as Air Cargo' },
      { ok: false, ja: 'HEAVYタグを2枚貼って1個のまま受託し、ランプへそのまま流す', vi: 'Dán 2 thẻ HEAVY rồi vẫn nhận nguyên kiện 36 kg đẩy xuống hầm hàng', en: 'Attach two HEAVY tags and accept the 36 kg piece unchanged' },
      { ok: false, ja: '客室の頭上収納棚へ機内持込手荷物として持ち込ませる', vi: 'Cho hành khách mang thẳng vali 36 kg lên khoang hành lý xách tay cabin', en: 'Permit the 36 kg suitcase as cabin carry-on baggage' }
    ],
    expJa: '単体32kg（70lb）超の手荷物は作業員の腰痛・負傷防止のため受託不可です。分割または貨物扱いが原則です。',
    expVi: 'Vượt 32 kg/kiện cấm nhận ký gửi để bảo vệ sức khỏe nhân viên bốc xếp — bắt buộc chia kiện hoặc chuyển Cargo.',
    expEn: 'Single bags over 32 kg (70 lb) cannot be accepted as checked baggage for handler safety; split or ship as cargo.'
  },
  {
    id: 'PAX2', badge: 'LITHIUM',
    titleJa: 'ケース2：ゲートチェック時のモバイルバッテリー', titleVi: 'Ca 2: Sạc dự phòng khi Gate-check tại cửa lên tàu', titleEn: 'Case 2: Power Bank During Gate-Check',
    sitJa: '満席便の搭乗口で規格外キャリーバッグを貨物室預け（ゲートチェック）にする際、中にモバイルバッテリー（80Wh）が入っていました。',
    sitVi: 'Tại cửa khởi hành cần chuyển vali xách tay quá khổ xuống hầm hàng (gate-check), bên trong có 1 cục sạc dự phòng 80Wh.',
    sitEn: 'An oversized carry-on must be gate-checked at the boarding gate, and it contains an 80 Wh lithium-ion power bank.',
    opts: [
      { ok: true, ja: 'バッテリーを必ず取り出し、端子を保護して旅客本人が機内持込として携行するよう依頼する', vi: 'Bắt buộc lấy sạc dự phòng ra khỏi vali, bảo vệ chống đoản mạch và để khách mang xách tay lên cabin', en: 'Remove the power bank from the bag, protect terminals from short-circuit, and have the passenger carry it in the cabin' },
      { ok: false, ja: '100Wh以下なのでスーツケースに入れたまま貨物室へ預け入れてよい', vi: 'Vì dưới 100Wh nên cứ để nguyên trong vali gửi xuống hầm hàng bình thường', en: 'Since it is under 100 Wh, leave it inside the gate-checked suitcase for the cargo hold' },
      { ok: false, ja: 'すべてのモバイルバッテリーは機内持込も不可なので没収・廃棄する', vi: 'Tịch thu và tiêu hủy ngay vì mọi sạc dự phòng đều bị cấm mang lên máy bay', en: 'Confiscate and dispose of it because all power banks are banned onboard' }
    ],
    expJa: '発火しても客室乗務員がすぐ対応できるよう、貨物室には預けられません。機内へは1人2個・各160Wh以下まで、機内での充電や給電も禁止です（2026年4月24日から）。',
    expVi: 'Cấm để trong hầm hàng, phải mang lên khoang để tiếp viên xử lý ngay nếu cháy. Mỗi khách tối đa 2 cục, mỗi cục không quá 160 Wh, và không được sạc trên máy bay (từ 24/4/2026).',
    expEn: 'They may not go in the hold; in the cabin the crew can deal with a fire at once. Two per passenger at most, 160 Wh or less each, no charging on board (since 24 April 2026).'
  },
  {
    id: 'PAX3', badge: 'PPBM',
    titleJa: 'ケース3：国際線チェックイン済み旅客のNo-show', titleVi: 'Ca 3: Khách quốc tế đã gửi hành lý nhưng No-show', titleEn: 'Case 3: International Checked-In Passenger No-Show',
    sitJa: '出発10分前、預け入れ手荷物2個を持つ国際線旅客がファイナルコール後も搭乗口に現れません。',
    sitVi: 'Còn 10 phút tới giờ bay, một hành khách quốc tế có 2 kiện hành lý ký gửi vẫn không xuất hiện sau lần gọi cuối (Final Call).',
    sitEn: 'Ten minutes before departure, an international passenger with 2 checked bags fails to appear after final boarding call.',
    opts: [
      { ok: true, ja: 'PPBM規則に基づき直ちにランプへ連絡し、当該旅客の手荷物2個を機体から取卸す（オフロード）', vi: 'Theo quy tắc an ninh PPBM, báo ngay xuống sân đỗ tìm và dỡ (offload) cả 2 kiện hành lý đó trước khi đóng cửa', en: 'Under PPBM security rules, immediately instruct ramp to locate and offload both checked bags before departure' },
      { ok: false, ja: '定時出発を最優先し、手荷物2個だけ先に目的地空港へ輸送して保管する', vi: 'Ưu tiên đúng giờ cất cánh, cứ chở 2 kiện hành lý tới sân bay đích trước để khách lấy sau', en: 'Prioritize on-time departure and fly the 2 bags ahead to be stored at destination' },
      { ok: false, ja: '手荷物タグの控えを破棄してシステム上だけ搭乗済みに書き換える', vi: 'Hủy cuống thẻ hành lý và sửa trạng thái hệ thống thành đã lên máy bay', en: 'Discard the bag stubs and mark the passenger as boarded in the system' }
    ],
    expJa: 'PPBM（旅客手荷物照合）により、本人が搭乗していない無主手荷物を搭載したまま出発することは保安上厳禁です。',
    expVi: 'An ninh hàng không (PPBM) nghiêm cấm chở hành lý ký gửi mà chủ nhân không có mặt trên chuyến bay.',
    expEn: 'Positive Passenger Bag Match (PPBM) prohibits departing with unaccompanied checked baggage.'
  },
  {
    id: 'PAX4', badge: 'EXIT ROW / PRM',
    titleJa: 'ケース4：非常口座席とWCHC旅客の対応', titleVi: 'Ca 4: Hàng ghế thoát hiểm & khách xe lăn WCHC', titleEn: 'Case 4: Exit Row & WCHC Wheelchair Passenger',
    sitJa: '機内歩行不可でアイルチェアが必要な旅客（SSR: WCHC）が「足元が広いので非常口座席にしたい」と希望されました。',
    sitVi: 'Một hành khách không tự đi lại trong cabin (mã SSR: WCHC) muốn đổi sang ngồi hàng ghế cửa thoát hiểm (Exit Row) vì rộng chân.',
    sitEn: 'A passenger requiring an onboard aisle chair (SSR: WCHC) requests an Emergency Exit Row seat for extra legroom.',
    opts: [
      { ok: true, ja: '法令上の非常口座席条件を丁寧に説明してお断りし、介助しやすい通常通路側・バルクヘッド席等を手配する', vi: 'Giải thích lịch sự quy định an toàn hàng ghế thoát hiểm để từ chối và bố trí ghế lối đi / vách ngăn thuận tiện hỗ trợ WCHC', en: 'Politely explain exit-row safety regulations to decline, and arrange an accessible aisle/bulkhead seat with aisle-chair support' },
      { ok: false, ja: '顧客満足を優先して希望通り非常口座席をそのまま指定する', vi: 'Ưu tiên sự hài lòng của khách, xếp luôn hàng ghế cửa thoát hiểm theo yêu cầu', en: 'Prioritize customer preference and assign the exit row seat as requested' },
      { ok: false, ja: '搭乗自体を拒否して予約をキャンセルする', vi: 'Từ chối vận chuyển và hủy vé chuyến bay của hành khách', en: 'Refuse boarding entirely and cancel the booking' }
    ],
    expJa: '非常口座席は緊急脱出時にドア開放・他旅客援助ができる健常な旅客限定です。PRM旅客には安全な代替席と丁寧な介助を提供します。',
    expVi: 'Hàng ghế thoát hiểm chỉ dành cho người đủ năng lực hỗ trợ sơ tán; với khách WCHC cần từ chối khéo và xếp ghế hỗ trợ thuận tiện.',
    expEn: 'Exit rows are legally restricted to passengers able to assist in evacuation; offer a comfortable accessible seat instead.'
  },
  {
    id: 'PAX5', badge: 'OVERBOOKING',
    titleJa: 'ケース5：満席オーバーブッキング発生時の初動', titleVi: 'Ca 5: Xử lý bước đầu khi chuyến bay Overbooking', titleEn: 'Case 5: Initial Step for Flight Overbooking',
    sitJa: '搭乗予定者が座席数を3名上回るオーバーブッキングが発生しました。最初に取るべき標準対応は？',
    sitVi: 'Chuyến bay bị bán quá chỗ 3 hành khách so với số ghế thực tế. Quy trình tiêu chuẩn đầu tiên cần làm là gì?',
    sitEn: 'Three more checked-in passengers hold bookings than available cabin seats. What is the standard first step?',
    opts: [
      { ok: true, ja: '協力金・振替便・食事券等を案内し、自発的な便変更協力者（ボランティア／フレックストラベラー）を募る', vi: 'Thông báo tìm hành khách tình nguyện đổi chuyến (Flex Traveler / Volunteer) kèm khoản bồi thường và chuyến thay thế', en: 'Solicit volunteers (Flex Travelers) willing to take a later flight with compensation and rebooking support' },
      { ok: false, ja: '最後にカウンターへ来た3名を事前説明なく強制的に降機対象とする', vi: 'Lập tức hủy chỗ 3 khách tới muộn nhất mà không cần thông báo kêu gọi tình nguyện', en: 'Immediately deny boarding to the last 3 arrivals without seeking volunteers' },
      { ok: false, ja: '客室乗務員のジャンプシートに一般旅客3名を着席させる', vi: 'Bố trí 3 hành khách ngồi vào ghế gấp Jumpseat của tiếp viên hàng không', en: 'Seat the 3 extra passengers on cabin crew jumpseats' }
    ],
    expJa: 'まずは自発的協力者（Voluntary Denied Boarding）を募り、合意のうえで振替便と補償を提供するのが国際標準です。',
    expVi: 'Luôn kêu gọi khách tình nguyện đổi chuyến trước với chính sách đền bù minh bạch trước khi xét biện pháp bắt buộc.',
    expEn: 'Always call for voluntary denied boarding with agreed compensation before any involuntary offloading.'
  },
  {
    id: 'PAX6', badge: 'MCT',
    titleJa: 'ケース6：前便遅延による最低乗継時間（MCT）割れ', titleVi: 'Ca 6: Chuyến đến bị trễ khiến thời gian nối chuyến < MCT', titleEn: 'Case 6: Inbound Delay Violating MCT',
    sitJa: '到着便の遅延により、国際線への乗継残り時間が空港規定のMCT（60分）を下回り25分しかありません。',
    sitVi: 'Do chuyến bay đến bị trễ, thời gian còn lại để khách nối sang chuyến quốc tế chỉ còn 25 phút (thấp hơn MCT quy định 60 phút).',
    sitEn: 'An inbound delay leaves only 25 minutes before a passenger\'s international connection, below the published 60-minute MCT.',
    opts: [
      { ok: true, ja: 'MCT未達で手荷物・出国手続が間に合わないため、代替便への振替手配と手荷物タグ再発行を迅速に行う', vi: 'Vì dưới ngưỡng MCT không kịp chuyển khách & hành lý, chủ động đổi sang chuyến kế tiếp và cập nhật lại thẻ hành lý', en: 'Because connection time is below MCT, proactively rebook onto the next eligible flight and re-tag checked baggage' },
      { ok: false, ja: '何も手配せず旅客にターミナル内を全力疾走させるだけにする', vi: 'Không xử lý gì, chỉ bảo hành khách tự chạy thật nhanh sang ga quốc tế', en: 'Take no action and simply tell the passenger to sprint through the terminal' },
      { ok: false, ja: '乗継便の出発を地上係員の独断で1時間遅らせる', vi: 'Nhân viên quầy tự ý quyết định giữ chuyến bay quốc tế chậm lại 1 tiếng', en: 'Unilaterally hold the international departure for 1 hour at the counter' }
    ],
    expJa: 'MCTを下回る場合は乗継不成立となるため、到着前から代替便確保・バゲージリタグ・旅客案内を連携して行います。',
    expVi: 'Khi thời gian nối chuyến < MCT, cần phối hợp đặt lại chuyến thay thế, đổi thẻ hành lý và hướng dẫn khách ngay khi vừa hạ cánh.',
    expEn: 'When inbound delays break MCT, coordinate proactive rebooking, bag re-tagging, and passenger care upon arrival.'
  }
];

// Đáp án đúng trong dữ liệu gốc luôn đứng đầu: xáo khi mở app và mỗi khi bắt đầu lượt mới
reshuffleOptions(PHONETIC_CHALLENGES, 'opts');
reshuffleOptions(PAX_COUNTER_DRILLS, 'opts');
reshuffleOptions(NGO_MCA_RADIO_DRILLS, 'opts');
reshuffleOptions(OPS_PUSHBACK_STEPS, 'opts');

export const opsState = {
  subtab: 'lightgun', // 'lightgun' | 'mca' | 'ngoguide' | 'marshal' | 'pushback' | 'paxbag' | 'dict'
  lgMode: 'study', // 'study' | 'drill'
  lg: newRound(NGO_LIGHT_GUN_SIGNALS.length),
  mcaMode: 'radio', // 'radio' | 'phonetic'
  mcaIdx: 0,
  mcaChosen: null,
  phon: newRound(PHONETIC_CHALLENGES.length),
  marshalMode: 'study',
  marshal: newRound(OPS_MARSHALLING_SIGNALS.length),
  marshalShiftCount: 0,
  marshalShiftCorrect: 0,
  pbStepIdx: 0,
  pbChosen: null,
  pbScore: 0,
  pax: newRound(PAX_COUNTER_DRILLS.length),
  dictQuery: '',
  dictCat: 'all'
};

export function resetMarshalShiftSession() {
  opsState.marshalMode = 'drill';
  opsState.marshal = newRound(OPS_MARSHALLING_SIGNALS.length);
  opsState.marshalShiftCount = 0;
  opsState.marshalShiftCorrect = 0;
}

// Bảng điểm dùng chung cho mọi bài tập theo lượt
function scoreCard(title, r, best, extra = '') {
  return `<div class="card">
    <div class="card-title"><span>${title}</span><span class="badge badge-neutral" style="font-family:var(--font-sans);">${t(`${r.i + 1} / ${r.order.length}問目`, `Câu ${r.i + 1} / ${r.order.length}`, `${r.i + 1} of ${r.order.length}`)}</span></div>
    <div class="kpi-grid">
      <div class="kpi-box ok"><div class="kpi-label">${t('今回', 'Lượt này', 'This round')}</div><div class="kpi-val">${r.score}/${r.order.length}</div></div>
      <div class="kpi-box"><div class="kpi-label">${t('最高記録', 'Cao nhất', 'Best')}</div><div class="kpi-val">${Math.min(best || 0, r.order.length)}/${r.order.length}</div></div>
    </div>${extra}
  </div>`;
}
// Bỏ phần "Ca 1:" vì thứ tự mỗi lượt một khác
const caseTitle = c => t(c.titleJa, c.titleVi, c.titleEn).replace(/^(ケース\d+：|Ca \d+: |Case \d+: )/, '');
const nextLabel = r => (roundIsLast(r)
  ? t(`結果 ${r.score}/${r.order.length}・もう一度`, `Kết quả ${r.score}/${r.order.length} · Làm lượt mới`, `Result ${r.score}/${r.order.length} · New round`)
  : t('次へ →', 'Tiếp →', 'Next →'));
function saveBest(key, score) {
  if (score > (appState[key] || 0)) { appState[key] = score; saveState(); }
}
const optHtml = (attr, val, cls, disabled, txt, n) => `<button class="quiz-opt ${cls}" ${attr}="${val}" ${disabled ? 'disabled' : ''}>${n !== undefined ? `${String.fromCharCode(65 + n)}. ` : ''}${txt}</button>`;

export function openFieldSubtab(tab) {
  const valid = ['lightgun', 'mca', 'ngoguide', 'marshal', 'pushback', 'paxbag', 'dict'];
  opsState.subtab = valid.includes(tab) ? tab : 'lightgun';
  renderFieldDrillsModule();
}

export function openDictionaryQuery(q) {
  opsState.subtab = 'dict';
  opsState.dictCat = 'all';
  opsState.dictQuery = q || '';
  renderFieldDrillsModule();
}

function renderLightGunLamp(sig) {
  const animStyle = sig.mode === 'flash'
    ? 'animation: lgFlash 0.85s infinite;'
    : (sig.mode === 'alt' ? 'animation: lgAlt 0.9s infinite;' : '');
  const glow = sig.mode === 'alt' ? '0 0 28px #F59E0B' : `0 0 32px ${sig.color}`;
  return `
    <style>
      @keyframes lgFlash { 0%,45%{opacity:1;transform:scale(1);} 50%,95%{opacity:0.15;transform:scale(0.92);} 100%{opacity:1;} }
      @keyframes lgAlt { 0%,48%{background:#EF4444;box-shadow:0 0 32px #EF4444;} 52%,100%{background:#22C55E;box-shadow:0 0 32px #22C55E;} }
    </style>
    <div style="display:flex;align-items:center;justify-content:center;padding:20px;border-radius:12px;background:#090F1D;border:2px solid #334155;">
      <div style="width:82px;height:82px;border-radius:50%;background:${sig.color};box-shadow:${glow};border:4px solid #E2E8F0;${animStyle}"></div>
    </div>
  `;
}

export function renderFieldDrillsModule() {
  const mount = document.getElementById('ops-mount');
  if (!mount) return;

  const tabsHtml = `
    <div class="subtabs">
      <button class="subtab ${opsState.subtab === 'lightgun' ? 'active' : ''}" data-ost="lightgun">🔦 ${t('1. 指向信号灯 (ライトガン)', '1. Đèn Light Gun (5 tín hiệu)', '1. ATC Light Gun Drill')}</button>
      <button class="subtab ${opsState.subtab === 'mca' ? 'active' : ''}" data-ost="mca">📻 ${t('2. MCA無線・フォネティック', '2. MCA Radio & Phonetic', '2. MCA Radio & Phonetic')}</button>
      <button class="subtab ${opsState.subtab === 'ngoguide' ? 'active' : ''}" data-ost="ngoguide">📘 ${t('3. NGOセントレア運転早見表', '3. Sổ tay Luật Lái xe NGO', '3. NGO Centrair Quick Guide')}</button>
      <button class="subtab ${opsState.subtab === 'marshal' ? 'active' : ''}" data-ost="marshal">🚧 ${t('4. マーシャリング (8種)', '4. Marshalling (8 tín hiệu)', '4. Marshalling Signals (8)')}</button>
      <button class="subtab ${opsState.subtab === 'pushback' ? 'active' : ''}" data-ost="pushback">🎧 ${t('5. プッシュバック交信', '5. Headset Pushback', '5. Pushback Intercom')}</button>
      <button class="subtab ${opsState.subtab === 'paxbag' ? 'active' : ''}" data-ost="paxbag">🧳 ${t('6. 旅客・手荷物カウンター', '6. Quầy Khách & Hành lý (6 ca)', '6. Pax & Baggage Counter (6)')}</button>
      <button class="subtab ${opsState.subtab === 'dict' ? 'active' : ''}" data-ost="dict">📖 ${t(`7. 3言語航空辞典 (${FULL_DICTIONARY.length}語)`, `7. Từ điển 3 Ngôn ngữ (${FULL_DICTIONARY.length} từ)`, `7. Trilingual Dictionary (${FULL_DICTIONARY.length})`)}</button>
    </div>
  `;

  if (opsState.subtab === 'lightgun') {
    const lg = opsState.lg;
    const sig = NGO_LIGHT_GUN_SIGNALS[roundIndex(lg)];
    if (!lg.opts) lg.opts = shuffled(NGO_LIGHT_GUN_SIGNALS);
    mount.innerHTML = tabsHtml + `
      <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        <button class="btn btn-sm ${opsState.lgMode === 'study' ? 'btn-primary' : ''}" id="lg-mode-study">${t('5信号 発光確認カード', 'Thẻ học 5 tín hiệu phát sáng', '5-Signal Study Cards')}</button>
        <button class="btn btn-sm ${opsState.lgMode === 'drill' ? 'btn-primary' : ''}" id="lg-mode-drill">${t('無線故障時 瞬時判別ドリル', 'Bài test phản xạ khi mất sóng radio', 'Radio-Failure Reflex Drill')}</button>
      </div>
      ${opsState.lgMode === 'study' ? `
        <div class="alert alert-warn" style="margin-bottom:12px;font-size:12.5px;">
          ${t('着陸帯等で管制塔（TWR）との無線通信ができなくなった場合、必ず指向信号灯（ライトガン）の指示に従わなければなりません。',
              'Khi mất liên lạc bộ đàm với Đài kiểm soát (TWR) trên đường băng/đường lăn, bắt buộc phải tuân thủ tín hiệu đèn Light Gun.',
              'If radio contact with Control Tower (TWR) is lost on a runway or taxiway, you must strictly obey ATC Light Gun signals.')}
        </div>
        <div class="ops-cards-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:12px;">
          ${NGO_LIGHT_GUN_SIGNALS.map(s => `
            <div class="card" style="margin-bottom:0;">
              ${renderLightGunLamp(s)}
              <div style="font-weight:800;font-size:14px;color:var(--accent);margin-top:10px;">${t(s.labelJa, s.labelVi, s.labelEn)}</div>
              <div class="ja" style="font-weight:700;font-size:14px;margin-top:4px;">${t(s.meaningJa, s.meaningVi, s.meaningEn)}</div>
              <div class="ja" style="font-size:12px;color:var(--text-secondary);margin-top:5px;">${t(s.detailJa, s.detailVi, s.detailEn)}</div>
            </div>
          `).join('')}
        </div>
      ` : `
        <div class="workspace-grid">
          <div class="card">
            <div class="card-title">
              <span class="ja">${t('管制塔から照射されたライトガンの指示を選択してください', 'Chọn đúng mệnh lệnh của tín hiệu Light Gun từ Đài kiểm soát', 'Select the correct ATC Light Gun instruction from Control Tower')}</span>
            </div>
            <div style="margin:12px 0;">${renderLightGunLamp(sig)}</div>
            <div style="text-align:center;font-weight:700;margin-bottom:10px;color:${lg.picked !== null ? 'var(--accent)' : 'var(--text-secondary)'};">
              ${lg.picked !== null ? t(sig.labelJa, sig.labelVi, sig.labelEn) : t('🔦 発光パターンを目視判別してください（実戦モード）', '🔦 Quan sát màu & kiểu nhấp nháy của đèn (Chế độ thực chiến)', '🔦 Identify the flashing/steady lamp pattern directly (Blind Reflex Mode)')}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${lg.opts.map(o => optHtml('data-lgans', o.id, lg.picked === null ? '' : o.id === sig.id ? 'correct' : (o.id === lg.picked ? 'wrong' : ''), lg.picked !== null, t(o.meaningJa, o.meaningVi, o.meaningEn))).join('')}
            </div>
            ${lg.picked !== null ? `
              <div class="alert ${lg.picked === sig.id ? 'alert-ok' : 'alert-danger'}" style="margin-top:10px;">${t(sig.detailJa, sig.detailVi, sig.detailEn)}</div>
              <button class="btn btn-sm btn-primary" id="lg-next">${nextLabel(lg)}</button>
            ` : ''}
          </div>
          ${scoreCard(t('ライトガン判別スコア', 'Điểm Light Gun', 'Light gun score'), lg, appState.opsBestLightGun)}
        </div>
      `}
    `;
    document.getElementById('lg-mode-study').onclick = () => { opsState.lgMode = 'study'; renderFieldDrillsModule(); };
    document.getElementById('lg-mode-drill').onclick = () => { opsState.lgMode = 'drill'; opsState.lg = newRound(NGO_LIGHT_GUN_SIGNALS.length); renderFieldDrillsModule(); };
    mount.querySelectorAll('[data-lgans]').forEach(b => {
      b.onclick = () => {
        const ok = b.dataset.lgans === sig.id;
        if (!answerRound(lg, b.dataset.lgans, ok)) return;
        if (ok) { a3dAudio.playChirp(); saveBest('opsBestLightGun', lg.score); } else a3dAudio.playBeep(360, 0.2);
        renderFieldDrillsModule();
      };
    });
    const lgn = document.getElementById('lg-next');
    if (lgn) lgn.onclick = () => { nextInRound(lg); renderFieldDrillsModule(); };
  } else if (opsState.subtab === 'mca') {
    const st = NGO_MCA_RADIO_DRILLS[opsState.mcaIdx];
    const ph = opsState.phon;
    const pc = PHONETIC_CHALLENGES[roundIndex(ph)];
    mount.innerHTML = tabsHtml + `
      <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        <button class="btn btn-sm ${opsState.mcaMode === 'radio' ? 'btn-primary' : ''}" id="mca-mode-radio">📻 ${t('管制塔交信手順 (MCA)', 'Quy trình bộ đàm MCA', 'MCA Tower Intercom')}</button>
        <button class="btn btn-sm ${opsState.mcaMode === 'phonetic' ? 'btn-primary' : ''}" id="mca-mode-phon">🔤 ${t('コールサイン復唱テスト', 'Test đọc mã Phonetic', 'Callsign Phonetic Drill')} (${Math.min(PHONETIC_CHALLENGES.length, appState.opsBestPhonetic || 0)}/${PHONETIC_CHALLENGES.length})</button>
      </div>
      <div class="workspace-grid">
        ${opsState.mcaMode === 'radio' ? `
        <div class="card">
          <div class="card-title">
            <span class="ja">${t(st.phaseJa, st.phaseVi, st.phaseEn)}</span>
            <span class="badge badge-accent">STEP ${st.step} / ${NGO_MCA_RADIO_DRILLS.length}</span>
          </div>
          <div class="radio-bar" style="margin-bottom:12px;"><span class="radio-dot"></span><strong style="color:#38BDF8;">${st.towerJa ? t('管制塔', 'Đài kiểm soát', 'Tower') : t('状況', 'Tình huống', 'Scene')}</strong><span class="ja">${st.towerJa ? `<span lang="ja">${st.towerJa}</span>${appState.lang === 'ja' ? '' : `<br/><small>${t('', st.sceneVi, st.sceneEn)}</small>`}` : t(st.sceneJa, st.sceneVi, st.sceneEn)}</span></div>
          <p class="ja" style="font-weight:700;margin:0 0 10px;">${t(st.qJa, st.qVi, st.qEn)}</p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${st.opts.map((o, idx) => {
              let cls = '';
              if (opsState.mcaChosen !== null) cls = o.ok ? 'correct' : (opsState.mcaChosen === idx ? 'wrong' : '');
              return `<button class="quiz-opt ${cls}" data-mca="${idx}" ${opsState.mcaChosen !== null ? 'disabled' : ''}>${String.fromCharCode(65 + idx)}. ${t(o.ja, o.vi, o.en)}</button>`;
            }).join('')}
          </div>
          ${opsState.mcaChosen !== null ? `
            <div class="alert ${st.opts[opsState.mcaChosen].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:10px;">${t(st.expJa, st.expVi, st.expEn)}</div>
            <button class="btn btn-sm btn-primary" id="mca-next">${opsState.mcaIdx < NGO_MCA_RADIO_DRILLS.length - 1 ? t('次の手順 →', 'Bước tiếp theo →', 'Next Step →') : t('最初から復習', 'Luyện lại từ đầu', 'Restart Drill')}</button>
          ` : ''}
        </div>
        ` : `
        <div class="card">
          <div class="card-title">
            <span class="ja">🎙 ${t('フォネティック・コールサイン実践テスト', 'Bài test đọc Callsign chuẩn ICAO', 'ICAO Callsign Phonetic Test')}</span>
            <span class="badge badge-accent">${ph.i + 1} / ${PHONETIC_CHALLENGES.length}</span>
          </div>
          <div style="text-align:center;padding:16px;border-radius:10px;background:var(--surface-2);margin-bottom:12px;border:1px solid var(--border-strong);">
            <div style="font-size:11px;color:var(--text-secondary);letter-spacing:1px;">${t('送信コード', 'MÃ CẦN ĐỌC QUA BỘ ĐÀM', 'CALLSIGN TO READ BACK')}</div>
            <div style="font-family:var(--font-mono);font-size:28px;font-weight:800;color:var(--accent);letter-spacing:2px;margin-top:4px;">${pc.code}</div>
          </div>
          <p class="ja" style="font-weight:700;margin:0 0 10px;">${t(pc.promptJa, pc.promptVi, pc.promptEn)}</p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${pc.opts.map((o, idx) => optHtml('data-phonans', idx, ph.picked === null ? '' : o.ok ? 'correct' : (ph.picked === idx ? 'wrong' : ''), ph.picked !== null, o.txt, idx)).join('')}
          </div>
          ${ph.picked !== null ? `
            <div class="alert ${pc.opts[ph.picked].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:10px;">${t(pc.expJa, pc.expVi, pc.expEn)}</div>
            <button class="btn btn-sm btn-primary" id="phon-next">${nextLabel(ph)}</button>
          ` : ''}
        </div>
        `}
        <div class="card">
          <div class="card-title"><span class="ja">🔤 ${t('世界共通フォネティックコード表 (クリックで発音)', 'Bảng ICAO Phonetic Code (Click để nghe phát âm)', 'ICAO Phonetic Alphabet (Click to Speak)')}</span></div>
          <div class="ops-phon-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:6px;max-height:460px;overflow-y:auto;">
            ${ICAO_PHONETIC_CODE.map(([ch, word, kana]) => `
              <button class="btn btn-sm" data-phon="${kana}" style="justify-content:space-between;padding:6px 8px;height:auto;">
                <strong style="font-family:var(--font-mono);color:var(--accent);">${ch}</strong>
                <span style="font-size:11.5px;">${word}</span>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    document.getElementById('mca-mode-radio').onclick = () => { opsState.mcaMode = 'radio'; renderFieldDrillsModule(); };
    document.getElementById('mca-mode-phon').onclick = () => { opsState.mcaMode = 'phonetic'; renderFieldDrillsModule(); };
    mount.querySelectorAll('[data-mca]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.mca);
        opsState.mcaChosen = idx;
        if (st.opts[idx].ok) a3dAudio.playChirp(); else a3dAudio.playBeep(360, 0.2);
        renderFieldDrillsModule();
      };
    });
    const mcan = document.getElementById('mca-next');
    if (mcan) mcan.onclick = () => {
      opsState.mcaIdx = (opsState.mcaIdx + 1) % NGO_MCA_RADIO_DRILLS.length;
      if (opsState.mcaIdx === 0) reshuffleOptions(NGO_MCA_RADIO_DRILLS, 'opts');
      opsState.mcaChosen = null;
      renderFieldDrillsModule();
    };
    mount.querySelectorAll('[data-phonans]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.phonans), ok = pc.opts[idx].ok;
        if (!answerRound(ph, idx, ok)) return;
        if (ok) { a3dAudio.playChirp(); saveBest('opsBestPhonetic', ph.score); } else a3dAudio.playBeep(360, 0.2);
        renderFieldDrillsModule();
      };
    });
    const phn = document.getElementById('phon-next');
    if (phn) phn.onclick = () => { if (roundIsLast(ph)) reshuffleOptions(PHONETIC_CHALLENGES, 'opts'); nextInRound(ph); renderFieldDrillsModule(); };
    mount.querySelectorAll('[data-phon]').forEach(b => { b.onclick = () => speakJapaneseTerm(b.dataset.phon); });
  } else if (opsState.subtab === 'ngoguide') {
    const ref = NGO_QUICK_REFERENCE;
    mount.innerHTML = tabsHtml + `
      <div class="workspace-grid">
        <div class="card">
          <div class="card-title"><span class="ja">⚡ ${t('NGOセントレア 制限速度一覧（7区分）', 'Bảng 7 Mức Tốc độ Giới hạn NGO Centrair', 'NGO Centrair 7-Tier Speed Limits')}</span></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>${t('区域・条件', 'Khu vực / Điều kiện', 'Area / Condition')}</th><th>${t('制限速度', 'Tốc độ', 'Limit')}</th><th>${t('要点', 'Lưu ý', 'Key Rule')}</th></tr></thead>
              <tbody>
                ${ref.speeds.map(s => `
                  <tr>
                    <td class="ja" style="font-weight:600;">${t(s.areaJa, s.areaVi, s.areaEn)}</td>
                    <td style="font-family:var(--font-mono);font-weight:800;color:var(--accent);white-space:nowrap;">${s.limit}</td>
                    <td class="ja" style="font-size:12px;">${t(s.noteJa, s.noteVi, s.noteEn)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span class="ja">🪪 ${t('制限区域立入証（5色のパス）', '5 Loại Màu Thẻ Ra Vào Khu Hạn Chế', '5 Restricted Area Pass Colors')}</span></div>
          <div style="margin-bottom:10px;">${renderNgoVisualSvg('ngo_pass_colors', t)}</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${ref.passes.map(p => `
              <div style="padding:8px 10px;border-radius:8px;border-left:5px solid ${p.color};background:var(--surface-2);font-size:12.5px;">
                <div style="display:flex;justify-content:space-between;"><strong>${t(p.nameJa, p.nameVi, p.nameEn)}</strong><span class="badge badge-neutral">${p.issuer}</span></div>
                <div class="ja" style="color:var(--text-secondary);margin-top:2px;">${t(p.scopeJa, p.scopeVi, p.scopeEn)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
      <div class="workspace-grid" style="margin-top:14px;">
        <div class="card">
          <div class="card-title"><span class="ja">🛫 ${t('プッシュバック・自走アウト 6つの合図', '6 Dấu hiệu Pushback & Tàu bay tự chạy ra', '6 Indicators of Pushback & Self-Taxi-Out')}</span></div>
          <ol style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:13px;">
            ${ref.pushbackSigns.map(s => `<li class="ja">${t(s.ja, s.vi, s.en)}</li>`).join('')}
          </ol>
          <div style="margin-top:12px;">${renderNgoVisualSvg('ngo_front_priority', t)}</div>
        </div>
        <div class="card">
          <div class="card-title"><span class="ja">🚨 ${t(ref.coc.nameJa, ref.coc.nameVi, ref.coc.nameEn)}</span><span class="badge badge-danger">${ref.coc.tel}</span></div>
          <ul style="margin:0 0 12px;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12.5px;">
            ${t(ref.coc.itemsJa, ref.coc.itemsVi, ref.coc.itemsEn).map(it => `<li class="ja">${it}</li>`).join('')}
          </ul>
          <div>${renderNgoVisualSvg('ngo_ils_sign', t)}</div>
        </div>
      </div>
    `;
  } else if (opsState.subtab === 'marshal') {
    const mr = opsState.marshal;
    const sig = OPS_MARSHALLING_SIGNALS[roundIndex(mr)];
    if (!mr.opts) mr.opts = shuffled([sig, ...pickDistractors(OPS_MARSHALLING_SIGNALS, [sig], 3)]);

    mount.innerHTML = tabsHtml + `
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <button class="btn btn-sm ${opsState.marshalMode === 'study' ? 'btn-primary' : ''}" id="m-mode-study">${t('学習カード', 'Thẻ học trực quan', 'Study Cards')}</button>
        <button class="btn btn-sm ${opsState.marshalMode === 'drill' ? 'btn-primary' : ''}" id="m-mode-drill">${t('瞬時判別ドリル', 'Bài tập phản xạ', 'Reflex Drill')}</button>
      </div>
      ${opsState.marshalMode === 'study' ? `
        <div class="ops-cards-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:12px;">
          ${OPS_MARSHALLING_SIGNALS.map(s => `
            <div class="card" style="margin-bottom:0;">
              <div style="margin-bottom:8px;">${renderQuizVisualSvg(s.id)}</div>
              <div style="font-weight:700;font-size:13.5px;color:var(--accent);">${t(s.ja, s.vi, s.en)}</div>
              <div class="ja" style="font-size:12px;color:var(--text-secondary);margin-top:4px;">${t(s.descJa, s.descVi, s.descEn || s.en)}</div>
              <button class="btn btn-sm" style="margin-top:8px;" data-speak="${s.ja}">🔊 JA</button>
            </div>
          `).join('')}
        </div>
      ` : `
        <div class="workspace-grid">
          <div class="card">
            <div class="card-title"><span class="ja">${t('合図の意味を選択', 'Chọn ý nghĩa tín hiệu', 'Select the signal meaning')}</span></div>
            <div style="margin:12px 0;">${renderQuizVisualSvg(sig.id)}</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${mr.opts.map(o => optHtml('data-mans', o.id, mr.picked === null ? '' : o.id === sig.id ? 'correct' : (o.id === mr.picked ? 'wrong' : ''), mr.picked !== null, t(o.ja, o.vi, o.en))).join('')}
            </div>
            ${mr.picked !== null ? `<div class="alert ${mr.picked === sig.id ? 'alert-ok' : 'alert-danger'}" style="margin-top:10px;">${t(sig.descJa, sig.descVi, sig.descEn || sig.en)}</div><button class="btn btn-sm btn-primary" id="m-next">${nextLabel(mr)}</button>` : ''}
          </div>
          ${scoreCard(t('手信号スコア', 'Điểm tín hiệu tay', 'Signal score'), mr, appState.opsBestMarshal,
            appState.activeShift ? `<p class="ta-gantt-note">${t(`シフト任務：${Math.min(5, opsState.marshalShiftCount)}/5 合図`, `Nhiệm vụ trong ca: ${Math.min(5, opsState.marshalShiftCount)}/5 tín hiệu`, `Shift task: ${Math.min(5, opsState.marshalShiftCount)}/5 signals`)}</p>` : '')}
        </div>
      `}
    `;
    document.getElementById('m-mode-study').onclick = () => { opsState.marshalMode = 'study'; renderFieldDrillsModule(); };
    document.getElementById('m-mode-drill').onclick = () => { opsState.marshalMode = 'drill'; opsState.marshal = newRound(OPS_MARSHALLING_SIGNALS.length); renderFieldDrillsModule(); };
    mount.querySelectorAll('[data-speak]').forEach(b => { b.onclick = () => speakJapaneseTerm(b.dataset.speak); });
    mount.querySelectorAll('[data-mans]').forEach(b => {
      b.onclick = () => {
        const ok = b.dataset.mans === sig.id;
        if (!answerRound(mr, b.dataset.mans, ok)) return;
        if (ok) saveBest('opsBestMarshal', mr.score);
        // T06c #4: Require 5-signal sequence before completing shift marshaller task (score = % correct)
        opsState.marshalShiftCount = (opsState.marshalShiftCount || 0) + 1;
        if (ok) opsState.marshalShiftCorrect = (opsState.marshalShiftCorrect || 0) + 1;
        if (opsState.marshalShiftCount >= 5) {
          const pct = Math.round((opsState.marshalShiftCorrect / 5) * 100);
          const errs = 5 - opsState.marshalShiftCorrect;
          if (typeof window !== 'undefined' && window.__reportShiftTaskResult) {
            window.__reportShiftTaskResult('ops', 'marshal', pct, errs, null);
          }
          opsState.marshalShiftCount = 0;
          opsState.marshalShiftCorrect = 0;
        }
        renderFieldDrillsModule();
      };
    });
    const mn = document.getElementById('m-next');
    if (mn) mn.onclick = () => { nextInRound(mr); renderFieldDrillsModule(); };
  } else if (opsState.subtab === 'pushback') {
    const st = OPS_PUSHBACK_STEPS[opsState.pbStepIdx];
    mount.innerHTML = tabsHtml + `
      <div class="workspace-grid">
        <div class="card">
          <div class="card-title"><span class="ja">${t(st.phaseJa, st.phaseVi, st.phaseEn)}</span><span class="badge badge-accent">STEP ${st.step}/5</span></div>
          <div class="radio-bar" style="margin-bottom:12px;"><span class="radio-dot"></span><strong style="color:#38BDF8;">[INTERCOM]</strong><span>${st.pilotLine}</span></div>
          <p class="ja" style="font-weight:600;margin:0 0 10px;">${t(st.qJa, st.qVi, st.qEn)}</p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${st.opts.map((o, idx) => {
              let cls = '';
              if (opsState.pbChosen !== null) cls = o.ok ? 'correct' : (opsState.pbChosen === idx ? 'wrong' : '');
              return `<button class="quiz-opt ${cls}" data-pb="${idx}" ${opsState.pbChosen !== null ? 'disabled' : ''}>${String.fromCharCode(65 + idx)}. ${t(o.ja, o.vi, o.en)}</button>`;
            }).join('')}
          </div>
          ${opsState.pbChosen !== null ? `<div class="alert ${st.opts[opsState.pbChosen].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:10px;">${t(st.expJa, st.expVi, st.expEn)}</div><button class="btn btn-sm btn-primary" id="pb-next">${opsState.pbStepIdx < 4 ? t('次へ →', 'Bước tiếp →', 'Next Step →') : t('最初から', 'Làm lại', 'Restart')}</button>` : ''}
        </div>
        <div class="card">
          <div class="card-title"><span>${t('プッシュバック手順', 'Quy trình Pushback', 'Pushback Intercom Flow')}</span></div>
          ${OPS_PUSHBACK_STEPS.map((s, i) => `<div class="timeline-item ${i < opsState.pbStepIdx ? 'done' : ''}" style="margin-bottom:6px;padding:8px 10px;"><div class="timeline-step-num">${s.step}</div><div style="font-size:12.5px;">${t(s.phaseJa, s.phaseVi, s.phaseEn)}</div></div>`).join('')}
        </div>
      </div>
    `;
    mount.querySelectorAll('[data-pb]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.pb);
        opsState.pbChosen = idx;
        if (st.opts[idx].ok) {
          opsState.pbScore += 1;
          a3dAudio.playChirp();
          // Đạt khi trả lời đúng ít nhất 4/5 bước trong cùng một lượt, không chỉ bước cuối
          if (opsState.pbStepIdx === 4 && opsState.pbScore >= 4) { appState.opsPushbackDone = true; saveState(); }
        }
        if (opsState.pbStepIdx === 4 && typeof window !== 'undefined' && window.__reportShiftTaskResult) {
          window.__reportShiftTaskResult('ops', 'pushback', Math.round((opsState.pbScore / 5) * 100), st.opts[idx].ok ? 0 : 1, null);
        }
        renderFieldDrillsModule();
      };
    });
    const pn = document.getElementById('pb-next');
    if (pn) pn.onclick = () => {
      if (opsState.pbStepIdx < 4) opsState.pbStepIdx += 1;
      else { opsState.pbStepIdx = 0; opsState.pbScore = 0; reshuffleOptions(OPS_PUSHBACK_STEPS, 'opts'); }
      opsState.pbChosen = null;
      renderFieldDrillsModule();
    };
  } else if (opsState.subtab === 'paxbag') {
    const pr = opsState.pax;
    const px = PAX_COUNTER_DRILLS[roundIndex(pr)];
    mount.innerHTML = tabsHtml + `
      <div class="workspace-grid">
        <div class="card">
          <div class="card-title"><span class="ja">🧳 ${caseTitle(px)}</span></div>
          <div class="alert alert-info" style="margin-bottom:12px;font-size:13px;">${t(px.sitJa, px.sitVi, px.sitEn)}</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${px.opts.map((o, idx) => optHtml('data-paxans', idx, pr.picked === null ? '' : o.ok ? 'correct' : (pr.picked === idx ? 'wrong' : ''), pr.picked !== null, t(o.ja, o.vi, o.en), idx)).join('')}
          </div>
          ${pr.picked !== null ? `
            <div class="alert ${px.opts[pr.picked].ok ? 'alert-ok' : 'alert-danger'}" style="margin-top:10px;">${t(px.expJa, px.expVi, px.expEn)}</div>
            <button class="btn btn-sm btn-primary" id="pax-next">${nextLabel(pr)}</button>
          ` : ''}
        </div>
        ${scoreCard(t('旅客・手荷物スコア', 'Điểm quầy khách & hành lý', 'Passenger & baggage score'), pr, appState.opsBestPaxCounter,
          `<ul class="drill-list">${PAX_COUNTER_DRILLS.map((c, i) => { const pos = pr.order.indexOf(i); return `<li class="${pos < pr.i || (pos === pr.i && pr.picked !== null) ? 'done' : pos === pr.i ? 'cur' : ''}">${caseTitle(c)}</li>`; }).join('')}</ul>`)}
      </div>
    `;
    mount.querySelectorAll('[data-paxans]').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.paxans), ok = px.opts[idx].ok;
        if (!answerRound(pr, idx, ok)) return;
        if (ok) { a3dAudio.playChirp(); saveBest('opsBestPaxCounter', pr.score); } else a3dAudio.playBeep(360, 0.2);
        renderFieldDrillsModule();
      };
    });
    const pxn = document.getElementById('pax-next');
    if (pxn) pxn.onclick = () => { if (roundIsLast(pr)) reshuffleOptions(PAX_COUNTER_DRILLS, 'opts'); nextInRound(pr); renderFieldDrillsModule(); };
  } else {
    const cats = [
      ['all', t('すべて', 'Tất cả', 'All')],
      ['ramp', t('ランプ・GSE', 'Sân đỗ & GSE', 'Ramp & GSE')],
      ['wb', 'W&B'],
      ['cargo', t('貨物・DGR', 'Hàng hóa & DGR', 'Cargo & DGR')],
      ['pax', t('旅客', 'Hành khách', 'Passengers')],
      ['safety', t('安全・NGO運転', 'An toàn & NGO', 'Safety & NGO')]
    ];
    mount.innerHTML = tabsHtml + `
      <div class="card">
        <div class="card-title"><span class="ja">${t('日・英・越 航空用語辞典', 'Từ điển hàng không Nhật · Anh · Việt', 'Aviation dictionary JA · EN · VI')}</span><span class="badge badge-accent" id="ops-dict-count"></span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <input type="search" id="ops-dict-search" value="${escapeHtml(opsState.dictQuery)}" placeholder="${t('日本語・読み・英語・ベトナム語で検索', 'Tìm bằng tiếng Nhật, Kana, Anh hoặc Việt', 'Search in Japanese, kana, English or Vietnamese')}" autocomplete="off" style="flex:1;min-width:220px;" />
          <div class="h-scroll-row" style="display:flex;gap:4px;flex-wrap:wrap;">${cats.map(([id, lbl]) => `<button class="btn btn-sm ${opsState.dictCat === id ? 'btn-primary' : ''}" data-dcat="${id}">${lbl}</button>`).join('')}</div>
        </div>
        <div class="table-wrap" style="max-height:520px;overflow-y:auto;">
          <table><thead><tr><th>日本語 / 読み</th><th>English</th><th>Tiếng Việt</th><th>🔊</th></tr></thead><tbody id="ops-dict-body"></tbody></table>
        </div>
      </div>
    `;
    // Chỉ vẽ lại danh sách kết quả: giữ nguyên ô tìm để gõ tiếng Nhật / tiếng Việt có dấu không bị ngắt giữa chừng
    const plain = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').normalize('NFC');
    const fillDict = () => {
      const q = (opsState.dictQuery || '').trim().toLowerCase(), qp = plain(q);
      const rows = FULL_DICTIONARY.filter(d => (opsState.dictCat === 'all' || d.cat === opsState.dictCat)
        && (!q || d.ja.toLowerCase().includes(q) || d.kana.includes(q) || d.en.toLowerCase().includes(q) || plain(d.vi).includes(qp)));
      document.getElementById('ops-dict-count').textContent = t(`${rows.length}語`, `${rows.length} từ`, `${rows.length} terms`);
      document.getElementById('ops-dict-body').innerHTML = rows.map(d => `<tr><td><strong class="ja">${d.ja}</strong><div style="font-size:12px;color:var(--text-muted);">${d.kana}</div></td><td style="font-size:13px;">${d.en}</td><td>${d.vi}</td><td><button class="btn btn-sm" data-speak="${escapeHtml(d.ja)}" aria-label="${t('読み上げ', 'Nghe', 'Listen')}">🔊</button></td></tr>`).join('')
        || `<tr><td colspan="4" style="padding:18px;color:var(--text-secondary);">${t('該当する用語がありません。', 'Không có từ nào khớp.', 'No matching terms.')}</td></tr>`;
    };
    fillDict();
    const inp = document.getElementById('ops-dict-search');
    inp.oninput = () => { opsState.dictQuery = inp.value; fillDict(); };
    document.getElementById('ops-dict-body').onclick = e => { const b = e.target.closest('[data-speak]'); if (b) speakJapaneseTerm(b.dataset.speak); };
    mount.querySelectorAll('[data-dcat]').forEach(b => { b.onclick = () => { opsState.dictCat = b.dataset.dcat; renderFieldDrillsModule(); }; });
  }

  mount.querySelectorAll('[data-ost]').forEach(b => { b.onclick = () => { opsState.subtab = b.dataset.ost; renderFieldDrillsModule(); }; });
}
