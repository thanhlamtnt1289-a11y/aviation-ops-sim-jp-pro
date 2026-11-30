# T06 — Bảng giờ bay (lịch bay) + Nhiệm vụ theo ca làm việc ở nhiều vị trí (Antigravity)

## Mục tiêu
Người học không chỉ học từng bài rời rạc mà **"đi làm một ca"** như nhân viên ground handling thật ở NGO Centrair:
1. **Xem bảng giờ máy bay**: chuyến nào đến/đi lúc nào, spot nào, máy bay gì, trễ hay đúng giờ.
2. **Nhận ca ở một vị trí** (marshaller, lái xe GSE, bốc xếp, W&B, quầy khách…). Hệ thống giao **nhiệm vụ gắn với từng chuyến bay trên bảng giờ**. Mỗi nhiệm vụ mở đúng bài thực hành đã có trong app (3D, W&B, ULD, câu hỏi…), có giờ hạn và chấm điểm.

App đã có đủ "bài tập"; T06 thêm **lớp điều phối theo lịch bay và ca làm**, không viết lại các module cũ.

**Nhánh:** `agent/T06-flight-schedule-shift` tạo từ `main` (hiện là `ceed22f`). 1 PR, chia commit theo Phần A → B → C.

---

## Phần A — Dữ liệu lịch bay (`src/data/flightSchedule.js`, file mới)

### A1. Cấu trúc 1 chuyến (rotation = 1 lượt đến + đi)
```js
{
  id: 'R07-0735',
  airline: 'ANA',            // dùng 4 livery app đã có: ANA / JAL / PEACH / JETSTAR (+ 1–2 hãng quốc tế nếu có model)
  arrNo: 'NH 3101', depNo: 'NH 3102',   // số hiệu TẬP HUẤN — xem lưu ý bên dưới
  acType: 'A320',            // phải là key có trong AIRCRAFT_PROFILES / AIRCRAFT_3D_SPECS
  reg: 'JA21xx',
  from: 'CTS', to: 'FUK', intl: false,
  sta: '07:35', std: '08:20',            // giờ theo lịch
  eta: '07:41', etd: '08:20',            // giờ dự kiến (thay đổi theo sự kiện)
  spot: '7', gate: '7',                  // spot có trong A3D_SPOTS khi có thể
  terminal: 'T1',                        // T1 / T2 (LCC) / Cargo
  status: 'scheduled',                   // scheduled | approach | onblock | boarding | closed | pushback | departed | delayed | cancelled
  load: { pax: 158, bagPcs: 132, cargoKg: 1200, uld: ['AKH×4'] },
  special: ['PRM×1', 'DGR: UN3480 ×2', 'AVI'],   // ghi chú đặc biệt → sinh nhiệm vụ riêng
  linkWb: 'A320_domestic_std'            // id kịch bản W&B (WB_SCENARIOS) nếu có
}
```

### A2. Dữ liệu cần có
- **3 ngày mẫu × 3 ca**, mỗi ngày 18–30 rotation: sáng sớm dày chuyến nội địa, trưa có quốc tế thân rộng (B788 / B789 / A359 / B77W), tối có cargo (B77F).
- **Thời gian quay đầu (turnaround) thực tế theo loại máy bay**: nội địa thân hẹp ~35–50 phút, LCC ~25–35 phút, thân rộng quốc tế 60–120 phút. Ghi nguồn tham khảo vào comment.
- **Không dùng lịch bay thật của hãng**: số hiệu, giờ, tải là dữ liệu tập huấn. Trên bảng hiện nhãn nhỏ "訓練用データ / Dữ liệu tập huấn / Training data". Mã sân bay IATA thật (CTS, FUK, OKA, ICN, TPE, MNL, HKG…) thì được dùng.
- **Không có 2 máy bay chiếm cùng 1 spot cùng lúc** (kể cả 10 phút đệm). Viết 1 hàm kiểm tra trong script (xem Nghiệm thu).

### A3. Đồng hồ ca tập huấn
- Đồng hồ ảo `shiftClock`: bắt đầu từ giờ đầu ca. Tốc độ ×1 / ×5 / ×20 / ×60, có tạm dừng. Lưu được khi thoát app.
- Trạng thái chuyến tự đổi theo đồng hồ: `scheduled → approach (ETA−10') → onblock → boarding (STD−30') → closed (STD−10') → pushback → departed`.

---

## Phần B — Màn "Bảng giờ bay" (module mới `schedule`)

Thêm module `schedule` vào `MODULE_TITLES` / `MOBILE_TITLES` (`src/main.js`), code ở `src/modules/scheduleModule.js`, CSS ở `src/styles/app.css` + `mobile.css`.

### B1. 3 cách xem (tab)
1. **到着・出発 (FIDS)** — giống bảng điện tử ở sân bay: 2 cột Đến / Đi.
   - Mỗi hàng: giờ lịch · giờ dự kiến · số hiệu · từ/đến · loại máy bay · spot · trạng thái (màu).
   - Trạng thái 3 ngôn ngữ: 定刻 / Đúng giờ / On time · 遅延 / Trễ / Delayed · 到着済 · 搭乗中 · 締切 · 出発済 · 欠航.
   - Lọc: T1 / T2 / Cargo · nội địa / quốc tế · spot.
2. **スポット・タイムライン (Gantt)** — trục ngang là giờ, mỗi hàng là 1 spot; mỗi rotation là 1 thanh từ on-block tới off-block.
   - Vạch đỏ dọc = giờ hiện tại của đồng hồ ca.
   - Thanh trễ có viền cam; xung đột spot có viền đỏ.
   - Điện thoại: cuộn ngang trong thẻ, cột tên spot dính bên trái (theo quy tắc T02).
3. **便詳細 (Chi tiết chuyến)** — bấm 1 chuyến để mở:
   - Thông tin + tải (khách, hành lý, cargo, ULD, ghi chú đặc biệt).
   - **Mốc thời gian turnaround** của chuyến đó tính từ STA/STD: on-block, chock & cone, mở cửa hàng, catering, nạp nhiên liệu, khoá hàng (cargo cut-off), đóng cửa, pushback.
   - Nút: "▶ Xem chuyến này ở 3D" (mở `airport3d` chế độ bay với đúng loại máy bay) và "⚖ Làm W&B chuyến này" (nếu có `linkWb`).

### B2. Yêu cầu chung
- Mobile-first theo T02/T02b: không cuộn ngang trang, nút ≥ 44 px, chữ ≥ 12 px (thân 16 px), **không cắt đôi từ** khi xuống dòng.
- Kiểu dáng gọn, thẳng hàng như phần còn lại của app. Bảng FIDS dùng font mono có sẵn, **không thêm màu mới** ngoài biến CSS hiện có.
- Đủ JA / VI / EN.

---

## Phần C — Nhiệm vụ theo ca làm việc (module mới `shift`, chung file hoặc `src/modules/shiftModule.js`)

### C1. Chọn ca và vị trí
- **Ca:** 早番 (Ca sáng, 06:00–15:00) · 遅番 (Ca chiều, 13:00–22:00) · 夜勤 (Ca đêm, 21:00–翌06:00, chủ yếu cargo).
- **Ở chế độ người mới (basic):** "ca ngắn" 90 phút ảo, 3–4 nhiệm vụ, 1 vị trí. **Ở chế độ Pro:** đủ ca, 8–15 nhiệm vụ, có sự kiện bất ngờ.
- **Vị trí (8)** — mỗi vị trí map sang bài thực hành đã có. Dùng đúng định dạng item của `src/core/roadmap.js` (`mod`, `sub`, `topic`, `action`) để mở bài:

| Vị trí | JA | Nhiệm vụ điển hình | Mở bài có sẵn |
|---|---|---|---|
| Marshaller | マーシャラー | dẫn máy bay vào spot, tín hiệu dừng | `airport3d/flight` + `action:'drill'`; `ops/marshal` |
| Lái xe GSE (TT) | トーイングトラクター運転 | kéo đoàn dolly từ kho tới spot, đúng tốc độ/đường | `airport3d/drive` |
| Bốc xếp (ramp) | ランプ搭載 | belt loader, xếp hành lý bulk, kiểm tra khoá sàn | `turnaround`, `airport3d/ops3d` |
| Đóng ULD (cargo) | ULDビルドアップ | đóng PMC/AKE theo đường viền (contour), DGR | `cargo/buildup`, `cargo/dgr` |
| Load control (W&B) | ロードコントロール | lập LIR/LMC, kiểm tra CG, gửi LDM | `wb` (đúng `linkWb` của chuyến) |
| Đẩy lùi (pushback) | プッシュバック | headset, liên lạc với buồng lái, tháo chốt | `ops/pushback` |
| Quầy / cửa ra máy bay | 旅客サービス | check-in, PRM, khách chưa lên máy bay → offload | `pax` |
| An toàn / FOD | 安全・FOD担当 | đi kiểm tra FOD trước giờ đến, báo cáo sự cố | `safety`, `airport3d/ops3d` |

### C2. Diễn biến 1 ca
1. **Điểm danh & họp đầu ca (朝礼 / KY 危険予知):** thẻ tóm tắt thời tiết (gió, mưa, cảnh báo sét), số chuyến của ca, các chuyến đặc biệt (DGR, PRM, VIP, AVI). Người học trả lời 1–2 câu KY ngắn trước khi bắt đầu.
2. **Danh sách nhiệm vụ (Tasks) theo giờ:** mỗi nhiệm vụ sinh từ 1 chuyến trên bảng giờ + vị trí đã chọn, ví dụ:
   - `07:25 · NH 3101 · Spot 7 · A320 — Kiểm tra FOD & đứng chờ ngoài ERA` (hạn: ETA − 10')
   - `07:41 · NH 3101 — Dẫn máy bay vào spot` → mở drill marshaller
   - `08:05 · NH 3102 — Khoá cửa hàng, gửi LDM` → mở W&B
   - Nhiệm vụ đặc biệt từ `special`: DGR → kiểm tra NOTOC; PRM → bố trí xe nâng cho khách cần hỗ trợ.
3. **Trạng thái nhiệm vụ:** Chờ · Đang làm · Xong đúng giờ · Xong trễ · Bỏ lỡ. Hoàn thành = điểm của bài mở ra (dùng lại kết quả của module đó; module nào chưa trả điểm thì thêm 1 callback nhỏ `onTaskResult(score, safetyErrors)`).
4. **Sự kiện bất ngờ (Pro):** chuyến trễ 20 phút (đổi ETA, nhiệm vụ dời theo) · đổi spot · cảnh báo sét (雷警報: dừng mọi việc ngoài trời, nhiệm vụ bị treo) · phát hiện hàng nguy hiểm không khai báo · khách chưa lên máy bay → offload hành lý · xe GSE hỏng. Mỗi sự kiện có 1 câu hỏi xử lý đúng/sai và ảnh hưởng tới các nhiệm vụ sau.
5. **Kết thúc ca:**
   - **Báo cáo cuối ca (業務日報):** số nhiệm vụ đúng giờ, lỗi an toàn, điểm từng kỹ năng, chuyến nào làm trễ dây chuyền.
   - **Bàn giao ca (引き継ぎ):** chọn 2–3 việc cần bàn giao cho ca sau.
   - Lưu lịch sử ca vào `appState.shiftHistory`; 3 ca gần nhất hiện trên Dashboard.

### C3. Chấm điểm
- Điểm ca = 50% đúng giờ + 30% điểm bài thực hành + 20% an toàn.
- **Lỗi an toàn nặng** (vào ERA khi beacon còn sáng, chạy quá tốc độ, bỏ qua sét) → ca **không đạt** dù điểm cao. Giải thích rõ lý do bằng 3 ngôn ngữ.

### C4. Tích hợp
- **Lộ trình (`src/core/roadmap.js`):** mỗi chặng thêm 1 mục "🗓 Ca thực tập" mở ca với vị trí hợp chặng: tg1 → bốc xếp/quầy; gse → lái xe GSE; cargo → đóng ULD (ca đêm); tg2 → load control/marshaller, ca đủ vị trí.
- **Thanh tab dưới (mobile):** thêm "🗓 Lịch bay" vào danh sách mục "Thêm"; không đổi 5 mục chính.
- **State (`src/core/state.js`):** thêm `shiftHistory: []`, `activeShift: null`, có migration cho người dùng cũ (thiếu khoá thì gán mặc định).
- **Service worker:** thêm file mới vào `sw.js`, tăng `CACHE_NAME`, chạy `python3 scripts/build_singlefile.py`.

---

## Phạm vi file
- **Mới:** `src/data/flightSchedule.js`, `src/modules/scheduleModule.js`, `src/modules/shiftModule.js`, `scripts/check_schedule.mjs`.
- **Được sửa:** `src/main.js`, `src/core/roadmap.js`, `src/core/state.js` (chỉ thêm khoá), `src/modules/dashboard.js`, `src/styles/app.css`, `src/styles/mobile.css`, `index.html`, `sw.js`.
- **Chỉ thêm callback trả điểm (không đổi logic):** `airport3dModule.js`, `wbModule.js`, `uldBuildupModule.js`, `opsModules.js`, `quizModule.js`.
- **Không sửa:** `src/three3d/*`, `src/engines/*`, nội dung câu hỏi có sẵn.

## Tiêu chí nghiệm thu
- [ ] `node scripts/check_schedule.mjs` PASS:
  - mọi `acType` có trong `AIRCRAFT_PROFILES`;
  - không trùng spot (đệm 10');
  - thời gian quay đầu ≥ mức tối thiểu của loại máy bay;
  - mọi nhiệm vụ trỏ tới module/sub có thật.
- [ ] Bảng FIDS, Gantt, Chi tiết chuyến chạy đủ JA / VI / EN; đồng hồ ×1 / ×60 / tạm dừng đúng; trạng thái chuyến tự đổi theo giờ.
- [ ] Chơi trọn 1 ca ngắn (basic) và 1 ca Pro có ≥ 2 sự kiện: mọi nút nhiệm vụ mở đúng bài; điểm bài quay về ca; báo cáo cuối ca hiện đúng.
- [ ] Lỗi an toàn nặng → ca không đạt, có giải thích.
- [ ] Đóng app rồi mở lại giữa ca → ca tiếp tục đúng giờ và đúng tiến độ.
- [ ] Mobile (375 / 390 / 844×390 / 820): không cuộn ngang trang; Gantt cuộn trong thẻ; nút ≥ 44 px; chữ ≥ 12 px; không cắt đôi từ. Desktop 1440: các màn cũ không đổi.
- [ ] Không lỗi console; `node --check` các file .js; `python3 scripts/build_singlefile.py` OK; bản offline có đủ 2 màn mới.
- [ ] PR có mục **Cần Claude xác minh**:
  - giờ ca, thời gian quay đầu, mốc khoá hàng (cut-off), quy định cảnh báo sét, các bước xử lý DGR/PRM;
  - ghi nguồn tham khảo cho từng mục.
