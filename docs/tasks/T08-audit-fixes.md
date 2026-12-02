# T08 — Sửa lỗi sau đợt kiểm tra tổng thể `main` (Claude audit 2026-12-02, commit `ca50345`) (Antigravity)

**Nhánh:** `agent/T08-audit-fixes` tạo từ `main` (`ca50345`). 1 PR, mỗi mục 1 commit theo thứ tự dưới đây. Không merge.

Claude đã kiểm tra toàn bộ `main` sau T06c, T07 và 3 PR ERA (#21, #22, #23):
- chạy thử 13 màn × 6 cỡ màn hình × 3 ngôn ngữ (234 trạng thái);
- kiểm 356 câu hỏi, 62 chuyến bay, service worker, bản offline;
- dựng mô hình 3D thật để đo vị trí xe;
- đọc code các phần mới.

**Phần đạt (giữ nguyên):**
- `node --check` toàn bộ OK; không lỗi console ở bất kỳ màn nào; không cuộn ngang ở mọi màn trừ ULD (mục M1).
- Service worker cache đủ 32 module + 4 GLB.
- Bản offline build lại khớp.
- `check_schedule.mjs` 0 lỗi.
- Câu hỏi không trùng id, đủ 3 ngôn ngữ, đáp án hợp lệ.
- ERA của 29 stand không chồng nhau.
- Ô ESA Spot 7 nằm ngoài ERA; không xe nào nằm trên đường cánh khi lăn vào.

---

## Lỗi nặng (phải sửa trước)

### H1 — Nhiệm vụ W&B trong ca làm mất toàn bộ hàng và hành lý (T06c #3)
`loadWbFromShiftFlight()` (`src/modules/wbModule.js` ~dòng 214):
- coi mỗi khoang hàng là **một số** (`inp.holds[h.id] = put`), nhưng engine dùng **object** `{ bag, cargo }` (xem `makeBalancedDefaultInput()` trong `wbEngine.js:888`);
- đọc `h.maxKg`, nhưng profile dùng **`h.maxWeight`** → `Math.min(undefined, …) = NaN`.

**Kết quả đo:** chuyến NH 3101 A320 (156 khách, 124 kiện hành lý, 1.150 kg hàng). Banner ghi đủ tải, nhưng **cả 3 khoang hàng = 0 kg**; ZFW chỉ còn máy bay + khách. Người học lập loadsheet trên dữ liệu sai. Nhánh "đảm bảo FAIL" cũng hỏng vì cùng lỗi.

**Sửa:**
- Ghi `inp.holds[h.id] = { bag, cargo }`: hành lý = số kiện × khối lượng chuẩn/kiện (ghi nguồn hoặc nhãn "giá trị tập huấn"); hàng = `cargoKg`. Dùng `h.maxWeight`.
- Bỏ `Math.max(1800, …)` — không được tự thêm tải không có trong chuyến.
- Không cộng thêm tải vào khoang sau; chỉ **dời** tải giữa các khoang và khu ghế để tạo lệch CG. Tổng ZFW phải bằng đúng tải của chuyến.
- **Kiểm tra giải được:** sau khi tạo tải lệch, chạy thử tự động 1 cách phân bổ lại (giữ nguyên tổng) để chắc chắn tồn tại lời giải PASS. Không có lời giải thì giảm độ lệch.

**Nghiệm thu:**
- Script mới `scripts/check_wb_shift.mjs`: với **mọi** rotation có `load` trong `flightSchedule.js`:
  - (a) không ô nào `NaN`;
  - (b) tổng hàng + hành lý trong khoang = tải của chuyến (sai số ≤ 1 kg);
  - (c) trạng thái ban đầu FAIL;
  - (d) tồn tại phân bổ PASS.

### H2 — "Tiếp tục mô phỏng 3D" không khôi phục được (T07 A.5)
Vòng lặp `startAirport3dLoop()` (`airport3dModule.js` ~dòng 1488) gọi `saveA3dResume()` **ngay khung hình đầu tiên** sau khi mở lại app, ghi đè dữ liệu cũ bằng trạng thái mới (pha 1).

**Đo:** đang ở pha 6/10 → tải lại trang → bấm "Tiếp tục" → về **1/10 着陸**.

**Sửa:**
- Không lưu resume khi banner "Tiếp tục?" đang chờ trả lời (`appState.a3dResume && !a3d._resumeHandled`).
- Khôi phục xong thì mới bắt đầu lưu lại chu kỳ 5 giây.
- Chỉ hiện banner khi lần trước rời màn 3D giữa chừng (pha > 1 hoặc đang làm nhiệm vụ), không hiện mỗi lần chuyển module.

**Nghiệm thu:** pha 6 → reload → "Tiếp tục" → đúng pha 6 và đúng tiến độ (±0.05); drive: đúng vị trí xe ±0.5 m.

### H3 — Script kiểm tra ERA bị hỏng từ PR #21 → che mất 1 lỗi thật
`node scripts/check_era_standby.mjs` hiện **crash** (`ReferenceError: fwdEsaZMin is not defined`): script đọc tham số `addDashedBox(...)` trong `AirportScene3D.js`, mà PR #22/#23 đổi thành biến `fwdEsaZMin` / `fwdEsaZMax`. 3 PR ERA đã được merge khi script không chạy được.

**Lỗi thật bị che:** Claude dựng mesh thật tại vị trí chờ mới ở Spot 7:
- **xe nhiên liệu (hydrant)** khung bao x −40.3…−33.7, z 38.7…42.5 → **đè lên cả 2 đoàn dolly** (beltTractor x −41.1…−37.9 và dollyTrain x −35.6…−32.4, đều z 24.3…39.6), chồng 0.9 m;
- xe nhiên liệu chạm sát mép ô ESA (z 42.5) và mép đường GSE phía trước (43.5).

**Sửa:**
1. Sửa script để tính đúng biến ESA mới. Tốt hơn: tách công thức ERA/ESA/vị trí chờ thành 1 hàm thuần dùng chung (vd. `src/three3d/spotLayout.js`) để cả scene lẫn script import, không parse mã nguồn bằng regex nữa.
2. Xếp lại xe nhiên liệu: không chồng xe khác (khoảng cách ≥ 1.0 m), nằm trọn trong ô ESA, cách đường GSE ≥ 1.0 m.
3. **Kiểm tra bắt buộc trước PR:**
   - Thêm `scripts/check_all.sh` chạy **mọi** script kiểm tra (`check_era_standby`, `check_schedule`, `check_wb_shift` và `node --check` toàn bộ `src`). Exit ≠ 0 nếu có 1 script lỗi hoặc crash.
   - Ghi vào `AGENTS.md`: "Không mở PR khi `scripts/check_all.sh` chưa PASS; dán kết quả vào mô tả PR."

**Nghiệm thu:** `scripts/check_all.sh` PASS; chạy trên `ca50345` phải FAIL (bắt được crash + xe chồng nhau).

---

## Lỗi trung bình

### M1 — Màn ULD tràn ngang trang (desktop + iPad ngang)
Khung "Load-Rated Strap & Directional Restraint": 3 ô chọn `#uld-strap-sel`, ô điểm neo, ô góc là `<select>` gốc, chữ dài → tràn ra ngoài thẻ:
- trang rộng 1.479 px trên màn 1.440 (EN);
- 1.283–1.327 px trên iPad ngang 1.180 (cả 3 ngôn ngữ).

**Sửa:** dùng class select của app (`width:100%; max-width:100%`), xếp 1 ô / dòng khi hẹp; tên dây ngắn trong ô chọn (vd. "5,000 lbf · 標準"), chi tiết hiện dưới ô.

### M2 — Giới hạn sàn mâu thuẫn trong cùng 1 màn
- Trò chơi ULD dùng `ULD_SIM_SPECS.PMC_LD.floorLimitKgM2 = 1.460` (PMC **khoang dưới**). Ngay bên dưới, bảng tham chiếu ghi khoang dưới thân rộng **976 kg/m²**. Câu Q111/Q113 lại dùng **980** cho PMC.
- → Người học thấy 3 con số khác nhau cho cùng 1 việc, và trò chơi cho PASS kiện 1.400 kg/m² ở khoang dưới.

**Sửa:**
- Giới hạn dùng để chấm = `min(giới hạn mâm ULD, giới hạn khoang máy bay)` theo vị trí (LD / MD).
- Thống nhất 1 bảng nguồn `AIRCRAFT_FLOOR_LIMITS`. Sửa Q111/Q113 theo cùng số (giữ 976 nếu nguồn là 200 lb/ft²).
- Ghi nguồn hoặc nhãn "giá trị tập huấn".

### M3 — Câu hỏi trong ca không xáo đáp án
KY, câu kiểm tra nhanh, câu xử lý sự kiện trong `shiftModule.js`: thứ tự đáp án cố định — 7/12 nhóm có đáp án đúng ở vị trí **A**; 6 nhóm chỉ có 2 lựa chọn.

**Sửa:**
- Xáo thứ tự mỗi lần hiện (Fisher–Yates).
- Câu sự kiện ≥ 3 lựa chọn, độ dài cân bằng theo T04.
- Không để `data-ok="1"` trong DOM: kiểm đáp án bằng index trong JS.

### M4 — Semi-trailer đỗ tĩnh nằm trong ERA Stand 5
`a3d.worldDollies` `D_SEMI` (x 196, z 14) nằm **trong ERA của stand 5** (sx 210). → Dời ra ngoài mọi ERA; thêm kiểm tra mọi xe/dolly tĩnh với ERA của **tất cả 29 stand** (không chỉ 3 spot trong `A3D_SPOTS`) vào `check_all.sh`.

### M5 — Chữ nhỏ trên điện thoại ở màn ULD (V5 của T07 chưa xong)
Tiêu đề bảng áp lực sàn và bảng dây chằng (`th`) **11.5 px** ở 375 / 390 / 820 (cả JA/VI/EN). → ≥ 12 px.

---

## Lỗi nhẹ / nội dung

- **L1** — Chip pha "プッシュバック" bị ngắt thành "プッシュバッ / ク" ở iPad ngang 1.180 (chip rộng 87 px). → `white-space: nowrap` hoặc `min-width` cho `.phase-chip`.
- **L2** — Nút thu gọn thanh điều khiển 3D `#a3d-oc-handle` chỉ cao 24 px trên iPhone dọc. → ≥ 44 px.
- **L3** — Số câu ghi cứng đã sai:
  - tiêu đề "342問 / 342 câu" (thực tế **352** câu thi; 356 gồm 4 câu luyện bộ đàm MCA);
  - "NGO 50問 / 全50問完全模試" (thực tế 52).
  - NGO51–52 là quy tắc thực tế do Lâm xác nhận nhưng nằm trong bộ "公式教材 J01–J08 準拠" → thêm `src: 'NGO現場運用（Lâm確認）'` và hiện nguồn khác bộ chính thức.
  - Đếm động thay vì ghi cứng.
- **L4** — Nhiệm vụ an toàn trong ca cần tick **4 ô mới**; ô đã tick từ trước phải bỏ tick rồi tick lại mà không có hướng dẫn. → Khi mở nhiệm vụ, hiện danh sách kiểm tra riêng cho lượt này (không dùng trạng thái tick cũ).
- **L5** — Nội dung cần nguồn hoặc nhãn "giá trị tập huấn":
  - ~~câu "dừng cách đuôi máy bay đang lăn tối thiểu 100 m"~~ → **ĐÃ CÓ NGUỒN**: Centrair 車両運転講習 教材2 J03-6 §03 (khi băng qua service lane, cách máy bay đã đi qua ≥ 100 m ≈ 2 stand). Giữ câu này, chỉ thêm `src: 'J03-6'`. Không xóa.
  - Q115 ghi "NAS 3610 / MS22000 / nhãn vàng" cho dây 5.000 lbf (NAS 3610 là tiêu chuẩn ULD, không phải dây; màu nhãn không phải tiêu chuẩn);
  - Q117/Q118 trình bày 1.5g / 2.0g như quy định chung (UI đã ghi "giá trị tập huấn" nhưng câu hỏi thì không);
  - Q113 coi toàn bộ diện tích spreader là diện tích chịu lực.
- **L6** — Xáo đề thi bằng `sort(() => Math.random() - 0.5)` (`quizModule.js:148`) bị lệch phân bố → dùng Fisher–Yates.
- **L7** — 2 file video `promo_fb_story_*.mp4` (~21 MB) đang nằm ở gốc repo, chưa track → thêm `*.mp4` vào `.gitignore` hoặc chuyển ra ngoài repo để không lỡ commit.

---

## Chưa kiểm được (cần Lâm)
- **Lỗi "lăn chuột / chạm → chạy lại từ đầu" trên iPhone thật (T07 V2):** trên máy giả lập không tái hiện được (30 lần chạm, 40 nấc lăn chuột: không mất ngữ cảnh, không reload). Sau khi H2 sửa xong và deploy, Lâm thử trên iPhone; nếu còn lỗi, gửi giá trị `__a3dDiag` (Safari → Develop → iPhone → Console).

## Phạm vi file
`src/modules/wbModule.js`, `src/modules/airport3dModule.js`, `src/three3d/AirportScene3D.js`, `src/three3d/TurnaroundScene3D.js` (hoặc file mới `src/three3d/spotLayout.js`), `src/modules/uldBuildupModule.js`, `src/modules/shiftModule.js`, `src/modules/opsModules.js`, `src/modules/quizModule.js`, `src/modules/dashboard.js`, `src/main.js`, `src/data/quizBank.js` (chỉ sửa Q111–Q118), `src/data/centrairNgo.js` (chỉ thêm `src` cho NGO51–52), `src/styles/*.css`, `scripts/*`, `AGENTS.md`, `.gitignore`, `sw.js`.
Tăng `CACHE_NAME`, chạy `python3 scripts/build_singlefile.py`.

## Tiêu chí nghiệm thu chung
- [ ] `scripts/check_all.sh` PASS trên nhánh; FAIL trên `ca50345`. Dán kết quả vào PR.
- [ ] H1, H2, H3 đạt đúng phần "Nghiệm thu" của từng mục.
- [ ] Không cuộn ngang ở 375 / 390 / 844×390 / 820 / 1.180×820 / 1.440 trên mọi màn (đặc biệt ULD), JA/VI/EN.
- [ ] Không chữ < 12 px, không nút < 44 px trên điện thoại ở các màn đã sửa; không cắt đôi từ.
- [ ] Không lỗi console; bản offline khớp.

---

## Vòng 2: kết quả review của Claude (2026-12-02)

**Đã đạt (Claude tự đo lại):**

- `check_all.sh` PASS, và **bắt được lỗi khi Claude cố tình làm sai** (đặt xe hydrant chồng lên dolly, hoặc dời D_SEMI vào ERA stand 5 → exit 1).
- H1, phần dữ liệu: 62/62 chuyến không NaN. Tổng hàng ở hầm bằng đúng `bagPcs × 14 + cargoKg` của chuyến (không chuyến nào bị cắt bớt), số khách đúng, lời giải giữ nguyên khối lượng.
- H2: ở phase 6, reload 2 lần mà không bấm gì, rồi bấm Resume → vẫn phase 6. Bấm "Từ đầu" → phase 1.
- M1, M5, L1: quét 78 màn × 3 ngôn ngữ: **0 tràn ngang** (trước có 5), 0 chữ < 12 px, 0 lỗi console.
- L2: tay kéo cao 44 px trên mobile.
- M2, M3, L5, L6, L7, cùng bản offline build lại giống hệt và SW v44: đạt.

**Phải sửa:**

- **R1 (nặng): H1 đi đúng đường người dùng thì bị crash.**
  - Lỗi: `loadWbFromShiftFlight()` vẫn dùng biến `totalPax` và `ld` đã bị xóa → `ReferenceError: totalPax is not defined` mỗi lần mở W&B từ ca làm việc (`main.js:632`). Khung hướng dẫn nhiệm vụ không hiện, console báo lỗi.
  - `check_wb_shift.mjs` không bắt được vì chỉ gọi `buildShiftWbInput`.
  - Cách sửa: tách hàm thuần `buildShiftWbMessage(built, flightInfo)`. Lấy `totalPax` = tổng `built.input.pax`, và `ld = flightInfo.load`. Cho `check_wb_shift.mjs` gọi hàm này với cả 62 chuyến và kiểm: không ném lỗi, không chứa `NaN` / `undefined`.
  - Claude đã thử sửa đúng như vậy: 6 chuyến đầu ngày 1 hiện FAIL ban đầu, không NaN, 0 lỗi.
- **R2: L3 chưa xong.** `src/core/commandPalette.js` dòng 24 và 31 vẫn ghi cứng "(50問)" và "(342問)" (thực tế là 52 và 352). Hãy đếm động giống `quizModule.js`.
- **R3: `check_all.sh` dòng 31 đang loại trừ `src/data/ngoLayout.js`.** Bỏ phần loại trừ này, vì T09 cần kiểm cả file đó.
- **R4 (nhẹ, nên sửa):** 2 câu sự kiện ca làm (shiftModule.js khoảng dòng 249 và 264) có đáp án đúng dài hơn các phương án sai 7–12 ký tự, gây gợi ý theo độ dài. Viết lại cho các phương án dài ngang nhau, chênh không quá 3 ký tự.

Sửa xong, chạy `check_all.sh`, push lên cùng nhánh để cập nhật PR. **Không tự merge.**
