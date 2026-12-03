# T12 — Lái bằng joystick · đặt nhanh GSE · bãi dolly có sẵn + nối 3+3 · model GSE thật

**Trạng thái:** Chờ làm · **làm sau khi T10 đã merge** (song song với T11 được, nhưng đụng chung `airport3dModule.js`, nên ai merge sau phải rebase)
**Nhánh:** `agent/T12-drive-ux-dolly` · 1 PR · **không tự merge**
**Trước khi bắt đầu:** `git checkout main && git pull`

## 0. Vì sao (Lâm báo + Claude đo)

- **Thiết bị cầm tay:** muốn lái xe bằng **joystick**. Hiện joystick chỉ có ở free-cam (`airport3dModule.js` ~2007, 2428+).
- **Đặt GSE nhanh:** chưa có cách đưa xe tới đúng chỗ, phải lái từ xa.
- **Dolly chưa có sẵn trong bãi**, chưa nối được **3+3**:
  - `INITIAL_WORLD_DOLLIES` (`spotLayout.js`) và `SW_1…SW_8` (`airport3dModule.js` 484–491) gõ tay theo khung cũ;
  - `toggleCoupleDolly` (506+) chỉ nối thêm **từng chiếc** khi đang quét.
- **GSE phụ và xe buýt vẫn là khối hộp.** Ảnh `docs/tasks/assets/T12/gse_lineup_now.png`: `buildGse('ramp_bus')` ra 1 hộp trơn; patrol SUV, forklift, xe tải cargo, GPU, bán rơ-moóc còn thô.

## 1. Dữ liệu ĐÃ CÓ (trong `src/data/ngoOpsLayout.js`, đừng sửa tay)

- **`NGO_DOLLY_POOLS`**: 7 bãi dolly (cạnh Center Pier, gần T2 / cánh Nam, cargo `PICT1`).
  - Bãi chạy theo trục `x` hoặc `z`;
  - `cap` = số **đoàn 3 dolly** đỗ được.
- **`NGO_GSE_QUICK_POINTS`**: 9 điểm đặt nhanh trên đường thật.
  - Có `yaw` và nhãn 3 thứ tiếng;
  - đã kiểm tra: nằm trên đường, cách mọi ERA ≥ 3 m.
- **`buildNgoRoadGraph()`**: đồ thị đường, dùng để vẽ đường gợi ý.

## 2. Việc phải làm

### J. Joystick lái xe (điện thoại / iPad)

- **J1.** Khi đang lái xe (không phải free-cam) trên thiết bị cảm ứng, hiện:
  - **joystick trái**: lên/xuống = ga/lùi, trái/phải = đánh lái, có độ nhạy tỉ lệ;
  - **nút phải**: `Phanh`, `Số R/D`, `Nối/Tháo`, `Đặt nhanh`, `Camera`.
- **J2.** Tái dùng component joystick của free-cam, **không** viết thứ hai. Kích thước nút ≥ 44 px; không che HUD tốc độ.
- **J3.** Hỗ trợ đa chạm: giữ ga và bấm phanh cùng lúc. Nhả joystick thì xe tự giảm tốc. Bàn phím trên desktop giữ nguyên.
- **J4.** Tốc độ vẫn bị giới hạn theo `NGO_TRAFFIC_RULES` (30 / 15 / 10 km/h theo khoảng cách tới máy bay, kéo toa 15).

### Q. Đặt nhanh GSE

- **Q1.** Nút `Đặt nhanh` mở danh sách:
  - các điểm trong `NGO_GSE_QUICK_POINTS`, nhãn theo ngôn ngữ đang chọn;
  - mục **"Vị trí chờ của Spot đang chơi"**: ESA / standby của loại xe đang lái, lấy từ `computeSpotStandbyPositions`.
- **Q2.** Dịch chuyển xe tới đó, hướng `yaw`, có fade 0,3 s. Nếu chỗ đó đang có xe khác hoặc dolly: dời dọc đường 10 m một lần, tối đa 5 lần, rồi báo "chỗ đang bận".
- **Q3.** Đang kéo toa thì kéo theo cả đoàn: các toa xếp thẳng phía sau trên cùng đường.

### D. Bãi dolly + nối 3+3

- **D1.** Xóa `INITIAL_WORLD_DOLLIES` và `SW_1…SW_8` gõ tay. Sinh dolly từ `NGO_DOLLY_POOLS`:
  - mỗi bãi xếp `cap` đoàn, mỗi đoàn **3 dolly nối sẵn**;
  - đoàn nằm dọc trục bãi, càng kéo (drawbar) quay ra phía đường;
  - đoàn cách nhau 2 m;
  - loại dolly: AKE (container) và PMC (pallet) xen kẽ; bãi cargo `PICT1` chủ yếu PMC.
- **D2. Nối cả đoàn:** tug lùi tới móc đầu đoàn (trong 1,5 m, lệch hướng ≤ 20°), bấm `Nối/Tháo` → nối **cả 3**.
- **D3. Nối thêm đoàn thứ hai (3+3):** đang kéo 3, lái tới đoàn khác và **lùi đuôi đoàn mình** sát móc đầu đoàn kia (≤ 1,5 m), bấm `Nối/Tháo` → thành 6. Cũng cho phép nối từng chiếc như cũ.
- **D4. Giới hạn** `NGO_TRAFFIC_RULES.maxTowedCarts` (6). Vượt thì báo bằng 3 thứ tiếng và không nối.
- **D5. Tháo:** bấm giữ `Nối/Tháo` → tháo **3 toa cuối** (hoặc chọn số toa cần tháo). Toa tháo ra đứng yên đúng chỗ, không trôi.
- **D6. Vật lý đoàn toa:** mỗi toa đi theo vết của móc phía trước (mô hình rơ-moóc). Khi cua, đoàn cắt góc như thật; khi lùi đoàn dài thì gập khó điều khiển.
- **D7.** HUD hiện số toa đang kéo, ví dụ `🧳 6/6`, và tốc độ tối đa 15 km/h.

### M. Model GSE (bỏ khối hộp)

Kích thước tham khảo (dài × rộng × cao, m; ±10 %):

| `kind` | Kích thước | Chi tiết tối thiểu |
|---|---|---|
| `ramp_bus` (xe buýt sân đỗ, sàn thấp) | 13,5 × 3,0 × 3,0 | Kính lớn hai bên, 3 cửa đôi mỗi bên, sàn thấp, bánh, đèn beacon, màu hãng / sân bay |
| `patrol_suv` (xe tuần tra / follow-me) | 4,7 × 1,8 × 1,9 | Thân SUV, kính, thanh đèn vàng trên nóc, chữ `FOLLOW ME` / `PATROL` |
| `forklift` | 3,4 × 1,2 × 2,3 | Khung nâng (mast), 2 càng nâng, cabin bảo vệ, đối trọng |
| `cargo_truck` (xe tải thùng 4 t) | 7,5 × 2,2 × 3,2 | Cabin + thùng, bánh đôi sau, cửa sau |
| `gpu` (xe nguồn mặt đất) | 3,2 × 1,7 × 1,7 | Thân máy, cáp nguồn cuộn, móc kéo |
| `semi` (**kind mới**: đầu kéo + rơ-moóc cargo; thay hộp thô trong `AirportScene3D.js` ~1534) | 16,5 × 2,5 × **≤ 3,8** | Đầu kéo + sơ mi rơ-moóc. Cao ≤ 3,8 m vì giới hạn dưới cầu PBB / tunnel |
| `uld_dolly` + `{ type: 'AKE' }` | 3,2 × 1,7 × 0,5 (mặt sàn) | Con lăn, chặn bên, càng kéo 1,5 m, 4 bánh |
| `uld_dolly` + `{ type: 'PMC' }` | 3,6 × 2,6 × 0,5 | Như trên, mặt sàn rộng cho pallet |

- **M1.** Dùng chung geometry / material (`GSE_MAT`, `GSE_PALETTE`). Mỗi model ≤ 3.000 tam giác. Dolly dùng `InstancedMesh`.
- **M2.** Viết `scripts/check_gse_models.mjs` (Node, import `three`). Với mỗi `kind` ở bảng trên:
  - bounding box khớp ±10 %;
  - số mesh ≥ 6 (không phải 1 hộp);
  - `semi` cao ≤ 3,8 m.

  Thêm vào `check_all.sh`.
- **M3.** Cập nhật ảnh `gse_lineup` (sau) trong PR.

### P. Cầu ống lồng Spot 14 (chuyển từ review T10 vòng 4)

- Cầu ống lồng (PBB) Spot 14 đang cập vào thân B787-8 ở điểm cố định `tâm máy bay + 12,5 m`, tức khoảng **10 m sau cửa L1**.
- Sửa: tính điểm cập từ `attachPoints.doorL1` của máy bay, giống Spot 7 (`_computeSpot7Layout`), để cabin cầu ống lồng chạm đúng cửa L1.

## 3. Hiệu năng / WebGL (bắt buộc — iPhone)

- **Hiện trạng (Claude đo trên main sau T11):** góc nhìn mặc định của Sân bay 3D có khoảng **5.400–6.100 draw calls** mỗi khung hình. Bản trước T11 cũng vậy, nên đây là gánh nặng cũ chứ không phải do T11. Với iPhone, con số này quá cao.
- **Mục tiêu:** đo bằng HUD `?diag=1` ở 3 camera preset (Toàn cảnh, Tháp, Spot 7) sau 30 s chạy, **mỗi preset ≤ 1.500 draw calls**.
- **Cách làm gợi ý:**
  - gộp geometry tĩnh theo vật liệu (`BufferGeometryUtils.mergeGeometries`): vạch sơn, biển số stand, đèn, cọc tiêu, nhà;
  - `InstancedMesh` cho vật lặp lại: dolly, đèn tim đường, cột đèn, biển, máy bay đỗ cùng loại;
  - shadow chỉ cho vật gần camera (< 300 m) và máy bay; vật xa `castShadow = false`;
  - LOD / ẩn chi tiết nhỏ (người, cọc tiêu, xe GSE) khi camera cách xa hơn 600 m.
- Không thêm texture atlas 2048² mới. T09 đã có 1 cái và nghi gây mất context trên iPhone.
- Bãi dolly ở xa (> 400 m) dùng 1 `InstancedMesh` duy nhất.
- **Báo cáo:**
  - bảng draw calls / tam giác của 3 preset, trước và sau, lấy từ HUD;
  - Lâm đo `fps` / `contextLost` trên iPhone sau khi merge.

  Claude sẽ tự đo lại bằng trình duyệt headless khi review.
- Thứ tự bước trong `check_all.sh`: `check_gse_models.mjs` là **`[13/13]`** (12 bước hiện có giữ nguyên).

## 4. Phạm vi file

Được sửa:

- `src/modules/airport3dModule.js`
- `src/three3d/gseLibrary3D.js`
- `src/three3d/spotLayout.js` (xóa `INITIAL_WORLD_DOLLIES`)
- `src/three3d/AirportScene3D.js` (vẽ bãi dolly)
- CSS joystick trong `src/styles/`
- `scripts/check_gse_models.mjs` (mới), `scripts/check_all.sh`
- `docs/tasks/T12-…md`

Mọi nhãn mới phải đủ **JA / VI / EN**.

## 5. Nghiệm thu (đính kèm trong PR)

1. `check_all.sh` → ALL CHECKS PASSED.
2. Video trên điện thoại:
   - lái bằng joystick từ `B200` tới bãi `P200W`;
   - nối đoàn 3, rồi nối thêm đoàn 3 thành 6;
   - kéo ra R1, đặt nhanh tới vị trí chờ của Spot 7;
   - tháo 3 toa.
3. Ảnh `gse_lineup` trước / sau, ảnh bãi dolly `P200W` / `P200E` / `PICT1`.
4. `__a3dDiag()` iPhone trước / sau.

## 6. Báo cáo của Antigravity

_(Antigravity điền.)_
