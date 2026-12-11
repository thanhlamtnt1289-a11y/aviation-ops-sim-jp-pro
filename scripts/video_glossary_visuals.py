"""
Bespoke inline SVG diagrams & visual-key mappings for the interactive
video-recording curriculum glossary (docs/video-curriculum/print-html/glossary.js).

Complements the 24 SVG diagrams already exported by src/data/quizBank.js
(renderQuizVisualSvg) so technical terms pop up rich, offline-ready visuals.
"""

CUSTOM_SVGS = {
    "diag_chocks_cones": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">ARRIVAL SAFETY: BEACON OFF → CHOCKS → CONES</text>
  <!-- Nose gear & tire -->
  <rect x="76" y="42" width="12" height="46" rx="3" fill="#94A3B8"/>
  <circle cx="82" cy="100" r="22" fill="#1E293B" stroke="#E2E8F0" stroke-width="3"/>
  <circle cx="82" cy="100" r="8" fill="#64748B"/>
  <!-- Chocks (yellow wedges) -->
  <polygon points="44,122 62,122 62,108" fill="#FACC15" stroke="#854D0E" stroke-width="1.5"/>
  <polygon points="120,122 102,122 102,108" fill="#FACC15" stroke="#854D0E" stroke-width="1.5"/>
  <line x1="28" y1="122" x2="142" y2="122" stroke="#475569" stroke-width="2"/>
  <text x="82" y="138" text-anchor="middle" font-size="10" font-weight="700" fill="#FDE047">輪止め (Chocks)</text>
  <text x="82" y="151" text-anchor="middle" font-size="9" fill="#CBD5E1">Chèn trước &amp; sau bánh</text>
  <!-- Safety Cone -->
  <polygon points="196,120 212,68 228,120" fill="#F97316" stroke="#FFF" stroke-width="1.5"/>
  <polygon points="203,98 221,98 223,106 201,106" fill="#F8FAFC"/>
  <rect x="190" y="120" width="44" height="6" rx="2" fill="#EA580C"/>
  <text x="212" y="138" text-anchor="middle" font-size="10" font-weight="700" fill="#FB923C">セーフティコーン</text>
  <text x="212" y="151" text-anchor="middle" font-size="9" fill="#CBD5E1">Mũi · 2 cánh · Động cơ</text>
  <!-- Beacon light -->
  <circle cx="305" cy="84" r="24" fill="#EF4444" fill-opacity="0.18"/>
  <circle cx="305" cy="84" r="14" fill="#DC2626" stroke="#FCA5A5" stroke-width="2"/>
  <text x="305" y="88" text-anchor="middle" font-size="9" font-weight="800" fill="#FFF">OFF</text>
  <text x="305" y="138" text-anchor="middle" font-size="10" font-weight="700" fill="#F87171">衝突防止灯</text>
  <text x="305" y="151" text-anchor="middle" font-size="9" fill="#CBD5E1">Tắt mới được tiếp cận</text>
</svg>""",

    "diag_pbb_pushback": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">PBB (PORT SIDE) &amp; PUSHBACK (TUG · TOWBAR · BYPASS PIN)</text>
  <!-- Aircraft top-down -->
  <ellipse cx="210" cy="84" rx="82" ry="15" fill="#E2E8F0"/>
  <polygon points="200,70 232,26 246,28 224,70" fill="#CBD5E1"/>
  <polygon points="200,98 232,142 246,140 224,98" fill="#CBD5E1"/>
  <polygon points="276,84 294,62 300,64 288,84 300,104 294,106" fill="#94A3B8"/>
  <!-- PBB on Left (Port) side L1 -->
  <rect x="134" y="34" width="20" height="14" rx="3" fill="#0284C7" stroke="#7DD3FC"/>
  <path d="M 144 48 L 160 72" stroke="#38BDF8" stroke-width="9" stroke-linecap="round"/>
  <text x="108" y="45" text-anchor="end" font-size="9.5" font-weight="700" fill="#7DD3FC">PBB (Cửa L1)</text>
  <text x="108" y="57" text-anchor="end" font-size="8.5" fill="#94A3B8">Mạn trái / Port</text>
  <!-- Towbar + Bypass Pin + Tug -->
  <rect x="34" y="72" width="46" height="24" rx="5" fill="#F59E0B" stroke="#FDE68A" stroke-width="1.5"/>
  <text x="57" y="88" text-anchor="middle" font-size="9.5" font-weight="800" fill="#0F172A">TUG</text>
  <line x1="80" y1="84" x2="128" y2="84" stroke="#FACC15" stroke-width="4"/>
  <!-- Red Bypass Pin flag -->
  <line x1="126" y1="84" x2="126" y2="112" stroke="#EF4444" stroke-width="2.5"/>
  <rect x="112" y="112" width="38" height="14" rx="2" fill="#DC2626"/>
  <text x="131" y="122" text-anchor="middle" font-size="8" font-weight="800" fill="#FFF">PIN</text>
  <text x="57" y="112" text-anchor="middle" font-size="9" fill="#FDE047">トーバー</text>
  <text x="131" y="140" text-anchor="middle" font-size="9" fill="#FCA5A5">Bypass Pin (Cờ đỏ)</text>
  <text x="250" y="152" text-anchor="middle" font-size="9" fill="#CBD5E1">Mạn phải (Starboard): Hầm hàng / GPU / Xăng</text>
</svg>""",

    "diag_uld_types": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">ULD: AKE (LD3 CONTAINER) vs PMC (PALLET + NET)</text>
  <!-- AKE / LD3 contoured container -->
  <polygon points="36,118 36,48 134,48 134,92 106,118" fill="#1E3A5F" stroke="#38BDF8" stroke-width="2.5"/>
  <line x1="48" y1="58" x2="120" y2="58" stroke="#7DD3FC" stroke-width="1.5" stroke-dasharray="4 3"/>
  <text x="82" y="84" text-anchor="middle" font-size="13" font-weight="800" fill="#F8FAFC">AKE / LD3</text>
  <text x="85" y="135" text-anchor="middle" font-size="10" font-weight="700" fill="#38BDF8">Container vát đáy</text>
  <text x="85" y="149" text-anchor="middle" font-size="9" fill="#CBD5E1">Max 1.588 kg · Hầm bụng</text>
  <!-- PMC Pallet + Cargo + Contour -->
  <path d="M 196 112 L 196 64 L 222 44 L 308 44 L 334 64 L 334 112" fill="none" stroke="#F59E0B" stroke-width="2" stroke-dasharray="5 3"/>
  <rect x="208" y="64" width="114" height="48" rx="4" fill="#334155" stroke="#94A3B8" stroke-width="1.5"/>
  <!-- Net crisscross -->
  <line x1="208" y1="64" x2="322" y2="112" stroke="#34D399" stroke-width="1.3"/>
  <line x1="322" y1="64" x2="208" y2="112" stroke="#34D399" stroke-width="1.3"/>
  <rect x="194" y="112" width="142" height="8" rx="2" fill="#E2E8F0"/>
  <text x="265" y="92" text-anchor="middle" font-size="11" font-weight="800" fill="#FFF">PMC Pallet</text>
  <text x="265" y="135" text-anchor="middle" font-size="10" font-weight="700" fill="#FBBF24">Mâm nhôm + Lưới (Net)</text>
  <text x="265" y="149" text-anchor="middle" font-size="9" fill="#CBD5E1">Cấm lồi Contour · Đều tải</text>
</svg>""",

    "diag_wb_cg": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">WEIGHT &amp; BALANCE: CG (%MAC) &amp; WEIGHT LIMITS</text>
  <!-- Fuselage side profile -->
  <path d="M 42 74 Q 56 60 88 60 L 274 60 L 316 40 L 322 40 L 304 68 L 282 78 L 88 78 Q 52 78 42 74 Z" fill="#CBD5E1"/>
  <!-- CG Envelope green bar -->
  <rect x="148" y="54" width="66" height="30" rx="5" fill="#10B981" fill-opacity="0.28" stroke="#10B981" stroke-width="2"/>
  <circle cx="180" cy="69" r="6" fill="#FACC15" stroke="#0F172A" stroke-width="2"/>
  <text x="180" y="48" text-anchor="middle" font-size="9.5" font-weight="800" fill="#34D399">CG trong %MAC an toàn</text>
  <text x="92" y="96" text-anchor="middle" font-size="9" fill="#F87171">← Quá mũi (Nặng kéo cần)</text>
  <text x="268" y="96" text-anchor="middle" font-size="9" fill="#F87171">Quá đuôi (Tail-Tipping) →</text>
  <!-- Weight formula boxes -->
  <rect x="16" y="110" width="328" height="42" rx="6" fill="#1E293B" stroke="#475569"/>
  <text x="180" y="127" text-anchor="middle" font-size="10" font-weight="800" fill="#F8FAFC">DOW + Payload = ZFW (≤ MZFW)</text>
  <text x="180" y="143" text-anchor="middle" font-size="10" font-weight="700" fill="#38BDF8">ZFW + Takeoff Fuel = TOW (≤ MTOW) → − Trip Fuel = LW (≤ MLW)</text>
</svg>""",

    "diag_deicing": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">CLEAN AIRCRAFT CONCEPT: DE-ICING &amp; ANTI-ICING</text>
  <!-- Step 1: Type I -->
  <rect x="18" y="34" width="152" height="82" rx="8" fill="#431407" stroke="#F97316" stroke-width="2"/>
  <text x="94" y="54" text-anchor="middle" font-size="12" font-weight="800" fill="#FB923C">Step 1 · Type I (除氷)</text>
  <text x="94" y="72" text-anchor="middle" font-size="10" font-weight="700" fill="#FFF">Dung dịch NÓNG ≥ 60°C</text>
  <text x="94" y="88" text-anchor="middle" font-size="9.5" fill="#FED7AA">Màu cam · Tẩy sạch băng,</text>
  <text x="94" y="102" text-anchor="middle" font-size="9.5" fill="#FED7AA">tuyết, sương giá trên cánh</text>
  <!-- Arrow -->
  <text x="180" y="80" text-anchor="middle" font-size="18" font-weight="900" fill="#38BDF8">→</text>
  <!-- Step 2: Type IV -->
  <rect x="190" y="34" width="152" height="82" rx="8" fill="#052E16" stroke="#10B981" stroke-width="2"/>
  <text x="266" y="54" text-anchor="middle" font-size="12" font-weight="800" fill="#34D399">Step 2 · Type IV (防氷)</text>
  <text x="266" y="72" text-anchor="middle" font-size="10" font-weight="700" fill="#FFF">Phủ gel chống tái đóng băng</text>
  <text x="266" y="88" text-anchor="middle" font-size="9.5" fill="#A7F3D0">Màu xanh lục · Tính HOT</text>
  <text x="266" y="102" text-anchor="middle" font-size="9.5" fill="#A7F3D0">(Holdover Time) từ lúc phun</text>
  <!-- Bottom rule -->
  <rect x="18" y="126" width="324" height="28" rx="6" fill="#7F1D1D" stroke="#EF4444"/>
  <text x="180" y="144" text-anchor="middle" font-size="9.8" font-weight="800" fill="#FECACA">CẤM phun vào ống Pitot · Cửa sổ buồng lái · Miệng hút động cơ!</text>
</svg>""",

    "diag_sms_heinrich": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">SMS · HEINRICH 1:29:300 &amp; SHELL MODEL</text>
  <!-- Heinrich Pyramid -->
  <polygon points="88,34 62,64 114,64" fill="#DC2626"/>
  <polygon points="62,64 42,98 134,98 114,64" fill="#F59E0B"/>
  <polygon points="42,98 20,136 156,136 134,98" fill="#0284C7"/>
  <text x="88" y="57" text-anchor="middle" font-size="10" font-weight="800" fill="#FFF">1 Nặng</text>
  <text x="88" y="86" text-anchor="middle" font-size="10" font-weight="800" fill="#0F172A">29 Nhẹ</text>
  <text x="88" y="122" text-anchor="middle" font-size="10" font-weight="800" fill="#FFF">300 ヒヤリハット</text>
  <text x="88" y="152" text-anchor="middle" font-size="9" fill="#CBD5E1">Báo cáo 300 để chặn 1</text>
  <!-- SHELL Model -->
  <rect x="234" y="72" width="52" height="32" rx="6" fill="#10B981"/>
  <text x="260" y="92" text-anchor="middle" font-size="11" font-weight="800" fill="#0F172A">L (Người)</text>
  <rect x="234" y="34" width="52" height="28" rx="5" fill="#1E293B" stroke="#38BDF8"/>
  <text x="260" y="52" text-anchor="middle" font-size="9.5" font-weight="700" fill="#7DD3FC">S (Quy trình)</text>
  <rect x="234" y="114" width="52" height="28" rx="5" fill="#1E293B" stroke="#38BDF8"/>
  <text x="260" y="132" text-anchor="middle" font-size="9.5" font-weight="700" fill="#7DD3FC">E (Môi trường)</text>
  <rect x="172" y="74" width="52" height="28" rx="5" fill="#1E293B" stroke="#38BDF8"/>
  <text x="198" y="92" text-anchor="middle" font-size="9.5" font-weight="700" fill="#7DD3FC">H (Thiết bị)</text>
  <rect x="296" y="74" width="52" height="28" rx="5" fill="#1E293B" stroke="#38BDF8"/>
  <text x="322" y="92" text-anchor="middle" font-size="9.5" font-weight="700" fill="#7DD3FC">L (Đồng đội)</text>
  <text x="260" y="154" text-anchor="middle" font-size="9" fill="#CBD5E1">Just Culture: Không đổ lỗi vô ý</text>
</svg>""",

    "diag_fod_jetblast": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">ENGINE DANGER ZONES: INTAKE SUCTION &amp; JET BLAST</text>
  <!-- Suction semicircle -->
  <path d="M 118 46 A 40 40 0 0 0 118 126 Z" fill="#F59E0B" fill-opacity="0.32" stroke="#FBBF24" stroke-width="2"/>
  <text x="66" y="83" text-anchor="middle" font-size="9.5" font-weight="800" fill="#FDE047">VÙNG HÚT</text>
  <text x="66" y="96" text-anchor="middle" font-size="8.5" fill="#FEF08A">Intake (≥5m)</text>
  <!-- Jet Engine nacelle -->
  <rect x="118" y="64" width="58" height="44" rx="10" fill="#64748B" stroke="#F8FAFC" stroke-width="2"/>
  <text x="147" y="90" text-anchor="middle" font-size="10" font-weight="800" fill="#FFF">ENGINE</text>
  <!-- Jet Blast cone -->
  <polygon points="176,72 342,38 342,134 176,100" fill="#DC2626" fill-opacity="0.34" stroke="#EF4444" stroke-width="2"/>
  <text x="262" y="83" text-anchor="middle" font-size="11" font-weight="800" fill="#FCA5A5">JET BLAST (ブラスト)</text>
  <text x="262" y="99" text-anchor="middle" font-size="9" fill="#FECACA">Luồng khí nóng cực mạnh</text>
  <text x="180" y="150" text-anchor="middle" font-size="9.5" font-weight="700" fill="#38BDF8">FOD (Vật thể lạ): Nhặt ngay mọi ốc vít, rác, dây buộc trên sân đỗ!</text>
</svg>""",

    "diag_gpu_hydrant": """<svg viewBox="0 0 360 165" width="360" height="165" style="display:block;margin:0 auto;max-width:100%;height:auto;">
  <rect x="2" y="2" width="356" height="161" rx="10" fill="#0B1324" stroke="#334155"/>
  <text x="180" y="20" text-anchor="middle" font-size="11" font-weight="800" fill="#38BDF8">GPU (400Hz) · HYDRANT REFUELING · APRON PIT COLORS</text>
  <!-- GPU box -->
  <rect x="18" y="36" width="102" height="58" rx="7" fill="#1E293B" stroke="#38BDF8" stroke-width="1.8"/>
  <text x="69" y="56" text-anchor="middle" font-size="11" font-weight="800" fill="#7DD3FC">GPU / eGPU</text>
  <text x="69" y="72" text-anchor="middle" font-size="9" fill="#E2E8F0">AC 115V / 400Hz</text>
  <text x="69" y="85" text-anchor="middle" font-size="8.5" fill="#94A3B8">Cấp điện thay APU</text>
  <!-- Earth bonding + Hydrant -->
  <rect x="132" y="36" width="210" height="58" rx="7" fill="#1E293B" stroke="#F59E0B" stroke-width="1.8"/>
  <text x="237" y="55" text-anchor="middle" font-size="10.5" font-weight="800" fill="#FDE047">Tiếp địa (アース) → Mới bơm dầu!</text>
  <text x="237" y="71" text-anchor="middle" font-size="9" fill="#E2E8F0">Hydrant Servicer (ống ngầm) · Refueler (&lt;30kL)</text>
  <text x="237" y="85" text-anchor="middle" font-size="8.5" fill="#FCA5A5">Cấm nguồn lửa / Giữ lối thoát hiểm trống</text>
  <!-- 4 Apron Pit Colors -->
  <circle cx="54" cy="124" r="13" fill="#F8FAFC" stroke="#94A3B8" stroke-width="2"/>
  <text x="54" y="150" text-anchor="middle" font-size="9" fill="#F8FAFC">Trắng: Xăng</text>
  <circle cx="138" cy="124" r="13" fill="#0284C7" stroke="#7DD3FC" stroke-width="2"/>
  <text x="138" y="150" text-anchor="middle" font-size="9" fill="#7DD3FC">Xanh: PC-Air</text>
  <circle cx="222" cy="124" r="13" fill="#DC2626" stroke="#FCA5A5" stroke-width="2"/>
  <text x="222" y="150" text-anchor="middle" font-size="9" fill="#FCA5A5">Đỏ: Điện/Đất</text>
  <circle cx="306" cy="124" r="13" fill="#EAB308" stroke="#FEF08A" stroke-width="2"/>
  <text x="306" y="150" text-anchor="middle" font-size="9" fill="#FDE047">Vàng: Chống sét</text>
</svg>""",
}

# Map keywords / term patterns (substring match against OPS_DICTIONARY `ja` or `en`)
# to either one of the 24 app SVGs (from renderQuizVisualSvg) or our 8 CUSTOM_SVGS.
VISUAL_RULES = [
    ("輪止め", "diag_chocks_cones"),
    ("セーフティコーン", "diag_chocks_cones"),
    ("衝突防止灯", "diag_chocks_cones"),
    ("ビーコン", "diag_chocks_cones"),
    ("マーシャリング", "marshal_stop"),
    ("駐機誘導", "marshal_stop"),
    ("搭乗橋", "diag_pbb_pushback"),
    ("PBB", "diag_pbb_pushback"),
    ("ロータンダ", "diag_pbb_pushback"),
    ("プッシュバック", "diag_pbb_pushback"),
    ("バイパスピン", "diag_pbb_pushback"),
    ("トーバー", "diag_pbb_pushback"),
    ("左舷", "diag_pbb_pushback"),
    ("右舷", "diag_pbb_pushback"),
    ("地上電源", "diag_gpu_hydrant"),
    ("GPU", "diag_gpu_hydrant"),
    ("ハイドラント", "diag_gpu_hydrant"),
    ("レフューエラー", "diag_gpu_hydrant"),
    ("アース接続", "diag_gpu_hydrant"),
    ("エプロンピット", "diag_gpu_hydrant"),
    ("デアイシング", "diag_deicing"),
    ("アンチアイシング", "diag_deicing"),
    ("クリーン・エアクラフト", "diag_deicing"),
    ("Holdover", "diag_deicing"),
    ("ULD", "diag_uld_types"),
    ("AKE", "diag_uld_types"),
    ("PMC", "diag_uld_types"),
    ("コンター", "diag_uld_types"),
    ("ビルドアップ", "diag_uld_types"),
    ("偏荷重", "diag_uld_types"),
    ("タイダウン", "diag_uld_types"),
    ("レンガ積み", "diag_uld_types"),
    ("DOW", "diag_wb_cg"),
    ("ZFW", "diag_wb_cg"),
    ("MZFW", "diag_wb_cg"),
    ("MTOW", "diag_wb_cg"),
    ("MLW", "diag_wb_cg"),
    ("%MAC", "diag_wb_cg"),
    ("重心", "diag_wb_cg"),
    ("トリム", "diag_wb_cg"),
    ("テールティッピング", "diag_wb_cg"),
    ("テールストライク", "diag_wb_cg"),
    ("LMC", "diag_wb_cg"),
    ("LIR", "diag_wb_cg"),
    ("ERA", "sign_era_red"),
    ("ESA", "sign_era_red"),
    ("ABL", "sign_era_red"),
    ("エプロン境界線", "sign_era_red"),
    ("滑走路", "sign_rwy_mand"),
    ("誘導路", "sign_twy_loc"),
    ("サービスレーン", "sign_apron_road"),
    ("場周道路", "sign_apron_road"),
    ("FOD", "diag_fod_jetblast"),
    ("ブラスト", "diag_fod_jetblast"),
    ("Jet Blast", "diag_fod_jetblast"),
    ("ウォッチマン", "diag_fod_jetblast"),
    ("エンジンランナップ", "diag_fod_jetblast"),
    ("自走アウト", "diag_fod_jetblast"),
    ("SMS", "diag_sms_heinrich"),
    ("ハインリッヒ", "diag_sms_heinrich"),
    ("SHELL", "diag_sms_heinrich"),
    ("ヒヤリハット", "diag_sms_heinrich"),
    ("Just Culture", "diag_sms_heinrich"),
    ("CAO", "dgr_cao"),
    ("危険物", "dgr_c3"),
    ("DGR", "dgr_c3"),
    ("NOTOC", "dgr_c3"),
    ("リチウム", "dgr_c9_li"),
    ("Lithium", "dgr_c9_li"),
    ("ドライアイス", "dgr_c9_li"),
]

# Extra high-frequency exam terms not explicitly standalone in OPS_DICTIONARY
EXTRA_TERMS = [
    {
        "cat": "ramp", "ja": "GSE（地上支援機材）", "kana": "じーえすいー",
        "en": "Ground Support Equipment",
        "vi": "Toàn bộ xe và thiết bị phục vụ mặt đất (Tug, GPU, PBB, Belt Loader, High-Lift, Catering, Fueler…).",
        "aliases": ["GSE", "地上支援機材"],
        "visual": "diag_pbb_pushback",
    },
    {
        "cat": "ramp", "ja": "APU（補助動力装置）", "kana": "えーぴーゆー",
        "en": "Auxiliary Power Unit",
        "vi": "Động cơ tuabin nhỏ ở đuôi tàu bay cấp điện và khí nén khi động cơ chính tắt — tắt để nối GPU tiết kiệm nhiên liệu và giảm tiếng ồn.",
        "aliases": ["APU", "補助動力装置"],
        "visual": "diag_gpu_hydrant",
    },
    {
        "cat": "cargo", "ja": "AKE（LD3コンテナ）", "kana": "えーけーいー",
        "en": "AKE / LD3 Lower-Deck Container",
        "vi": "Thùng container nhôm đáy vát phổ biến nhất trên máy bay thân rộng (max 1.588 kg), chuyên chở hành lý và hàng hóa hầm bụng.",
        "aliases": ["AKE", "LD3"],
        "visual": "diag_uld_types",
    },
    {
        "cat": "cargo", "ja": "PMC（アルミパレット）", "kana": "ぴーえむしー",
        "en": "PMC 96×125 in Aircraft Pallet",
        "vi": "Mâm pallet nhôm phẳng tiêu chuẩn 96×125 inch (318×244 cm), buộc hàng bằng lưới (Net) và không được lồi quá khung Contour.",
        "aliases": ["PMC"],
        "visual": "diag_uld_types",
    },
    {
        "cat": "ramp", "ja": "HOT（ホールドオーバータイム）", "kana": "ほーるどおーばーたいむ",
        "en": "Holdover Time (Anti-icing Effective Time)",
        "vi": "Thời gian ước tính dung dịch chống đóng băng (Type IV) còn bảo vệ cánh không bị tái đóng băng — tính từ lúc BẮT ĐẦU phun.",
        "aliases": ["Holdover Time", "ホールドオーバータイム", "HOT"],
        "visual": "diag_deicing",
    },
    {
        "cat": "safety", "ja": "ジャストカルチャー（公正な文化）", "kana": "じゃすとかるちゃー",
        "en": "Just Culture (SMS)",
        "vi": "Văn hóa công bằng trong SMS: không trừng phạt sai sót vô ý để khuyến khích báo cáo trung thực, nhưng xử lý nghiêm hành vi cố tình vi phạm.",
        "aliases": ["Just Culture", "ジャストカルチャー"],
        "visual": "diag_sms_heinrich",
    },
    {
        "cat": "cargo", "ja": "リチウム電池（Class 9）", "kana": "りちうむでんち",
        "en": "Lithium Batteries (Class 9 DGR)",
        "vi": "Pin Lithium thuộc hàng nguy hiểm Nhóm 9: có nguy cơ tự bốc cháy (Thermal Runaway); pin sạc dự phòng BẮT BUỘC xách tay, cấm ký gửi.",
        "aliases": ["リチウム電池", "リチウムイオン電池", "Lithium"],
        "visual": "dgr_c9_li",
    },
    {
        "cat": "cargo", "ja": "ドライアイス（UN1845）", "kana": "どらいあいす",
        "en": "Dry Ice (Solid CO2 · Class 9)",
        "vi": "Đá khô thăng hoa thành khí CO₂ có thể gây ngạt trong hầm hàng và khoang khách — giới hạn tổng khối lượng trên chuyến bay, cấm nhốt kín không thoát khí.",
        "aliases": ["ドライアイス", "Dry Ice", "UN1845"],
        "visual": "dgr_c9_li",
    },
    {
        "cat": "ramp", "ja": "AOG（運航不能機材）", "kana": "えーおーじー",
        "en": "Aircraft On Ground",
        "vi": "Tình trạng máy bay gặp sự cố kỹ thuật không thể cất cánh, cần ưu tiên cao nhất để đổi máy bay (Ship Change) hoặc vận chuyển phụ tùng gấp.",
        "aliases": ["AOG"],
        "visual": None,
    },
    {
        "cat": "ramp", "ja": "OTP（定時運航率）", "kana": "おーてぃーぴー",
        "en": "On-Time Performance",
        "vi": "Tỷ lệ khởi hành/đến đúng giờ — rất quan trọng trong hàng không nhưng LUÔN xếp sau An toàn (Safety First).",
        "aliases": ["OTP", "定時運航"],
        "visual": "diag_sms_heinrich",
    },
    {
        "cat": "cargo", "ja": "ERG（緊急時対応指針）", "kana": "いーあーるじー",
        "en": "Emergency Response Guide (ICAO Doc 9481)",
        "vi": "Tài liệu hướng dẫn xử lý khẩn cấp khi hàng nguy hiểm rò rỉ hoặc cháy nổ, đi kèm mã Drill Code trên NOTOC.",
        "aliases": ["ERG"],
        "visual": "dgr_c3",
    },
    {
        "cat": "ramp", "ja": "マーシャラー（誘導員）", "kana": "まーしゃらー",
        "en": "Aircraft Marshaller",
        "vi": "Nhân viên cầm gậy phát sáng (wand) đứng trước mũi tàu bay ra tín hiệu tay dẫn máy bay lăn đúng vạch dừng (Stop Bar).",
        "aliases": ["マーシャラー", "Marshaller", "誘導員"],
        "visual": "marshal_stop",
    },
    {
        "cat": "wb", "ja": "CG（重心位置）", "kana": "しーじー",
        "en": "Center of Gravity",
        "vi": "Điểm cân bằng trọng lượng của tàu bay, tính theo %MAC. CG lệch quá giới hạn gây mất kiểm soát cất cánh hoặc sập đuôi (Tail-Tipping).",
        "aliases": ["CG"],
        "visual": "diag_wb_cg",
    },
]


def resolve_visual_key(ja_text, en_text):
    combined = f"{ja_text} {en_text}"
    for needle, vkey in VISUAL_RULES:
        if needle in combined:
            return vkey
    return None
