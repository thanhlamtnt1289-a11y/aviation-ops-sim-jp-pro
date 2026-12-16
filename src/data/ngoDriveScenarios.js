// Bài lái xe trong sân bay NGO (tab "Lái xe NGO" của phần 3D).
// Toạ độ theo hệ của ngoLayout.js: +x = Bắc, +z = Đông (phía nhà ga), đơn vị mét, heading 0 = +x, π/2 = +z.
// Nhật Bản đi bên TRÁI: chạy về +x thì làn trái nằm phía −z, chạy về −x thì làn trái nằm phía +z.
// Nội dung luật: 中部国際空港 車両運転講習 教材1 (2022-07-08) + 教材2 (2022-07-11), mã mục ghi ở `src`.
// scripts/check_drive_scenarios.mjs lái thử tự động từng bài và đối chiếu toạ độ với ngoLayout.js.

const PI = Math.PI;

// quiet: các đường không có xe AI chạy trong lúc làm bài, để người học không bị trừ điểm oan

export const DRIVE_PASS_SCORE = 80;

export const DRIVE_SCENARIOS = [
  {
    id: 'SC1', icon: '✈️', kind: 'rules', src: 'J03-5 §01・§03',
    title: { ja: 'スポット後方：プッシュバック待ち', vi: 'Sau đuôi: chờ máy bay đẩy lùi', en: 'Spot-rear lane: wait for pushback' },
    rule: {
      ja: '航空機がスポットを出るときは、地上監視員の手前で停止します。機体が通行帯を抜け、「進め」の合図が出てから進みます。',
      vi: 'Khi máy bay rời bến, dừng trước giám sát viên. Chỉ đi tiếp khi máy bay đã qua hẳn làn xe và giám sát viên ra hiệu cho đi.',
      en: 'When an aircraft leaves its stand, stop before the ground marshal. Go only after it has cleared the lane and the marshal waves you on.'
    },
    quiz: {
      q: {
        ja: '7番スポット。赤い衝突防止灯が点灯し、トーイングカーも連結済み。機体はまだ止まっています。どうしますか？',
        vi: 'Spot 7: đèn đỏ chống va chạm đang nháy, xe kéo đã nối, máy bay vẫn đứng yên. Bạn làm gì?',
        en: 'Spot 7: the red anti-collision light is on, the tug is connected, the aircraft is still standing. What do you do?'
      },
      opts: [
        { ja: '動き出す前に急いで後方を通る', vi: 'Chạy nhanh qua trước khi máy bay lùi', en: 'Hurry past before it starts to move' },
        { ok: true, ja: '監視員の手前で停止して待つ', vi: 'Dừng trước giám sát viên và chờ', en: 'Stop before the marshal and wait' },
        { ja: '徐行しながら後方を通る', vi: 'Đi thật chậm qua sau đuôi', en: 'Creep slowly behind the tail' }
      ],
      why: {
        ja: 'GSEが離れ、PBBが戻り、トーイングカーの黄色灯と機体の衝突防止灯が点灯したら、もうすぐ動き出します。',
        vi: 'Khi xe GSE đã rời ra, ống lồng đã thu, đèn vàng xe kéo và đèn chống va chạm đã bật thì máy bay sắp lùi.',
        en: 'Once GSE is clear, the bridge is retracted and the tug and anti-collision lights are on, the aircraft is about to move.'
      }
    },
    veh: 'standard', quiet: ['R3N'],
    start: { x: 84, z: -65.8, heading: PI },
    route: [[84, -65.8], [34, -65.8], [-58, -65.8]],
    closed: { x1: -45.5, x2: 25.5, z1: -71.5, z2: -63.5 },
    hold: { zone: { x1: 31.5, x2: 64, z1: -71, z2: -64 }, line: { x: 29.5, z: -65.8, along: 'z', w: 3.5 } },
    spotter: { x: 28.5, z: -61.6, yaw: 0 },
    hazard: { kind: 'pushback', stand: '7', trigger: { x: 34, z: -65.8, d: 34, maxWait: 14 }, speedup: 2.6 },
    failMsg: {
      ja: 'プッシュバック中の航空機の後方に進入しました。',
      vi: 'Bạn đã đi vào sau đuôi khi máy bay đang lùi.',
      en: 'You drove behind an aircraft during pushback.'
    },
    steps: [
      { k: 'hold', ja: '監視員の手前で停止', vi: 'Dừng trước giám sát viên', en: 'Stop before the marshal' },
      { k: 'clear', ja: '機体が抜けるまで待つ', vi: 'Chờ máy bay ra khỏi làn xe', en: 'Wait until the aircraft clears the lane' },
      { k: 'goal', x: -58, z: -65.8, r: 6, ja: '左側を通ってゴールへ', vi: 'Đi bên trái tới đích', en: 'Keep left and drive to the goal' }
    ]
  },
  {
    id: 'SC2', icon: '🛑', kind: 'rules', src: 'J03-6 §02–04',
    title: { ja: 'サービスレーン：後方100m待機', vi: 'Băng qua đường lăn: chờ đủ 100 m', en: 'Service lane: wait for 100 m' },
    rule: {
      ja: '標識の手前で必ず停止します。走行中の航空機の前は横切りません。後方が100m以上離れてから渡り、レーン内と出口の赤線上では止まりません。',
      vi: 'Luôn dừng hẳn trước biển báo. Không cắt ngang trước mũi máy bay. Đợi máy bay đi xa từ 100 m mới qua, không dừng giữa làn hay trên vạch đỏ ở lối ra.',
      en: 'Always stop at the sign. Never cross ahead of a moving aircraft. Cross only when it is 100 m or more past, and do not stop in the lane or on the red exit line.'
    },
    quiz: {
      q: {
        ja: '航空機が誘導経路を走ってきます。まだ100m以上先です。どうしますか？',
        vi: 'Một máy bay đang lăn tới, còn cách hơn 100 m. Bạn làm gì?',
        en: 'An aircraft is taxiing towards you, still more than 100 m away. What do you do?'
      },
      opts: [
        { ja: '距離があるので急いで渡る', vi: 'Còn xa nên chạy nhanh qua', en: 'There is room, so cross quickly' },
        { ja: '停止し、尾部が通ったらすぐ渡る', vi: 'Dừng, đuôi vừa qua là đi ngay', en: 'Stop, then go as soon as the tail has passed' },
        { ok: true, ja: '停止し、通過後100m以上離れてから渡る', vi: 'Dừng, đợi máy bay qua và đi xa từ 100 m', en: 'Stop and wait until it is 100 m or more past' }
      ],
      why: {
        ja: '航空機の前を横切るのは禁止です。すぐ後ろはジェットブラストで車が飛ばされる危険があります。',
        vi: 'Cấm cắt ngang trước mũi máy bay. Ngay sau đuôi còn luồng khí phản lực có thể hất xe.',
        en: 'Crossing ahead of an aircraft is prohibited, and jet blast right behind it can throw a vehicle.'
      }
    },
    veh: 'standard', quiet: ['R3N', 'Remote block 200'],
    start: { x: 193.1, z: -206, heading: PI / 2 },
    route: [[193.1, -206], [193.1, -156], [193.1, -78], [201, -69.2], [228, -69.2]],
    closed: { x1: 186.7, x2: 195.7, z1: -151, z2: -71 },
    hold: { zone: { x1: 187.2, x2: 195.2, z1: -168, z2: -153.5 }, line: { x: 193.1, z: -152, along: 'x', w: 3.6 } },
    spotter: null,
    hazard: { kind: 'taxi', laneX: 191.2, laneZ: -111, from: 318, v: 8, gapM: 100, trigger: { x: 193.1, z: -156, d: 30, maxWait: 12 } },
    noStop: { x1: 186.7, x2: 195.7, z1: -149, z2: -70 },
    failMsg: {
      ja: '航空機が100m離れる前にサービスレーンへ進入しました。',
      vi: 'Bạn đã vào làn băng ngang khi máy bay chưa đi xa đủ 100 m.',
      en: 'You entered the service lane before the aircraft was 100 m away.'
    },
    steps: [
      { k: 'hold', must: true, pts: 30, pass: { axis: 'z', at: -151 },
        ja: '標識の手前で停止', vi: 'Dừng hẳn trước biển báo', en: 'Stop fully at the sign',
        miss: { ja: 'サービスレーンの標識で停止しなかった', vi: 'Không dừng ở biển trước Service Lane', en: 'Did not stop at the service lane sign' } },
      { k: 'clear', ja: '後方100m離れるまで待つ', vi: 'Chờ máy bay đi xa từ 100 m', en: 'Wait until it is 100 m past' },
      { k: 'goal', x: 228, z: -69.2, r: 7, ja: '止まらずに渡り、左折してゴールへ', vi: 'Qua làn không dừng, rẽ trái tới đích', en: 'Cross without stopping, then turn left to the goal' }
    ]
  },
  {
    id: 'SC3', icon: '🌀', kind: 'rules', src: 'J03-5 §02・§08',
    title: { ja: 'エンジン試運転：後方を通らない', vi: 'Thử động cơ: không đi sau đuôi', en: 'Engine run-up: never pass behind' },
    rule: {
      ja: '輪止めがあっても、赤い衝突防止灯が点灯していれば試運転中かもしれません。前方航空機優先標識で必ず停止し、終わるまで後方を通りません。',
      vi: 'Còn chèn bánh nhưng đèn đỏ đang nháy thì máy bay có thể đang thử động cơ. Luôn dừng ở biển "ưu tiên máy bay phía trước" và không đi sau đuôi cho tới khi xong.',
      en: 'Chocks in but red light on can mean an engine run-up. Always stop at the aircraft-ahead priority sign and never pass behind until it is over.'
    },
    quiz: {
      q: {
        ja: '7番スポットの機体は輪止めがしてありますが、赤い衝突防止灯が点灯しています。何が考えられますか？',
        vi: 'Máy bay ở Spot 7 còn chèn bánh nhưng đèn đỏ chống va chạm đang nháy. Điều gì có thể đang xảy ra?',
        en: 'The aircraft on Spot 7 has chocks in, but its red anti-collision light is on. What could be happening?'
      },
      opts: [
        { ok: true, ja: 'エンジン試運転。後方は通らない', vi: 'Đang thử động cơ, không đi sau đuôi', en: 'Engine run-up, so do not pass behind' },
        { ja: '通常の駐機中。そのまま通れる', vi: 'Đang đỗ bình thường, đi qua được', en: 'Normally parked, so you can pass' },
        { ja: '灯火の消し忘れ。徐行すれば通れる', vi: 'Quên tắt đèn, đi chậm là qua được', en: 'A light left on, so pass slowly' }
      ],
      why: {
        ja: '試運転はどのスポットでも24時間行われます。輪止めだけを見て安全と判断しないでください。',
        vi: 'Việc thử động cơ có thể diễn ra ở bất kỳ bến nào, cả ngày lẫn đêm. Đừng thấy chèn bánh mà nghĩ là an toàn.',
        en: 'Run-ups can take place on any stand at any hour. Chocks alone do not mean it is safe.'
      }
    },
    veh: 'standard', quiet: ['R3N'],
    start: { x: -88, z: -126, heading: PI / 2 },
    route: [[-88, -126], [-88, -75], [-82, -69.2], [-52, -69.2], [42, -69.2]],
    closed: { x1: -45.5, x2: 25.5, z1: -71.5, z2: -63.5 },
    hold: { zone: { x1: -86, x2: -51, z1: -71, z2: -64 }, line: { x: -49.5, z: -69.2, along: 'z', w: 3.5 } },
    spotter: { x: -50, z: -62, yaw: PI },
    hazard: { kind: 'runup', stand: '7', dur: 15 },
    failMsg: {
      ja: 'エンジン試運転中の航空機の後方を通りました。',
      vi: 'Bạn đã đi sau đuôi khi máy bay đang thử động cơ.',
      en: 'You passed behind an aircraft during an engine run-up.'
    },
    steps: [
      { k: 'stop', x: -78, z: -69.2, zone: { x1: -87, x2: -71.5, z1: -74, z2: -63.5 }, pass: { axis: 'x', at: -69 }, pts: 30,
        ja: '優先標識の線で一時停止', vi: 'Dừng hẳn ở vạch của biển ưu tiên', en: 'Full stop at the priority sign line',
        miss: { ja: '前方航空機優先標識で停止しなかった', vi: 'Không dừng ở biển ưu tiên máy bay', en: 'Did not stop at the aircraft priority sign' } },
      { k: 'hold', ja: '監視員の手前で停止', vi: 'Dừng trước giám sát viên', en: 'Stop before the marshal' },
      { k: 'clear', ja: '赤灯が消えるまで待つ', vi: 'Chờ đèn đỏ tắt', en: 'Wait for the red light to go off' },
      { k: 'goal', x: 42, z: -69.2, r: 6, ja: '左側を通ってゴールへ', vi: 'Đi bên trái tới đích', en: 'Keep left and drive to the goal' }
    ]
  },
  {
    id: 'SC4', icon: '🚛', kind: 'rules', src: 'J03-1 §02–04',
    title: { ja: '全高3.8m超：ピア先端を回る', vi: 'Xe cao hơn 3,8 m: vòng mũi Pier', en: 'Over 3.8 m: go round the pier tip' },
    rule: {
      ja: 'センターピア下のトンネルとPBB固定橋の下は高さ3.8mまで。超える車両はスポット後方通行帯とピア先端の通路を使います（1車線・追越し禁止）。',
      vi: 'Hầm dưới Center Pier và gầm cầu PBB chỉ cho xe cao tối đa 3,8 m. Xe cao hơn đi đường sau đuôi máy bay và vòng mũi Pier (một làn, cấm vượt).',
      en: 'The Centre Pier tunnel and the fixed bridges allow 3.8 m. Taller vehicles use the spot-rear lanes and the pier-tip lane (single lane, no overtaking).'
    },
    quiz: {
      q: {
        ja: '全高3.9mの車で北側から南側へ行きます。どの道を通りますか？',
        vi: 'Xe cao 3,9 m cần đi từ phía Bắc sang phía Nam. Bạn chọn đường nào?',
        en: 'A 3.9 m high vehicle must go from the north side to the south side. Which way?'
      },
      opts: [
        { ja: 'ターミナル前の道路（ピア下トンネル）', vi: 'Đường trước nhà ga, chui hầm Pier', en: 'The terminal road through the pier tunnel' },
        { ok: true, ja: 'スポット後方を通り、ピア先端を回る', vi: 'Đường sau đuôi, vòng qua mũi Pier', en: 'The spot-rear lane, round the pier tip' },
        { ja: '航空機の誘導経路を横切る', vi: 'Cắt ngang đường lăn của máy bay', en: 'Straight across the aircraft taxilane' }
      ],
      why: {
        ja: '高さ制限を超えると、固定橋やトンネルの天井に接触します。誘導経路はサービスレーン以外で横切れません。',
        vi: 'Xe quá cao sẽ đụng cầu cố định hoặc trần hầm. Đường lăn chỉ được cắt ngang ở làn Service Lane.',
        en: 'An over-height vehicle hits the fixed bridges or the tunnel roof. Taxilanes may only be crossed at service lanes.'
      }
    },
    veh: 'high38',
    start: { x: -92, z: -236, heading: -PI / 2 },
    route: [[-92, -236], [-92, -349], [-98, -355.5], [-353, -355.5], [-359.8, -349], [-359.8, -262]],
    closed: null, hold: null, spotter: null, hazard: null,
    failZone: 'HEIGHT_LIMIT_38M',
    failMsg: {
      ja: '高さ3.8m制限の道路に進入しました。',
      vi: 'Bạn đã vào đường giới hạn cao 3,8 m.',
      en: 'You entered a road limited to 3.8 m.'
    },
    steps: [
      { k: 'via', x: -98, z: -353, r: 11, ja: 'ピア先端まで進む', vi: 'Chạy tới mũi Pier', en: 'Drive to the pier tip' },
      { k: 'via', x: -352, z: -353, r: 12, ja: '先端の1車線を通る', vi: 'Đi qua làn đơn ở mũi Pier', en: 'Follow the single lane at the tip' },
      { k: 'goal', x: -359.8, z: -262, r: 7, ja: '左折して南側のゴールへ', vi: 'Rẽ trái tới đích ở phía Nam', en: 'Turn left to the goal on the south side' }
    ]
  },
  {
    id: 'SC5', icon: '🅿️', kind: 'skill',
    title: { ja: 'トレーラーのバック駐車', vi: 'Lùi rơ moóc vào ô BAY 01', en: 'Reverse a trailer into BAY 01' },
    rule: {
      ja: 'バックでは、荷台を向けたい方向と反対へハンドルを切ります。折れ角が大きくなったら、前進してまっすぐに直します。',
      vi: 'Khi lùi, đánh lái ngược với hướng muốn đưa đuôi rơ moóc. Góc gập lớn quá thì tiến lên cho thẳng rồi lùi lại.',
      en: 'When reversing, steer opposite to where you want the trailer to go. If it folds too far, pull forward to straighten.'
    },
    veh: 'backing',
    steps: [{ k: 'ext', ja: '枠内にまっすぐ停止', vi: 'Dừng thẳng trong ô BAY 01', en: 'Stop straight inside BAY 01' }]
  },
  {
    id: 'SC6', icon: '🧹', kind: 'skill', src: 'J03-2 §03',
    title: { ja: '空ドーリーの回収', vi: 'Gom dolly rỗng về bãi', en: 'Collect empty dollies' },
    rule: {
      ja: '空ドーリーを連結し、200番台のドーリー置場へ返します。牽引は最大6台、制限速度は15km/hです。',
      vi: 'Nối các dolly rỗng rồi đưa về bãi dolly khối 200. Kéo tối đa 6 xe, tốc độ tối đa 15 km/h.',
      en: 'Couple the empty dollies and return them to the Block 200 pool. Tow 6 at most, 15 km/h at most.'
    },
    veh: 'standard', quiet: ['Remote block 200'],
    steps: [{ k: 'ext', ja: 'ドーリーを集めて置場へ', vi: 'Gom dolly đưa về bãi', en: 'Bring the dollies to the pool' }]
  }
];

export const DRIVE_SCENARIO_IDS = DRIVE_SCENARIOS.map(s => s.id);
export const driveScenario = id => DRIVE_SCENARIOS.find(s => s.id === id) || null;
