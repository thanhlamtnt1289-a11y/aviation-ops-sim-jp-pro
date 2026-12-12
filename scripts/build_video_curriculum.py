#!/usr/bin/env python3
"""
Generate complete Video-Recording Exam-Solving Curriculum (Markdown + Print-PDF/Teleprompter HTML)
directly from the app's bilingual quiz banks:
  - src/data/quizBank.js     (Tokutei Ginou 1: 118 questions -> 9 episodes)
  - src/data/quizBankTg2.js  (Tokutei Ginou 2:  60 questions -> 6 episodes)
Total: 15 episodes, 178 questions, 100% coverage.

Outputs under docs/video-curriculum/:
  - 00-MUC-LUC-VA-HUONG-DAN-QUAY.md
  - episodes/T01-*.md ... T15-*.md
  - print-html/index.html + T01-*.html ... T15-*.html (optimized for A4 PDF export & live screen-recording)
"""
import html
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from video_glossary_visuals import CUSTOM_SVGS, EXTRA_TERMS, resolve_visual_key
from video_kanji_and_details import KANJI_DICT, KANJI_WORDS, get_deep_detail

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "docs" / "video-curriculum"
EP_DIR = OUT_DIR / "episodes"
HTML_DIR = OUT_DIR / "print-html"
JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"

# 1. Extract exact JSON from JS modules via jsc (zero regex parsing errors!)
dump_js = """
import { QUIZ_BANK, renderQuizVisualSvg } from './src/data/quizBank.js';
import { QUIZ_BANK_TG2 } from './src/data/quizBankTg2.js';
import { OPS_DICTIONARY } from './src/data/dictionary.js';
const visKeys = [...new Set(QUIZ_BANK.map(q => q.visual).filter(Boolean))];
const visuals = {};
for (const k of visKeys) {
  visuals[k] = renderQuizVisualSvg(k);
}
print(JSON.stringify({ tg1: QUIZ_BANK, tg2: QUIZ_BANK_TG2, dictionary: OPS_DICTIONARY, visuals }));
"""
raw = subprocess.check_output([JSC, "-m", "-e", dump_js], cwd=str(ROOT)).decode("utf-8")
data = json.loads(raw)
tg1 = data["tg1"]
tg2 = data["tg2"]
APP_DICTIONARY = data["dictionary"]
ALL_VISUALS = {**data["visuals"], **CUSTOM_SVGS}

by_topic_1 = {}
for q in tg1:
    by_topic_1.setdefault(q["topic"], []).append(q)

by_topic_2 = {}
for q in tg2:
    by_topic_2.setdefault(q["topic"], []).append(q)

EPISODES = [
    # --- TOKUTEI 1 (9 episodes, 118 questions) ---
    {
        "code": "T01", "level": "Tokutei 1", "slug": "T01-TG1-turnaround-p1",
        "title": "Turnaround & GSE — Phần 1: Tiếp cận tàu bay, chèn bánh & an toàn bãi đỗ",
        "titleJa": "ターンアラウンド・GSE①：機体接近・輪止め・スポット安全",
        "hook": "Chào các bạn! Hôm nay chúng ta mở màn chuỗi giải đề Tokutei Hàng không (Ground Handling) với 15 câu nền tảng nhất về Turnaround và an toàn bãi đỗ. Đây là phần ra thi cực nhiều vì liên quan trực tiếp đến sinh mạng và an toàn tàu bay. Các bạn chuẩn bị giấy bút, mỗi câu mình dừng 3 giây để các bạn tự chọn trước nhé!",
        "cta": "Vừa rồi là 15 câu đầu tiên của phần Turnaround & GSE! Bạn làm đúng bao nhiêu trên 15 câu? Bình luận điểm số bên dưới và đón xem Tập 02 về tín hiệu Marshaller và xe mặt đất nhé!",
        "questions": by_topic_1["turnaround"][:15],
    },
    {
        "code": "T02", "level": "Tokutei 1", "slug": "T02-TG1-turnaround-p2",
        "title": "Turnaround & GSE — Phần 2: Marshaller, PBB, kéo đẩy & vận hành GSE",
        "titleJa": "ターンアラウンド・GSE②：マーシャリング・PBB・プッシュバック",
        "hook": "Chào mừng các bạn quay lại Tập 02! Hôm nay mình giải nốt 15 câu phần Turnaround & GSE — tập trung vào tín hiệu tay Marshaller, cầu ống lồng PBB, quy trình Pushback và các loại xe chuyên dụng. Có rất nhiều câu kèm hình minh họa dễ nhầm, cùng phân tích kỹ từng đáp án nhé!",
        "cta": "Xong trọn bộ 30 câu Turnaround & GSE rồi! Nhớ bấm Lưu video để ôn lại trước ngày thi, hẹn gặp bạn ở Tập 03 — Dịch vụ Hành khách!",
        "questions": by_topic_1["turnaround"][15:],
    },
    {
        "code": "T03", "level": "Tokutei 1", "slug": "T03-TG1-pax",
        "title": "Dịch vụ Hành khách (Passenger Service) — Trọn bộ 14 câu",
        "titleJa": "旅客サービス（チェックイン・搭乗・特別配慮）全14問",
        "hook": "Tập 03 hôm nay là trọn bộ 14 câu phần Dịch vụ Hành khách: thủ tục check-in, hành lý ký gửi, hỗ trợ khách đặc biệt (xe lăn, trẻ em đi một mình) và xử lý boarding. Phần này nhiều từ vựng tiếng Nhật chuyên ngành, mình sẽ chỉ mẹo bắt từ khóa cực nhanh!",
        "cta": "14 câu phần Hành khách đã xong gọn! Tập sau (Tập 04) chúng ta bước sang phần nặng ký nhất đề thi: Hàng hóa, ULD & Hàng nguy hiểm DGR!",
        "questions": by_topic_1["pax"],
    },
    {
        "code": "T04", "level": "Tokutei 1", "slug": "T04-TG1-cargo-p1",
        "title": "Hàng hóa, ULD & DGR — Phần 1: Phân loại ULD, xếp tải & chằng buộc",
        "titleJa": "貨物・ULD・危険物①：ULD規格・積付・ネット固定",
        "hook": "Bước sang Tập 04 — phần Hàng hóa & ULD (36 câu, chia 3 tập cho dễ học). Trong tập 1 này, mình giải 12 câu đầu về các mã thùng AKE/PMC, kiểm tra thùng hư hỏng, lưới chằng buộc và nguyên tắc xếp hàng an toàn!",
        "cta": "Kết thúc 12 câu đầu phần Hàng hóa! Bạn nhớ phân biệt kỹ AKE (container) với PMC (pallet) nhé. Hẹn gặp bạn ở Tập 05 chuyên sâu về Hàng nguy hiểm DGR!",
        "questions": by_topic_1["cargo"][:12],
    },
    {
        "code": "T05", "level": "Tokutei 1", "slug": "T05-TG1-cargo-p2",
        "title": "Hàng hóa, ULD & DGR — Phần 2: Hàng nguy hiểm (DGR), nhãn dán & cách ly",
        "titleJa": "貨物・ULD・危険物②：危険物分類・ラベル・隔離ルール",
        "hook": "Tập 05 là phần cực kỳ quan trọng: 12 câu về Hàng nguy hiểm (DGR), bảng phân loại 9 nhóm, nhãn dán, pin Lithium và quy tắc cách ly hàng hóa. Chỉ cần thuộc mẹo từ khóa trong tập này là bạn ăn trọn điểm phần DGR!",
        "cta": "Rất tuyệt! Bạn đã nắm chắc khung DGR cơ bản. Cùng sang Tập 06 để xử lý nốt 12 câu cuối phần Hàng hóa nhé!",
        "questions": by_topic_1["cargo"][12:24],
    },
    {
        "code": "T06", "level": "Tokutei 1", "slug": "T06-TG1-cargo-p3",
        "title": "Hàng hóa, ULD & DGR — Phần 3: Hàng đặc biệt, động vật sống & thực chiến",
        "titleJa": "貨物・ULD・危険物③：特殊貨物・生動物・現場対応",
        "hook": "Tập 06 khép lại 36 câu phần Hàng hóa với 12 câu thực chiến về hàng tươi sống, đá khô (Dry Ice), động vật sống (AVI) và xử lý bất thường trong kho hàng sân bay!",
        "cta": "Chúc mừng bạn đã hoàn thành 100% 36 câu phần Hàng hóa! Tập 07 tiếp theo là phần ai cũng ngại nhưng cực dễ lấy điểm nếu biết công thức: Weight & Balance!",
        "questions": by_topic_1["cargo"][24:],
    },
    {
        "code": "T07", "level": "Tokutei 1", "slug": "T07-TG1-wb",
        "title": "Trọng lượng & Trọng tâm (Weight & Balance) — Trọn bộ 14 câu",
        "titleJa": "重量重心計算（W&B：MAC・トリム・制限重量）全14問",
        "hook": "Đừng sợ phần Weight & Balance! Trong Tập 07 này, mình sẽ giải trọn bộ 14 câu W&B (MTOW, MZFW, CG, %MAC, hậu quả lệch mũi/lệch đuôi) theo cách trực quan nhất — không cần giỏi toán vẫn hiểu bản chất 100%!",
        "cta": "14 câu Weight & Balance thực ra rất logic phải không nào? Tập 08 & 09 sẽ là 24 câu Pháp luật & An toàn sân đỗ (SMS/FOD) để khép lại trọn bộ Tokutei 1!",
        "questions": by_topic_1["wb"],
    },
    {
        "code": "T08", "level": "Tokutei 1", "slug": "T08-TG1-safety-p1",
        "title": "Pháp luật & An toàn sân đỗ (SMS/FOD) — Phần 1: Luật lái xe & quy tắc đường sân đỗ",
        "titleJa": "法令・安全①：制限区域内車両運転・優先ルール・速度制限",
        "hook": "Tập 08 bước vào phần Pháp luật & An toàn — 12 câu đầu tập trung vào quy tắc lái xe trong khu vực hạn chế sân bay: giới hạn tốc độ 30/15 km/h, nhường đường máy bay, khu vực ERA/ABL và quy định kéo toa dolly!",
        "cta": "Nắm chắc luật lái xe sân đỗ không chỉ để đậu thi mà còn để đi làm ở Nhật an toàn tuyệt đối. Hẹn gặp bạn ở Tập 09 — tập cuối cùng của Tokutei 1!",
        "questions": by_topic_1["safety"][:12],
    },
    {
        "code": "T09", "level": "Tokutei 1", "slug": "T09-TG1-safety-p2",
        "title": "Pháp luật & An toàn sân đỗ (SMS/FOD) — Phần 2: FOD, Jet Blast & SMS",
        "titleJa": "法令・安全②：FOD対策・ジェットブラスト・SMS報告文化",
        "hook": "Chào mừng đến Tập 09 — 12 câu cuối cùng khép lại trọn bộ 118 câu Tokutei 1! Hôm nay chúng ta chốt gọn các câu về vật thể lạ FOD, vùng nguy hiểm Jet Blast, an toàn cháy nổ khi tra dầu và văn hóa báo cáo SMS!",
        "cta": "Chúc mừng bạn đã đi hết 118 câu Tokutei 1! Từ Tập 10 trở đi, chúng ta nâng cấp lên bộ 60 câu Tokutei 2 dành cho cấp tổ trưởng và nhân sự chuyên sâu!",
        "questions": by_topic_1["safety"][12:],
    },
    # --- TOKUTEI 2 (6 episodes, 60 questions) ---
    {
        "code": "T10", "level": "Tokutei 2", "slug": "T10-TG2-loadcontrol",
        "title": "Tokutei 2 — Load Control, LMC, Trim Sheet & NOTOC (12 câu)",
        "titleJa": "特定技能2号①：ロードコントロール・LMC・NOTOC（12問）",
        "hook": "Bắt đầu chuỗi Tokutei 2 nâng cao! Tập 10 gồm 12 câu tình huống thực tế về Load Control: xử lý thay đổi giờ chót LMC, sai lệch tải trọng, giới hạn sàn hầm hàng và biên bản NOTOC cho cơ trưởng!",
        "cta": "Xong 12 câu Load Control của Tokutei 2! Hẹn gặp bạn ở Tập 11 về kỹ năng quản lý nhóm và điều phối ca trực (Leadership)!",
        "questions": by_topic_2["tg2_loadcontrol"],
    },
    {
        "code": "T11", "level": "Tokutei 2", "slug": "T11-TG2-leadership",
        "title": "Tokutei 2 — Quản lý nhóm & Điều phối ca trực (Leadership · 10 câu)",
        "titleJa": "特定技能2号②：チーム統括・シフト管理・後輩指導（10問）",
        "hook": "Lên Tokutei 2 là bạn đã ở vai trò tổ trưởng / người điều phối hiện trường. Tập 11 giải 10 câu tình huống quản lý đội nhóm, phân công nhân lực giờ cao điểm, đào tạo nhân viên mới và xử lý áp lực đúng giờ (OTP)!",
        "cta": "10 câu Leadership đã xong — luôn nhớ nguyên tắc vàng của ngành hàng không: An toàn luôn đứng trên Đúng giờ (Safety First)! Hẹn bạn ở Tập 12 về SMS nâng cao!",
        "questions": by_topic_2["tg2_leadership"],
    },
    {
        "code": "T12", "level": "Tokutei 2", "slug": "T12-TG2-safety-sms",
        "title": "Tokutei 2 — Hệ thống Quản lý An toàn nâng cao (SMS & Just Culture · 10 câu)",
        "titleJa": "特定技能2号③：SMS・ジャストカルチャー・ヒヤリハット分析（10問）",
        "hook": "Tập 12 là 10 câu chuyên sâu về SMS (Safety Management System): mô hình lát phô mai Thụy Sĩ, Just Culture, phân tích Hiyari-Hatto và đánh giá rủi ro trước khi sự cố xảy ra!",
        "cta": "Xong Tập 12! Tập 13 tiếp theo cực kỳ thú vị: xử lý các tình huống bất thường (Irregular Ops) như hủy chuyến, hỏng máy bay AOG và chuyển hướng sân bay!",
        "questions": by_topic_2["tg2_safety_sms"],
    },
    {
        "code": "T13", "level": "Tokutei 2", "slug": "T13-TG2-irregular",
        "title": "Tokutei 2 — Xử lý tình huống bất thường (Irregular Ops · 10 câu)",
        "titleJa": "特定技能2号④：イレギュラー運航対応（遅延・欠航・ダイバート）（10問）",
        "hook": "Thực tế đi làm sân bay không phải lúc nào cũng êm đẹp — Tập 13 giải 10 câu Irregular Ops: đổi cửa gấp, máy bay hỏng kỹ thuật AOG, hành lý thất lạc sát giờ bay và phối hợp liên bộ phận khi delay dây chuyền!",
        "cta": "Bạn đã nắm chắc phản xạ xử lý Irregular Ops rồi! Tập 14 tiếp theo dành riêng cho thời tiết cực đoan và vận hành mùa đông ở Nhật!",
        "questions": by_topic_2["tg2_irregular"],
    },
    {
        "code": "T14", "level": "Tokutei 2", "slug": "T14-TG2-winter-wx",
        "title": "Tokutei 2 — Thời tiết xấu & Vận hành mùa đông (De-icing / Sét / Gió · 8 câu)",
        "titleJa": "特定技能2号⑤：悪天候・冬季運航（除防氷・雷・強風）（8問）",
        "hook": "Tập 14 gồm 8 câu về vận hành trong thời tiết khắc nghiệt tại sân bay Nhật: quy trình phun chống đóng băng De-icing/Anti-icing, Holdover Time, cảnh báo sét đánh trên sân đỗ và giới hạn gió giật của PBB/xe nâng!",
        "cta": "8 câu thời tiết xấu quá thực tế phải không? Hẹn gặp bạn ở Tập 15 — tập cuối cùng của cả bộ giáo trình 178 câu: Hàng nguy hiểm DGR nâng cao!",
        "questions": by_topic_2["tg2_winter_wx"],
    },
    {
        "code": "T15", "level": "Tokutei 2", "slug": "T15-TG2-dgr-advanced",
        "title": "Tokutei 2 — Hàng nguy hiểm nâng cao (DGR Advanced · 10 câu)",
        "titleJa": "特定技能2号⑥：危険物上級（リチウム電池・漏洩緊急対応）（10問）",
        "hook": "Chào mừng đến Tập 15 — tập cuối cùng khép lại trọn bộ 178 câu Tokutei 1 & 2! Hôm nay chúng ta chinh phục 10 câu DGR nâng cao: pin Lithium, quy trình khẩn cấp khi rò rỉ hóa chất, bảng ERG và trách nhiệm báo cáo cơ quan chức năng!",
        "cta": "Chúc mừng bạn đã hoàn thành trọn vẹn 15 tập — 178 câu hỏi Tokutei Hàng không (Ground Handling)! Chúc bạn ôn tập thật vững và đỗ kỳ thi với điểm số cao nhất!",
        "questions": by_topic_2["tg2_dgr_advanced"],
    },
]

LETTERS = ["A", "B", "C", "D"]

# Curated aviation / ground-handling overrides where macOS tokenizer may split compounds
# or pick non-domain readings. Matched longest-first before CFStringTokenizer runs.
AVIATION_FURIGANA_OVERRIDES = [
    ("防除氷", "ぼうじょひょう"),
    ("除防氷", "じょぼうひょう"),
    ("再着氷", "さいちゃくひょう"),
    ("除氷", "じょひょう"),
    ("防氷", "ぼうひょう"),
    ("雪氷", "せっぴょう"),
    ("着氷", "ちゃくひょう"),
    ("輪止め", "わどめ"),
    ("指差呼称", "しさこしょう"),
    ("頻出", "ひんしゅつ"),
    ("切離し", "きりはなし"),
    ("荷崩れ", "にくずれ"),
    ("生動物", "せいどうぶつ"),
    ("張出", "はりだし"),
    ("固縛", "こばく"),
    ("逸走", "いっそう"),
    ("積付", "つみつけ"),
    ("気流剥離", "きりゅうはくり"),
    ("特定技能", "とくていぎのう"),
    ("2号", "2ごう"),
    ("1号", "1ごう"),
    ("機長", "きちょう"),
    ("主脚", "しゅきゃく"),
    ("前脚", "ぜんきゃく"),
    ("搭乗橋", "とうじょうきょう"),
    ("風上", "かざかみ"),
    ("風下", "かざしも"),
    ("階段車", "かいだんしゃ"),
]

SWIFT_FURIGANA_SCRIPT = r"""
import Foundation

func isKanji(_ scalar: UnicodeScalar) -> Bool {
    let v = scalar.value
    return (0x4E00...0x9FFF).contains(v) || (0x3400...0x4DBF).contains(v) || v == 0x3005
}

func isHiragana(_ ch: Character) -> Bool {
    guard let s = ch.unicodeScalars.first, ch.unicodeScalars.count == 1 else { return false }
    return (0x3041...0x3096).contains(s.value) || s.value == 0x30FC
}

func toHiragana(_ latin: String) -> String {
    let m = NSMutableString(string: latin)
    CFStringTransform(m, nil, kCFStringTransformLatinHiragana, false)
    return (m as String).replacingOccurrences(of: "'", with: "")
}

func htmlEsc(_ s: String) -> String {
    var r = s.replacingOccurrences(of: "&", with: "&amp;")
    r = r.replacingOccurrences(of: "<", with: "&lt;")
    r = r.replacingOccurrences(of: ">", with: "&gt;")
    r = r.replacingOccurrences(of: "\"", with: "&quot;")
    return r
}

func makeRuby(_ surface: String, _ reading: String) -> String {
    if reading.isEmpty || reading == surface {
        return htmlEsc(surface)
    }
    let sChars = Array(surface)
    let rChars = Array(reading)
    var prefix = 0
    while prefix < sChars.count && prefix < rChars.count && isHiragana(sChars[prefix]) && sChars[prefix] == rChars[prefix] {
        prefix += 1
    }
    var sEnd = sChars.count
    var rEnd = rChars.count
    while sEnd > prefix && rEnd > prefix && isHiragana(sChars[sEnd - 1]) && sChars[sEnd - 1] == rChars[rEnd - 1] {
        sEnd -= 1
        rEnd -= 1
    }
    let pre = String(sChars[0..<prefix])
    let core = String(sChars[prefix..<sEnd])
    let readCore = String(rChars[prefix..<rEnd])
    let suf = String(sChars[sEnd..<sChars.count])
    if core.isEmpty || readCore.isEmpty || core == readCore {
        return htmlEsc(surface)
    }
    return htmlEsc(pre) + "<ruby>" + htmlEsc(core) + "<rt>" + htmlEsc(readCore) + "</rt></ruby>" + htmlEsc(suf)
}

struct Payload: Decodable {
    let texts: [String]
    let overrides: [[String]]
}

let inputData = FileHandle.standardInput.readDataToEndOfFile()
let payload = try! JSONDecoder().decode(Payload.self, from: inputData)
let overrides = payload.overrides.sorted { $0[0].count > $1[0].count }
let locale = Locale(identifier: "ja_JP") as CFLocale

func tokenizePiece(_ text: String) -> String {
    if text.isEmpty { return "" }
    let ns = text as NSString
    let tok = CFStringTokenizerCreate(nil, text as CFString, CFRangeMake(0, ns.length), kCFStringTokenizerUnitWord, locale)
    var out = ""
    var pos = 0
    while CFStringTokenizerAdvanceToNextToken(tok) != [] {
        let r = CFStringTokenizerGetCurrentTokenRange(tok)
        if r.location > pos {
            out += htmlEsc(ns.substring(with: NSRange(location: pos, length: r.location - pos)))
        }
        let surface = ns.substring(with: NSRange(location: r.location, length: r.length))
        let hasK = surface.unicodeScalars.contains(where: isKanji)
        if hasK, let latin = CFStringTokenizerCopyCurrentTokenAttribute(tok, kCFStringTokenizerAttributeLatinTranscription) as? String {
            let hira = toHiragana(latin)
            out += makeRuby(surface, hira)
        } else {
            out += htmlEsc(surface)
        }
        pos = r.location + r.length
    }
    if pos < ns.length {
        out += htmlEsc(ns.substring(from: pos))
    }
    return out
}

func annotate(_ text: String) -> String {
    // Split text around glossary overrides (longest-first) so domain compounds stay intact
    var segments: [(String, String?)] = [(text, nil)]
    for pair in overrides {
        let term = pair[0]
        let read = pair[1]
        var nextSegments: [(String, String?)] = []
        for (seg, fixed) in segments {
            if fixed != nil || !seg.contains(term) {
                nextSegments.append((seg, fixed))
                continue
            }
            var remaining = seg
            while let range = remaining.range(of: term) {
                let before = String(remaining[..<range.lowerBound])
                if !before.isEmpty { nextSegments.append((before, nil)) }
                nextSegments.append((term, read))
                remaining = String(remaining[range.upperBound...])
            }
            if !remaining.isEmpty { nextSegments.append((remaining, nil)) }
        }
        segments = nextSegments
    }
    var result = ""
    for (seg, fixed) in segments {
        if let read = fixed {
            result += makeRuby(seg, read)
        } else {
            result += tokenizePiece(seg)
        }
    }
    return result
}

var map: [String: String] = [:]
for t in payload.texts {
    map[t] = annotate(t)
}
let out = try! JSONSerialization.data(withJSONObject: map, options: [])
FileHandle.standardOutput.write(out)
"""

FURIGANA_CACHE = {}
GLOSSARY_ITEMS = {}
TERM_PATTERNS = []  # list of (compiled_regex, term_id, has_visual)


def _extract_aliases(item):
    aliases = list(item.get("aliases", []))
    ja = item["ja"]
    # Base Japanese before full-width parenthesis
    base = re.split(r"[（(／/＆&]", ja)[0].strip()
    if len(base) >= 2:
        aliases.append(base)
    # Parenthesized terms: e.g. （PBB）, （チョーク）, （MTOW）
    for m in re.findall(r"（([^）]+)）|\(([^)]+)\)", ja):
        inner = (m[0] or m[1]).strip()
        for part in re.split(r"[／/・,:：]", inner):
            p = part.strip()
            if len(p) >= 2 and not re.match(r"^[0-9]+", p):
                aliases.append(p)
    # Also pick clean English acronyms/phrases from en field if uppercase acronym
    for m in re.findall(r"\b[A-Z][A-Z0-9]{1,5}\b", item.get("en", "")):
        if m not in ("OK", "NG", "OR", "TO", "IN", "ON", "OF", "NO", "ID", "AC"):
            aliases.append(m)
    # Filter overly generic or noisy aliases
    skip = {"パス", "作業", "制限", "確認", "点検", "安全", "管理", "基準", "規定", "対応", "報告", "運転", "優先", "速度", "区域", "誘導", "車両", "離陸", "着陸", "TI"}
    cleaned = []
    for a in aliases:
        a = a.strip()
        if not a or a in skip:
            continue
        if re.match(r"^[A-Za-z0-9%\- ]+$", a) and len(a) < 2:
            continue
        if len(a) < 2:
            continue
        if a not in cleaned:
            cleaned.append(a)
    return cleaned


def build_glossary():
    all_raw = []
    for idx, d in enumerate(APP_DICTIONARY):
        vkey = resolve_visual_key(d["ja"], d.get("en", ""))
        all_raw.append({
            "id": f"D{idx + 1:03d}",
            "cat": d["cat"],
            "ja": d["ja"],
            "kana": d.get("kana", ""),
            "en": d.get("en", ""),
            "vi": d["vi"],
            "visual": vkey if vkey in ALL_VISUALS else None,
            "aliases": _extract_aliases(d),
        })
    for idx, d in enumerate(EXTRA_TERMS):
        vkey = d.get("visual")
        all_raw.append({
            "id": f"E{idx + 1:02d}",
            "cat": d["cat"],
            "ja": d["ja"],
            "kana": d.get("kana", ""),
            "en": d.get("en", ""),
            "vi": d["vi"],
            "visual": vkey if vkey in ALL_VISUALS else None,
            "aliases": _extract_aliases(d),
        })

    alias_to_id = {}
    for entry in all_raw:
        GLOSSARY_ITEMS[entry["id"]] = entry
        for al in entry["aliases"]:
            key = al.lower() if re.match(r"^[A-Za-z0-9%\- ]+$", al) else al
            # Prefer entries with visual diagrams if duplicate alias
            if key not in alias_to_id or (entry["visual"] and not GLOSSARY_ITEMS[alias_to_id[key]]["visual"]):
                alias_to_id[key] = entry["id"]

    # Sort longest-first so "最大無燃料重量" matches before "無燃料重量", "MTOW" before "TOW"
    pairs = []
    for entry in all_raw:
        for al in entry["aliases"]:
            key = al.lower() if re.match(r"^[A-Za-z0-9%\- ]+$", al) else al
            if alias_to_id.get(key) != entry["id"]:
                continue
            pairs.append((al, entry["id"], bool(entry["visual"])))
    pairs.sort(key=lambda x: len(x[0]), reverse=True)

    seen_al = set()
    for al, tid, has_vis in pairs:
        if al in seen_al:
            continue
        seen_al.add(al)
        if re.match(r"^[A-Za-z0-9%\- ]+$", al):
            # Word boundaries for Latin/acronym terms so "CG" or "HOT" never matches inside Vietnamese words
            flags = 0 if al.isupper() and len(al) <= 4 else re.IGNORECASE
            pat = re.compile(r"(?<![A-Za-z0-9])" + re.escape(al) + r"(?![A-Za-z0-9])", flags)
        else:
            pat = re.compile(re.escape(al))
        TERM_PATTERNS.append((pat, tid, has_vis))


def build_furigana_cache():
    unique_ja = set()
    for ep in EPISODES:
        unique_ja.add(ep["titleJa"])
        for q in ep["questions"]:
            unique_ja.add(q["qJa"])
            unique_ja.update(q["optsJa"])
            unique_ja.add(q["expJa"])
            for kw in extract_keywords(q):
                unique_ja.add(kw)
    for entry in GLOSSARY_ITEMS.values():
        unique_ja.add(entry["ja"])
    payload = {
        "texts": sorted(unique_ja),
        "overrides": [[k, v] for k, v in AVIATION_FURIGANA_OVERRIDES],
    }
    out = subprocess.check_output(
        ["swift", "-e", SWIFT_FURIGANA_SCRIPT],
        input=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
    )
    FURIGANA_CACHE.update(json.loads(out.decode("utf-8")))


def ruby_ja(text):
    return FURIGANA_CACHE.get(text, html.escape(str(text or "")))


_RUBY_UNIT_RE = re.compile(r"<ruby>(.*?)<rt>.*?</rt></ruby>|&[a-zA-Z#0-9]+;|.", re.DOTALL)


def linkify_ruby_html(ruby_html):
    """Wrap glossary terms inside already-ruby-annotated HTML without ever splitting <ruby> tags."""
    units = []  # list of (plain_text, html_piece, plain_start, plain_end)
    p_pos = 0
    for m in _RUBY_UNIT_RE.finditer(ruby_html):
        raw_piece = m.group(0)
        if raw_piece.startswith("<ruby>"):
            plain = html.unescape(m.group(1))
        elif raw_piece.startswith("&"):
            plain = html.unescape(raw_piece)
        else:
            plain = raw_piece
        units.append((plain, raw_piece, p_pos, p_pos + len(plain)))
        p_pos += len(plain)

    full_plain = "".join(u[0] for u in units)
    if not full_plain:
        return ruby_html

    # Map plain char index -> unit start / unit end boundary
    start_to_u = {u[2]: idx for idx, u in enumerate(units)}
    end_to_u = {u[3]: idx for idx, u in enumerate(units)}

    occupied = [False] * len(units)
    spans = []  # (u_start, u_end_inclusive, tid, has_vis)

    for pat, tid, has_vis in TERM_PATTERNS:
        for m in pat.finditer(full_plain):
            s, e = m.start(), m.end()
            if s not in start_to_u or e not in end_to_u:
                continue
            us, ue = start_to_u[s], end_to_u[e]
            if any(occupied[k] for k in range(us, ue + 1)):
                continue
            for k in range(us, ue + 1):
                occupied[k] = True
            spans.append((us, ue, tid, has_vis))

    if not spans:
        return ruby_html

    spans.sort(key=lambda x: x[0])
    out = []
    cur = 0
    for us, ue, tid, has_vis in spans:
        while cur < us:
            out.append(units[cur][1])
            cur += 1
        inner = "".join(units[k][1] for k in range(us, ue + 1))
        img_attr = ' data-img="1"' if has_vis else ""
        out.append(f'<span class="term" role="button" tabindex="0" data-term="{tid}"{img_attr}>{inner}</span>')
        cur = ue + 1
    while cur < len(units):
        out.append(units[cur][1])
        cur += 1
    return "".join(out)


def linkify_plain_html(text):
    return linkify_ruby_html(html.escape(str(text or "")))


def extract_keywords(q):
    """Extract concise Japanese + Vietnamese keywords from question & correct answer for teleprompter highlights."""
    kws = []
    # Pull parenthesized Japanese terms or technical uppercase acronyms (e.g., LMC, PBB, FOD, ERA, ULD, NOTOC, MTOW)
    for txt in (q["qJa"], q["optsJa"][q["ans"]], q["expJa"]):
        for m in re.findall(r"[A-Z]{2,6}(?:-[A-Z0-9]+)?", txt):
            if m not in kws and m not in ("OK", "NG"):
                kws.append(m)
        for m in re.findall(r"（([^）]{2,18})）", txt):
            if m not in kws:
                kws.append(m)
    return kws[:5]


def make_director_cue(q, idx_in_ep, total_in_ep):
    cues = ["Dừng 3 giây cho người xem chọn đáp án trước khi lật kết quả."]
    if q.get("visual"):
        cues.append(f"🖼️ Mở hình minh họa `{q['visual']}` trong app để chỉ trực tiếp trên màn hình.")
    if idx_in_ep == 0:
        cues.append("Nhịp mở màn chậm rãi, đọc rõ từ khóa tiếng Nhật trước rồi dịch nhanh.")
    elif idx_in_ep == total_in_ep - 1:
        cues.append("Câu chốt tập — nhấn mạnh tổng kết trước khi chuyển sang phần CTA cuối video.")
    return " ".join(cues)


def build_episode_md(ep):
    qs = ep["questions"]
    est_min = max(10, round(len(qs) * 1.25))
    lines = [
        f"# {ep['code']} · {ep['title']}",
        f"> **{ep['level']}** · {ruby_ja(ep['titleJa'])} · **{len(qs)} câu** · Thời lượng quay dự kiến: **~{est_min} phút**",
        "",
        "## 🎬 Lời mở đầu (Intro / Hook ~20–30 giây)",
        f"> \"{ep['hook']}\"",
        "",
        "---",
        "",
    ]
    for i, q in enumerate(qs):
        ans_letter = LETTERS[q["ans"]]
        kws = extract_keywords(q)
        kw_str = " · ".join(ruby_ja(k) for k in kws) if kws else "`Đọc kỹ yêu cầu câu hỏi`"
        cue = make_director_cue(q, i, len(qs))

        lines.append(f"## Câu {i + 1}/{len(qs)} (`{q['id']}`)")
        lines.append("")
        lines.append(f"**🇯🇵 Đề gốc:** {ruby_ja(q['qJa'])}")
        lines.append(f"**🇻🇳 Dịch nhanh:** {q['qVi']}")
        lines.append("")
        for oi, (oja, ovi) in enumerate(zip(q["optsJa"], q["optsVi"])):
            mark = " ✅" if oi == q["ans"] else ""
            lines.append(f"- **{LETTERS[oi]}.** {ruby_ja(oja)}  ")
            lines.append(f"  *{ovi}*{mark}")
        lines.append("")
        lines.append(f"**🔑 Từ khóa ăn điểm:** {kw_str}")
        lines.append(f"**✅ Đáp án đúng:** **{ans_letter}** — {q['optsVi'][q['ans']]}")
        lines.append("")
        lines.append("**🎙 Kịch bản giảng (đọc khi quay):**")
        lines.append(f"- **Chốt ý chính:** {q['expVi']}")
        lines.append(f"- **Giải thích tiếng Nhật (để học viên quen thuật ngữ):** {ruby_ja(q['expJa'])}")
        wrong_letters = [LETTERS[oi] for oi in range(len(q["optsVi"])) if oi != q["ans"]]
        lines.append(f"- **Mẹo loại trừ ({', '.join(wrong_letters)}):**")
        for oi in range(len(q["optsVi"])):
            if oi == q["ans"]:
                continue
            lines.append(f"  - *Loại {LETTERS[oi]}:* \"{q['optsVi'][oi]}\" — sai/không đúng ưu tiên an toàn hoặc quy chuẩn vận hành so với yêu cầu đề bài.")
        lines.append(f"- **🎬 Ghi chú quay:** {cue}")
        lines.append("")
        lines.append("---")
        lines.append("")

    lines.append("## 🏁 Lời kết tập (Outro & CTA ~15 giây)")
    lines.append(f"> \"{ep['cta']}\"")
    lines.append("")
    return "\n".join(lines)


HTML_CSS = """
:root {
  --bg: #f8fafc; --card: #ffffff; --ink: #0f172a; --muted: #475569;
  --accent: #0369a1; --ok-bg: #ecfdf5; --ok-bd: #10b981; --ok-ink: #065f46;
  --cue-bg: #fffbeb; --cue-bd: #f59e0b; --kw-bg: #e0f2fe; --border: #cbd5e1;
}
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Be Vietnam Pro", "Segoe UI", sans-serif; background: var(--bg); color: var(--ink); line-height: 1.55; font-size: 16px; }
body.font-lg { font-size: 19px; }
.toolbar { position: sticky; top: 0; z-index: 20; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px; background: #0f172a; color: #f8fafc; box-shadow: 0 2px 10px rgba(0,0,0,0.18); }
.toolbar a, .toolbar button, .toolbar select { appearance: none; border: 1px solid rgba(255,255,255,0.28); background: rgba(255,255,255,0.1); color: #fff; border-radius: 8px; padding: 7px 10px; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; }
.toolbar select { background: #1e293b; max-width: 210px; }
.toolbar select option { background: #0f172a; color: #fff; }
.toolbar button.active, .toolbar button.primary { background: #0284c7; border-color: #38bdf8; }
.toolbar button.stop-btn { background: #dc2626; border-color: #f87171; display: none; }
.toolbar button.stop-btn.show { display: inline-block; }
.toolbar .spacer { flex: 1; }
.wrap { max-width: 920px; margin: 18px auto 48px; padding: 0 16px; }
.ep-head { background: linear-gradient(135deg, #0f172a, #0c4a6e); color: #fff; border-radius: 14px; padding: 20px 24px; margin-bottom: 18px; }
.ep-head .badge { display: inline-block; background: #38bdf8; color: #082f49; font-weight: 800; font-size: 12px; padding: 3px 9px; border-radius: 99px; margin-bottom: 6px; }
.ep-head h1 { margin: 4px 0 6px; font-size: 1.45em; }
.ep-head .ja { opacity: 0.94; font-size: 0.96em; line-height: 2.05; }
.ep-head .ja rt { color: #7dd3fc; }
ruby { ruby-position: over; ruby-align: center; }
rt { font-size: 0.58em; font-weight: 600; color: #0369a1; letter-spacing: 0.02em; user-select: none; }
body.hide-ruby rt { display: none; }
.script-box { background: #eff6ff; border-left: 5px solid var(--accent); border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; }
.script-box h3 { margin: 0 0 6px; font-size: 0.95em; color: var(--accent); text-transform: uppercase; letter-spacing: 0.03em; }
.q-card { background: var(--card); border: 1.5px solid var(--border); border-radius: 14px; padding: 18px 20px; margin-bottom: 18px; break-inside: avoid; page-break-inside: avoid; }
.q-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; }
.q-num { font-weight: 800; color: var(--accent); font-size: 1.05em; }
.q-id { font-family: ui-monospace, monospace; font-size: 0.85em; color: var(--muted); background: #f1f5f9; padding: 2px 8px; border-radius: 6px; }
.q-tts-bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.tts-btn { appearance: none; border: 1px solid #bae6fd; background: #f0f9ff; color: #0369a1; border-radius: 7px; padding: 4px 9px; font-size: 12.5px; font-weight: 700; cursor: pointer; transition: background 0.14s, transform 0.1s; display: inline-flex; align-items: center; gap: 4px; vertical-align: middle; }
.tts-btn:hover { background: #bae6fd; }
.tts-btn.playing { background: #0284c7; color: #fff; border-color: #0284c7; }
.tts-btn.mini { padding: 2px 7px; font-size: 12px; margin-left: 8px; }
.tts-speaking { box-shadow: 0 0 0 2.5px #38bdf8 !important; background: #e0f2fe !important; border-radius: 9px; transition: box-shadow 0.15s, background 0.15s; }
.opt-row-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.opt-ja-txt { flex: 1; }
.q-ja { font-weight: 700; font-size: 1.08em; line-height: 2.1; margin-bottom: 6px; }
.q-vi { color: var(--muted); margin-bottom: 12px; }
.opts { list-style: none; padding: 0; margin: 0 0 12px; display: grid; gap: 7px; }
.opt { padding: 10px 12px 9px; border: 1px solid #e2e8f0; border-radius: 9px; background: #f8fafc; line-height: 2.05; }
.opt .lt { font-weight: 800; color: var(--accent); margin-right: 6px; }
.opt .vi { display: block; color: var(--muted); font-size: 0.92em; line-height: 1.45; margin-left: 22px; margin-top: 2px; }
.opt.correct { background: var(--ok-bg); border-color: var(--ok-bd); }
.opt.correct .lt { color: var(--ok-ink); }
.ans-block { margin-top: 10px; border-top: 1px dashed var(--border); padding-top: 10px; }
.kws { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.kw { background: var(--kw-bg); color: #075985; font-weight: 700; font-size: 0.85em; padding: 4px 8px 2px; border-radius: 6px; line-height: 1.9; }
.exp { background: var(--ok-bg); border-left: 4px solid var(--ok-bd); border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; }
.exp .ja { font-size: 0.92em; color: #065f46; margin-top: 6px; line-height: 2.05; }
.exp .ja rt { color: #047857; }
.cue { background: var(--cue-bg); border-left: 4px solid var(--cue-bd); border-radius: 8px; padding: 8px 12px; font-size: 0.9em; color: #78350f; }
.reveal-btn { display: none; margin-top: 8px; padding: 8px 14px; border-radius: 8px; border: 1.5px solid var(--accent); background: #fff; color: var(--accent); font-weight: 700; cursor: pointer; }
/* Live-recording hide-answer mode */
body.live-mode .q-card:not(.revealed) .ans-block { display: none; }
body.live-mode .q-card:not(.revealed) .opt.correct { background: #f8fafc; border-color: #e2e8f0; }
body.live-mode .q-card:not(.revealed) .opt.correct .lt { color: var(--accent); }
body.live-mode .q-card:not(.revealed) .reveal-btn { display: inline-block; }
.grid-index { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 14px; }
.ep-tile { display: block; background: #fff; border: 1.5px solid var(--border); border-radius: 12px; padding: 14px 16px; text-decoration: none; color: inherit; transition: border-color 0.15s, transform 0.15s; }
.ep-tile:hover { border-color: var(--accent); transform: translateY(-2px); }
.ep-tile .meta { font-size: 12px; font-weight: 700; color: var(--accent); margin-bottom: 4px; }
.ep-tile .t { font-weight: 700; font-size: 15px; margin-bottom: 4px; }
.ep-tile .sub { font-size: 12.5px; color: var(--muted); }
/* Clickable technical terms, Kanji ruby & popup modal */
.term { border-bottom: 2px dotted #0284c7; background: rgba(14,165,233,0.09); border-radius: 4px; padding: 0 2px; cursor: pointer; transition: background 0.14s, color 0.14s; }
.term[data-img="1"] { border-bottom: 2px solid #0d9488; background: rgba(20,184,166,0.11); }
.term:hover, .term:focus { background: #bae6fd; color: #0c4a6e; outline: none; }
.term[data-img="1"]:hover, .term[data-img="1"]:focus { background: #99f6e4; color: #134e4a; }
.ep-head .term { background: rgba(56,189,248,0.2); border-bottom-color: #7dd3fc; color: #fff; }
.q-card ruby:not(.term ruby), .ep-head ruby:not(.term ruby) { cursor: pointer; border-bottom: 1px dashed rgba(79,70,229,0.42); border-radius: 3px; transition: background 0.12s; touch-action: manipulation; }
.q-card ruby:not(.term ruby):hover, .q-card ruby:not(.term ruby):active { background: rgba(250,204,21,0.34); }
.ep-head ruby:not(.term ruby):hover, .ep-head ruby:not(.term ruby):active { background: rgba(250,204,21,0.28); }
.term, button, select { touch-action: manipulation; -webkit-tap-highlight-color: rgba(14,165,233,0.22); }
@media (max-width: 720px) {
  .toolbar { position: static; padding: 8px 10px; gap: 6px; }
  .toolbar a, .toolbar button, .toolbar select { padding: 6px 8px; font-size: 12px; }
  .toolbar select { max-width: 155px; }
  .wrap { padding: 0 10px; margin: 12px auto 32px; }
  .q-card { padding: 14px 13px; }
  .ep-head { padding: 14px 16px; }
}
.term-hint { display: block; font-size: 0.86em; background: #f0fdfa; border: 1px solid #99f6e4; color: #115e59; padding: 8px 12px; border-radius: 9px; margin-bottom: 14px; line-height: 1.5; }
.q-visual { margin: 10px 0 12px; padding: 10px; background: #0f172a; border-radius: 10px; text-align: center; }
.q-visual svg { max-width: 100%; height: auto; }
.term-modal-bg { position: fixed; inset: 0; z-index: 999; background: rgba(15,23,42,0.58); backdrop-filter: blur(3px); display: none; align-items: center; justify-content: center; padding: 16px; }
.term-modal-bg.open { display: flex; }
.term-modal { width: 100%; max-width: 580px; max-height: 90vh; overflow-y: auto; background: #fff; color: #0f172a; border-radius: 16px; box-shadow: 0 24px 60px rgba(0,0,0,0.35); border: 1.5px solid #cbd5e1; animation: tmPop 0.15s ease-out; }
@keyframes tmPop { from { opacity: 0; transform: scale(0.95) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
.tm-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 16px 18px 12px; background: linear-gradient(135deg, #0f172a, #0c4a6e); color: #fff; border-radius: 14px 14px 0 0; }
.tm-head.kanji-mode { background: linear-gradient(135deg, #1e1b4b, #4338ca); }
.tm-cat { display: inline-block; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; background: #38bdf8; color: #082f49; padding: 2px 8px; border-radius: 99px; margin-bottom: 6px; }
.tm-head.kanji-mode .tm-cat { background: #fde047; color: #422006; }
.tm-ja { font-size: 1.28em; font-weight: 800; line-height: 2.0; }
.tm-ja rt { color: #7dd3fc; }
.tm-head.kanji-mode .tm-ja rt { color: #fde68a; }
.tm-sub { font-size: 0.88em; opacity: 0.9; margin-top: 2px; }
.tm-close { appearance: none; border: none; background: rgba(255,255,255,0.16); color: #fff; width: 32px; height: 32px; border-radius: 8px; font-size: 18px; font-weight: 700; cursor: pointer; flex-shrink: 0; }
.tm-close:hover { background: rgba(255,255,255,0.28); }
.tm-body { padding: 16px 18px 18px; }
.tm-sec-title { font-size: 0.78em; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: #0369a1; margin: 0 0 6px; }
.tm-vi { font-size: 0.98em; line-height: 1.6; color: #0f172a; background: #f0f9ff; border-left: 4px solid #0284c7; padding: 10px 12px; border-radius: 8px; margin-bottom: 12px; }
.tm-tip { font-size: 0.92em; line-height: 1.55; color: #78350f; background: #fffbeb; border-left: 4px solid #f59e0b; padding: 9px 12px; border-radius: 8px; margin-bottom: 12px; }
.tm-kanji-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; margin-bottom: 12px; }
.tm-kanji-list { display: grid; gap: 6px; margin-top: 6px; }
.tm-k-row { display: flex; align-items: baseline; gap: 8px; font-size: 0.91em; line-height: 1.45; }
.tm-k-ch { display: inline-flex; align-items: center; justify-content: center; min-width: 28px; height: 28px; border-radius: 7px; background: #e0e7ff; color: #312e81; font-weight: 800; font-size: 1.05em; flex-shrink: 0; }
.tm-k-hv { font-weight: 800; color: #4338ca; white-space: nowrap; }
.tm-k-mean { color: #334155; }
.tm-vis { background: #0b1324; border-radius: 10px; padding: 10px; margin-bottom: 12px; text-align: center; }
.tm-vis svg { max-width: 100%; height: auto; }
.tm-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tm-speak { appearance: none; border: 1.5px solid #0284c7; background: #e0f2fe; color: #0369a1; border-radius: 8px; padding: 7px 12px; font-weight: 700; font-size: 13.5px; cursor: pointer; }
.tm-speak:hover { background: #bae6fd; }
@media print {
  .toolbar, .reveal-btn, .term-hint, .term-modal-bg, .q-tts-bar, .tts-btn { display: none !important; }
  .term, .term[data-img="1"], ruby { border-bottom: none !important; background: transparent !important; padding: 0 !important; }
  body { background: #fff; font-size: 11.5pt; }
  body.live-mode .ans-block { display: block !important; }
  .wrap { max-width: 100%; margin: 0; padding: 0; }
  .ep-head { background: #0f172a !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .q-card { box-shadow: none; border-color: #94a3b8; margin-bottom: 12px; }
  .opt.correct, .exp, .cue, .kw, .q-visual { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
"""


def esc(s):
    return html.escape(str(s or ""))


def build_episode_html(ep, prev_ep, next_ep):
    qs = ep["questions"]
    est_min = max(10, round(len(qs) * 1.25))
    cards = []
    for i, q in enumerate(qs):
        kws = extract_keywords(q)
        kw_html = "".join(f'<span class="kw">🔑 {linkify_ruby_html(ruby_ja(k))}</span>' for k in kws)
        cue = make_director_cue(q, i, len(qs))
        vis_html = ""
        if q.get("visual") and q["visual"] in ALL_VISUALS:
            vis_html = f'<div class="q-visual">{ALL_VISUALS[q["visual"]]}</div>'
        opts_html = []
        for oi, (oja, ovi) in enumerate(zip(q["optsJa"], q["optsVi"])):
            cls = "opt correct" if oi == q["ans"] else "opt"
            opts_html.append(
                f'<li class="{cls}" data-ja="{esc(oja)}">'
                f'<div class="opt-row-top"><div class="opt-ja-txt"><span class="lt">{LETTERS[oi]}.</span>{linkify_ruby_html(ruby_ja(oja))}</div>'
                f'<button type="button" class="tts-btn mini" data-tts-opt="{oi}" title="Đọc phương án {LETTERS[oi]} bằng tiếng Nhật">🔊 {LETTERS[oi]}</button></div>'
                f'<span class="vi">{linkify_plain_html(ovi)}</span></li>'
            )
        cards.append(f"""
      <article class="q-card" data-qja="{esc(q['qJa'])}" data-ans="{q['ans']}" data-expja="{esc(q['expJa'])}">
        <div class="q-top">
          <div>
            <span class="q-num">Câu {i + 1} / {len(qs)}</span>
            <span class="q-id" style="margin-left:8px;">{esc(q['id'])} · {esc(q['topic'])}</span>
          </div>
          <div class="q-tts-bar">
            <button type="button" class="tts-btn" data-tts-action="q">🔊 Đọc câu hỏi</button>
            <button type="button" class="tts-btn" data-tts-action="all">🎧 Đọc đề + A–D</button>
          </div>
        </div>
        <div class="q-ja">🇯🇵 {linkify_ruby_html(ruby_ja(q['qJa']))}</div>
        <div class="q-vi">🇻🇳 {linkify_plain_html(q['qVi'])}</div>
        {vis_html}
        <ul class="opts">{''.join(opts_html)}</ul>
        <button class="reveal-btn" onclick="this.parentElement.classList.add('revealed')">👁 Hiện đáp án & kịch bản giải</button>
        <div class="ans-block">
          <div class="kws">{kw_html}</div>
          <div class="exp">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
              <strong>✅ Đáp án {LETTERS[q['ans']]}:</strong>
              <div class="q-tts-bar">
                <button type="button" class="tts-btn" data-tts-action="ans">🔊 Đọc đáp án đúng</button>
                <button type="button" class="tts-btn" data-tts-action="exp">🔊 Đọc giải thích JP</button>
              </div>
            </div>
            <div>{linkify_plain_html(q['expVi'])}</div>
            <div class="ja">🇯🇵 {linkify_ruby_html(ruby_ja(q['expJa']))}</div>
          </div>
          <div class="cue">🎬 <strong>Ghi chú quay:</strong> {esc(cue)}</div>
        </div>
      </article>""")

    nav_prev = f'<a href="{prev_ep["slug"]}.html">← {prev_ep["code"]}</a>' if prev_ep else ""
    nav_next = f'<a href="{next_ep["slug"]}.html">{next_ep["code"]} →</a>' if next_ep else ""

    cards_html = "".join(cards)
    head_ja_html = linkify_ruby_html(ruby_ja(ep["titleJa"]))
    hook_html = linkify_plain_html(ep["hook"])
    cta_html = linkify_plain_html(ep["cta"])
    body_blob = head_ja_html + hook_html + cards_html + cta_html
    used_term_ids = set(re.findall(r'data-term="([^"]+)"', body_blob))
    inline_js = build_glossary_js(used_term_ids=used_term_ids, page_text=body_blob)

    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{esc(ep['code'])} · {esc(ep['title'])}</title>
  <style>{HTML_CSS}</style>
</head>
<body onclick="">
  <div class="toolbar">
    <a href="index.html">📚 Mục lục 15 tập</a>
    {nav_prev}
    {nav_next}
    <span class="spacer"></span>
    <select id="ja-voice-select" title="Chọn giọng đọc tiếng Nhật tự nhiên"></select>
    <select id="ja-rate-select" title="Tốc độ đọc tiếng Nhật">
      <option value="0.85">⏱ 0.85x Chậm</option>
      <option value="0.95" selected>⏱ 0.95x Chuẩn</option>
      <option value="1.05">⏱ 1.05x Nhanh</option>
    </select>
    <button id="btn-stop-tts" class="stop-btn" title="Dừng đọc (ESC)">⏹ Dừng đọc</button>
    <button id="btn-ruby" class="active" onclick="toggleRuby()">🔤 Furigana: BẬT</button>
    <button id="btn-live" onclick="toggleLive()">🎥 Chế độ Quay (Ẩn đáp án)</button>
    <button id="btn-font" onclick="document.body.classList.toggle('font-lg')">🔠 Cỡ chữ to</button>
    <button class="primary" onclick="window.print()">🖨 In / Lưu PDF A4</button>
  </div>
  <main class="wrap">
    <header class="ep-head">
      <div class="badge">{esc(ep['level'])} · {esc(ep['code'])} · {len(qs)} câu · ~{est_min} phút</div>
      <h1>{esc(ep['title'])}</h1>
      <div class="ja">{head_ja_html}</div>
    </header>
    <div class="term-hint">💡 <strong>Mẹo giảng bài trực tiếp:</strong> Chạm vào từ chuyên ngành gạch chân <span style="border-bottom:2px solid #0d9488;font-weight:700;">xanh ngọc</span> (có hình minh họa) hoặc <span style="border-bottom:2px dotted #0284c7;font-weight:700;">xanh dương</span> để bật box giải thích chuyên sâu + phân tích Hán tự + điểm hay ra thi. Chạm vào <strong>bất kỳ chữ Hán tự gạch nét đứt nào</strong> cũng hiện ngay âm Hán-Việt &amp; nghĩa chuyên ngành hàng không!</div>
    <section class="script-box">
      <h3>🎬 Lời mở đầu (Intro / Hook ~20–30 giây)</h3>
      <div>"{hook_html}"</div>
    </section>
    {cards_html}
    <section class="script-box">
      <h3>🏁 Lời kết tập (Outro & CTA ~15 giây)</h3>
      <div>"{cta_html}"</div>
    </section>
  </main>
  <script>
    function toggleLive() {{
      const on = document.body.classList.toggle('live-mode');
      document.getElementById('btn-live').classList.toggle('active', on);
      if (!on) document.querySelectorAll('.q-card.revealed').forEach(c => c.classList.remove('revealed'));
    }}
    function toggleRuby() {{
      const hidden = document.body.classList.toggle('hide-ruby');
      const btn = document.getElementById('btn-ruby');
      btn.classList.toggle('active', !hidden);
      btn.textContent = hidden ? '🔤 Furigana: TẮT' : '🔤 Furigana: BẬT';
    }}
  </script>
  <script>{inline_js}</script>
</body>
</html>
"""


def build_glossary_js(used_term_ids=None, page_text=None):
    cat_labels = {
        "ramp": "Sân đỗ · Ramp & GSE",
        "cargo": "Hàng hóa · ULD & DGR",
        "wb": "Trọng lượng & Trọng tâm (W&B)",
        "pax": "Dịch vụ Hành khách",
        "safety": "An toàn · Pháp luật & SMS",
    }
    gloss_out = {}
    used_vis = set()
    for tid, e in GLOSSARY_ITEMS.items():
        if used_term_ids is not None and tid not in used_term_ids:
            continue
        detail, tip = get_deep_detail(e["ja"], e["en"], e["vi"], e["cat"])
        gloss_out[tid] = {
            "cat": cat_labels.get(e["cat"], e["cat"]),
            "ja": e["ja"],
            "jaRuby": ruby_ja(e["ja"]),
            "kana": e["kana"],
            "en": e["en"],
            "vi": e["vi"],
            "detail": detail,
            "tip": tip,
            "visual": e["visual"],
        }
        if e["visual"]:
            used_vis.add(e["visual"])

    vis_out = {k: v for k, v in ALL_VISUALS.items() if used_term_ids is None or k in used_vis}

    if page_text is not None:
        # Keep only Kanji chars and Kanji words appearing on this episode page (+ inside its glossary)
        plain_blob = re.sub(r"<rt>.*?</rt>|<[^>]+>", "", page_text)
        for g in gloss_out.values():
            plain_blob += g["ja"]
        kanji_chars_in_page = set(re.findall(r"[\u4e00-\u9fff]", plain_blob))
        kdict_out = {k: v for k, v in KANJI_DICT.items() if k in kanji_chars_in_page}
        kwords_out = {k: v for k, v in KANJI_WORDS.items() if k in plain_blob}
    else:
        kdict_out = KANJI_DICT
        kwords_out = KANJI_WORDS

    # Escape </script> safely inside inline script tags
    def safe_json(obj):
        return json.dumps(obj, ensure_ascii=False).replace("</", "<\\/")

    return f"""/* Interactive Aviation Glossary, Kanji Aviation Meaning & Natural Japanese TTS (Mobile-Safe Standalone) */
(function () {{
  const GLOSSARY = {safe_json(gloss_out)};
  const VISUALS = {safe_json(vis_out)};
  const KANJI_DICT = {safe_json(kdict_out)};
  const KANJI_WORDS = {safe_json(kwords_out)};

  function safeGet(k, def) {{
    try {{ return window.localStorage ? (window.localStorage.getItem(k) || def) : def; }}
    catch (e) {{ return def; }}
  }}
  function safeSet(k, v) {{
    try {{ if (window.localStorage) window.localStorage.setItem(k, v); }}
    catch (e) {{}}
  }}

  const bg = document.createElement('div');
  bg.className = 'term-modal-bg';
  bg.innerHTML = `
    <div class="term-modal" role="dialog" aria-modal="true">
      <div class="tm-head" id="tm-head">
        <div>
          <div class="tm-cat" id="tm-cat"></div>
          <div class="tm-ja" id="tm-ja"></div>
          <div class="tm-sub" id="tm-sub"></div>
        </div>
        <button class="tm-close" id="tm-close" aria-label="Đóng">✕</button>
      </div>
      <div class="tm-body">
        <div class="tm-vis" id="tm-vis" style="display:none;"></div>
        <div class="tm-vi" id="tm-vi"></div>
        <div class="tm-kanji-box" id="tm-kanji-box" style="display:none;">
          <div class="tm-sec-title">🈶 Phân tích Hán tự chuyên ngành hàng không</div>
          <div class="tm-kanji-list" id="tm-kanji-list"></div>
        </div>
        <div class="tm-tip" id="tm-tip" style="display:none;"></div>
        <div class="tm-actions">
          <button class="tm-speak" id="tm-speak">🔊 Đọc phát âm tiếng Nhật</button>
          <span style="font-size:12px;color:#64748b;">Nhấn ESC hoặc ra ngoài để đóng</span>
        </div>
      </div>
    </div>`;
  document.body.appendChild(bg);

  function escHtml(s) {{
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }}

  function renderKanjiRows(text) {{
    const seen = new Set();
    const rows = [];
    for (const ch of String(text || '')) {{
      if (seen.has(ch) || !KANJI_DICT[ch]) continue;
      seen.add(ch);
      const [hv, mean] = KANJI_DICT[ch];
      rows.push(
        '<div class="tm-k-row">' +
          '<span class="tm-k-ch">' + escHtml(ch) + '</span>' +
          '<span class="tm-k-hv">' + escHtml(hv) + '</span>' +
          '<span class="tm-k-mean">— ' + escHtml(mean) + '</span>' +
        '</div>'
      );
    }}
    return rows.join('');
  }}

  let currentJa = '';

  function openTerm(id) {{
    const item = GLOSSARY[id];
    if (!item) return;
    currentJa = item.kana || item.ja;
    const head = document.getElementById('tm-head');
    head.classList.remove('kanji-mode');
    document.getElementById('tm-cat').textContent = item.cat;
    document.getElementById('tm-ja').innerHTML = item.jaRuby;
    const subParts = [];
    if (item.kana) subParts.push(item.kana);
    if (item.en) subParts.push(item.en);
    document.getElementById('tm-sub').textContent = subParts.join(' · ');

    const viBox = document.getElementById('tm-vi');
    viBox.innerHTML = '<div class="tm-sec-title">📖 Giải thích chuyên môn</div>' + escHtml(item.detail || item.vi);

    const kRows = renderKanjiRows(item.ja);
    const kBox = document.getElementById('tm-kanji-box');
    if (kRows) {{
      document.getElementById('tm-kanji-list').innerHTML = kRows;
      kBox.style.display = 'block';
    }} else {{
      kBox.style.display = 'none';
    }}

    const tipBox = document.getElementById('tm-tip');
    if (item.tip) {{
      tipBox.innerHTML = '<strong>⚠️ Điểm hay ra thi &amp; lưu ý thực tế:</strong> ' + escHtml(item.tip);
      tipBox.style.display = 'block';
    }} else {{
      tipBox.style.display = 'none';
    }}

    const visBox = document.getElementById('tm-vis');
    if (item.visual && VISUALS[item.visual]) {{
      visBox.innerHTML = VISUALS[item.visual];
      visBox.style.display = 'block';
    }} else {{
      visBox.innerHTML = '';
      visBox.style.display = 'none';
    }}
    bg.classList.add('open');
  }}

  function rubyText(el) {{
    let base = '';
    for (const n of el.childNodes) {{
      if (n.nodeType === 3) base += n.textContent;
    }}
    const rt = el.querySelector('rt');
    return {{ base: base.trim(), read: rt ? rt.textContent.trim() : '' }};
  }}

  function openKanji(rubyEl) {{
    const cur = rubyText(rubyEl);
    if (!cur.base) return;

    // Check adjacent <ruby> siblings to reconstruct full aviation compounds like 航空 + 機 = 航空機
    let word = cur.base;
    let reading = cur.read;
    let displayHtml = rubyEl.outerHTML;

    const prev = rubyEl.previousSibling;
    const next = rubyEl.nextSibling;
    const prevR = prev && prev.nodeType === 1 && prev.tagName === 'RUBY' ? rubyText(prev) : null;
    const nextR = next && next.nodeType === 1 && next.tagName === 'RUBY' ? rubyText(next) : null;

    if (prevR && nextR && KANJI_WORDS[prevR.base + cur.base + nextR.base]) {{
      word = prevR.base + cur.base + nextR.base;
      reading = prevR.read + cur.read + nextR.read;
      displayHtml = prev.outerHTML + rubyEl.outerHTML + next.outerHTML;
    }} else if (prevR && KANJI_WORDS[prevR.base + cur.base]) {{
      word = prevR.base + cur.base;
      reading = prevR.read + cur.read;
      displayHtml = prev.outerHTML + rubyEl.outerHTML;
    }} else if (nextR && KANJI_WORDS[cur.base + nextR.base]) {{
      word = cur.base + nextR.base;
      reading = cur.read + nextR.read;
      displayHtml = rubyEl.outerHTML + next.outerHTML;
    }}

    const comp = KANJI_WORDS[word];
    const kRows = renderKanjiRows(word);

    currentJa = reading || word;
    const head = document.getElementById('tm-head');
    head.classList.add('kanji-mode');
    document.getElementById('tm-cat').textContent = '🈶 HÁN TỰ CHUYÊN NGÀNH HÀNG KHÔNG';
    document.getElementById('tm-ja').innerHTML = displayHtml;
    document.getElementById('tm-sub').textContent =
      (reading ? reading + ' · ' : '') + (comp ? 'Âm Hán-Việt: ' + comp[0] : 'Phân tích Hán-Việt & nghĩa ngành hàng không');

    const viBox = document.getElementById('tm-vi');
    if (comp) {{
      viBox.innerHTML = '<div class="tm-sec-title">📖 Nghĩa chuyên ngành (' + escHtml(comp[0]) + ')</div>' + escHtml(comp[1]);
      viBox.style.display = 'block';
    }} else {{
      const hvs = [];
      const parts = [];
      for (const ch of word) {{
        if (KANJI_DICT[ch]) {{
          hvs.push(KANJI_DICT[ch][0]);
          parts.push(KANJI_DICT[ch][1].split('(')[0].trim());
        }}
      }}
      if (hvs.length) {{
        viBox.innerHTML = '<div class="tm-sec-title">📖 Âm Hán-Việt &amp; Nghĩa ghép</div><strong>' + escHtml(hvs.join(' ')) + '</strong>: ' + escHtml(parts.join(' · '));
      }} else {{
        viBox.innerHTML = '<div class="tm-sec-title">📖 Cách đọc tiếng Nhật</div><strong>' + escHtml(word) + '</strong> (' + escHtml(reading || 'xem phiên âm trên đầu') + ') — bấm nút loa bên dưới để nghe phát âm chuẩn.';
      }}
      viBox.style.display = 'block';
    }}

    const kBox = document.getElementById('tm-kanji-box');
    if (kRows) {{
      document.getElementById('tm-kanji-list').innerHTML = kRows;
      kBox.style.display = 'block';
    }} else {{
      kBox.style.display = 'none';
    }}

    document.getElementById('tm-tip').style.display = 'none';
    const visBox = document.getElementById('tm-vis');
    visBox.innerHTML = '';
    visBox.style.display = 'none';
    bg.classList.add('open');
  }}

  const NOVELTY_RE = /(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Bahh|Albert|Bells|Boing|Bubbles|Cellos|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)/i;

  function rankVoice(v) {{
    const n = (v.name || '') + ' ' + (v.voiceURI || '');
    if (NOVELTY_RE.test(n)) return -100;
    let score = 0;
    if (/Natural|Neural/i.test(n)) score += 120;
    if (/Nanami|Keita|Shiori|Mayu|Daichi|Naoki|Aoi/i.test(n)) score += 110;
    if (/Google 日本語|Google Japanese/i.test(n)) score += 100;
    if (/Siri/i.test(n)) score += 95;
    if (/Premium/i.test(n)) score += 90;
    if (/Enhanced/i.test(n)) score += 80;
    if (/Kyoko/i.test(n)) score += 60;
    if (/Otoya|Hattori|O-Ren/i.test(n)) score += 55;
    if (!v.localService) score += 15; // Cloud neural voices sound noticeably more natural
    return score;
  }}

  let jaVoices = [];
  let selectedVoice = null;
  let currentRate = parseFloat(safeGet('av_tts_rate', '0.95')) || 0.95;

  function loadJaVoices() {{
    try {{
      if (!window.speechSynthesis) return;
      const all = window.speechSynthesis.getVoices() || [];
      const jp = all.filter(v => /^ja([-_]|$)/i.test(v.lang || '') || /日本語|Japanese|Kyoko|Otoya|Nanami|Keita/i.test(v.name || ''));
      const clean = jp.filter(v => !NOVELTY_RE.test(v.name || ''));
      jaVoices = (clean.length ? clean : jp).sort((a, b) => rankVoice(b) - rankVoice(a));

      const savedName = safeGet('av_tts_voice', '');
      selectedVoice = jaVoices.find(v => v.name === savedName) || jaVoices[0] || null;

      const sel = document.getElementById('ja-voice-select');
      if (sel) {{
        sel.innerHTML = '';
        if (!jaVoices.length) {{
          const opt = document.createElement('option');
          opt.textContent = '🎙 Giọng JP mặc định';
          sel.appendChild(opt);
        }} else {{
          jaVoices.forEach(v => {{
            const opt = document.createElement('option');
            opt.value = v.name;
            const tag = /Natural|Neural|Google|Siri|Premium|Enhanced/i.test(v.name) ? '★ ' : '';
            opt.textContent = '🎙 ' + tag + v.name.replace(/Microsoft |Online \\(Natural\\) - Japanese \\(Japan\\)/g, '').trim();
            if (selectedVoice && v.name === selectedVoice.name) opt.selected = true;
            sel.appendChild(opt);
          }});
        }}
      }}
    }} catch (e) {{}}
  }}

  const voiceSel = document.getElementById('ja-voice-select');
  if (voiceSel) {{
    voiceSel.addEventListener('change', function () {{
      selectedVoice = jaVoices.find(v => v.name === voiceSel.value) || jaVoices[0] || null;
      if (selectedVoice) safeSet('av_tts_voice', selectedVoice.name);
    }});
  }}
  const rateSel = document.getElementById('ja-rate-select');
  if (rateSel) {{
    rateSel.value = String(currentRate);
    rateSel.addEventListener('change', function () {{
      currentRate = parseFloat(rateSel.value) || 0.95;
      safeSet('av_tts_rate', String(currentRate));
    }});
  }}

  if (window.speechSynthesis) {{
    loadJaVoices();
    if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {{
      window.speechSynthesis.onvoiceschanged = loadJaVoices;
    }}
  }}

  const TTS_REPLACEMENTS = [
    [/防除氷/g, 'ぼうじょひょう'],
    [/除防氷/g, 'じょぼうひょう'],
    [/再着氷/g, 'さいちゃくひょう'],
    [/除氷/g, 'じょひょう'],
    [/防氷/g, 'ぼうひょう'],
    [/雪氷/g, 'せっぴょう'],
    [/輪止め/g, 'わどめ'],
    [/指差呼称/g, 'しさこしょう'],
    [/頻出/g, 'ひんしゅつ'],
    [/切離し/g, 'きりはなし'],
    [/積付/g, 'つみつけ'],
    [/固縛/g, 'こばく'],
    [/逸走/g, 'いっそう'],
    [/生動物/g, 'せいどうぶつ'],
    [/％MAC|%MAC/g, 'パーセント・マック'],
    [/W&B/g, 'ウェイト・アンド・バランス'],
    [/\\bNOTOC\\b/g, 'ノットック'],
    [/\\bMTOW\\b/g, 'エム・ティー・オー・ダブリュー'],
    [/\\bMZFW\\b/g, 'エム・ゼット・エフ・ダブリュー'],
    [/\\bMLW\\b/g, 'エム・エル・ダブリュー'],
    [/\\bDOW\\b/g, 'ディー・オー・ダブリュー'],
    [/\\bZFW\\b/g, 'ゼット・エフ・ダブリュー'],
    [/\\bPBB\\b/g, 'ピー・ビー・ビー'],
    [/\\bGPU\\b/g, 'ジー・ピー・ユー'],
    [/\\bAPU\\b/g, 'エー・ピー・ユー'],
    [/\\bGSE\\b/g, 'ジー・エス・イー'],
    [/\\bULD\\b/g, 'ユー・エル・ディー'],
    [/\\bDGR\\b/g, 'ディー・ジー・アール'],
    [/\\bDGD\\b/g, 'ディー・ジー・ディー'],
    [/\\bFOD\\b/g, 'エフ・オー・ディー'],
    [/\\bERA\\b/g, 'イー・アール・エー'],
    [/\\bESA\\b/g, 'イー・エス・エー'],
    [/\\bABL\\b/g, 'エー・ビー・エル'],
    [/\\bSMS\\b/g, 'エス・エム・エス'],
    [/\\bLMC\\b/g, 'エル・エム・シー'],
    [/\\bLIR\\b/g, 'エル・アイ・アール'],
    [/\\bCAO\\b/g, 'シー・エー・オー'],
    [/\\bPPBM\\b/g, 'ピー・ピー・ビー・エム'],
    [/\\bPRM\\b/g, 'ピー・アール・エム'],
    [/\\bMCT\\b/g, 'エム・シー・ティー'],
    [/\\bAKE\\b/g, 'エー・ケー・イー'],
    [/\\bPMC\\b/g, 'ピー・エム・シー'],
    [/\\bHOT\\b/g, 'ホールドオーバータイム'],
    [/\\bAWB\\b/g, 'エー・ダブリュー・ビー'],
    [/\\bCG\\b/g, 'シー・ジー'],
    [/≥/g, 'いじょう'],
    [/≤/g, 'いか'],
    [/℃/g, 'ど'],
    [/→/g, '、つぎに、'],
    [/[／/]/g, '、'],
    [/・/g, '、'],
    // Drop long Latin-only parentheticals so Japanese TTS flows smoothly
    [/[（(][A-Za-z0-9\\s\\-/:.,&%]+?[）)]/g, ''],
  ];

  function normalizeJaForTts(raw) {{
    let s = String(raw || '').trim();
    for (const [re, rep] of TTS_REPLACEMENTS) {{
      s = s.replace(re, rep);
    }}
    return s.replace(/、{{2,}}/g, '、').replace(/\\s+/g, ' ').trim();
  }}

  let playSession = 0;
  let activeBtn = null;
  let activeHighlight = null;
  let pauseTimer = null;

  function clearTtsUi() {{
    if (pauseTimer) {{ clearTimeout(pauseTimer); pauseTimer = null; }}
    if (activeBtn) {{ activeBtn.classList.remove('playing'); activeBtn = null; }}
    if (activeHighlight) {{ activeHighlight.classList.remove('tts-speaking'); activeHighlight = null; }}
    const stopBtn = document.getElementById('btn-stop-tts');
    if (stopBtn) stopBtn.classList.remove('show');
  }}

  function stopTts() {{
    playSession += 1;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    clearTtsUi();
  }}

  function speakSequence(items, triggerBtn) {{
    if (!window.speechSynthesis || !items.length) return;
    if (activeBtn && activeBtn === triggerBtn) {{
      stopTts();
      return;
    }}
    stopTts();
    const mySession = playSession;
    activeBtn = triggerBtn || null;
    if (activeBtn) activeBtn.classList.add('playing');
    const stopBtn = document.getElementById('btn-stop-tts');
    if (stopBtn) stopBtn.classList.add('show');

    let idx = 0;
    function next() {{
      if (mySession !== playSession) return;
      if (idx >= items.length) {{
        clearTtsUi();
        return;
      }}
      const seg = items[idx++];
      if (activeHighlight) activeHighlight.classList.remove('tts-speaking');
      activeHighlight = seg.el || null;
      if (activeHighlight) activeHighlight.classList.add('tts-speaking');

      const text = normalizeJaForTts(seg.text);
      if (!text) {{ next(); return; }}

      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      if (selectedVoice) u.voice = selectedVoice;
      u.rate = currentRate;
      u.pitch = 1.0;
      u.onend = function () {{
        if (mySession !== playSession) return;
        const gap = seg.pauseMs || 0;
        if (gap > 0 && idx < items.length) {{
          pauseTimer = setTimeout(next, gap);
        }} else {{
          next();
        }}
      }};
      u.onerror = function () {{
        if (mySession !== playSession) return;
        clearTtsUi();
      }};
      window.speechSynthesis.speak(u);
    }}
    next();
  }}

  const stopTopBtn = document.getElementById('btn-stop-tts');
  if (stopTopBtn) stopTopBtn.addEventListener('click', stopTts);

  function closeTerm() {{
    bg.classList.remove('open');
    stopTts();
  }}

  document.getElementById('tm-close').addEventListener('click', closeTerm);
  bg.addEventListener('click', function (e) {{
    if (e.target === bg) closeTerm();
  }});
  document.addEventListener('keydown', function (e) {{
    if (e.key === 'Escape') {{
      if (bg.classList.contains('open')) closeTerm();
      else stopTts();
    }}
  }});
  document.getElementById('tm-speak').addEventListener('click', function () {{
    if (!currentJa) return;
    speakSequence([{{ text: currentJa }}], this);
  }});

  const LETTER_READ = ['エー、', 'ビー、', 'シー、', 'ディー、'];

  document.addEventListener('click', function (e) {{
    const target = e.target && e.target.nodeType === 1 ? e.target : (e.target ? e.target.parentElement : null);
    if (!target || typeof target.closest !== 'function') return;

    const ttsOptBtn = target.closest('button[data-tts-opt]');
    if (ttsOptBtn) {{
      e.stopPropagation();
      const li = ttsOptBtn.closest('li.opt');
      const ja = li ? li.getAttribute('data-ja') : '';
      if (ja) speakSequence([{{ text: ja, el: li }}], ttsOptBtn);
      return;
    }}
    const ttsActBtn = target.closest('button[data-tts-action]');
    if (ttsActBtn) {{
      e.stopPropagation();
      const card = ttsActBtn.closest('.q-card');
      if (!card) return;
      const act = ttsActBtn.getAttribute('data-tts-action');
      const qJa = card.getAttribute('data-qja') || '';
      const expJa = card.getAttribute('data-expja') || '';
      const ansIdx = parseInt(card.getAttribute('data-ans') || '0', 10);
      const optEls = Array.from(card.querySelectorAll('li.opt'));

      if (act === 'q') {{
        speakSequence([{{ text: qJa, el: card.querySelector('.q-ja') }}], ttsActBtn);
      }} else if (act === 'all') {{
        const seq = [{{ text: qJa, el: card.querySelector('.q-ja'), pauseMs: 520 }}];
        optEls.forEach((li, oi) => {{
          seq.push({{
            text: (LETTER_READ[oi] || '') + (li.getAttribute('data-ja') || ''),
            el: li,
            pauseMs: 320,
          }});
        }});
        speakSequence(seq, ttsActBtn);
      }} else if (act === 'ans') {{
        const li = optEls[ansIdx];
        const ja = li ? li.getAttribute('data-ja') : '';
        if (ja) speakSequence([{{ text: 'せいかいは、' + (LETTER_READ[ansIdx] || '') + ja, el: li }}], ttsActBtn);
      }} else if (act === 'exp') {{
        if (expJa) speakSequence([{{ text: expJa, el: card.querySelector('.exp .ja') }}], ttsActBtn);
      }}
      return;
    }}
    const termEl = target.closest('.term[data-term]');
    if (termEl) {{
      e.stopPropagation();
      openTerm(termEl.getAttribute('data-term'));
      return;
    }}
    const rubyEl = target.closest('.q-card ruby, .ep-head ruby');
    if (rubyEl) {{
      e.stopPropagation();
      openKanji(rubyEl);
    }}
  }});
  document.addEventListener('keydown', function (e) {{
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const termEl = e.target.closest('.term[data-term]');
    if (!termEl) return;
    e.preventDefault();
    openTerm(termEl.getAttribute('data-term'));
  }});
}})();
"""


def build_master_md():
    total_q = sum(len(ep["questions"]) for ep in EPISODES)
    total_min = sum(max(10, round(len(ep["questions"]) * 1.25)) for ep in EPISODES)
    lines = [
        "# Giáo trình & Kịch bản Quay Video Giải Đề Thi Tokutei Hàng Không (Ground Handling)",
        "",
        f"> **Tổng quy mô:** **15 Tập video** · **{total_q} câu hỏi song ngữ Nhật–Việt** (100% ngân hàng câu hỏi của app: **118 câu Tokutei 1** + **60 câu Tokutei 2**) · Tổng thời lượng dự kiến: **~{total_min} phút (~{total_min/60:.1f} giờ)**.",
        "",
        "## 1. Cách sử dụng bộ giáo trình khi quay video",
        "",
        "1. **Cách 1 — Quay màn hình trực tiếp (khuyên dùng):** Mở [print-html/index.html](print-html/index.html) bằng Chrome/Safari, chọn tập cần quay, bấm nút **`🎥 Chế độ Quay (Ẩn đáp án)`** và **`🔠 Cỡ chữ to`**. Mọi chữ Kanji đều có sẵn phiên âm **Furigana ngay phía trên đầu** (`🔤 Furigana: BẬT`, có thể bật/tắt tùy ý). Khi giải xong mỗi câu, bấm **`👁 Hiện đáp án & kịch bản giải`** ngay trên màn hình!",
        "2. **Cách 2 — In giấy A4 / Đọc trên iPad để quay mặt trực diện:** Mở từng tập trong `print-html/` rồi bấm **`🖨 In / Lưu PDF A4`** (`Cmd+P` → Save as PDF). Bố cục tự ngắt trang không cắt đôi câu hỏi.",
        "3. **Cách 3 — Đọc kịch bản Markdown:** Mở trực tiếp các file trong `episodes/` bằng VS Code / Obsidian / Notion.",
        "",
        "## 2. Nhịp quay chuẩn cho mỗi câu (~60–75 giây/câu)",
        "",
        "1. **0–15 giây:** Đọc đề tiếng Nhật (nhấn mạnh từ khóa `キーワード`) + dịch nhanh tiếng Việt.",
        "2. **15–20 giây:** Đọc lướt 4 phương án A/B/C/D, dừng **3 giây** cho người xem tự chọn.",
        "3. **20–45 giây:** Loại trừ nhanh các đáp án sai bẫy, chốt đáp án đúng.",
        "4. **45–70 giây:** Giải thích bản chất & liên hệ tình huống thực tế tại sân bay Nhật (chèn bánh, beacon đỏ, ERA, ULD, W&B…).",
        "",
        "## 3. Mục lục 15 Tập Video",
        "",
        "| Tập | Cấp độ | Chủ đề | Số câu | Thời lượng | File Markdown | Bản in / Quay HTML |",
        "|---|---|---|---|---|---|---|",
    ]
    for ep in EPISODES:
        n = len(ep["questions"])
        est = max(10, round(n * 1.25))
        lines.append(
            f"| **{ep['code']}** | {ep['level']} | {ep['title']} | {n} | ~{est} phút | "
            f"[{ep['slug']}.md](episodes/{ep['slug']}.md) | [{ep['slug']}.html](print-html/{ep['slug']}.html) |"
        )
    lines.extend([
        "",
        "## 4. Checklist trước khi bấm nút Quay (REC)",
        "",
        "- [ ] Bật chế độ Không làm phiền (Do Not Disturb) trên máy tính / điện thoại.",
        "- [ ] Kiểm tra mic thu âm (test thử 10 giây nghe lại xem có tiếng quạt/ồn không).",
        "- [ ] Mở sẵn app 3D (tab Sân bay 3D / Turnaround / W&B) ở cửa sổ bên cạnh cho các câu có ghi chú `🖼️`.",
        "- [ ] Đặt ly nước bên cạnh và giữ nhịp nói đều, rõ từ khóa tiếng Nhật.",
        "",
    ])
    return "\n".join(lines)


def build_index_html():
    tiles_tg1 = []
    tiles_tg2 = []
    for ep in EPISODES:
        n = len(ep["questions"])
        est = max(10, round(n * 1.25))
        tile = f"""
        <a class="ep-tile" href="{ep['slug']}.html">
          <div class="meta">{esc(ep['code'])} · {esc(ep['level'])} · {n} câu · ~{est} phút</div>
          <div class="t">{esc(ep['title'])}</div>
          <div class="sub" style="line-height:1.95;">{ruby_ja(ep['titleJa'])}</div>
        </a>"""
        if ep["level"] == "Tokutei 1":
            tiles_tg1.append(tile)
        else:
            tiles_tg2.append(tile)

    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Giáo trình Quay Video Giải Đề Tokutei Hàng Không (15 Tập · 178 Câu)</title>
  <style>{HTML_CSS}</style>
</head>
<body>
  <div class="toolbar">
    <strong>🎬 Giáo trình Quay Video Giải Đề Tokutei Hàng Không</strong>
    <span class="spacer"></span>
    <span style="font-size:13px;opacity:0.85;">15 Tập · 178 Câu (TG1: 118 · TG2: 60)</span>
  </div>
  <main class="wrap">
    <header class="ep-head">
      <div class="badge">GROUND HANDLING · TOKUTEI GINOU 1 &amp; 2</div>
      <h1>Bộ Giáo Trình &amp; Kịch Bản Vừa Quay Vừa Giải Đề (15 Tập)</h1>
      <div class="ja">Chọn từng tập bên dưới để mở chế độ Quay màn hình (ẩn/hiện đáp án live) hoặc bấm In / Lưu PDF A4.</div>
    </header>
    <h2>Phần I — Tokutei Ginou 1 (9 Tập · 118 Câu)</h2>
    <div class="grid-index">{''.join(tiles_tg1)}</div>
    <h2 style="margin-top:28px;">Phần II — Tokutei Ginou 2 Nâng cao (6 Tập · 60 Câu)</h2>
    <div class="grid-index">{''.join(tiles_tg2)}</div>
  </main>
</body>
</html>
"""


def main():
    build_glossary()
    build_furigana_cache()
    EP_DIR.mkdir(parents=True, exist_ok=True)
    HTML_DIR.mkdir(parents=True, exist_ok=True)

    (OUT_DIR / "00-MUC-LUC-VA-HUONG-DAN-QUAY.md").write_text(build_master_md(), encoding="utf-8")
    (HTML_DIR / "index.html").write_text(build_index_html(), encoding="utf-8")
    (HTML_DIR / "glossary.js").write_text(build_glossary_js(), encoding="utf-8")

    total_written = 0
    for idx, ep in enumerate(EPISODES):
        prev_ep = EPISODES[idx - 1] if idx > 0 else None
        next_ep = EPISODES[idx + 1] if idx + 1 < len(EPISODES) else None
        (EP_DIR / f"{ep['slug']}.md").write_text(build_episode_md(ep), encoding="utf-8")
        (HTML_DIR / f"{ep['slug']}.html").write_text(build_episode_html(ep, prev_ep, next_ep), encoding="utf-8")
        total_written += len(ep["questions"])

    print(
        f"Generated 15 episodes ({total_written} questions: TG1={len(tg1)}, TG2={len(tg2)}), "
        f"{len(GLOSSARY_ITEMS)} glossary terms, {len(ALL_VISUALS)} SVG visuals in {OUT_DIR}"
    )


if __name__ == "__main__":
    main()
