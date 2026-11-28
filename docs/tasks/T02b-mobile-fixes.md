# T02b — Sửa 5 lỗi còn lại sau T02 (giao diện iPhone / iPad) (Antigravity)

## Bối cảnh
T02 (PR #6) đã gộp vào `main` và đạt phần lớn yêu cầu: không cuộn ngang ở cả 7 kích thước, nút ≥ 44px, chữ thân 16px, thanh trên/thanh tab dưới đúng thiết kế.
Claude review lại bản `main` ngày 2026-11-29 (Chrome headless, 7 kích thước × 10 màn, so ảnh desktop trước/sau) và còn **5 lỗi** dưới đây. Task này chỉ sửa đúng 5 lỗi đó, **không làm lại giao diện**.

Kích thước kiểm tra giữ như T02: iPhone SE 375×667 · iPhone 15 390×844 / 844×390 · iPhone 15 Pro Max 430×932 · iPad 820×1180 / 1180×820 · Desktop 1440×900.

---

## Lỗi 1 — Biểu đồ CG ở W&B chữ quá nhỏ (ưu tiên cao nhất)
**Hiện trạng:** ở iPhone 390×844, **29/32 nhãn** trong biểu đồ CG envelope hiển thị chỉ **6–8px** (trục %MAC, trục tấn, MTOW/MLW/MZFW, TOW/LW/ZFW, dòng chú thích cuối). Nguyên nhân: SVG `viewBox` rộng nhưng bị co theo bề ngang màn, nên chữ (font-size 7.5–10.5 đơn vị) bị thu nhỏ theo.
**Vị trí:** `renderCgEnvelopeSvg()` trong `src/engines/wbEngine.js` (svg dòng ~801, gắn vào `#wb-svg-wrap` ở `src/modules/wbModule.js:428`). Biểu đồ thứ hai ở dòng ~839 (`viewBox="0 0 480 164"`) cũng phải kiểm tra.
**Yêu cầu:**
- Trên màn ≤ 900px, mọi chữ trong biểu đồ hiển thị **≥ 12px** (đo kích thước thật trên màn, không phải số trong thuộc tính).
- Cách làm được chọn 1 trong 2 (ưu tiên A):
  - **A.** Chỉ dùng CSS trong `src/styles/mobile.css`: cho `#wb-svg-wrap > svg` một `min-width` (khoảng 560–600px) và đặt `#wb-svg-wrap` thành khung cuộn ngang **bên trong thẻ** (`overflow-x: auto`), giống quy tắc bảng rộng của T02.
  - **B.** Nếu A làm biểu đồ khó xem, được sửa **riêng phần font-size** trong `renderCgEnvelopeSvg()` (ví dụ nhận thêm tham số `compact`), **không đổi** công thức, toạ độ, giới hạn hay logic tính CG.
- Desktop 1440×900: biểu đồ **giữ nguyên**.

## Lỗi 2 — Màn Thi khi xoay ngang iPhone: thanh nút che câu hỏi
**Hiện trạng:** ở 844×390, thanh `.qz-sticky-nav` ("◀ 前の問題 · 🎲 · 次の問題 ▶") dính đáy (`bottom: 60px`) và cao ~70px. Cộng thêm thanh trên và thanh tab dưới, màn đầu tiên **không còn thấy câu hỏi**, chỉ thấy "1 / 342 · Q01".
**Vị trí:** `src/styles/mobile.css` khoảng dòng 812 (`.qz-sticky-nav`) và khối `@media (max-width: 932px) and (max-height: 500px) and (orientation: landscape)` (~dòng 1180).
**Yêu cầu:**
- Trong khối media màn ngang thấp: `.qz-sticky-nav` thành `position: static` (nằm ngay dưới 4 đáp án), nút cao 44px.
- Thanh đồng hồ thi (`.qz-exam-sticky-head`) ở màn ngang: không dính, hoặc dính nhưng cao ≤ 44px.
- Màn đầu 844×390 phải thấy **câu hỏi + ít nhất đáp án A** mà không cần cuộn.
- iPhone dọc giữ nguyên như hiện tại (đang tốt).

## Lỗi 3 — 3D khi xoay ngang iPhone chưa toàn màn
**Hiện trạng:** ở 844×390, vẫn còn thanh trên (44px) + thanh tab dưới (48px) + hàng tab con, nên khung 3D chỉ cao **~180px**. Spec T02 mục 5 yêu cầu: *"iPhone ngang: 3D toàn màn, thanh công cụ nổi mờ ở mép dưới, bảng ẩn sau nút ☰"*.
**Vị trí:** `src/styles/mobile.css` (khối media màn ngang), `src/modules/airport3dModule.js` (chỉ thêm class/wrapper, không đổi logic).
**Yêu cầu:**
- Khi màn ngang thấp (≤ 500px cao) **và đang ở màn 3D**: ẩn thanh trên, thanh tab dưới và hàng tab con (gợi ý: thêm class `a3d-active` lên `body` trong `switchModule()` ở `src/main.js`, rồi viết CSS theo class đó).
- Khung 3D cao **≥ 85%** chiều cao màn; thanh công cụ nổi ở mép dưới, nền mờ (dùng màu nền hiện có + `backdrop-filter`, không thêm màu mới).
- Phải có đường thoát: nút ☰ (hoặc nút "←") nổi ở góc trên trái để mở ngăn kéo/quay lại, vùng bấm ≥ 44px, tôn trọng `env(safe-area-inset-*)` (tai thỏ khi xoay ngang).
- Không sửa `src/three3d/*`. Khung 3D phải tự resize đúng khi xoay qua lại dọc ↔ ngang (kiểm tra không bị méo hình).

## Lỗi 4 — Desktop bị thay đổi: khoảng cách giữa các đáp án tăng gấp đôi
**Hiện trạng:** T02 thêm class `quiz-opt` vào nút đáp án ở Thi luyện tập (`quizModule.js`) và Hành khách/DGR (`opsModules.js`). Class này trong `app.css:791` có sẵn `margin-bottom: 8px`, cộng với `gap: 8px` của khung `.qz-opts-col` → khoảng cách **8px thành 16px ở desktop**. Nút cũng nhận thêm hiệu ứng hover của `.quiz-opt`. Spec yêu cầu desktop 1440×900 **không thay đổi**.
**Yêu cầu:**
- Thêm vào `src/styles/mobile.css` (ngoài mọi media query): `.qz-opts-col > .quiz-opt { margin-bottom: 0; }`.
- Kiểm tra lại desktop ở màn Thi luyện tập, Hành khách, DGR: ảnh trước T02 (commit `ac784d6`) và sau phải **khớp pixel** ở vùng đáp án. Nếu hover mới làm khác giao diện cũ thì giới hạn hover đó trong `@media (max-width: 900px)`.

## Lỗi 5 — Ngắt dòng cắt đôi một từ
**Hiện trạng (iPhone 390 dọc):**
- `src/modules/dashboard.js:60`: tiêu đề "受験ロードマップ：1号 → GSE運転 → 搭載 → 2号" bị ngắt thành "… → GSE / 運転 → …".
- Một đáp án có cụm "（赤ビーコン）" bị ngắt thành "（赤 / ビーコン）" (chuỗi nằm trong `src/data/quizBank.js` / `centrairNgo.js`, **không sửa file dữ liệu**).
**Yêu cầu:**
- Tiêu đề lộ trình: bọc từng chặng trong `<span style="white-space:nowrap">` (hoặc class `nowrap` dùng chung), để chỉ ngắt ở mũi tên "→". Làm cho cả 3 ngôn ngữ.
- Cụm "Chữ Latin + Kanji" (GSE運転, PBB接続…) và cụm trong ngoặc （…） ngắn: xử lý chung ở `src/core/jaPhraseWrap.js` — coi là một cụm không được ngắt. Không sửa chuỗi câu hỏi.
- Vẫn cấm `word-break: break-all` / `overflow-wrap: anywhere`.
- Tự rà thêm các màn khác ở 375 và 390 px: liệt kê trong PR mọi chỗ còn cắt từ đã tìm và đã sửa.

---

## Phạm vi file
- **Được sửa:** `src/styles/mobile.css`, `src/main.js` (chỉ thêm class trạng thái), `src/modules/airport3dModule.js`, `src/modules/dashboard.js`, `src/core/jaPhraseWrap.js`.
- **Chỉ khi chọn cách B ở Lỗi 1:** phần font-size trong `renderCgEnvelopeSvg()` của `src/engines/wbEngine.js`.
- **Không sửa:** `src/three3d/*`, `src/data/*`, logic tính toán trong `src/engines/*`, nội dung câu hỏi.
- Sửa CSS/JS xong: tăng `CACHE_NAME` trong `sw.js` (hiện là `v31` → `v32`) và chạy lại `python3 scripts/build_singlefile.py`.

## Tiêu chí nghiệm thu
- [ ] **Lỗi 1:** ở 375 / 390 / 430 / 820 px, mọi chữ SVG của biểu đồ W&B hiển thị ≥ 12px. Đo bằng console:
  `[...document.querySelectorAll('#wb-svg-wrap svg text')].map(t=>{const m=t.getScreenCTM();return parseFloat(getComputedStyle(t).fontSize)*Math.hypot(m.a,m.b)}).filter(x=>x<12).length === 0`
- [ ] **Lỗi 2:** ảnh 844×390 màn Thi luyện tập và Thi bấm giờ thấy được câu hỏi + đáp án A ngay khi mở.
- [ ] **Lỗi 3:** ảnh 844×390 màn 3D: khung 3D ≥ 85% chiều cao, có nút thoát; xoay dọc lại thì thanh trên/tab dưới hiện lại bình thường.
- [ ] **Lỗi 4:** ảnh desktop 1440×900 trước (`ac784d6`) / sau ở Thi luyện tập + Hành khách giống nhau.
- [ ] **Lỗi 5:** không còn "GSE / 運転", "赤 / ビーコン" và các chỗ cắt từ khác ở 375 / 390 px (JA, VI, EN).
- [ ] Không hồi quy T02: ở mọi kích thước và mọi màn vẫn `document.documentElement.scrollWidth <= window.innerWidth`; nút ≥ 44px giữ ≥ 95%.
- [ ] Không lỗi console ở JA / VI / EN; `node --check` các file .js đã sửa OK; `python3 scripts/build_singlefile.py` OK.
- [ ] Ảnh chụp trước/sau cho từng lỗi đính kèm **trong PR** (không commit PNG vào repo).
- [ ] PR có mục **Cần Claude xác minh** cho chỗ đổi markup (Lỗi 3, Lỗi 5) và nếu chọn cách B ở Lỗi 1.
