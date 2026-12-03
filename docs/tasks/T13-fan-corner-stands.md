# T13 — Stand 8 và 18 (sát Sky Deck, gốc Centre Pier) đỗ chéo ~45° như cái quạt

**Trạng thái:** Chờ làm · **làm ngay sau khi T12 đã merge** (ưu tiên cao nhất)
**Nhánh:** `agent/T13-fan-stands` · 1 PR · **không tự merge**

## 0. Vì sao

- Lâm đã nhắc **nhiều lần**: hai spot trong cùng, sát Sky Deck, ở hai bên gốc Centre Pier, phải đỗ **chéo khoảng 45°**, xoè vào góc nhà ga như cái quạt, chứ **không** vuông góc.
- Lỗi phía Claude: ở T10 Claude hiểu ngược câu của Lâm và ghi "máy bay đỗ vuông góc với mặt nhà ga". Hệ dữ liệu `ngoLayout.js` cũng chỉ cho 4 hướng trục (`+x / −x / +z / −z`), nên stand 8 và 18 bị ép vuông góc.
- Ảnh vệ tinh Lâm gửi (Google Maps, không commit vào repo) cho thấy:
  - **stand 8** (phía Bắc pier): mũi chỉ chéo về góc nhà ga, khoảng 45°;
  - **stand 18** (phía Nam pier): máy bay thân rộng đỗ chéo khoảng 50°, mũi chỉ về góc nhà ga;
  - các stand trên pier (9, 17) và trên cánh (7, 19) vẫn vuông góc như cũ.
- Hình mục tiêu: `docs/tasks/assets/T13/t13_fan_target.png`.

## 1. Dữ liệu ĐÃ CÓ (Claude làm, nằm trong `docs/tasks/T13-pack/`)

Bước đầu tiên của T13: **chép đè** các file sau vào đúng chỗ rồi commit (không sửa nội dung):

| File trong `T13-pack/` | Chép vào | Nội dung |
|---|---|---|
| `ngoLayout.js` | `src/data/ngoLayout.js` | Stand 8: `headingDeg: 135, fan: true`. Stand 18: `headingDeg: 40, fan: true` (`headingDeg` = `atan2(fz, fx)` trong khung cảnh, `heading` giữ trục gần nhất `+z` cho code cũ). Hàm mới `ngoStandFwd(st)` (vector hướng mũi) và `ngoStandEraPoly(st)` (hình chữ nhật ERA xoay). `ngoStandEraBox` = hộp bao của `ngoStandEraPoly`; 97 stand thẳng trục **không đổi một số nào** |
| `check_ngo_layout.mjs` | `scripts/` | Stand xoè: kiểm tra chồng lấn bằng hình chữ nhật xoay (separating axis) |
| `check_stand_markings.mjs` | `scripts/` | Mọi đỉnh ERA phải nằm trong hình chữ nhật **xoay** của stand. Lead-in chạy dọc hướng mũi. Turnaround S08 / S18 đặt máy bay theo `ngoStandFwd` |
| `check_parked_fleet.mjs` | `scripts/` | `ngoParkedAircraftCenter` đặt mũi đúng vạch dừng theo `ngoStandFwd` cho **mọi** stand |
| `check_ngo_traffic.mjs` | `scripts/` | Lead-in = tia từ vạch dừng lùi theo `−ngoStandFwd` tới tim taxilane đầu tiên (chéo với stand 8 / 18). Máy bay đỗ phải có `yaw` = hướng stand (±5°) |

**Claude đã kiểm tra dữ liệu:**

- Ở 45° / 50°, ERA stand 8 và 18 (code D) **không** đè stand 7 / 9 / 17 / 19, đường xe, nhà, OFZ.
- Quét góc: stand 8 cần ≥ 40°, stand 18 cần ≥ 50°. Nhỏ hơn thì đè ERA của stand 9 / 17 trên pier, khớp với ảnh vệ tinh (18 chéo hơn 8).

**Trên main (sau T11), checker mới báo đúng các chỗ còn vuông góc:**

- markings: stand 8 / 18 ERA và lead-in không xoay; Turnaround S08 / S18 mũi lệch 4,6–5,1 m;
- parked: `ngoParkedAircraftCenter` lệch 18,8 / 20,7 m;
- traffic: máy bay đỗ stand 8 với yaw 90° (cần 135°).

Claude đã thử một **bản mẫu** sửa đúng (mục 2, F1–F2): các checker markings / parked / turnaround / layout đều PASS. Antigravity làm bản thật.

## 2. Việc phải làm

- **F1. `spotLayout.js`**
  - `spotLocalToWorld(sp, lx, lz)` nhận thêm `sp.yaw` (số, radian) thay cho chuỗi `heading` khi có.
  - Thêm `export function ngoStandYaw(st)` = `atan2(fx, fz)` (quy ước của `spotLocalToWorld`: mũi = local +z).
  - `ngoStandMarkings(st)` và `ngoParkedAircraftCenter(st, L)` dùng `yaw` này.
  - ERA trong `ngoStandMarkings` phải **kẹp trong hệ local** (|lx| ≤ span/2 + margin, tailZ ≤ lz ≤ noseZ) **trước** khi đổi sang tọa độ thế giới. Không kẹp theo hộp bao trục nữa, vì hộp bao của hình xoay lớn hơn hình thật.
- **F2. `airport_geo_data.js`:** ở cả hai chỗ tính `hdg` (spots và `parkedFleet`), dùng `hdg = st.headingDeg` khi có. Turnaround S08 / S18 sẽ xoay theo, vạch sơn từ `standMarkingsXYZ` cũng xoay.
- **F3. Sân bay 3D:** mọi thứ gắn với stand phải dùng `ngoStandYaw(st)` / `ngoStandFwd(st)` thay cho `st.heading`:
  - biển số stand, vạch dừng, lead-in, đèn;
  - máy bay đỗ (sim T11 và `NGO_DEMO_PARKED`);
  - camera "nhảy tới stand".

  Tìm mọi chỗ `st.heading` / `spotHeadingYaw(` dùng dữ liệu `NGO_STANDS` và sửa hết.
- **F4. Sim giao thông (`ngoTraffic.js`):**
  - máy bay vào stand 8 / 18 theo lead-in **chéo**: từ tim taxilane, bo cung, vào dọc `−fwd`;
  - đỗ với `yaw = atan2(fz, fx)`;
  - đẩy lùi theo `−fwd` rồi quay đuôi ra taxilane;
  - vị trí xe phục vụ tính trong hệ local của stand (xoay theo).
- **F0. Sửa nút bật số đo FPS (Lâm không bật được trên iPhone). Claude đã đo:**
  - **Chạm 5 lần vào nhãn `NGO` không có tác dụng:** `.hud-top` đặt `pointer-events: none`, `#a3d-ap-name-pill` không bật lại. Chạm vào nhãn thực chất là chạm xuống canvas phía dưới (`elementFromPoint` trả về `airport3d-gl`).
    → Cho `#a3d-ap-name-pill` `pointer-events: auto`.
  - **`…/index.html#3d?diag=1` không bật**, vì `?diag=1` nằm sau dấu `#` nên không nằm trong `location.search`. Chỉ `…/?diag=1#3d` mới bật.
    → `readDiagPref()` nhận `diag=1` ở **cả** `location.search` lẫn `location.hash`.
  - **App mở từ biểu tượng ngoài màn hình chính (PWA) không có thanh địa chỉ.**
    → Thêm vào bảng **Cài đặt** của Sân bay 3D (cạnh dòng 音 / Âm thanh) một dòng `診断HUD / Số đo FPS / Diag HUD` có nút bật/tắt. Lưu vào `localStorage` `a3d_diag_hud`, như cách 5 lần chạm đang làm.
  - Kiểm tra giả lập iPhone ngang: chạm 5 lần vào `NGO` → HUD hiện; nút trong Cài đặt → HUD hiện / ẩn; `#3d?diag=1` → HUD hiện.
- **F5.** Không thêm bước mới vào `check_all.sh`. Các checker cập nhật nằm ở đúng các bước cũ.

## 3. Nghiệm thu

1. `bash scripts/check_all.sh` (jsc) PASS đủ mọi bước (14/14 sau T12). Thêm `check_ngo_traffic.mjs 180 peak` PASS. Dán nguyên output.
2. Không sửa các checker và `ngoLayout.js` trong `T13-pack`. Thấy vô lý thì ghi "Câu hỏi cho Claude".
3. Claude sẽ tự chụp ảnh headless khi review: Sân bay 3D nhìn từ trên xuống góc pier, và Turnaround S08 / S18.

## 4. Báo cáo của Antigravity

Đã chép nguyên bản `ngoLayout.js` và 4 checker từ `docs/tasks/T13-pack/` ở commit đầu tiên (`601bf4c`, không sửa bất kỳ nội dung nào) và hoàn thành đầy đủ **F1–F5** trên nhánh `agent/T13-fan-stands` (+ bump `sw.js` `v54 → v55`, rebuild `offline-singlefile.html`).

### 1. Tổng hợp thay đổi F1–F5

- **F1 (`src/three3d/spotLayout.js`):**
  - Thêm `export function ngoStandYaw(st)` = `Math.atan2(fx, fz)` theo `ngoStandFwd(st)` (Stand 8: `-45.0°`, Stand 18: `+50.0°`, 97 stand còn lại giữ nguyên).
  - Cập nhật `spotLocalToWorld(sp, lx, lz)` nhận `sp.yaw` (radian) khi có; cập nhật `ngoParkedAircraftCenter(st, lengthM)` và `ngoStandMarkings(st)` dùng `ngoStandYaw(st)`.
  - Kẹp các đỉnh ERA trong `ngoStandMarkings(st)` theo **hệ tọa độ local** (`|lx| ≤ span/2 + eraMargin`, `tailLocalZ ≤ lz ≤ noseLocalZ`) **trước** khi xoay sang tọa độ thế giới (bỏ kẹp theo hộp bao trục `ngoStandEraBox`).

- **F2 (`src/data/airport_geo_data.js`):**
  - Ở cả `spots` (Turnaround S08 / S18) và `parkedFleet`, dùng `hdg = st.headingDeg` khi có, đồng thời tính `entryDR` / `entryDA` theo góc `hdg`.

- **F3 (`src/three3d/AirportScene3D.js`):**
  - Thay `spotHeadingYaw(st.heading)` bằng `ngoStandYaw(st)` cho toàn bộ 99 stand (biển số, vạch dừng, lead-in, ERA), `spot6Ac`, `spot14Ac`, và đội máy bay đỗ `NGO_DEMO_PARKED`.

- **F4 (`src/sim/ngoTraffic.js`):**
  - Dùng `ngoStandFwd(st)` và `standYawSim(st) = atan2(fz, fx)` cho `parkedCenter`, máy bay đỗ tĩnh, khởi tạo departures, lúc arrival đỗ vào stand, lead-in chéo vào taxilane, pushback dọc `-fwd`, và hệ local xoay cho vị trí xe phục vụ `buildServicePath`.

- **F0 — Sửa nút bật số đo FPS trên iPhone (`src/modules/airport3dModule.js`, `src/main.js`):**
  - Bật `pointer-events: auto` cho `#a3d-ap-name-pill` (trước đây bị `.hud-top { pointer-events: none }` chặn chạm).
  - `readDiagPref()` đọc `diag=1` từ **cả** `window.location.search` lẫn `window.location.hash` (`#3d?diag=1`), đồng thời sửa `applyHashRoute()` & `setHash()` trong `src/main.js` để giữ nguyên hậu tố `?diag=1` khi định tuyến hash.
  - Thêm dòng `診断HUD / Số đo FPS / Diag HUD` (`#a3d-toggle-diag`, ON/OFF, lưu vào `localStorage` `a3d_diag_hud`) ngay cạnh dòng `音 / Âm thanh` trong bảng Cài đặt của Sân bay 3D (dùng được ngay trên PWA màn hình chính).
  - Kiểm tra thật trên Chrome giả lập iPhone ngang `844×390`:
    - `elementFromPoint` tại nhãn `NGO` trả về `a3d-ap-name-pill` (không lọt xuống canvas); chạm 5 lần → HUD hiện (`flex`), nút Cài đặt tự đổi thành `ON`;
    - bấm nút Cài đặt → HUD ẩn (`none`) / hiện (`flex`);
    - mở `#3d?diag=1` (sau khi xóa `localStorage`) → giữ nguyên `hash = "#3d?diag=1"`, HUD hiện ngay (`flex`), nút `ON`.

- **F5:** Không thêm bước mới vào `scripts/check_all.sh`; không sửa `src/data/ngoLayout.js` hay bất kỳ `scripts/check_*.mjs` nào.

### 2. Kiểm chứng góc xoay Stand 8 & Stand 18 (`jsc`)

```text
Stand #8:  headingDeg=135 fwd=(-0.707,0.707) ngoStandYaw=-45.0deg Turnaround.hdg=123.79 parkedCenter=(-108.7,-9.7)
Stand #18: headingDeg=40  fwd=(0.766,0.643)  ngoStandYaw=50.0deg  Turnaround.hdg=28.79  parkedCenter=(-344.5,-9.6)
```

### 3. Kết quả kiểm chứng (nguyên văn, `jsc`)

#### `bash scripts/check_all.sh` (14/14 PASS)

```text
=== check_all.sh (runtime: jsc) ===
[1/14] Syntax check: src/**/*.js + sw.js
  [OK] 38 JS files passed syntax check.
[2/14] ERA / ESA / 3-spot standby check
  [OK  ] Spot 6  (6 GSE, hdg +z) | minGap=2.72m | ERA:0 OtherERA:0 OutESA:0 Road:0 OFZ:0 Bld:0 Tight:0 Sweep:0
  [OK  ] Spot 7  (10 GSE, hdg +z) | minGap=1.19m | ERA:0 OtherERA:0 OutESA:0 Road:0 OFZ:0 Bld:0 Tight:0 Sweep:0
  [OK  ] Spot 14 (6 GSE, hdg +x) | minGap=3.14m | ERA:0 OtherERA:0 OutESA:0 Road:0 OFZ:0 Bld:0 Tight:0 Sweep:0
Checked 3 interactive spots, 50 static worldDollies & 10 parked aircraft against 99 AIP stands. Total violations: 0
[3/14] Schedule & shift role integrity check
[OK] DAY1: 23 rotations checked across 8 spots
[OK] DAY2: 20 rotations checked across 7 spots
[OK] DAY3: 19 rotations checked across 8 spots
Checked 62 rotations across 3 days and 8 roles. Errors: 0
[4/14] W&B shift flight-load check
check_wb_shift: checked=62 rotations, failures=0
[5/14] NGO real apron layout check (full mode: data + 3D scene)
✓ NGO layout OK — data + 3D scene
[6/14] NGO ops layout check (dolly pools, quick points, road graph)
ops layout: 7 dolly pools, 9 quick points, road graph 54 nodes / 67 edges
✓ NGO ops layout OK
[7/14] Stale pre-T09 coordinate check
✓ no stale pre-T09 coordinates
[8/14] Turnaround geo vs 3D airport sync check
✓ turnaround map NGO matches the 3D airport (13 spots, 25 buildings)
[9/14] Drive world bounds & road-lane collider check
✓ drive world OK — bounds x -1929…1930, z -785…742; 52 colliders, all road lanes clear
[10/14] Shared 99-stand markings check (3D Airport vs Turnaround)
✓ stand markings OK — 99 stands, same paint in both scenes (affine residual 0.06 m)
[11/14] Parked fleet & interactive spot stop-bar check (R8/R9)
✓ parked fleet OK — 10 parked + 3 interactive aircraft at the stop bar, one paint per stand, same fleet in both scenes
[12/14] NGO traffic simulation check (120 min peak)
traffic peak: 120 sim-min, 7200 samples · avg moving vehicles 45.0, moving aircraft 4.1, parked 32.3, max on runway 1 · arrivals 31, departures 30
✓ NGO traffic OK
[13/14] GSE 3D model dimensions, mesh & triangle check (T12 M2)
  [OK  ] ramp_bus         L=13.52 W=3.22 H=3.03 (maxY=3.01) | meshes=56 tris=1712
  [OK  ] patrol_suv       L=4.83 W=1.95 H=1.90 (maxY=1.90) | meshes=37 tris=1244
  [OK  ] forklift         L=3.40 W=1.30 H=2.38 (maxY=2.39) | meshes=29 tris=1212
  [OK  ] cargo_truck      L=7.63 W=2.39 H=3.23 (maxY=3.23) | meshes=63 tris=1956
  [OK  ] gpu              L=3.36 W=1.78 H=1.76 (maxY=1.77) | meshes=36 tris=1320
  [OK  ] semi             L=16.67 W=2.71 H=3.73 (maxY=3.74) | meshes=86 tris=2492
  [OK  ] uld_dolly (AKE)  L=3.33 W=1.70 H=0.51 (maxY=0.51) | meshes=24 tris= 844
  [OK  ] uld_dolly (PMC)  L=3.73 W=2.60 H=0.51 (maxY=0.51) | meshes=25 tris= 876
✓ GSE models OK — 8 models checked (all ±10% bbox, >=6 meshes, <=3000 tris, semi <=3.8m)
[14/14] Traffic & dolly-pool real GSE model check (T12 G1/G2)
✓ traffic models OK — 11 sim vehicle types + pool dollies drawn as real GSE models (bus, tug, fuel, catering, loader, belt, stairs, water, lav, patrol, cargo_truck)
=== ALL CHECKS PASSED ===
```

#### `jsc -m scripts/check_ngo_traffic.mjs -- 180 peak` (PASS)

```text
traffic peak: 180 sim-min, 10800 samples · avg moving vehicles 44.9, moving aircraft 4.2, parked 32.2, max on runway 1 · arrivals 46, departures 47
✓ NGO traffic OK
```
