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
- **F5.** Không thêm bước mới vào `check_all.sh`. Các checker cập nhật nằm ở đúng các bước cũ.

## 3. Nghiệm thu

1. `bash scripts/check_all.sh` (jsc) PASS đủ mọi bước (14/14 sau T12). Thêm `check_ngo_traffic.mjs 180 peak` PASS. Dán nguyên output.
2. Không sửa các checker và `ngoLayout.js` trong `T13-pack`. Thấy vô lý thì ghi "Câu hỏi cho Claude".
3. Claude sẽ tự chụp ảnh headless khi review: Sân bay 3D nhìn từ trên xuống góc pier, và Turnaround S08 / S18.

## 4. Báo cáo của Antigravity

_(Antigravity điền.)_
