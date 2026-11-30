# T07 — Sửa lỗi 3D tự chạy lại · Camera di chuyển tự do · Kéo dolly theo số lượng + nhiệm vụ dọn dolly · Spreader & dây chằng (strap) theo tải (Antigravity)

**Nhánh:** `agent/T07-3d-freecam-towing-loading` tạo từ `main` **sau khi** T06/T06c đã merge. 1 PR, mỗi Phần 1 commit (A → E).

Người dùng (Lâm, từng làm ground handling) báo:
1. Máy tính: **lăn chuột** trong màn 3D → mô phỏng **chạy lại từ đầu**. Điện thoại: **chạm** vào màn 3D cũng bị tương tự.
2. Chưa có **chế độ di chuyển tự do**: "3D tự do" hiện chỉ đứng một chỗ xoay vòng.
3. Kéo dolly: xe bulk tối đa 6 khi ghép 3 + 3; dolly 96" (PMC) kéo tối đa theo tài liệu; cần chế độ **kéo theo số lượng** để đi **dọn dolly**.
4. Thêm **spreader nhiều kích thước** để phân tải xuống sàn, và **nhiều loại strap** với tải trọng khác nhau, chọn theo trọng lượng hàng.

---

## Phần A — Lỗi "lăn chuột / chạm → mô phỏng chạy lại từ đầu" (ưu tiên cao nhất)

### Claude đã kiểm tra
- Trên Chrome headless (desktop 1440 và iPhone 390): lăn chuột, chạm, kéo ở 3 chế độ flight / drive / ops3d → **không tái hiện được**. Pha bay giữ nguyên, canvas và scene không bị tạo lại, trang không tải lại.
- Vì vậy lỗi nhiều khả năng chỉ xảy ra trên **máy thật**. 3 nghi vấn trong code:
  1. **Mất ngữ cảnh WebGL (context lost):** `AirportScene3D.js:317` chỉ `preventDefault()` cho `webglcontextlost`, **không có** `webglcontextrestored`, cũng không dựng lại scene. Khi lăn chuột ra xa (orbit tới 3.800 m, nhìn toàn đảo) hoặc trên iPhone (bộ nhớ GPU ít), trình duyệt có thể cắt WebGL. Safari iOS khi đó thường **tải lại cả trang** → người dùng thấy "chạy lại từ đầu". Một lần đo trên headless đã thấy log `CONTEXT_LOST_WEBGL` ngay sau khi lăn chuột.
  2. **Service worker tự tải lại trang:** `src/main.js:391–397` gọi `location.reload()` ngay khi có bản mới (`controllerchange`). Mỗi lần merge PR là có bản mới, và `reg.update()` chạy mỗi khi app quay lại màn hình (`visibilitychange`) → đang mô phỏng giữa chừng cũng bị tải lại.
  3. **Trạng thái mô phỏng không được lưu** (`a3d.flightPhaseIdx`, `flightProgress`, vị trí xe ở drive, nhiệm vụ đang làm) → sau bất kỳ lần tải lại nào cũng về pha 1.

### Yêu cầu
1. **Tái hiện trên máy thật trước khi sửa:** Safari iPhone (Web Inspector) và Chrome desktop, ở cả bản `localhost` lẫn bản GitHub Pages. Ghi lại log console lúc lỗi xảy ra: có `context lost` không, trang có reload không (`performance.getEntriesByType('navigation')[0].type`), có `controllerchange` không. Ghi kết quả vào PR.
2. **Xử lý mất ngữ cảnh WebGL:** thêm `webglcontextrestored` → dựng lại renderer/texture/scene **giữ nguyên** trạng thái mô phỏng (giống cách `TurnaroundScene3D.js:398–399` đã làm). Không tải lại trang.
3. **Giảm áp lực bộ nhớ GPU:**
   - Khi camera xa > 600 m: giảm pixel ratio xuống 1.0, tắt bóng đổ chi tiết, ẩn xe/người nhỏ (LOD).
   - Trên iOS: pixel ratio tối đa 1.25.
   - Khoảng cách orbit tối đa trên điện thoại: 1.500 m.
4. **Không tự tải lại giữa phiên:**
   - Khi có bản mới, hiện thông báo nhỏ "🔄 Có bản mới — Tải lại" (3 ngôn ngữ). Chỉ tải lại khi người dùng bấm, hoặc khi đang ở màn Lộ trình/Dashboard.
   - Không bao giờ tự tải lại khi đang ở màn 3D, W&B, ULD hoặc đang có ca làm việc.
5. **Lưu và khôi phục trạng thái 3D** vào `appState.a3dResume`: subtab, pha bay, tiến độ, loại máy bay, góc nhìn, vị trí và hướng xe ở drive, nhiệm vụ đang làm. Lưu mỗi 5 giây và khi rời màn. Mở lại thì hỏi "Tiếp tục từ chỗ cũ?".
6. **Kiểm tra lại đường chạm/click:** chạm hoặc click không được gọi `renderAirport3dUI()` (vẽ lại toàn bộ DOM sẽ tạo canvas mới → scene mới → mất trạng thái). Chỉ cập nhật phần HUD cần thiết.

---

## Phần B — Camera di chuyển tự do (Free-move)

Thêm góc nhìn mới **`free`** (🕹 自由移動 / Di chuyển tự do / Free move) vào `A3D_VIEWPOINTS` và bảng chọn góc nhìn trong khung. Có 2 kiểu, chuyển qua lại bằng 1 nút:
- **Đi bộ (Walk):** mắt cao 1.7 m, bám mặt đất, tốc độ 1.4 m/s (giữ Shift: 4 m/s).
- **Bay (Drone):** cao 2–300 m, tốc độ 8 m/s (Shift: 30 m/s).

**Điều khiển**
- **Máy tính:** W/A/S/D để đi tới/lùi/sang ngang, Q/E để hạ/nâng (Drone), kéo chuột để nhìn quanh, lăn chuột để đổi tốc độ (không zoom), phím F để đổi Walk/Drone.
- **Điện thoại / iPad:**
  - Joystick ảo bên trái để di chuyển.
  - Kéo nửa phải màn hình để nhìn.
  - 2 nút ▲ ▼ để lên/xuống (Drone).
  - Nút 🚶 / 🚁 để đổi kiểu. Mọi nút ≥ 44 px, không che HUD.

**Quy tắc**
- Không đi xuyên máy bay, xe GSE, nhà ga (va chạm đơn giản theo khung bao). Không ra khỏi đảo sân bay.
- Mô phỏng (máy bay, xe, người) **vẫn chạy bình thường** khi đang ở Free-move.
- Vào Free-move thì bắt đầu đúng từ vị trí camera đang thấy, không nhảy hình (giống quy tắc T05).
- Đi bộ vào ERA khi beacon sáng → cảnh báo trên HUD (không phạt, chỉ nhắc).

---

## Phần C — Kéo dolly/xe bulk theo số lượng + nhiệm vụ dọn dolly

### C1. Giới hạn kéo — lấy từ tài liệu, không tự đặt
- **Dữ liệu hiện có trong app:** NGO cho kéo **tối đa 6 xe (tổng 7 kể cả đầu kéo), 15 km/h** (`src/data/centrairNgo.js:172` và câu hỏi ở dòng ~573).
- **Lâm cho biết:**
  - **Xe bulk (cart hành lý):** tối đa 6 khi ghép **3 + 3**.
  - **Dolly 96" (PMC/PAG):** kéo tối đa theo tài liệu.
- **Việc cần làm:** tìm trong tài liệu NGO / giáo trình đã dùng cho app (JEAE, NGO 01-1, nhánh `official-texts`) **số tối đa cho từng loại**: bulk cart, dolly AKE/AKH, dolly 96" PMC, semi-trailer.
  - Ghi trang/nguồn vào `DOLLY_TYPES[...].maxTow` và `maxTowSourceJa/Vi/En`.
  - Loại nào **không tìm thấy nguồn** thì để `maxTow: null`, ghi rõ trong PR mục "Cần Lâm xác nhận". **Không tự bịa số.**
  - Ý "3 + 3" của xe bulk: ghi đúng như quy định nói (ví dụ 2 nhóm 3 xe, hay giới hạn khác); nếu tài liệu không nói thì hỏi lại trong PR.

### C2. Chế độ kéo theo số lượng
- **Chọn số xe trước khi chạy:** ở chế độ lái (drive/towing) chọn loại xe kéo theo + số lượng (1 … `maxTow`). Không cho chọn quá giới hạn; nếu chọn quá thì báo lỗi kèm lý do và nguồn.
- **Đoàn hỗn hợp** (ví dụ AKE + bulk): theo quy định nếu tài liệu có; nếu không thì chỉ cho cùng loại.
- **Vật lý:** đoàn dài hơn thì bán kính quay của toa cuối lớn hơn (dùng mô hình T05), và tốc độ tối đa vẫn là 15 km/h.

### C3. Nhiệm vụ "Dọn dolly" (dolly sweep)
- Khi bắt đầu, có 6–12 dolly/xe bulk **rỗng** đỗ rải rác ở các spot/ESA (vị trí ngẫu nhiên hợp lệ, ngoài ERA).
- Người học lái TT đi gom: lùi/tiến để **móc thêm** từng xe vào đuôi đoàn. Dùng cơ chế ghép có sẵn (`coupledDolly`): móc khi khoảng cách móc < 0.5 m, tốc độ < 1 km/h, đã kéo phanh tay toa.
- Không được vượt `maxTow`. Đủ số thì phải mang về **khu tập kết dolly** (dolly pool) rồi mới đi gom tiếp.
- **Chấm điểm:** thời gian, số lần chạm/va, có vượt tốc độ không, có đi vào ERA khi beacon sáng không, có vượt giới hạn kéo không (lỗi nặng).
- Có thể làm nhiệm vụ trong ca (T06) cho vị trí "Lái xe GSE".

---

## Phần D — Spreader (tấm phân tải) nhiều kích thước

Hiện `uldBuildupModule.js` chỉ có 1 loại `SKID_SPREADER` (150×120×12 cm, `factor: 2.10`). Cần:
1. **Danh mục spreader** (`SPREADER_TYPES`), ví dụ: ván gỗ đơn, bộ 2 ván, bộ 3 ván, tấm 120×100, 150×120, 200×120, 244×150 (cho 96"/125"). Mỗi loại có kích thước, khối lượng tự thân, diện tích tiếp xúc, ghi chú dùng khi nào. Kích thước lấy theo vật tư thực tế; nguồn ghi trong comment.
2. **Tính áp lực sàn:** `áp lực = (khối lượng kiện + spreader) / diện tích tiếp xúc` (kg/m²), so với **giới hạn sàn** của vị trí đó:
   - Sàn ULD và sàn khoang hàng (lower deck / main deck) theo từng loại máy bay.
   - Giới hạn **lấy từ tài liệu** (WBM của máy bay, IATA ULD Regulations, giáo trình) — ghi nguồn; nếu không có nguồn thì đánh dấu "ước lượng tập huấn".
3. **Trò chơi ULD:**
   - Kiện nặng hoặc đáy nhỏ vượt giới hạn → bắt buộc chọn spreader phù hợp.
   - Hiện bảng tính áp lực trước/sau khi đặt spreader (đúng số, có đơn vị).
   - Chọn spreader quá nhỏ → **FAIL** kèm giải thích. Chọn quá lớn so với ULD → không đặt được.
4. Thêm 3–5 câu hỏi về spreader vào ngân hàng câu hỏi hàng hóa (đủ JA/VI/EN, độ dài phương án cân bằng theo T04).

---

## Phần E — Dây chằng (strap) theo tải trọng

1. **Danh mục dây chằng** (`STRAP_TYPES`):
   - các loại strap vải có tải trọng định mức khác nhau, kèm khoá/móc;
   - xích (chain) cho hàng rất nặng, nếu tài liệu có;
   - lưới (net) của ULD.
   Mỗi loại có: tải trọng định mức (rated capacity, ghi đúng đơn vị theo tài liệu: daN / kg / lbf), màu nhãn, khối lượng, dùng cho gì. **Số định mức phải có nguồn** (tài liệu nhà sản xuất / IATA / giáo trình).
2. **Tính số dây cần:**
   - Mỗi hướng (trước/sau, trái/phải, lên) cần: tổng sức chịu của các dây ≥ khối lượng kiện × **hệ số giữ hàng** (restraint factor) của hướng đó.
   - Có tính góc dây (dây nghiêng chỉ chịu phần thành phần theo hướng).
   - Hệ số giữ hàng và cách tính góc **lấy từ tài liệu**, ghi nguồn; không có nguồn thì để giá trị tập huấn và ghi rõ.
3. **Trò chơi ULD:** sau khi xếp xong kiện nặng, người học chọn loại dây + số dây + điểm neo (seat track / ray khoá trên sàn) cho từng hướng.
   - Thiếu sức chịu ở hướng nào → báo hướng đó.
   - Dùng dây định mức thấp cho kiện quá nặng → FAIL.
   - Hiện bảng tổng sức chịu theo hướng.
4. Thêm 3–5 câu hỏi về strap (JA/VI/EN).

---

## Phạm vi file
- **Được sửa:** `src/modules/airport3dModule.js`, `src/three3d/AirportScene3D.js` (Phần A context restore, Phần B free-move, Phần C đoàn kéo), `src/three3d/crewBuilder3D.js` (`DOLLY_TYPES.maxTow`), `src/data/airports.js` (`A3D_VIEWPOINTS`, mission dọn dolly), `src/main.js` (Phần A service worker), `src/modules/uldBuildupModule.js` (Phần D, E), `src/data/quizBank*.js` (chỉ **thêm** câu mới), `src/styles/*.css`, `sw.js`, `src/core/state.js` (thêm `a3dResume`).
- **Không sửa:** logic W&B (`wbEngine.js`), dữ liệu lịch bay T06, câu hỏi có sẵn.
- Tăng `CACHE_NAME`, chạy `python3 scripts/build_singlefile.py`.

## Tiêu chí nghiệm thu
- [ ] **A:** PR có log tái hiện trên máy thật (trước khi sửa) và log sau khi sửa. Lăn chuột 20 nấc ra xa tối đa, chạm/kéo 30 lần trên iPhone: pha bay, tiến độ, vị trí xe không đổi, trang không tải lại. Giả lập mất ngữ cảnh (`renderer.forceContextLoss()` rồi restore) → hình hiện lại, mô phỏng chạy tiếp đúng pha. Có bản mới khi đang ở 3D → chỉ hiện thông báo, không tự tải lại. Tắt rồi mở app → hỏi "Tiếp tục" và về đúng pha.
- [ ] **B:** Free-move chạy trên desktop (WASD + chuột) và iPhone (joystick + kéo). Không đi xuyên máy bay/nhà ga; Walk bám đất; vào Free-move không nhảy hình. Clip ngắn trong PR.
- [ ] **C:** Bảng `maxTow` từng loại kèm nguồn (hoặc "Cần Lâm xác nhận"). Không chọn được quá giới hạn. Nhiệm vụ dọn dolly: gom ≥ 6 xe, móc từng xe, mang về dolly pool, có chấm điểm. Đoàn tối đa cua 90° vẫn đúng góc khớp (dùng lại kiểm tra T05).
- [ ] **D:** ≥ 6 loại spreader. Bảng tính áp lực đúng (Claude sẽ tính lại tay 3 ví dụ ghi trong PR). Kiện vượt giới hạn mà không có spreader phù hợp → FAIL.
- [ ] **E:** ≥ 4 loại strap kèm định mức có nguồn. Bảng sức chịu theo hướng đúng (3 ví dụ tính tay trong PR, có 1 ví dụ dây nghiêng).
- [ ] Mobile 375 / 390 / 844×390 / 820: không cuộn ngang, nút ≥ 44 px, chữ ≥ 12 px, không cắt đôi từ. Desktop: các màn cũ không đổi.
- [ ] Không lỗi console JA/VI/EN; `node --check`; `python3 scripts/build_singlefile.py` OK.
- [ ] PR có mục **Cần Lâm xác nhận** (giới hạn kéo từng loại, quy tắc 3 + 3 xe bulk) và **Cần Claude xác minh** (nguồn số liệu spreader, giới hạn sàn, định mức strap, hệ số giữ hàng).
