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

---

## Vòng 2 — kết quả review PR T05 (Claude, 2026-11-29) — sửa tiếp trên cùng nhánh `agent/T05-3d-era-camera-dolly`

### Đã đạt (giữ nguyên)
- Không xe nào đứng trong ERA; ô ESA không chạm vạch ERA; GSE đứng chờ trong pha 0–1 và khi tập dẫn máy bay.
- Click 10 lần lên khung 3D không đổi góc nhìn; nút "↺ Về góc đã chọn" hoạt động.
- Dolly: chạy đúng code PR trong Node: cua 90° tiến → góc khớp lớn nhất ~41° rồi về 0°, mũi càng luôn trùng móc (sai số 0); lùi thẳng giữ thẳng; lùi có lái → gập tới 78° + cảnh báo ≥ 62° (đúng vật lý).
- iPhone ngang: 3D không cuộn, 1 thanh điều khiển, nút ☰ luôn thấy, nhãn 12px, nút 46px. W&B: mọi chữ SVG ≥ 12.3px, điểm TOW tự vào giữa. Thi bấm giờ mở ra ở đầu trang.

### R1 — Vị trí chờ phía sau nằm trên đường cánh máy bay khi lăn vào (chặn merge)
Máy bay vào Spot 7 **đầu trước, từ phía −z** (đường `taxiIn` đi thẳng theo x = −10 từ z = −235 lên z ≈ 10). Khi lăn vào, cánh quét toàn bộ dải `|x − X0| ≤ nửa sải cánh` ở **phía sau vị trí cánh khi đỗ**. Ô ESA phía sau (z −50.5…−25.2) nằm đúng trong dải đó → xe đứng chờ ở đây sẽ bị cánh quét trúng (Claude đã yêu cầu dùng ô này ở vòng 1 — đây là lỗi của đặc tả, cần sửa lại):

| Máy bay (nửa sải cánh) | Xe nằm trên đường cánh khi lăn vào (khoảng cách tới tâm đường lead-in) |
|---|---|
| A320 / A321 / B738 (17.9 m), E190 (14.4 m) | belt (−15 m), hydrant (−15.5 m), water (+16.5 m) |
| B763 (23.8 m), B788/B789 (30.1 m), B77W/A359/B77F (32.4 m) | belt, xe kéo belt (−25 m), hydrant, lav (−25 m), water |

Yêu cầu:
1. **Bỏ mọi vị trí chờ phía sau cánh.** Mọi xe chờ ở: ô ESA phía trước −X (cạnh mũi, z ≥ mép trước cánh khi đỗ), hoặc ngoài dải cánh lớn nhất: `|x − X0| ≥ 32.4 + 3 = 35.4 m` (tức x ≤ −45.4 hoặc x ≥ 25.4). Xe nước (+X): đặt phía trước +X ngoài vùng PBB hoặc x ≥ 25.4.
2. Ô ESA vẽ trên mặt đất phải khớp với vị trí chờ mới; bỏ hoặc dời 2 ô ESA phía sau ra ngoài dải cánh.
3. Khi xe từ chỗ chờ vào cửa (pha ≥ 2), không đi đường thẳng xuyên dưới cánh/động cơ: đi qua 1–2 điểm trung gian bên ngoài đầu cánh rồi mới vào cửa.
4. **Sửa `scripts/check_era_standby.mjs`**: hiện script chép cứng toạ độ và giống nhau cho mọi máy bay nên không bắt được lỗi. Phải: (a) đọc toạ độ chờ thật từ `AirportScene3D.js` (parse `L.xxxStandby` hoặc tách hàm layout thuần ra file riêng để import); (b) với từng loại máy bay trong `AIRCRAFT_3D_SPECS`, kiểm tra thêm **dải quét khi lăn vào**: báo lỗi nếu `|x − X0| < nửa sải cánh + 3` và `z <` vị trí cánh khi đỗ; (c) exit 1 nếu có lỗi.

### R2 — Bắt đầu kéo/cuộn từ góc nhìn ngang mắt vẫn nhảy hình
Đo trên desktop (máy bay đứng yên, kéo 8 px): khung hình đổi **34%** ở góc marshaller, **31%** tháp, **23%** phi công (flight_follow 7%). Một nấc cuộn chuột: 22–25%.
Nguyên nhân trong `enterOrbitFromCurrentCamera()`: (a) orbit chỉ cho camera **cao hơn** tâm (`pitch ≥ 0.06`) nên khi đang nhìn lên máy bay (camera thấp hơn tâm), camera bị lật lên cao; (b) tâm orbit = điểm đang nhìn (có thể là máy bay ở xa hàng trăm mét) → bán kính quá lớn; (c) FOV orbit cố định 48° trong khi marshaller 55°, phi công 58°.
Yêu cầu: cho `pitch` âm (tối thiểu −1.2 rad, camera không xuống dưới 1.3 m); nếu khoảng cách tới tâm > 60 m thì đặt tâm orbit ở điểm cách camera 25 m theo hướng nhìn; giữ FOV hiện tại khi vừa chuyển sang orbit rồi lướt dần về 48° trong 0.6 s. **Tiêu chí:** kéo 8 px từ mọi góc → khung hình đổi < 8%.

### R3 — iPhone dọc: thanh điều khiển trong khung 3D bị tràn và trùng nút (hồi quy)
Thêm nút tốc độ/máy bay/cài đặt vào thanh trong khung làm thanh này có 8 nút dọc (8 × 46 px) → trên iPhone SE cao hơn khung 3D (374 px), nút trên cùng bị nút ⓘ che. Đồng thời thanh cũ (▶ 1x A320 🎥 🗺 ⚙) vẫn hiện ngay phía trên → **trùng nút**.
Yêu cầu: chỉ thêm 3 nút mới (tốc độ, máy bay, ⚙) vào thanh trong khung **khi xoay ngang**; ở dọc giữ như trước T05 (hoặc ẩn thanh cũ và cho thanh trong khung nằm ngang, cuộn ngang). Không nút nào bị che bởi HUD ⓘ.

### R4 — Góp ý thêm (không chặn merge)
- Càng kéo hiện luôn thẳng hàng với thân dolly (mô hình 1 khớp/toa). Dolly mâm xoay thật có 2 khớp (càng + trục trước, rồi thân) nên khi cua càng gập so với thân — có thể làm ở task sau.
- Lùi đoàn nhiều dolly gập rất nhanh (đúng vật lý). Nếu quy định sân đỗ NGO cấm lùi khi kéo đoàn dolly thì nên chặn hoặc cảnh báo ngay khi lùi với ≥ 2 dolly (kiểm tra lại trong tài liệu NGO trước khi làm).

### Nghiệm thu vòng 2
- [ ] `node scripts/check_era_standby.mjs` bắt được lỗi cũ (chạy thử trên commit `6165b12` phải FAIL), và PASS sau khi sửa — cả kiểm tra ERA lẫn dải quét khi lăn vào, cho cả 10 loại máy bay.
- [ ] Clip A320 và B77W lăn vào Spot 7: không xe nào nằm dưới đường cánh.
- [ ] Kéo 8 px từ marshaller / tháp / phi công / flight_follow: khung hình đổi < 8% (ghi số đo vào PR).
- [ ] iPhone SE 375×667 và iPhone 15 390×844 dọc: không trùng nút, không nút nào bị che; xoay ngang giữ như hiện tại.
- [ ] Tăng `CACHE_NAME` v34 → v35, build lại bản offline.

---

## Vòng 3 — review lại PR T05 (Claude, 2026-11-29, commit `2e3cf4f`)

### Đã đạt
- **R1:** mọi xe chờ đều ở phía trước cánh, ngoài ERA và ngoài dải cánh quét khi lăn vào, cho cả 10 loại máy bay. Script `check_era_standby.mjs` mới đọc toạ độ thật trong code; chạy trên commit cũ `6165b12` thì **FAIL** đúng 5 xe / 3 xe như Claude đo → script đã tin được. Xe vào cửa phía sau đi vòng ngoài đầu cánh.
- **R2:** chuyển sang xoay tự do không còn nhảy hình. Khung hình chỉ khác do FOV lướt về 48° và thanh nút hiện lên — đúng thiết kế. Click 10 lần vẫn giữ góc.
- **R3:** iPhone dọc chỉ còn 5 nút trong khung, không nút nào bị che; xoay ngang đủ 8 nút, không còn thanh cũ.
- Không cuộn ngang, không lỗi console, `node --check` OK, bản offline khớp, SW v35.

### R4 — Xe đứng chờ đè lên nhau trong ô ESA phía trước −X (cần sửa trước khi merge)
Claude dựng mesh thật bằng `buildTurnaroundGseMesh()` tại đúng vị trí/hướng chờ và đo khung bao (Box3):

| Xe | Khung bao x | Khung bao z |
|---|---|---|
| beltTractor (mesh `dolly_train`, dài 15.3 m theo z) | −36.6 … −33.4 | 12.8 … 28.1 |
| dollyTrain (mesh `dolly_train`) | −36.6 … −33.4 | 29.3 … **44.6** |
| hydrant | −37.3 … −33.5 | 25.7 … 32.3 |
| lav | −38.0 … −31.8 | 22.1 … 24.9 |

→ **beltTractor đè hydrant (3.2 × 2.4 m) và lav (3.2 × 2.9 m); dollyTrain đè hydrant (3.2 × 3.0 m).** dollyTrain còn thò ra ngoài ô ESA (ô kết thúc ở z = 37.5).

Yêu cầu:
1. Xếp lại vị trí chờ sao cho **khung bao các xe không chồng nhau** (cách nhau ≥ 1.0 m) và **nằm trọn trong ô ESA đã vẽ**. Gợi ý: 2 đoàn `dolly_train` (dài ~15 m) đặt thành 1 cột riêng ở x ≈ X0 − 31 (−41), xoay dọc theo z, mỗi đoàn 1 nửa ô; hydrant và lav ở cột x ≈ −35 bị dời tương ứng, hoặc mở rộng ô ESA ra phía −X (vẫn ngoài dải cánh của B77W: x ≤ −46.9 là biên đầu cánh + 4.5 m — ô không được vượt quá biên đó vào trong).
2. Nâng script kiểm tra: dùng **khung bao mesh thật** (dựng mesh bằng Three.js trong Node như Claude đã làm, hoặc bảng kích thước xe lấy từ mesh) thay cho điểm tâm. Kiểm tra cả 4 góc khung bao: ngoài ERA, ngoài dải cánh, trong ô ESA, không chồng xe khác.
3. Tăng `CACHE_NAME` v35 → v36, build lại bản offline.

### Nghiệm thu vòng 3
- [ ] `node scripts/check_era_standby.mjs` PASS với kiểm tra khung bao; chạy trên `2e3cf4f` phải FAIL (bắt được 3 cặp chồng nhau ở trên).
- [ ] Ảnh nhìn từ trên (top view) Spot 7 ở pha 1 cho A320 và B77W: các xe xếp gọn trong ô trắng, không xe nào chạm nhau.
