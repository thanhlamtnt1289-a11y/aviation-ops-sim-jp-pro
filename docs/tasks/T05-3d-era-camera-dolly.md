# T05 — 3D: GSE ngoài ERA khi máy bay vào spot · góc nhìn không tự nhảy · khớp nối đoàn dolly tiến/lùi · dọn nốt lỗi T02b (Antigravity / Gemini)

## Bối cảnh
Claude review ngày 2026-11-29 trên nhánh `agent/T02b-mobile-fixes` (commit `c0c1dcc`, nền là `main` = `ac8444c`).
Người dùng (Lâm, từng làm ground handling) báo 3 lỗi nghiệp vụ trong màn 3D. Claude đã tìm ra nguyên nhân trong code, ghi ở từng mục bên dưới.
Task này gộp luôn các lỗi còn sót của T02b.

**Nhánh làm việc:** tạo `agent/T05-3d-era-camera-dolly` **từ `agent/T02b-mobile-fixes`** (vì cùng sửa `airport3dModule.js` / `mobile.css`). PR vào `main` sẽ chứa cả T02b + T05.

---

## Phần A — GSE không được nằm trong ERA khi máy bay vào spot (ưu tiên cao nhất)

### Quy tắc nghiệp vụ (JEAE GHtext_1 p.20–21, sws_ii_GH p.131–133, NGO 01-1 p.30)
- Khi máy bay đang vào spot (từ lúc vào lead-in line tới khi **chock xong + beacon tắt**): **mọi GSE phải đứng trong ESA (vạch trắng đứt) hoặc ngoài vạch đỏ ERA**. Chỉ người (marshaller, wing walker) được ở trong ERA.
- GSE chỉ được vào ERA sau khi beacon OFF + chock ON. Sau khi đóng cửa hàng, trước pushback/beacon ON, GSE phải ra khỏi ERA.

### Hiện trạng đo được
Claude tính đa giác ERA của Spot 7 (`A3D_SPOTS` ngoNo '7': `wingHalf 32.5, eraHalfL 39, eraCz -8`, hàm `computeWingHuggingEraPolyline` trong `src/three3d/TurnaroundScene3D.js`) và kiểm tra vị trí chờ (standby) của từng xe trong `_computeSpot7Layout()` (`src/three3d/AirportScene3D.js` ~dòng 1759–1768). **Vị trí chờ đang nằm TRONG ERA:**

| Máy bay | Xe đứng chờ trong ERA |
|---|---|
| A320 | belt loader, xe kéo belt, xe cấp nhiên liệu (hydrant), xe vệ sinh (lav), xe nước sạch (water) |
| A321 | belt loader, xe kéo belt, hydrant, lav, water |
| B738 · E190 | hydrant, lav, water |
| B788 · B763 | belt loader, xe kéo belt, water |
| B789 · B77W · A359 · B77F | (đạt) |

Nguyên nhân: các điểm `L.beltStandby`, `L.beltTractor - (6,3)`, `L.fuelStandby`, `L.lavStandby`, `L.waterStandby` chỉ lùi vài mét so với cửa, rơi vào vùng cánh (wing zone) của ERA. Pha 0–1 (`ph <= 1`) trong `_animateSpot7GseFleet()` để các xe này đứng ở standby nên chúng ở trong ERA đúng lúc máy bay lăn vào.

Thêm: ô ESA phía sau (`addDashedBox(..., ecz - (halfL + 3.5), ..., ecz - 12.5)` ~dòng 885) **chồng lên góc mép sau cánh của ERA** (góc x ≈ cx-45.8, z ≈ -20.5 nằm trong ERA). Vạch sơn ESA không được chạm vạch ERA.

### Yêu cầu
1. Viết hàm thuần `isInsideEra(x, z, spot)` (point-in-polygon với đa giác ERA thật, cùng tham số như lúc vẽ) đặt cạnh `computeWingHuggingEraPolyline` và export ra.
2. Đặt lại **vị trí chờ của mọi xe Spot 7 vào ESA**:
   - Phía cửa hàng/dịch vụ (−X): dùng 2 ô ESA đã vẽ (trước: `z ∈ [ecz+halfL*0.45, ecz+halfL+6.5]`, sau: sửa lại cho nằm hẳn sau mép sau cánh `wingTipTrailZ`). Xếp xe thành hàng trong ô, cách nhau ≥ 1.5 m, đầu xe hướng ra đường GSE.
   - Phía +X (water, hydrant): nếu không có ESA bên +X thì đặt **ngoài đầu cánh** (x > cx + wingW + 3) hoặc vẽ thêm 1 ô ESA hợp lệ bên +X ngoài vùng PBB.
   - Áp dụng cho **mọi loại máy bay** (vị trí cửa phụ thuộc `spec.attachPoints` và `activeAcScale`).
3. Khi xe từ chỗ chờ đi vào cửa (`drive()`), đường đi phải đi vào từ phía ngoài; xe chỉ được bắt đầu di chuyển vào ERA khi pha ≥ 2 (beacon OFF + chock ON). Kiểm tra lại cả pha 9+ (xe phải ra hết ERA trước pushback).
4. Bài tập dẫn máy bay vào spot (marshal drill) và chế độ lái (`!isFlight`, `ngoLiveAc` mode `pushback/taxi_cross/runup`): cùng quy tắc, GSE ngoài ERA khi máy bay di chuyển.
5. Các xe/dolly đỗ tĩnh khác trên sân đỗ (world dollies, `spot7DollyTrain`, xe cạnh Spot 6/14) không được nằm trong ERA của bất kỳ spot nào trong `A3D_SPOTS`.
6. Thêm script kiểm tra `scripts/check_era_standby.mjs` (Node, không cần trình duyệt). Script in ra từng loại máy bay × từng xe ở pha 0–1 và cuối pha 8; trả về exit code 1 nếu còn xe nào trong ERA.

---

## Phần B — Chế độ góc nhìn: chỉ cần bấm là camera tự nhảy chỗ khác

### Nguyên nhân (đã xác định)
`src/modules/airport3dModule.js` ~dòng 1807–1819:
```js
canvas.onmousedown = e => {
  ...
  if (a3d.camMode !== 'orbit') { ...; setA3dViewpoint('orbit'); }
};
```
- **Chỉ một cú click** lên khung 3D là chuyển sang `orbit`, và orbit dùng tâm cũ `a3d.cam` (mặc định `{tx:-10, tz:10, dist:105}` hoặc tâm còn lại từ lần trước như ops3d/sự cố). Vì vậy camera nhảy sang chỗ khác.
- Tương tự: cuộn chuột (`canvas.onwheel` ~1830), chạm kéo > 3px (`ontouchmove` ~1860), pinch (~1871). Trong chế độ bay đều chuyển sang orbit với tâm cũ.
- Click vào vật thể (PBB, dolly… qua raycast) cũng gây nhảy vì mousedown chạy trước.

### Yêu cầu
1. **Click / tap không bao giờ đổi góc nhìn.** Chỉ chuyển sang orbit khi người dùng **kéo ≥ 6 px**, cuộn chuột hoặc pinch.
2. Khi chuyển sang orbit, **khởi tạo orbit từ đúng vị trí camera đang thấy**: lấy `scene3d.smoothCam.pos` và `.target`, tính `tx,ty,tz = target`, `dist = |pos − target|`, `yaw = atan2(pos.x − tx, pos.z − tz)`, `pitch = asin((pos.y − ty)/dist)` (kẹp như hiện tại). Như vậy chuyển sang xoay tự do không bị giật hình.
3. Góc nhìn đã chọn (chip trong bảng 🎥 hoặc phím 1–0/B/M) phải **giữ nguyên** cho tới khi người dùng chọn góc khác. Rà và bỏ các chỗ tự đổi `a3d.camMode`, trừ khi người dùng vừa bấm đúng chức năng đó:
   - Dòng ~1694: bấm nút tín hiệu marshaller tự đổi sang `marshal_rear` → chỉ đổi nếu đang ở `flight_follow`; nếu người dùng đã chọn góc khác thì giữ.
   - Kiểm tra các chỗ khác trong danh sách `grep -n "camMode *=" src/modules/airport3dModule.js`.
4. Góc nhìn gắn theo người (marshaller, headset, loadmaster): khi nhân vật đổi vị trí giữa các pha (nhảy > 3 m) thì camera **lướt mượt 0.6 s** (dùng `_camTrans` sẵn có), không giật.
5. Có nút "↺ Về góc đã chọn" khi đang ở orbit do kéo tay, để quay lại góc trước đó.

---

## Phần C — Khớp nối đoàn dolly (nhiều toa) khi tiến và lùi chưa đúng

### Nguyên nhân (đã xác định) — `src/modules/airport3dModule.js` ~dòng 826–887
1. **Sai truyền chuyển động sang toa sau:** vị trí khớp cũ của toa sau được tính bằng góc **mới** của toa trước:
   ```js
   const nextPrevHx = prevHx - Math.cos(phi) * wheelBase;  // phi đã cập nhật!
   ```
   Hệ quả: độ dịch của khớp toa sau = đúng độ dịch khớp toa trước, phần xoay của toa trước bị mất. Toa 2, 3, 4… không bẻ góc đúng khi cua, và khi lùi càng sai.
   Phải dùng **góc cũ** (trước khi cập nhật) để tính vị trí khớp cũ, hoặc tốt hơn là tính lại theo mô hình hình học bên dưới.
2. Mô hình "vận tốc góc + giảm chấn + whip torque" (`phiVel`, `damping`, `whipTorque`) làm góc **trễ / dao động**. Khi lùi, nó không theo đúng ràng buộc không trượt ngang của bánh xe.
3. Hình 3D không khớp với vật lý:
   - Thân dolly được đặt ở `hitch − 0.52·wheelBase`, nhưng càng kéo (drawbar) trong `createDollyUnit3D()` (`src/three3d/crewBuilder3D.js`) gắn cứng vào thân và nhô ra 2.2–2.7 m. Kết quả là mũi càng không chạm khớp móc của xe/toa phía trước.
   - Càng kéo không xoay riêng. Dolly thật có càng xoay theo mâm/bánh trước nên khi cua càng phải chỉ thẳng vào móc phía trước.

### Yêu cầu — mô hình hình học không trượt (đúng cả tiến lẫn lùi)
Mỗi toa i có: điểm móc phía trước `H_i` (mũi càng), trục bánh `A_i` cách `H_i` một khoảng `L_i`, móc phía sau `R_i` cách `A_i` một khoảng `M_i` (lấy từ kích thước mesh thật của từng loại AKE/AKH/PMC/bulk, ghi vào `DOLLY_TYPES`: `drawbarLen`, `axleToRear`).
Mỗi bước thời gian, lần lượt từ toa 1 tới toa N:
1. `H_i(new)` = `R_{i-1}(new)` (với toa 1: móc sau của xe kéo TT).
2. Ràng buộc không trượt ngang: trục bánh chỉ di chuyển dọc hướng của toa:
   `d = H_i(new) − H_i(old)`; `A_i(new) = A_i(old) + u_i·(d·u_i)` với `u_i` = hướng toa cũ; sau đó `u_i(new) = normalize(H_i(new) − A_i(new))`, đặt lại `A_i = H_i − L_i·u_i`.
   Cách này **đúng cho cả tiến và lùi**, không cần giảm chấn. Nếu bước dài > 0.25 m thì chia nhỏ (sub-step).
3. `R_i = A_i − M_i·u_i`. Giới hạn góc gập giữa 2 toa ±78° (giữ quy tắc chống va cabin). Khi chạm giới hạn lúc lùi thì báo **"ジャックナイフ / gập khớp"** như SC5.
4. Hiệu ứng lắc khi chạy nhanh / toa rỗng (whip, sway) nếu giữ thì chỉ cộng **dao động hiển thị nhỏ** (≤ 2°) lên mesh, không đưa vào trạng thái vật lý.
5. Render: thân đặt theo `A_i` + `u_i`. **Càng kéo là object con riêng**, xoay quanh chốt trước để mũi càng luôn trùng `H_i` (không hở, không đâm xuyên). Áp dụng cho `towedCartPools` trong `AirportScene3D.js` (~dòng 2516–2528) và dolly đỗ tĩnh.
6. Minimap (`cartPoses` ~dòng 1119) và va chạm (`hitCart` ~dòng 695) dùng toạ độ mới.

### Kiểm tra bắt buộc (ghi kết quả số vào PR)
- Đoàn 4 dolly AKE, TT tiến 10 km/h, đánh lái hết sang trái 90° rồi thẳng lại: góc gập từng khớp tăng dần rồi về 0. Toa cuối đi **lọt bên trong** quỹ đạo TT (off-tracking), không văng ra ngoài.
- Cùng đoàn đó lùi 3 km/h thẳng: các toa giữ thẳng hàng, sai số góc tăng chậm. Lùi có đánh lái: toa 1 bẻ ngược chiều lái (đúng vật lý), vượt 62° thì cảnh báo jackknife.
- Mũi càng mọi toa luôn cách móc phía trước < 0.05 m ở mọi khung hình (log ra console khi bật `?debug=dolly`).

---

## Phần D — Lỗi còn sót của T02b

1. **3D xoay ngang iPhone vẫn cuộn được 70 px** (trang cao 460 px trên màn 390 px vì dòng chú thích "教育・訓練専用…" ở cuối). Lỡ kéo hoặc vào 3D từ trang đang cuộn dở thì khung 3D lệch và **nút ☰ trôi ra khỏi màn**.
   → Trong khối media màn ngang: `body.a3d-active { overflow: hidden; }`, ẩn chú thích cuối trang. Trong `switchModule()` khi vào `airport3d` thì gọi `window.scrollTo(0, 0)`.
2. **Hai thanh điều khiển chồng nhau khi xoay ngang:** thanh nổi cũ (▶ ⏮ ⏭ 1x A320 🎥 🗺 ⚙ ⛶ ☰) và thanh mới trong khung (全画面 / 視点 / 地図 / 停止 / 次へ, từ `ac8444c`).
   → Khi xoay ngang chỉ giữ **thanh mới trong khung** và chuyển các nút còn thiếu (tốc độ 1x, chọn máy bay, ⚙) vào đó. Ẩn thanh cũ. Chữ nhãn của thanh mới ≥ 12 px, nút ≥ 44 px (hiện tại 9–10 px, 42 px).
3. **3 đồng hồ nhỏ ZFW / TOW / LW** ở màn W&B (`svg viewBox="0 0 100 62"` trong `wbEngine.js` ~dòng 710): chữ hiển thị 10.2 px → nâng lên ≥ 12 px trên màn ≤ 900 px.
4. **Biểu đồ CG trên điện thoại** đã đủ cỡ chữ nhưng chỉ thấy nửa trái; các điểm TOW/LW/ZFW nằm ngoài màn. Khi vẽ xong thì tự cuộn `#wb-svg-wrap` sao cho điểm TOW nằm giữa khung.
5. **Bắt đầu thi bấm giờ** (bấm "2号 30問模試" sau khi đã cuộn xuống): màn thi mở ra giữ vị trí cuộn cũ nên câu hỏi bị đẩy lên khỏi màn → `window.scrollTo(0, 0)` khi bắt đầu đề.

---

## Phạm vi file
- **Được sửa:** `src/three3d/AirportScene3D.js`, `src/three3d/TurnaroundScene3D.js` (chỉ thêm `isInsideEra` + sửa ô ESA), `src/three3d/crewBuilder3D.js` (tách càng kéo, thêm kích thước vào `DOLLY_TYPES`), `src/modules/airport3dModule.js`, `src/main.js`, `src/modules/quizModule.js` (chỉ phần cuộn), `src/styles/mobile.css`, `src/styles/app.css` (chỉ thanh điều khiển 3D), `src/engines/wbEngine.js` (**chỉ** cỡ chữ đồng hồ nhỏ), `sw.js`, `scripts/check_era_standby.mjs` (mới).
- **Không sửa:** `src/data/*` (trừ khi cần thêm toạ độ ESA cho spot, phải ghi rõ trong PR), nội dung câu hỏi, công thức W&B.
- Tăng `CACHE_NAME` trong `sw.js` (v33 → v34), chạy lại `python3 scripts/build_singlefile.py`.

## Tiêu chí nghiệm thu
- [ ] `node scripts/check_era_standby.mjs` → 0 xe trong ERA cho cả 10 loại máy bay ở pha 0–1 và trước pushback.
- [ ] Ảnh/clip: A320 và B788 lăn vào Spot 7, mọi GSE đứng trong ô ESA trắng. Ô ESA không chạm vạch đỏ ERA.
- [ ] Chọn từng góc nhìn (1–0, B, M) rồi click 10 lần lên khung 3D: camera **không đổi**. Kéo chuột thì chuyển sang xoay tự do **không giật hình** (ảnh trước/sau ngay khung đầu).
- [ ] Số liệu 3 bài kiểm tra dolly ở Phần C ghi trong PR, kèm 2 GIF ngắn (tiến cua 90°, lùi).
- [ ] iPhone 844×390: trang 3D không cuộn được (`scrollHeight ≤ innerHeight`), chỉ 1 thanh điều khiển, nút ☰ luôn thấy.
- [ ] W&B ở 390 px: mọi chữ SVG (kể cả đồng hồ nhỏ) ≥ 12 px; điểm TOW thấy ngay khi mở.
- [ ] Không hồi quy T02/T02b: không cuộn ngang ở 375/390/430/820/1180/1440 px; desktop 1440×900 các màn ngoài 3D không đổi.
- [ ] Không lỗi console JA/VI/EN; `node --check` các file .js đã sửa; `python3 scripts/build_singlefile.py` OK.
- [ ] PR có mục **Cần Claude xác minh** (đặc biệt: kích thước `drawbarLen/axleToRear` lấy từ đâu, vị trí ESA bên +X).
