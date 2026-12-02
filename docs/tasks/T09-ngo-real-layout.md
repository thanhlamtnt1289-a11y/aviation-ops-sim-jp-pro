# T09 — Sân đỗ NGO đúng thực tế (stand · taxilane · đường GSE · ERA không đè)

**Trạng thái:** Chờ làm · **Làm sau khi T08 đã merge** (T09 dùng `spotLayout.js` + `scripts/check_all.sh` của T08)
**Nhánh:** `agent/T09-ngo-real-layout` · 1 PR · **không tự merge** (Lâm merge sau khi Claude review)

## 0. Vì sao

Ảnh `docs/tasks/assets/T09/ngo_app_vs_aip.png` so sánh app với tọa độ thật:

- **Stand đặt tay, sai vị trí 60–400 m.** App xếp stand thành hàng thẳng ở z = 28 / 22 / −110. Thực tế có nhiều cụm khác nhau:
  - cánh Bắc và cánh Nam T1;
  - Center Pier, máy bay đỗ vuông góc hai bên pier;
  - các khối remote đỗ mũi đối mũi;
  - sân hàng hóa.
- **Đã đo 5/32 ERA đè lên đường lăn hoặc đường xe:**
  - stand 8: đè 935 m² taxilane z = −62;
  - stand 12 và 13: đè apron link x = 0, và stand 12 đè thêm service lane;
  - stand 203: đè apron link x = 340;
  - stand 601: đè apron link x = −920.
- **Sai trục đường băng:** app dùng 357° (`airport_geo_data.js`), AIP ghi **348,79°** (169°/349°).
- **Sai bề rộng đường lăn:** app dùng 25 m, AIP ghi **30–34 m**.
- **Sai khoảng cách:** TWY A cách tim đường băng 165 m, dưới mức tối thiểu ICAO code E (172,5 m).

## 1. Dữ liệu ĐÃ CÓ SẴN trong PR này (Claude tạo — đừng viết lại)

| File | Nội dung |
|---|---|
| `src/data/ngoLayout.js` | **Nguồn dữ liệu duy nhất** cho sân đỗ NGO (chi tiết bên dưới) |
| `scripts/check_ngo_layout.mjs` | Cổng kiểm tra. `--data-only` hiện đạt ✓; chế độ đầy đủ hiện báo 10 lỗi, phải về 0 sau T09 |
| `docs/tasks/assets/T09/ngo_app_vs_aip.png` | App hiện tại so với AIP |
| `docs/tasks/assets/T09/ngo_target_layout.png` | **Bản vẽ mục tiêu**: làm đúng theo hình này |

Nội dung `src/data/ngoLayout.js`:

- **99 stand AIP** (RJGG AD 2.8, EFF 28 NOV 2024), mỗi stand gồm:
  - chuỗi DMS gốc;
  - x/z trong khung cảnh;
  - `heading` (hướng mũi);
  - `group`;
  - `maxCode` (code lớn nhất vừa chỗ, do Claude **suy ra**, không phải hạn chế chính thức);
  - `mars` (các stand dùng chung nền);
  - `verify`.
- **Đường băng, TWY A/B/C, taxilane:** tim đường, bề rộng và OFZ.
- **Đường GSE và điểm băng qua taxilane.**
- **Nhà ga, pier, khu cargo và các tòa nhà khác.**
- **Hàm hỗ trợ:** `ngoStandEraBox()`, `ngoSegBox()`, `ngoStand()`.

**Khung cảnh mới** (`NGO_FRAME`):

- **Trục x:** +x dọc đường băng về phía Bắc (348,79°).
- **Trục z:** +z vuông góc, về phía nhà ga.
- **Mốc neo:** stand 7 AIP nằm **đúng** ở (−10, 10), là chỗ Spot 7 đang đứng. Vì vậy mọi logic GSE / ERA / camera của Spot 7 giữ nguyên.
- **Đường băng dời** về `NGO_FRAME.RWY_Z = −734.9` (trước là −580), tâm `RWY_X = −128.2`.

**Không được:**

- sửa tay x/z của stand, vì checker tính lại từ DMS, lệch > 0,15 m là fail;
- nới lỏng checker.

Nếu thấy dữ liệu sai, ghi vào phần "Câu hỏi cho Claude" trong mô tả PR.

## 2. Việc cần làm

### A. Dựng thế giới từ dữ liệu (`AirportScene3D.js`)

**A1. Đường băng.**

- Dùng `NGO_FRAME.RWY_Z` và `RWY_X`.
- Thay hết các literal `-580` trong scene và trong `airports.js`. Gồm cả:
  - đèn ILS và hàng đèn tiếp cận;
  - `LANDING`;
  - các `cam` có `tz: -580`.

**A2. TWY A/B/C.** Lấy từ `NGO_TAXIWAYS`: rộng 30 m, kẻ vạch tim vàng.

- Mỗi đường có **2 đoạn và 1 chỗ lệch ở x = 400**.
- Phía Bắc (khu cargo), cả hệ đường lăn nằm gần sân đỗ hơn khoảng 35–45 m. Điều này khớp với mép sân cargo trên ảnh vệ tinh.
- Chỗ lệch hãy vẽ bo cong bán kính khoảng 60 m. Dữ liệu chỉ cho đoạn thẳng để kiểm tra.

**A3. Đường thoát nhanh A1–A10 và crossover.**

- Giữ hình dạng hiện có, dịch x thêm −128,2.
- Nối từ đường băng đến TWY A, và từ A sang B sang C.
- Bề rộng 32–34 m theo AIP: A1/A10 rộng 32 m; A2, A9, B2–B9, C7–C9 rộng 34 m.

**A4. Xóa toàn bộ phần đặt tay cũ:**

- taxilane z = −62;
- các apron link;
- đường z = 50, z = −38 và vòng đường quanh pier;
- service lane;
- các mảng `addStandMark` / `drawStandEra`;
- `center_pier` trong `A3D_OBSTACLES`.

**A5. Vẽ taxilane** (`kind: 'taxilane'`, rộng 23 m) từ `NGO_TAXIWAYS`, **dùng đúng tên chính thức** theo J08 2022:

- Hai đường ngang: **D-TAXILANE** (cánh Bắc) và **E-TAXILANE** (cánh Nam).
- Các đường dọc vào stand (スポット誘導経路): **D5 D6 D7** ở phía Bắc, **E2 E3 E4 E5 E6** ở phía Nam.
  - Giữa pier và khối 200/300 có **2 đường dọc** (D5 + D6, E5 + E6), đúng như bản đồ chính thức.
- **N-TAXILANE** ở khu tàu bay nhỏ và **J-TAXILANE** đi vào stand 77–80: chỉ là ước lượng.
- **TWY C chỉ có ở phía Bắc** (khu cargo). Đường chạy sát mép sân đỗ là **エプロン誘導路** (đường lăn sân đỗ).
- Gắn biển tên các đường này trong 3D.

Mỗi taxilane vẽ:

- vạch tim vàng;
- vạch biên;
- đường dẫn vào từng stand: lead-in vàng chạy từ taxilane thẳng vào stand theo `heading`.

**A6. Vẽ đường GSE** từ `NGO_ROADS`:

- `road`: mặt đường xám, vạch trắng ở mép;
- `crossing`: vạch ngựa vằn trắng, kèm biển "STOP — Aircraft have priority" bằng 3 thứ tiếng.

**A7. Vẽ tòa nhà** từ `NGO_BUILDINGS`:

- Chiều cao: T1 22 m, pier 18 m, tháp 86,75 m.
- **Khu cargo đổi chỗ và đổi kích thước.** Vị trí trong `NGO_BUILDINGS` đo từ ảnh vệ tinh đã khớp tọa độ, nằm ngay sau hàng stand 101–119:
  - ICT1 là **một kho dài khoảng 535 m**, không phải 270 m;
  - ICT2 và ICT3 nằm ở phía Bắc;
  - kho nội địa ở hai đầu.
  - `NGO_CARGO_DISTRICT` chỉ còn giữ chữ hiển thị (`ja/vi/en`, `sign`, `h`, `floorM2`). Tọa độ `x1..z2` phải lấy từ `NGO_BUILDINGS` theo tên.
- **Center Pier là cầu bắc qua R1** (z 43,5–56,5): đoạn đó để hở gầm cao 5 m cho xe chạy qua.
- **Mấy chỗ đổi vị trí so với app cũ:**
  - Kho nhiên liệu (5 bồn) ở **góc Đông Nam** đảo, không phải phía Bắc.
  - Hangar JCG (Cảnh sát biển) và JAMS ở **mũi Bắc**, sát stand N1–N6.
  - Thêm 2 hangar MRO ở đầu Nam, sát stand 601.

**A8. 99 stand.** Với mỗi stand trong `NGO_STANDS`:

- **Vạch dừng:** stop bar và số stand.
  - Nhãn số stand không được ngắt giữa chữ.
- **ERA:** dạng wing-hugging, dùng `computeWingHuggingEraPolyline` với kích thước của `NGO_AC_CODES[maxCode]`.
  - Đặt tại mũi = checkpoint + 6 m theo `heading`, **xoay theo `heading`**.
  - ERA phải nằm gọn trong `ngoStandEraBox()`.
- **Stand có `mars`:** stand gốc (số không có chữ) vẽ ERA đỏ liền. Stand MARS (400D–F, 500A–F, 72A, 74A, 601E) chỉ vẽ vạch dừng màu xanh dương, không vẽ ERA.
- **Hiệu năng:**
  - gộp toàn bộ vạch và ERA thành **≤ 4 merged BufferGeometry** hoặc `InstancedMesh`;
  - số draw call không tăng quá +20 so với `main`.
  - Ghi số đo trước/sau vào PR.

**A9. Minimap và `A3D_OBSTACLES`** đều lấy từ `ngoLayout.js`. Không còn literal tọa độ nào.

### B. Ba spot tương tác về đúng stand thật

**B1. `A3D_SPOTS`.**

- Thêm trường `heading` (`'+z'` | `'+x'` | `'-x'`).
- Đặt `cx`/`cz` bằng `ngoStand(no).x/.z`, **lấy trực tiếp từ dữ liệu, không gõ số**:

| id | Spot | Vị trí cũ | Vị trí mới | heading |
|---|---|---|---|---|
| 102 | Spot 7 (A320–B777) | (−10, 10) | (−10, 10) | `+z` (không đổi) |
| 101 | Spot 6 (B737) | (−68, 10) | **(54.9, 4.2)** | `+z` (giờ nằm phía **Bắc** Spot 7) |
| 103 | Spot 14 (B787-8) | (98, 10) | **(−286.2, −310.2)**, ở mặt Nam pier | **`+x`** (mũi hướng vào pier) |

- `era: {x1,x2,z1,z2}` và `loadPt` cũng tính từ dữ liệu.

**B2. Hỗ trợ xoay cho spot tương tác.**

- Áp dụng cho `getSpotEraPolygon`, `isInsideEra`, ESA box, vạch stand của spot, vị trí GSE standby (`spotLayout.js` của T08) và đường xe GSE vào và ra.
- Cách làm:
  - định nghĩa mọi thứ trong **khung cục bộ** của stand (mũi = +z cục bộ);
  - biến đổi sang thế giới bằng **1 hàm duy nhất** `spotLocalToWorld(sp, lx, lz)`.
- `heading '+z'` phải cho kết quả **y hệt** hiện tại. Kiểm bằng `check_era_standby` trên Spot 7: diff = 0.

**B3. Spot 6 đổi bên.**

- Mạn phải (GSE) của Spot 6 giờ quay về phía mạn trái của Spot 7, nơi có PBB, tug và xe nước.
- Chạy `check_era_standby` cho cả 3 spot, rồi sắp lại standby của Spot 6 cho tới khi:
  - 0 xe chồng nhau;
  - 0 xe nằm trong ERA của spot khác hoặc trong `ngoStandEraBox` của stand khác;
  - 0 xe nằm trên `NGO_ROADS` hoặc trong OFZ.

**B4. Spot 14 ở pier.**

- **PBB:** đi ra từ mặt Nam pier (x = −247,4), nối vào cửa L1 bên **mạn trái** (`heading +x` thì mạn trái là −z).
- **Không gian từ mũi máy bay tới pier chỉ khoảng 37 m.** Vì vậy:
  - GSE chờ **bên hông stand**, tức khe giữa đầu cánh stand 14 và stand 15, cùng khe phía mũi pier;
  - không xếp GSE chắn trước mũi như ở cánh T1.
  - Đây là cách bố trí thật ở pier.
- **Đường xe vào:** R2S (tim x = −255,4).

**B5. Camera và điểm nhìn.**

- `A3D_VIEWPOINTS` và các `cam` trong `A3D_FACILITIES` liên quan tới spot phải tính **tương đối theo spot**, gồm `tx/tz` và `yaw` cộng thêm góc heading.
- Không để số cố định kiểu `tx: -68`.

**B6. Chu trình bay** (`NGO_MOTION`, `LANDING`, `computeFlightCyclePose`).

- **Hạ cánh RWY 36:** z = `RWY_Z`, ngưỡng đường băng tại x = `RWY_X − 1750`.
- **Taxi-in vào Spot 14:** … → đường lăn sân đỗ → **E6** (x = −405) → rẽ +x vào stand 14 (mũi hướng vào pier).
- **Taxi-in vào Spot 7:** exit A* → TWY A → TWY B → đường lăn sân đỗ エプロン誘導路 (z = −408) → **D5** (x = −46) → **D-TAXILANE** (z = −111) → x = −10 → rẽ +z → dừng ở (−10, 10).
- **Pushback và taxi-out:** từ (−10, 10) đẩy lùi ra D-TAXILANE, sau đó D-TAXILANE → D5 → đường lăn sân đỗ → B → A → đầu RWY 36 (x ≈ `RWY_X − 1750 + 30`).
- **Waypoint lấy từ tim đường trong `NGO_TAXIWAYS`, không gõ số.**
- Vẽ đường taxi lên ảnh top-down để kiểm: **không đi xuyên ERA nào khác**.

**B7. `evaluateAirportZone()` viết lại theo dữ liệu.** Thứ tự kiểm tra:

1. Dải đường băng: |z − RWY_Z| ≤ 150.
2. OFZ của TWY A/B/C: CẤM.
3. Mặt taxilane: CẤM, trừ khi đang ở `crossing`. Ở `crossing` thì được đi nhưng phải dừng quan sát, giới hạn 15 km/h.
4. ERA: `isInsideEra` cho spot, `ngoStandEraBox` cho stand thường.
5. Đường GSE: giữ nguyên giới hạn tốc độ và thông điệp 3 ngữ hiện có.
6. Còn lại: mặt sân đỗ.

Đường vành đai: giữ khoảng cách tương đối cũ, z = `RWY_Z − 105`.

Luật giao thông lấy từ **`NGO_TRAFFIC_RULES`** trong `ngoLayout.js`. Nguồn là tài liệu khóa lái xe Centrair, 教材1 2022-07, trùng với chữ đã có trong `src/data/centrairNgo.js`. Không tự đặt số mới.

- **Tốc độ:** đường vành đai 40, đường GSE 30, kéo xe đẩy 15, kéo tàu bay 10, trong 30 m quanh tàu bay 15, tiến về phía tàu bay trong 5 m thì 10 (km/h).
- **Kéo tối đa 6 xe đẩy** (cộng đầu kéo là 7). Nếu kéo quá thì cảnh báo.
- **Giới hạn chiều cao 3,8 m:**
  - R1, R2N, R2S chạy dưới cầu cố định PBB và hầm Center Pier.
  - Xe cao hơn 3,8 m (high-loader nâng, xe catering…) phải đi **đường sau đuôi tàu bay** (R3N/R3S và 2 đường quanh pier).
  - Đường sát vạch ABL ở mũi pier **chỉ dành cho xe trên 3,8 m**, một làn, không vượt nhau.
- **Cấm chạy song song** ở mọi giao lộ và khúc cua, đặc biệt khúc cua cạnh stand 1.
- **Đường băng qua taxilane** (`crossing`) được ưu tiên. Ở hầm pier, xe chạy dọc nhà ga chính được ưu tiên.
- **Hai vạch qua đường cho người đi bộ** gần stand 8 và 9: xe phải nhường người đi bộ.

**B8. `airport_geo_data.js` (NGO).**

- Trục 357° → **348.79**.
- TWY A/B/C → **175/251/327 m**.
- Vị trí spot S05/S06… lấy từ `NGO_STANDS`, bỏ số tự gõ.

**B9. Nội dung chữ.** Sửa các câu nói số chưa kiểm chứng:

- "300m Center Pier": pier trong app dài khoảng 410 m tính từ mặt nhà ga;
- "400m West of Pier Tip": mũi pier cách tim đường băng khoảng 387 m;
- "z=-580".

Không đưa ra con số nào không có nguồn. Đủ 3 thứ tiếng.

### C. Cổng chất lượng

**C1. Thêm vào `scripts/check_all.sh`:**

```
node scripts/check_ngo_layout.mjs
```

Chạy **chế độ đầy đủ**, không dùng `--data-only`.

**C2. Kết quả bắt buộc:**

| Lệnh | Kết quả phải đạt |
|---|---|
| `node scripts/check_ngo_layout.mjs` | `✓ NGO layout OK — data + 3D scene` |
| `check_era_standby` | Đạt cho **cả 3 spot** |
| `check_schedule` | 0 lỗi |
| `node --check` | Đạt cho mọi file |

**C3. Bump `sw.js` `CACHE_NAME` và đóng gói lại bản offline.** Thêm `ngoLayout.js` vào danh sách asset.

**C4. Gắn 6 ảnh chụp vào PR:**

1. Toàn cảnh top-down: so sánh với `ngo_target_layout.png`, đặt cạnh nhau.
2. Spot 7 khi đang turnaround.
3. Spot 6.
4. Spot 14 ở pier, có PBB.
5. Mũi pier cùng khối remote 200.
6. Khu cargo.

Chụp ở 3 khổ: desktop 1440, iPad ngang 1180, iPhone 390.


### D. Bổ sung từ 教材2 (Centrair, 2022-07-11): Lâm gửi

**D1. Khu T2.**

- 71–76 đỗ mũi hướng vào dãy hành lang T2 (`T2 concourse`, z 58–80).
- **77–80 nằm phía sau dãy hành lang, mũi hướng −z** (về phía hành lang).
- 77 và 79 tự lăn ra (power-out) qua **J-TAXILANE**.
- Máy bay vào khu này qua **stand route P** (x = −1300), đi từ E-TAXILANE xuống, hoặc từ J đi lên.
- Đường xe `T2 apron road` (z = 87) cắt ngang P tại **service lane bên cạnh T2**:
  - chỉ cho xe, cấm đi bộ và xe đạp;
  - tầm nhìn kém khi chạy hướng Bắc → Nam.

**D2. Stand được tự lăn ra (`powerOut: true`, 39 stand).**

- Danh sách: #1–12, #25, #71, 72, 74, 77, 79, #101–119, 601W/E.
- Khi xe trong vai người học chạy sau đuôi một stand `powerOut` có máy bay đang bật đèn anti-collision:
  - hiện cảnh báo **luồng phản lực sau đuôi**;
  - cấm vào **vùng chú ý luồng phản lực** cạnh #71 và #77.

**D3. Chạy thử động cơ tại stand.** Được phép ở mọi stand, 24 giờ. Khi đang chạy thử thì **cấm đi qua phía sau đuôi**. Thêm một sự kiện ngẫu nhiên cho chế độ ca làm việc.

**D4. Biển 前方航空機優先標識** (ưu tiên tàu bay phía trước) và vạch dừng ở 4 chỗ ERA cắt đường xe: giữa #7–#8, giữa #18–#19, phía Nam #76, phía Nam #77. Tọa độ nằm trong `NGO_TRAFFIC_RULES.aircraftAheadPrioritySigns`. Vẽ biển, và trong `evaluateAirportZone` bắt dừng hẳn rồi quan sát.

**D5. Service lane E3/E4** (`throughStands`).

- Hai làn này đi xuyên qua stand 306/403 và 408/400F/504/500C.
- **Chỉ được đi khi cả stand trước và sau đều trống**, kể cả lúc đang chuẩn bị đón tàu.
- Nếu có máy bay đỗ ở các stand đó, đi vào làn là **lỗi**.
- Cảnh báo thêm về máy bay rời đường băng tốc độ cao từ đường thoát A4.

**D6. Luật service lane.**

- Dừng ở biển.
- Không cắt ngang trước mũi máy bay.
- Chỉ băng qua khi đã cách máy bay đang lăn **≥ 100 m phía sau**.
- Không vượt, không quay đầu, không dừng, không dừng trên vạch đỏ ở lối ra.
- 30 km/h, khi kéo xe đẩy là 15 km/h.

**D7. Câu hỏi ôn tập và kịch bản ca làm.** Có thể dùng 6 dấu hiệu sắp pushback và dấu hiệu power-out (không có xe kéo). Mỗi câu phải ghi nguồn J03-5 / J03-6.

**D8. Liên quan T08 mục L5.** Con số "100 m luồng phản lực" **đã có nguồn**: J03-6 §03. Thêm ghi chú nguồn, **đừng xóa**.

## 3. Tiêu chí nghiệm thu

- [ ] `check_ngo_layout.mjs` ở chế độ đầy đủ = 0 lỗi, nghĩa là đạt hết các mục sau:
  - 3 spot trùng stand AIP;
  - đúng `heading`;
  - ERA của spot không đè đường, OFZ, tòa nhà hay stand khác;
  - không còn literal `-580`;
  - không còn mảng stand gõ tay.
- [ ] 0 ERA nằm trên đường lăn, taxilane hoặc đường xe. 0 ERA chồng nhau, trừ các nhóm MARS.
- [ ] Spot 7 không thay đổi gì: diff ảnh trước và sau ở góc nhìn cận cảnh Spot 7, phần mặt đất quanh máy bay, phải giống nhau.
- [ ] Spot 14 turnaround được trọn chu trình trên pier, không có xe nào nằm trong ERA hay chắn PBB.
- [ ] Đi xe tự do trong 3D:
  - đi trên R1 / R3 / đường trung tâm khối remote không bị cảnh báo;
  - vào taxilane thì bị cảnh báo;
  - qua `crossing` chỉ nhắc dừng quan sát.
- [ ] FPS trên mobile không giảm quá 10 %. Draw call trước và sau ghi trong PR.
- [ ] Chạy 234 trạng thái UI như ở T08: 0 lỗi console.

## 4. Những chỗ còn ước lượng (ghi vào PR, đừng tự "sửa cho đẹp")

Lâm đã gửi ảnh vệ tinh. Claude khớp ảnh vào tọa độ bằng 2 ngưỡng đường băng. Sau khi khớp, cả 99 stand AIP rơi đúng vào đầu ống lồng và máy bay trên ảnh, sai lệch dưới khoảng 10 m.

| Mục | Trạng thái |
|---|---|
| Vị trí stand, trục đường băng, chiều dài đường băng | **Theo AIP**. Checker tính lại được 3.500 m từ hai ngưỡng. Đã khớp với ảnh vệ tinh |
| Hướng mũi: cánh T1, pier, cargo | Chắc (ảnh vệ tinh) |
| Khối remote 200/300/400/500 đỗ mũi đối mũi, giữa là dải GSE/ULD, taxilane dọc chạy giữa các khối | **Đã thấy trên ảnh vệ tinh** (dải ULD ở giữa khối, vệt bánh xe trên các taxilane dọc) |
| Pier rộng 45–50 m, đầu pier nhọn (Sky Deck) | Đo trên ảnh |
| Tên đường lăn, vị trí các tòa nhà cargo, tháp không lưu, trạm cứu hỏa, T2, phòng chờ xe buýt | **Theo bản đồ chính thức Centrair J08-7/J08-8** (Lâm gửi), đối chiếu thêm với ảnh vệ tinh |
| Luật giao thông (`NGO_TRAFFIC_RULES`) | **Theo 教材1 + 教材2 Centrair 2022-07** |
| Hướng mũi 77–80 (−z), stand route P, J-TAXILANE | Suy từ 教材2 (power-out 77/79 ra J, P đi vào từ E và J) cùng sơ đồ J08-7. Vẫn đánh dấu `verify` |
| Mặt cánh T1 | Ảnh cho thấy khoảng z = 50. **Cố ý đặt z = 58** để còn chỗ cho khu GSE chờ và đường R1, vốn là nội dung đào tạo |
| Tim TWY A/B/C | Đo trên ảnh, sai số ±15 m. Phần Nam: z −560 / −484 / −408. Phần Bắc: −525 / −440 / −375 |
| Khu cargo, kho nhiên liệu, hangar MRO, JAMS/JCG | Đo trên ảnh, sai số ±15–25 m |
| `verify: true`: 71–80 (khu T2), N1–N6 | Ảnh vệ tinh không phủ hết khu T2. Hướng mũi 71–80 và vị trí T2 vẫn là ước lượng |
| Tháp không lưu, trạm cứu hỏa, cổng Bắc | Vị trí gần đúng |
| Công trường lớn giữa TWY và đường băng | Có thật trên ảnh (dải nhựa mới cùng bãi cát, nhiều khả năng là công trình đường băng thay thế; chưa kiểm chứng). **Chưa đưa vào app**, ghi chú để làm task sau |

**Không commit ảnh vệ tinh hay ảnh chồng lớp vào repo.** Ảnh Google có bản quyền, chỉ dùng để đối chiếu.

## 5. Câu hỏi cho Claude

Ghi trong mô tả PR nếu có.

---

## Vòng 2: kết quả review của Claude (2026-12-02)

**Đã đạt (Claude tự đo lại trên bản PR #25):**

- `ngoLayout.js` và `check_ngo_layout.mjs` giống hệt bản gốc. `check_all.sh` PASS 5/5, trong đó có `✓ NGO layout OK — data + 3D scene`.
- Ảnh top-down khớp bản vẽ mục tiêu:
  - đủ 99 stand đúng vị trí;
  - pier rộng khoảng 50 m;
  - khối remote đỗ mũi đối mũi;
  - TWY có chỗ lệch ở x = 400;
  - khu cargo và T2 đúng.
- Spot 14 trên pier: mũi quay vào pier, có ống lồng (PBB). Spot 7 giữ nguyên.
- Đường taxi-in / pushback / taxi-out không đi qua ERA của stand nào.
- `evaluateAirportZone` cho kết quả đúng: taxilane, TWY, đường băng đều CẤM; đường GSE, crossing và vành đai đều được đi; E3/E4 bị chặn khi stand trước hoặc sau đang có tàu.
- Draw call ở góc nhìn mặc định: **6.161, so với 7.579 trên main (giảm 19 %)**, tam giác giảm 2 %.
- Quét 156 màn (ja + en, 6 khổ màn hình): 0 tràn ngang, 0 lỗi console, 0 chữ < 12 px.

**Phải sửa:**

- **R1: taxilane và stand route đang vẽ thành dải nhựa tối giống TWY.**
  - Sân đỗ Centrair là bê tông. Taxilane chỉ là **vạch tim vàng trên nền bê tông**, kèm **vạch đỏ liền 2 bên**: スポット誘導経路境界線 giữa stand route và stand / đường sau đuôi, đúng như J03-5 §01 và J03-7 §03–04.
  - Đây là nội dung đào tạo cốt lõi: "không vượt vạch đỏ".
  - Cách sửa:
    - taxilane dùng vật liệu sân đỗ (không phải `twyPavQuads`), giữ vạch tim vàng;
    - thêm vạch đỏ hai mép cho mọi `kind: 'taxilane'`, cắt khoảng trống tại các `crossing`;
    - vạch ABL (AirportScene3D.js khoảng dòng 916–917, đang ghi cứng z −364 và −310) phải tính từ mép `Apron taxiway` trong `NGO_TAXIWAYS`, không ghi số.
- **R2: tốc độ service lane.**
  - `evaluateAirportZone` đang trả 15 km/h. Giáo trình J03-6 §04 ghi **30 km/h, khi kéo xe đẩy 15 km/h**. Lỗi này do đặc tả mục B7 của Claude ghi sai, mục D6 mới đúng.
  - Cách sửa: lấy từ `NGO_TRAFFIC_RULES.serviceLane.speedKmh` / `.towingKmh`, có xét `opts.towingCarts`.
- **R3: đội tàu đỗ tĩnh.**
  - **B77F đang đỗ ở stand 103**, mà stand này có `maxCode` D (sải cánh tối đa 52 m) → máy bay đè sang ERA stand bên cạnh. Chuyển sang stand có `maxCode` từ E trở lên (ví dụ 110, 111, 117, 118).
  - Danh sách tàu đỗ đang **lặp lại ở 2 nơi**: AirportScene3D.js khoảng dòng 1306 và `occupiedStands` mặc định ở airports.js khoảng dòng 919. Tách thành 1 hằng `NGO_DEMO_PARKED` dùng chung.
  - Thêm kiểm tra trong `check_era_standby.mjs`: sải cánh và chiều dài của mỗi tàu đỗ ≤ envelope của `maxCode` stand đó.
- **R4: chữ còn số chưa kiểm chứng.**
  - Nút "300mピア先端 / Mũi Pier 300m / 300m Pier Tip" (airport3dModule.js khoảng dòng 2087): bỏ "300m".
  - Câu "cách đường băng 400m" thì giữ, vì có nguồn J08-1 (約400m). Thêm ghi chú nguồn.

**Ghi chú, không bắt buộc:**

- 12 crossover giữa TWY A, TWY B và đường lăn sân đỗ (AirportScene3D.js khoảng dòng 856) là vị trí tự đặt, không có trong dữ liệu. Giữ được, nhưng ghi chú "approx — chưa đối chiếu AD chart".
- Ảnh chụp và FPS: Claude đã tự đo draw call. FPS thật cần Lâm mở trên iPhone và gửi `__a3dDiag` (fps, contextLostCount).

Sửa xong, chạy `check_all.sh`, push lên cùng nhánh để cập nhật PR #25. **Không tự merge.**
