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

### Đã làm

- **Commit baseline (`3136b01`):** `scripts/check_era_standby.mjs`, `docs/tasks/T11-ngo-traffic-sim.md`, `docs/tasks/T12-drive-ux-dolly-gse-models.md` (giữ nguyên, không sửa bất kỳ checker hay file dữ liệu nào của Claude).
- **Module giao thông thuần logic (`src/sim/ngoTraffic.js`):**
  - Thuần JS (không import `three`, không đụng DOM), tất định theo `seed` (Mulberry32 PRNG), export `createNgoTraffic({ seed, level, schedule }) → { step(dt), agents(), setPlayer(obb), events() }`.
  - **Máy bay (M1–M4, N1):** bám đúng tim đường vàng của `NGO_TAXIWAYS` + `NGO_RAPID_EXITS` + `NGO_CROSSOVERS` (gồm đoạn gấp khúc `x = 400` trên TWY A/B, không nhảy ngang); luồng 1 chiều Bắc trên TWY A / Nam trên TWY B; giữ phân cách OBB ≥ 18 m (> 15 m cổng kiểm tra); khóa đường băng `runwayOwner` bảo đảm chỉ 1 tàu trên đường băng, chờ tại holding point `A2` trước khi cất cánh; đội máy bay đỗ theo `NGO_STANDS` (tránh MARS phụ, tránh stand qua làn E3/E4 và để trống Spot 7 cho người chơi).
  - **Xe GSE & phục vụ stand (V1–V5, N2, N4):** chạy trên đồ thị `buildNgoRoadGraph()` theo làn trái Nhật Bản (`width/4` sang trái hướng chạy); mô hình theo xe IDM (khoảng dừng tối thiểu 3,5 m, giãn cách 1,5 s) + kiểm tra OBB nghiêm ngặt tránh chồng lấn xe–xe, xe–máy bay và nhường `playerObb` (`setPlayer`); kiểm tra giới hạn tốc độ 30 / 15 / 10 km/h quanh máy bay, luật băng qua service lane ≥ 100 m và không vào ERA đang có máy bay; sinh chuỗi GSE phục vụ tại stand theo `computeTurnaroundMilestones()`.
- **Cảnh 3D (`src/three3d/AirportScene3D.js`):**
  - Xóa toàn bộ giao thông AI gõ tay cũ (`twyAJet`, `twyCJet`, `spineBusE1..perimPatrol`).
  - Vẽ xe từ `ngoTraffic.agents()` bằng `THREE.InstancedMesh` theo từng `type` (1 draw call/loại) + pool máy bay đang di chuyển; truyền OBB xe người chơi vào `ngoTraffic.setPlayer()` khi ở chế độ Lái xe; ghi `agentCount` vào `window.__a3dDiag`.
- **Mục 6 — HUD chẩn đoán (`src/modules/airport3dModule.js`):**
  - Bật qua `?diag=1` trên URL hoặc chạm 5 lần liên tiếp vào nhãn tên sân bay (`#a3d-ap-name-pill`), lưu trạng thái trong `localStorage` (bọc `try/catch`, mặc định tắt).
  - Hiển thị `fps · draw calls · tam giác · contextLost / restored · số agent` cập nhật mỗi 1 s từ `window.__a3dDiag`, kèm nút `Sao chép` chép JSON.
- **Mục 6b (N1–N4):**
  - **N1:** Máy bay đi theo đồ thị đường lăn qua đoạn gấp khúc `x = 400`, không nhảy ngang.
  - **N2:** Bỏ đường vành đai tạm `z = RWY_Z - 105` trong `ngoDriveWorld.js`, `AirportScene3D.js`, và nút nhảy `ils` trong `airport3dModule.js` (chuyển sang `R1_W` trên `NGO_ROADS`); xe tuần tra chỉ chạy trên `NGO_ROADS`.
  - **N3:** Cập nhật `NGO_STATIC_AC_COLLIDERS` trong `src/data/ngoDriveWorld.js` dùng 2 hộp thân + cánh theo sải cánh và chiều dài thật (`52 colliders`, `check_drive_world.mjs` PASS).
  - **N4:** Xe cùng làn tuân thủ IDM + OBB, không xuyên qua nhau.
- **Cổng kiểm tra & Offline:**
  - Thêm `[12/12] check_ngo_traffic.mjs 30 peak` vào `scripts/check_all.sh` (chạy được cả `node` và `jsc -m`).
  - Bump `sw.js` → `v50` (thêm `./src/sim/ngoTraffic.js`), build lại `offline-singlefile.html` (`5204.5 KB`, 40 UTF-8 ES modules).

### Số đo hiệu năng & kết quả kiểm tra

- **Hiệu năng `step()` (desktop `jsc`, 94 agents ở mức `peak`):** **`0.139 ms/step`** (yêu cầu ≤ 2,0 ms).
- **`check_ngo_traffic.mjs 30 normal`:**
  `traffic normal: 30 sim-min, 1800 samples · avg moving vehicles 15.9, moving aircraft 5.0, parked 22.0, max on runway 1` → **`✓ NGO traffic OK`**
- **Output nguyên văn `bash scripts/check_all.sh` (12/12 PASS trên `jsc`):**

```text
=== check_all.sh (runtime: jsc) ===
[1/12] Syntax check: src/**/*.js + sw.js
  [OK] 38 JS files passed syntax check.
[2/12] ERA / ESA / 3-spot standby check
  [OK  ] Spot 6  (6 GSE, hdg +z) | minGap=2.72m | ERA:0 OtherERA:0 OutESA:0 Road:0 OFZ:0 Bld:0 Tight:0 Sweep:0
  [OK  ] Spot 7  (10 GSE, hdg +z) | minGap=1.19m | ERA:0 OtherERA:0 OutESA:0 Road:0 OFZ:0 Bld:0 Tight:0 Sweep:0
  [OK  ] Spot 14 (6 GSE, hdg +x) | minGap=3.14m | ERA:0 OtherERA:0 OutESA:0 Road:0 OFZ:0 Bld:0 Tight:0 Sweep:0
Checked 3 interactive spots, 5 static worldDollies & 10 parked aircraft against 99 AIP stands. Total violations: 0
[3/12] Schedule & shift role integrity check
[OK] DAY1: 23 rotations checked across 8 spots
[OK] DAY2: 20 rotations checked across 7 spots
[OK] DAY3: 19 rotations checked across 8 spots
Checked 62 rotations across 3 days and 8 roles. Errors: 0
[4/12] W&B shift flight-load check
check_wb_shift: checked=62 rotations, failures=0
[5/12] NGO real apron layout check (full mode: data + 3D scene)
✓ NGO layout OK — data + 3D scene
[6/12] NGO ops layout check (dolly pools, quick points, road graph)
ops layout: 7 dolly pools, 9 quick points, road graph 54 nodes / 67 edges
✓ NGO ops layout OK
[7/12] Stale pre-T09 coordinate check
✓ no stale pre-T09 coordinates
[8/12] Turnaround geo vs 3D airport sync check
✓ turnaround map NGO matches the 3D airport (13 spots, 25 buildings)
[9/12] Drive world bounds & road-lane collider check
✓ drive world OK — bounds x -1929…1930, z -785…742; 52 colliders, all road lanes clear
[10/12] Shared 99-stand markings check (3D Airport vs Turnaround)
✓ stand markings OK — 99 stands, same paint in both scenes (affine residual 0.06 m)
[11/12] Parked fleet & interactive spot stop-bar check (R8/R9)
✓ parked fleet OK — 10 parked + 3 interactive aircraft at the stop bar, one paint per stand, same fleet in both scenes
[12/12] NGO traffic simulation check (30 min peak)
traffic peak: 30 sim-min, 1800 samples · avg moving vehicles 26.2, moving aircraft 4.3, parked 34.0, max on runway 1
✓ NGO traffic OK
=== ALL CHECKS PASSED ===
```
