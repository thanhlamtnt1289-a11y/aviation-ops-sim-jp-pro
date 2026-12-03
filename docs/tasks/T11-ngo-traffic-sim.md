# T11 — Giao thông sân bay: máy bay theo vạch vàng, giữ phân cách · GSE nối đuôi, né nhau · sân bay đông đúc

**Trạng thái:** Chờ làm · **làm sau khi T10 đã merge**
**Nhánh:** `agent/T11-ngo-traffic` · 1 PR · **không tự merge**
**Trước khi bắt đầu:** `git checkout main && git pull`

## 0. Vì sao (Lâm báo)

- Máy bay chạy **lệch sang một làn** như ô tô. Thực tế máy bay lăn **đúng trên vạch vàng tim đường**.
- Máy bay không biết **chờ nhau** và không giữ khoảng cách an toàn.
- GSE chạy **chồng lên nhau**, không theo thứ tự, không né nhau.
- Sân bay **vắng**, chưa giống giờ cao điểm thật.

Nguyên nhân: giao thông AI hiện là các đoạn đường thẳng gõ tay trong `AirportScene3D.js`:

- `drivePath` chỉ cho Spot 7 (~2166–2355);
- không có mô hình theo xe, giao lộ, hay đường băng;
- các xe không biết đến nhau.

## 1. Kiến trúc bắt buộc

Tạo module **thuần logic** `src/sim/ngoTraffic.js`:

- không import `three`, không đụng DOM;
- chạy được bằng `node`;
- **tất định**: cùng `seed` cho cùng kết quả.

```js
export function createNgoTraffic({ seed = 1, level = 'normal' /* 'quiet'|'normal'|'peak' */, schedule } = {})
  → { step(dt /* giây */), agents(), setPlayer(obb | null), events() }
```

`agents()` trả về mảng `{ id, kind:'aircraft'|'vehicle', type, x, z, yaw, length, width, speed /* m/s */, state, stand?, towing?, coupledTo?, lane? }`. Hợp đồng đầy đủ nằm ở đầu `scripts/check_ngo_traffic.mjs`, **đọc kỹ** trước khi làm.

Cảnh 3D (`AirportScene3D.js`) chỉ **vẽ** `agents()`:

- dùng `InstancedMesh` theo từng `type`;
- xóa toàn bộ code giao thông AI cũ (~2040–2140) và `drivePath` gõ tay.

Dữ liệu dùng (đã có, **không** sửa):

- `ngoLayout.js`: `NGO_TAXIWAYS`, `NGO_ROADS`, `NGO_STANDS`, `NGO_TRAFFIC_RULES`;
- `ngoOpsLayout.js`: `buildNgoRoadGraph()`, `NGO_RAPID_EXITS`, `NGO_CROSSOVERS`, `NGO_DOLLY_POOLS`;
- `flightSchedule.js`: `getScheduleDay()`, `computeTurnaroundMilestones()`, `MIN_TURNAROUND_MIN`.

## 2. Máy bay

- **M1. Đồ thị đường lăn** dựng từ:
  - tim `NGO_TAXIWAYS` (trừ runway);
  - `NGO_RAPID_EXITS`, `NGO_CROSSOVERS`;
  - **lead-in** của mỗi stand: từ điểm dừng, theo hướng mũi ngược lại, ra tới tim taxilane.

  Máy bay đi **đúng trên tim đường**: lệch ngang ≤ 2,5 m, checker đo. Không có "làn trái / phải". Ở góc cua, bo cung bán kính ≥ 30 m (code C) hoặc ≥ 45 m (code E/F); điểm vẫn nằm trên nền đường lăn.
- **M2. Vòng đời:**

  `landing → rollout → exit (A1–A10) → taxi → parked → (thời gian quay đầu theo MIN_TURNAROUND_MIN) → pushback (xe kéo + tow bar) → taxi → hold (vạch chờ trước đường băng) → takeoff`

  Hướng băng mặc định là **RWY 36** (cất / hạ cánh về phía Bắc, +x), có tùy chọn đổi sang 18.
- **M3. Phân cách (luật lăn: tàu sau tự giữ khoảng cách bằng mắt, kiểm soát mặt đất cấp phép lăn):**
  - **Nối đuôi:** mũi tàu sau cách đuôi tàu trước ≥ **60 m** khi lăn, ≥ **15 m** khi đã dừng hẳn. Checker fail nếu OBB hai tàu cách nhau < 15 m.
  - **Giao lộ:** khóa nút theo thứ tự đến (first come). Tàu tới sau dừng **trước** giao lộ và chờ tới khi tàu kia qua hết, kể cả đuôi.
  - **Đường băng:** chỉ **1 tàu** trên đường băng. Tàu cất cánh dừng ở holding point (state `hold`) chờ tàu hạ cánh rời qua exit. Tàu hạ cánh chỉ được qua ngưỡng khi đường băng trống; nếu không, đi vòng (go-around), tức là bỏ lượt, không xuyên qua tàu khác.
  - **Pushback** chiếm taxilane phía sau stand: chỉ bắt đầu khi đoạn taxilane đó trống. Tàu khác phải chờ trên taxilane cho tới khi pushback xong.
- **M4. Tốc độ:**
  - lăn thẳng ~ 8–10 m/s;
  - cua và trên apron taxilane ≤ 5 m/s;
  - pushback ≤ 1,5 m/s;
  - lead-in vào stand ≤ 2 m/s, dừng **đúng vạch**.

## 3. Xe GSE và xe khác

- **V1. Chạy trên đồ thị đường xe** `buildNgoRoadGraph()`. Nhật Bản đi **bên trái**: tâm xe lệch `width/4` sang trái hướng chạy. Ra khỏi đường chỉ khi phục vụ stand (state `servicing`, trong ERA của stand đó + 25 m) hoặc vào bãi dolly.
- **V2. Theo xe** (kiểu IDM):
  - khoảng cách tối thiểu khi dừng 3 m;
  - giãn cách thời gian 1,5 s;
  - không bao giờ chồng OBB (checker đo).
- **V3. Giao lộ và ưu tiên** (theo thứ tự):
  1. máy bay;
  2. xe kéo máy bay;
  3. xe cứu hỏa / cấp cứu;
  4. xe kéo toa (towing);
  5. xe khác.

  Ở ngã ba / ngã tư: xe tới trước đi trước; xe phải dừng **trước** vạch, không dừng giữa giao lộ.
- **V4. Luật sân đỗ** (đã có trong `NGO_TRAFFIC_RULES`, checker đo):
  - tốc độ 30 / 15 km/h, trong 30 m quanh máy bay 15 km/h, cách 5 m thì 10 km/h;
  - tối đa 6 toa kéo;
  - băng qua service lane chỉ khi máy bay đang chạy cách ≥ 100 m;
  - làn E3 / E4 chỉ dùng khi stand trước và sau đều trống;
  - không vào ERA của stand đang có máy bay, trừ xe đang phục vụ stand đó.
- **V5. Xe người chơi** (`setPlayer(obb)`): xe AI coi xe người chơi là vật cản, giảm tốc và chờ, **không** đi xuyên qua.

## 4. GSE phục vụ quay đầu: đúng thứ tự, không chồng

Mỗi stand có máy bay đến thì sinh **chuỗi phục vụ** theo mốc của `computeTurnaroundMilestones()`:

1. Xe chỉ được vào ERA sau khi máy bay **dừng hẳn và tắt đèn beacon**. Trước đó xe chờ ở vị trí standby (ESA) ngoài ERA (T05 / T08 đã có `computeSpotStandbyPositions`).
2. Thứ tự vào:
   1. chèn bánh + cọc tiêu;
   2. PBB hoặc xe thang;
   3. GPU;
   4. belt loader / high loader;
   5. đoàn dolly;
   6. catering / vệ sinh;
   7. xe xăng;
   8. xe nước / xe vệ sinh WC.

   Ra ngược lại. Xe kéo đẩy lùi vào cuối cùng.
3. Mỗi xe có **ô phục vụ riêng** theo loại máy bay. Một ô chỉ có 1 xe. Xe tới khi ô còn bận thì chờ ở standby.
4. Tất cả xe rời ERA **trước** pushback.

## 5. Mức độ đông đúc

- `level: 'peak'` (giờ cao điểm sáng của `DAY1`), checker đo trung bình suốt 30 phút mô phỏng:
  - ≥ **25 xe đang chạy**;
  - ≥ **4 máy bay đang lăn / cất / hạ**;
  - ≥ **25 máy bay đang đỗ**.
- Loại xe: tug + dolly, belt loader, high loader, xe xăng, catering, ramp bus, xe thang, xe nước, xe WC, xe tuần tra, xe kéo máy bay, xe tải cargo.
- Nhiều xe ra vào khu cargo (`PICT1`, các `NGO_DOLLY_POOLS`) và nhà ga.

## 6. Hiệu năng (iPhone)

- Vẽ bằng `InstancedMesh`; tối đa ~150 agent hiển thị.
- Ngoài 800 m chỉ cập nhật vị trí, không cập nhật bánh xe hay đèn.
- `step()` của 150 agent ≤ 2 ms trên desktop. Ghi số đo vào PR.
- `__a3dDiag()` trên iPhone trước / sau: `fps` không giảm quá 10 %, `contextLostCount = 0`.

- **HUD chẩn đoán trên điện thoại** (Lâm không mở được console trên iPhone):
  - Thêm `?diag=1` vào URL, **hoặc** chạm 5 lần liên tiếp vào nhãn tên sân bay trong Sân bay 3D, để bật/tắt một ô nhỏ ở góc màn hình.
  - Ô này hiện: `fps · draw calls · tam giác · contextLost / restored · số agent`, cập nhật mỗi giây, lấy từ `window.__a3dDiag`.
  - Nút `Sao chép` chép JSON của `__a3dDiag` để Lâm dán gửi Claude.
  - Lựa chọn bật/tắt lưu trong `localStorage` (bọc `try/catch`). Mặc định **tắt**.

## 6b. Việc chuyển từ review T10 (Claude ghi nhận vòng 1)

- **N1.** Máy bay đi theo đồ thị đường lăn, kể cả đoạn gấp khúc TWY A / B / apron taxiway ở x = 400. **Không** nhảy ngang.
- **N2.** Xe tuần tra chỉ chạy trên đường có trong `NGO_ROADS`. Bỏ đường vành đai tạm ở z = RWY_Z − 105 (nằm trong dải bảo hiểm đường băng); điểm nhảy `ils` chuyển về một điểm trên đường thật.
- **N3.** OBB máy bay (cả đang đỗ lẫn đang lăn) dùng **sải cánh và chiều dài thật**, không chỉ thân ±4,5 m. Cập nhật luôn `NGO_STATIC_AC_COLLIDERS` trong `src/data/ngoDriveWorld.js`, và `check_drive_world.mjs` vẫn phải PASS.
- **N4.** Xe cùng làn không được xuyên qua nhau (theo xe, mục V2).

## 7. Cổng kiểm tra

- `node scripts/check_ngo_traffic.mjs 30 peak` → ✓
- `node scripts/check_ngo_traffic.mjs 30 normal` → ✓

Checker kiểm tra:

- máy bay trên nền đường lăn và **trên vạch vàng** (lệch ≤ 2,5 m);
- phân cách 15 m;
- 1 tàu trên đường băng;
- xe trên đường hoặc bãi;
- không vào ERA đang có máy bay, không vào nhà;
- tốc độ, số toa, luật băng qua;
- xe–xe và xe–máy bay không chồng;
- độ đông đúc.

Thêm `[11/11] check_ngo_traffic.mjs 30 peak` vào `check_all.sh`, chạy bằng node hoặc `jsc -m` giống các bước khác. Tham số truyền cho jsc: `"$JSC" -m scripts/check_ngo_traffic.mjs -- 30 peak`. **Không** sửa checker; thấy checker sai thì ghi "Câu hỏi cho Claude".

## 8. Phạm vi file

Được sửa:

- `src/sim/ngoTraffic.js` (mới, có thể tách thêm `src/sim/*.js`);
- `src/three3d/AirportScene3D.js`;
- `src/modules/airport3dModule.js` (chỉ phần nối sim và xe người chơi);
- `scripts/check_all.sh`;
- `docs/tasks/T11-…md`.

## 9. Nghiệm thu (đính kèm trong PR)

1. `check_all.sh` → ALL CHECKS PASSED (11 bước), cùng output của 2 lệnh ở mục 7.
2. Video 30–60 s ở góc tháp ATC giờ cao điểm. Phải thấy:
   - tàu hạ cánh rời exit;
   - tàu chờ ở holding point;
   - tàu chờ nhau ở giao lộ;
   - pushback chặn taxilane;
   - xe nối đuôi và dừng nhường.
3. Video cận cảnh 1 stand: GSE vào theo thứ tự, không xe nào chồng nhau.
4. Số đo hiệu năng (mục 6).

## 10. Báo cáo của Antigravity

_(Antigravity điền.)_
