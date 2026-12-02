# T10 — Đồng bộ bản đồ Turnaround với sân bay 3D + dọn tọa độ cũ

**Trạng thái:** Chờ làm · **làm sau T09** (đã merge, main `e5f8c65`)
**Nhánh:** `agent/T10-turnaround-sync` · 1 PR · **không tự merge** (Lâm merge sau khi Claude review)
**Trước khi bắt đầu:** `git checkout main && git pull`, rồi `git checkout -b agent/T10-turnaround-sync` (các file Claude đặt sẵn sẽ đi theo nhánh)

## 0. Vì sao (Lâm báo + Claude đo trên main `e5f8c65`)

Ảnh `docs/tasks/assets/T10/turnaround_s05_now.png` và `turnaround_s05_close.png`:

- **Bản đồ Turnaround lệch hẳn với sân bay 3D.** `src/data/airport_geo_data.js` dòng 113 vẫn dùng `createAirportFrame(NGO_ORIGIN, 357)` (AIP: **348,79°**). Nhà ga vẽ tay, không lấy từ `ngoLayout.js`:
  - Spot S05–S08 và S18 nằm **bên trong** "Terminal 1 Main"; S08 nằm trong Center Pier;
  - hai cánh T1 xoay **345° / 9°** (lệch ±12°), nên spot sát Sky Deck bị đặt **chéo**. Thực tế cánh nhà ga **song song** đường băng và máy bay đỗ **vuông góc** với mặt nhà ga;
  - tháp ATC mọc giữa mái nhà ga chính. Thực tế tháp nằm sau cánh Bắc (x 165–215, z 170–200 trong `NGO_BUILDINGS`).
- **GSE bị "đâm" dù không có vật cản.** `src/modules/airport3dModule.js` 907–913 (`dynamicObs`) và 724–731 (va chạm free-cam) còn hộp va chạm **vô hình** của khung cũ, ví dụ `{x1:-72…'Spot 6 Aircraft'}` và `{x1:99…'Spot 14 Aircraft'}`. Sau T09 các stand đã dời, nhưng hộp vẫn nằm giữa đường R1.
- **Máy bay AI chạy sai chỗ.** `AirportScene3D.js` ~2040–2140 còn tọa độ khung cũ:
  - `twyAJet` ở z −415 và `twyCJet` ở z −235. TWY A thật ở z −560 (Nam) / −525 (Bắc);
  - xe trên R1 chạy x −920…1280, trong khi R1 chỉ dài tới x 428;
  - `perimPatrol` ở z −685, nằm giữa đường băng mới (z −734,9).
- **Vạch đường lăn:** cần **vạch vàng viền đen** trên nền bê tông sáng (chuẩn sân bay Nhật). Đường xe dùng vạch trắng.

Claude đã đo bằng 2 checker mới:

- `check_turnaround_geo.mjs`: **12 lỗi** trên main;
- `check_stale_frame.mjs`: **19 dòng** tọa độ cũ.

## 1. Dữ liệu ĐÃ CÓ SẴN (Claude đặt sẵn trong thư mục repo, chưa commit — đừng viết lại)

Commit chung vào **commit đầu tiên** của nhánh T10: các file dưới đây, `docs/tasks/T10/T11/T12-*.md`, `docs/tasks/assets/T10/`, `docs/tasks/assets/T12/` và `docs/tasks/README.md`.

| File | Nội dung |
|---|---|
| `src/data/ngoLayout.js` | Bản cập nhật nhỏ: thêm đường nối T2 (x −1265), apron road T2 x −1265…−960, bỏ "R5 cargo tail road" (cụt, không nối đâu) |
| `src/data/ngoOpsLayout.js` | **Mới.** Gồm: bãi dolly `NGO_DOLLY_POOLS`; điểm đặt nhanh GSE `NGO_GSE_QUICK_POINTS`; đồ thị đường xe `buildNgoRoadGraph()`; lối thoát nhanh `NGO_RAPID_EXITS` A1–A10; đường nối TWY A → apron `NGO_CROSSOVERS`; hàm `distToSeg()` |
| `scripts/check_turnaround_geo.mjs` | Cổng T10 (hiện báo 12 lỗi → phải về 0) |
| `scripts/check_stale_frame.mjs` | Cổng T10 (hiện báo 19 dòng → phải về 0) |
| `scripts/check_ngo_ops.mjs` | Kiểm tra dữ liệu ops (hiện ✓) |
| `scripts/check_ngo_traffic.mjs` | Cổng của **T11** — T10 **không** đưa vào `check_all.sh` |

**Không được** sửa tay tọa độ trong `ngoLayout.js` / `ngoOpsLayout.js`, và không nới lỏng checker. Thấy dữ liệu sai thì ghi vào "Câu hỏi cho Claude" trong mô tả PR.

## 2. Việc phải làm

### A. Bản đồ Turnaround dựng từ `ngoLayout.js` (chỉ NGO; sân bay khác giữ nguyên)

- **A1.** `ngoLayout.js` là **nguồn duy nhất** cho NGO trong `airport_geo_data.js` / `TurnaroundScene3D.js`:
  - `axisHeadingDeg = NGO_FRAME.trueBearing` (348,79);
  - `createAirportFrame(NGO_ORIGIN, 348.79)`, hoặc bỏ hẳn lat/lon cho NGO và dùng thẳng x/z của khung cảnh;
  - không còn số tọa độ NGO gõ tay nào.
- **A2.** Nhà ga, pier, cánh, tháp ATC, cargo: dựng từ `NGO_BUILDINGS`. Tất cả là hộp **song song / vuông góc** đường băng; bỏ `relRot −12 / +12`.
- **A3.** Spot S01–S18: vị trí và hướng mũi lấy từ `NGO_STANDS` qua `ngoStand(no)`. Mũi máy bay ở vạch dừng, thân **vuông góc** mặt nhà ga, đuôi hướng ra taxilane. Hộp thoại "Vị trí đỗ" hiện **số stand AIP thật**, ví dụ `Spot 5 (T1-N)` → `Stand 5 · T1 cánh Bắc`.
- **A4.** Đường băng, TWY, taxilane và đường GSE của bản đồ Turnaround cũng vẽ từ `NGO_TAXIWAYS` / `NGO_ROADS`. Hai cảnh 3D phải **giống hệt** nhau ở cùng một stand.

### B. Dọn tọa độ khung cũ (hết lỗi "đâm vô lý")

- **B1. Va chạm xe** (`dynamicObs` 907–913) và **free-cam** (724–731): xóa hết hộp gõ tay và sinh lại từ dữ liệu thật:
  - `NGO_BUILDINGS`, **trừ** đoạn Center Pier phía trên tunnel R1 (z 43,5–56,5), vì xe được chạy qua tunnel nếu cao ≤ 3,8 m;
  - OBB của máy bay đang đỗ (`NGO_DEMO_PARKED` + máy bay của spot đang chơi);
  - GSE / dolly thật đang có trong cảnh.
- **B2.** Giới hạn vùng (`Math.min(330…)`, −690 / −698 ở 721 / 905) phải tính từ bao của `NGO_TAXIWAYS` + `NGO_ROADS` + `NGO_BUILDINGS`, cộng thêm 50 m.
- **B3.** Điểm đến `ils` (2362) và mọi vị trí "nhảy tới" khác phải nằm trên đường thật trong `NGO_ROADS` (ví dụ perimeter road), không đặt giữa đường băng.
- **B4.** Giao thông AI hiện có (~2040–2140): **tạm thời** gắn lại theo dữ liệu thật:
  - máy bay trên tim TWY A (`NGO_TAXIWAYS`);
  - xe trên R1 trong phạm vi x thật của R1.

  Viết lại đầy đủ là việc của **T11**. T10 chỉ cần không còn số cũ.
- **B5.** Bán rơ-moóc đặt bằng hộp thô (~1534) và `INITIAL_WORLD_DOLLIES` (`spotLayout.js`): chỉ cần không đè lên taxiway hoặc ERA. Model và bãi dolly làm ở **T12**.

### C. Vạch sơn

- **C1.** Tim đường lăn / taxilane / lead-in vào stand: **vàng 0,15 m, viền đen 0,15 m mỗi bên**, trên nền bê tông sáng.
- **C2.** Đường xe GSE: vạch trắng. Giữ nguyên vạch đỏ ABL / ranh giới stand route của T09.

### D. Cổng kiểm tra

Thêm vào `scripts/check_all.sh` (đánh số lại `[n/8]`):

- `[6/8]` `check_ngo_ops.mjs`
- `[7/8]` `check_stale_frame.mjs`
- `[8/8]` `check_turnaround_geo.mjs`

Ba bước này cần **Node ≥ 20**. Nếu máy chỉ có `jsc`, in `[FAIL] cần node (brew install node)` và thoát lỗi; **không** được bỏ qua âm thầm.

## 3. Phạm vi file

Được sửa:

- `src/data/airport_geo_data.js`
- `src/three3d/TurnaroundScene3D.js`
- `src/three3d/AirportScene3D.js`
- `src/modules/airport3dModule.js`
- `src/three3d/spotLayout.js` (chỉ B5)
- `scripts/check_all.sh`
- `docs/tasks/T10-…md` (phần báo cáo)

Không sửa: `ngoLayout.js`, `ngoOpsLayout.js`, các `check_*.mjs` của Claude.

## 4. Nghiệm thu (đính kèm trong PR)

1. `bash scripts/check_all.sh` → **ALL CHECKS PASSED** (8 bước).
2. `node scripts/check_turnaround_geo.mjs` → ✓, và `node scripts/check_stale_frame.mjs` → ✓.
3. Ảnh chụp **trước / sau**:
   - Turnaround S05 toàn cảnh;
   - Turnaround S07 cận cảnh;
   - Turnaround S14 (Center Pier);
   - cùng các stand đó trong Sân bay 3D, đặt **cạnh nhau** để so.
4. Video ngắn hoặc GIF: lái tug từ Spot 7 → Spot 14 theo R1 rồi qua tunnel pier, **không có va chạm ma**.
5. iPhone: `__a3dDiag()` trước / sau (`fps`, `contextLostCount`).

## 5. Báo cáo của Antigravity

_(Antigravity điền: đã làm gì, file nào, kết quả checker, ảnh, câu hỏi cho Claude.)_
