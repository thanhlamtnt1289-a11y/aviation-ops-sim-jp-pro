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

---

## Vòng 2 — kết quả review PR T06 (Claude, 2026-11-30, commit `5d242bd`)

### Đã đạt
- `check_schedule.mjs` PASS. Claude kiểm tra độc lập: 62 rotation (23/20/19), **0 trùng spot** (dùng ETA/ETD + đệm 10'), mọi thời gian quay đầu ≥ mức tối thiểu, mọi `acType` có trong `AIRCRAFT_PROFILES`, mọi `linkWb` tồn tại.
- FIDS / Gantt / Chi tiết chuyến đủ JA/VI/EN; không cuộn ngang ở 375/390/844×390/820/1440; không lỗi console; bản offline khớp và có đủ 2 màn mới; mở 3D từ chi tiết chuyến được; ca dở lưu được sau khi tải lại trang; KY → bắt đầu ca → danh sách nhiệm vụ đúng chuyến.

### S1 — iPhone: danh sách nhiệm vụ trong ca bị bóp còn 1 ký tự mỗi dòng (chặn merge)
Ở 390 px, cột chữ của mỗi nhiệm vụ co lại còn ~1 ký tự ("期 / 限 / 06: / 10 / · / NH / 310 / 1…") vì cụm nút (trạng thái + "実習を開く" + "完了報告") chiếm hết chiều ngang.
→ Trên ≤ 900 px: mỗi nhiệm vụ là 1 thẻ 2 tầng — tầng trên: giờ hạn · số hiệu · spot · máy bay + tên nhiệm vụ (rộng 100%); tầng dưới: trạng thái + nút. Kiểm tra cả JA/VI/EN.

### S2 — Hoàn thành nhiệm vụ không cần làm bài (chặn merge)
1. Nút **"✓ 完了報告 / Báo xong"** cho ngay 88 điểm và "đúng giờ" mà không cần mở bài → cả ca có thể qua chỉ bằng bấm nút.
2. Chỉ 4/13 loại bài có báo điểm về ca: marshal drill 3D, turnaround, W&B, ULD build-up (+ thi bấm giờ). **Không có** báo điểm: `ops/marshal`, `ops/pushback`, `ops/ngoguide`, `airport3d/drive`, `airport3d/ops3d`, `airport3d/flight`, `cargo/dgr`, `pax`, `safety`.
3. W&B và ULD chỉ báo khi giải kịch bản **lần đầu tiên** (callback nằm trong `if (!includes(...))`) và luôn là 95 điểm; W&B FAIL không báo. Người đã từng giải S01 sẽ không bao giờ hoàn thành được nhiệm vụ W&B trong ca.
4. Lỗi an toàn nặng chỉ đến từ câu hỏi sự kiện; lỗi thật trong bài (vượt vạch dừng, vào ERA khi beacon sáng, chạy quá tốc độ khi lái 3D) không được tính.

Yêu cầu:
- Bỏ "Báo xong" cho nhiệm vụ có bài thực hành. Chỉ giữ cho nhiệm vụ dạng "đọc/kiểm tra" và khi đó phải trả lời 1 câu hỏi kiểm tra ngắn (đúng mới xong).
- Thêm báo điểm thật (`window.__reportShiftTaskResult(mod, score, safetyErrors, severeReason)`) cho **mọi** đích bài trong `SHIFT_ROLES`, đặt ở chỗ bài kết thúc, **không phụ thuộc lần đầu giải**, điểm = điểm thật của bài, FAIL cũng báo.
- Lỗi nặng trong bài (ERA khi beacon ON, vượt vạch dừng > 3 m, quá tốc độ NGO, bỏ qua sét) → truyền `severeReason`.
- `reportShiftTaskResult` phải kiểm tra đúng cả `sub` (không chỉ `mod`) để bài khác cùng module không hoàn thành nhầm nhiệm vụ.

### S3 — Ngắt dòng cắt đôi từ (chặn merge — quy tắc bắt buộc của dự án)
Thẻ vị trí ở màn chọn ca: "トーイングトラク / ター運転", "ロードコントロー / ル". → Áp dụng `jaPhraseWrap` / `nowrap` theo cụm cho tên vị trí, mô tả, tên nhiệm vụ; rà toàn bộ 2 màn mới ở 375/390 px, JA/VI/EN.

### S4 — Gantt tự nhảy về đầu mỗi phút ảo
Đồng hồ chạy làm `renderScheduleModule()` vẽ lại cả màn → `.gantt-scroll` về `scrollLeft = 0` (đo: kéo tới 250 → 3 giây sau về 0 ở ×60). Ở ×60 là mỗi giây, không xem nổi Gantt trên điện thoại.
→ Mỗi tick chỉ cập nhật đồng hồ, vạch đỏ giờ hiện tại và ô trạng thái; vẽ lại toàn bộ chỉ khi đổi tab/bộ lọc. Nếu bắt buộc vẽ lại thì lưu và khôi phục `scrollLeft` + vị trí cuộn trang. Áp dụng cả cho màn ca.

### S5 — Góp ý (không chặn, làm luôn nếu nhanh)
- Chữ 11.5 px trên điện thoại (tiêu đề cột FIDS, giờ trên Gantt, nhãn KPI chi tiết chuyến) → ≥ 12 px.
- Màn chọn ca 390 px: ô chọn ngày rộng hơn thẻ, mũi tên bị cắt.
- Bảng giờ bay trên điện thoại: phần điều khiển chiếm cả màn đầu, FIDS chỉ thấy 3 dòng → gom bộ lọc (ngày/ca/terminal/spot) vào 1 nút "⚙ Bộ lọc" mở bottom sheet.
- 6 rotation dùng DHC8/B773 chưa có model 3D (app tự thay máy bay khác) → ghi chú "Mô hình thay thế" hoặc dùng B77W thay B773.
- Sự kiện "trễ 20 phút" đang dời **mọi** nhiệm vụ chờ; chỉ dời nhiệm vụ của chuyến bị trễ.
- Đồng hồ ca dừng khi người học đang làm bài (vòng lặp chỉ chạy ở 2 màn mới) → ghi rõ trong UI "Đồng hồ ca tạm dừng khi đang làm bài" hoặc cho đồng hồ chạy nền.
- Câu KY: đáp án đúng là phương án dài nhất (giống lỗi T04) → cân độ dài phương án.
- Nguồn tham khảo trong `flightSchedule.js` ("Peach/Jetstar Japan turnaround guide", "ANA/JAL Domestic GH standard", số trang JEAE) chưa kiểm chứng được → chỉ ghi nguồn có thật, còn lại ghi "ước lượng tập huấn".

### Nghiệm thu vòng 2
- [ ] iPhone 375/390: thẻ nhiệm vụ đọc được 1 lượt, không cột nào < 60% bề ngang.
- [ ] Không thể hoàn thành nhiệm vụ có bài thực hành mà không làm bài; làm lại kịch bản đã giải vẫn hoàn thành được; W&B FAIL → điểm thấp.
- [ ] Vượt vạch dừng / vào ERA khi beacon sáng trong bài → ca không đạt, báo cáo ghi rõ lý do.
- [ ] Gantt giữ vị trí cuộn khi đồng hồ chạy ×60 trong 30 giây.
- [ ] Không còn từ bị cắt đôi ở 2 màn mới (JA/VI/EN, 375/390).
- [ ] Tăng `CACHE_NAME` v37 → v38, build lại bản offline.

---

## Vòng 3 — review PR T06 (Claude, 2026-11-30, commit `28736e7`) — ĐẠT, cho merge. Việc còn lại làm ở task sau (không chặn)

### Đã đạt (đo trên iPhone 390 px)
- S1: thẻ nhiệm vụ 2 tầng, phần chữ rộng 302/328 px.
- S2: bỏ nút "Báo xong"; bài khác module/sub **không** hoàn thành nhầm nhiệm vụ (đang làm drill 3D → báo `ops/marshal` hoặc `airport3d/drive` bị từ chối, `airport3d/flight` được nhận); W&B báo điểm cả khi đã giải trước đó; lỗi nặng ghi vào `severeErrors`.
- S3: tên vị trí JA/VI/EN chỉ xuống dòng giữa cụm từ (トーイングトラクター ｜ 運転).
- S4: chạy ×60 trong 30 giây, Gantt giữ `scrollLeft = 250`, trang giữ vị trí cuộn, đồng hồ 06:00 → 06:30.
- FIDS thấy 6 dòng ở màn đầu (trước 3). Không lỗi console; bản offline khớp; SW v38.

### Việc còn lại (task sau)
1. **FIDS trên iPhone:** cột 状況 bị cắt ở mép phải ("搭乗中", "到着済" chỉ còn nửa chữ) → bỏ cột "ETA" khi trùng STA, hoặc cho bảng cuộn ngang trong thẻ với cột số hiệu dính trái.
2. **Gantt:** nhãn trên thanh hẹp tràn ra ngoài/đè viền (Spot 81 "NH 3105 · A320 CTS→OKA", Spot 14 bị cắt chữ đầu) → thanh < 70 px chỉ hiện số hiệu, chi tiết khi chạm.
3. **W&B trong ca quá dễ:** kịch bản S01 (cân bằng chuẩn) đạt PASS ngay khi bấm "Kiểm tra" mà không cần sửa gì → nhiệm vụ load control xong với 100 điểm. Mỗi chuyến nên sinh tải riêng từ `rot.load` (khách, hành lý, cargo, ULD) để người học phải tự lập LIR/LMC.
4. **Marshaller (ops/marshal):** trả lời **1 tín hiệu** là xong nhiệm vụ → yêu cầu chuỗi 5 tín hiệu, điểm = % đúng.
5. **An toàn:** đếm tổng ô đã tick từ trước (lưu vĩnh viễn) nên người đã tick ≥ 4 ô chỉ cần tick 1 ô là xong → đếm ô tick **trong lượt nhiệm vụ này**.
6. **Câu kiểm tra nhanh** dùng chung 1 câu 2 phương án cho mọi nhiệm vụ đọc → mỗi loại nhiệm vụ 3 câu riêng, 4 phương án, lấy ngẫu nhiên.
