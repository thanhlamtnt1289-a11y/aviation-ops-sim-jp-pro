// Lịch thi 特定技能評価試験（航空分野・空港グランドハンドリング）, chép từ thông báo của 日本航空技術協会 (JAEA).
//
// Khi JAEA đăng lịch mới (https://exam.jaea.or.jp/?cat=6). Việc tự chạy "Cập nhật lịch thi JAEA hằng tuần" làm các bước này mỗi sáng thứ Bảy:
//   1. Thêm một mục vào EXAM_ROUNDS (thi trong nước) hoặc EXAM_ABROAD (thi ở nước ngoài).
//      `p` là số trong địa chỉ ?p=… của thông báo. `shop` là link mua vé STORES ghi trong thông báo ("こちら" / "Click here").
//      Kỳ sắp tới ghi thêm nơi thi và số chỗ.
//   2. Mọi giờ ghi theo giờ Nhật. Thông báo thi ở nước ngoài ghi giờ địa phương: đổi sang giờ Nhật rồi mới ghi.
//   3. Sửa EXAM_CHECKED thành ngày vừa kiểm tra, rồi chạy scripts/check_exam_schedule.mjs.
// Trang JAEA ghi hai ngày khác nhau thì lấy ngày sớm hơn và ghi ngày kia vào `closeAlt` để app báo cho người học.
// Năm (年度, tháng 4 đến tháng 3) tự tính theo ngày thi, nên thêm được kỳ của năm sau mà không đổi gì khác.

export const EXAM_CHECKED = '2026-12-19'; // ngày đối chiếu gần nhất với trang JAEA
export const EXAM_HOME = 'https://exam.jaea.or.jp/';
export const examUrl = p => `${EXAM_HOME}?p=${p}`;
export const EXAM_FEE = { 1: 4000, 2: 10000 }; // yên
// Đăng ký có 2 bước: trả lệ phí trên STORES, rồi làm theo email JAEA gửi để điền thông tin (受験登録).
export const EXAM_PAY_GUIDE = `${EXAM_HOME}?page_id=8269`; // 利用ガイド: cách mua vé trên STORES
export const EXAM_FORM2 = `${EXAM_HOME}?page_id=28077#Checklist`; // 技能進度確認票, bắt buộc với 2号

export const EXAM_CITY = {
  tokyo: ['東京', 'Tokyo', 'Tokyo'],
  chiba: ['千葉', 'Chiba', 'Chiba'],
  nagoya: ['名古屋', 'Nagoya', 'Nagoya'],
  osaka: ['大阪', 'Osaka', 'Osaka'],
  fukuoka: ['福岡', 'Fukuoka', 'Fukuoka']
};
export const EXAM_VENUE = {
  naa: ['成田空港 NAAビル', 'Tòa nhà NAA, sân bay Narita', 'NAA Building, Narita Airport'],
  naritaHall: ['成田国際文化会館', 'Narita International Culture Hall', 'Narita International Culture Hall'],
  pio: ['大田区産業プラザPiO', 'Ota City Industrial Plaza PiO', 'Ota City Industrial Plaza PiO'],
  fukuokaSme: ['福岡県中小企業振興センター', 'Trung tâm doanh nghiệp vừa và nhỏ Fukuoka', 'Fukuoka Center for the Promotion of SMEs'],
  ebuno: ['エブノ泉の森ホール（泉佐野市）', 'Ebuno Izumi no Mori Hall, Izumisano', 'Ebuno Izumi no Mori Hall, Izumisano'],
  winc: ['ウインクあいち', 'WINC AICHI', 'WINC AICHI']
};
export const EXAM_COUNTRY = {
  ph: ['フィリピン', 'Philippines', 'Philippines'],
  lk: ['スリランカ', 'Sri Lanka', 'Sri Lanka'],
  np: ['ネパール', 'Nepal', 'Nepal'],
  id: ['インドネシア', 'Indonesia', 'Indonesia'],
  fj: ['フィジー', 'Fiji', 'Fiji'],
  bd: ['バングラデシュ', 'Bangladesh', 'Bangladesh']
};

// Thi trong nước. days: [ngày, thành phố, nơi thi, tổng số chỗ]
export const EXAM_ROUNDS = [
  // Tiêu đề thông báo ghi 26 và 27/5, phần chi tiết ghi Fukuoka 27/5 và Osaka 28/5: theo phần chi tiết
  { lv: 1, p: 43102, open: '2026-04-24T10:00', close: '2026-05-08T12:00', result: '2026-06-07',
    days: [['2026-05-22', 'tokyo'], ['2026-05-25', 'chiba'], ['2026-05-27', 'fukuoka'], ['2026-05-28', 'osaka']] },
  { lv: 1, p: 51408, open: '2026-07-14T10:00', close: '2026-07-21T12:00', result: '2026-08-23',
    days: [['2026-08-03', 'nagoya'], ['2026-08-04', 'osaka'], ['2026-08-12', 'tokyo'], ['2026-08-13', 'chiba']] },
  { lv: 1, p: 59143, open: '2026-10-14T10:00', close: '2026-10-21T12:00', result: '2026-11-30',
    days: [['2026-11-04', 'tokyo'], ['2026-11-07', 'chiba'], ['2026-11-19', 'fukuoka'], ['2026-11-20', 'osaka']] },
  // Hạn nộp: phần chi tiết ghi 4/2 12:00, tiêu đề ghi 8/2
  { lv: 1, p: 61220, open: '2027-01-21T10:00', close: '2027-02-04T12:00', closeAlt: '2027-02-08', ticket: '2027-02-11', result: '2027-03-15', shop: 'https://jaea-exam.stores.jp/',
    days: [['2027-02-18', 'chiba', 'naa', 160], ['2027-03-02', 'tokyo', 'pio', 160], ['2027-03-03', 'fukuoka', 'fukuokaSme', 160],
      ['2027-03-04', 'osaka', 'ebuno', 80], ['2027-03-05', 'nagoya', 'winc', 80]] },

  { lv: 2, p: 43130, open: '2026-04-16T10:00', close: '2026-04-23T12:00', result: '2026-05-31', days: [['2026-05-21', 'tokyo']] },
  { lv: 2, p: 43361, open: '2026-04-21T10:00', close: '2026-04-23T12:00', result: '2026-06-11', days: [['2026-06-01', 'tokyo']] },
  { lv: 2, p: 59147, open: '2026-10-10T10:00', close: '2026-10-17T12:00', result: '2026-11-30',
    days: [['2026-11-05', 'tokyo'], ['2026-11-08', 'chiba'], ['2026-11-20', 'osaka']] },
  { lv: 2, p: 61227, open: '2027-01-14T10:00', close: '2027-01-20T12:00', ticket: '2027-02-11', result: '2027-03-20', shop: 'https://jaea-exam.stores.jp/',
    days: [['2027-02-19', 'chiba', 'naritaHall', 160], ['2027-03-04', 'osaka', 'ebuno', 60], ['2027-03-10', 'tokyo', 'pio', 160]] }
];

// Thi ở nước ngoài (chỉ có Số 1)
export const EXAM_ABROAD = [
  { c: 'ph', p: 42008, open: '2026-03-21T10:00', close: '2026-04-04T12:00', days: [['2026-04-18'], ['2026-04-19']] },
  { c: 'lk', p: 43748, open: '2026-05-23T10:00', close: '2026-06-06T12:00', result: '2026-07-01', days: [['2026-06-20'], ['2026-06-21']] },
  { c: 'np', p: 50260, open: '2026-06-14T10:00', close: '2026-06-28T12:00', result: '2026-07-24', days: [['2026-07-12'], ['2026-07-13'], ['2026-07-14']] },
  { c: 'id', p: 53352, open: '2026-08-12T10:00', close: '2026-08-17T12:00', result: '2026-09-19', days: [['2026-09-05'], ['2026-09-06'], ['2026-09-08']] },
  { c: 'fj', p: 56519, open: '2026-09-18T10:00', close: '2026-09-25T12:00', result: '2026-10-19', days: [['2026-10-09']] },
  { c: 'ph', p: 56510, open: '2026-09-19T10:00', close: '2026-09-26T12:00', result: '2026-10-23', days: [['2026-10-10'], ['2026-10-11'], ['2026-10-13']] },
  { c: 'lk', p: 60775, open: '2026-11-10T10:00', close: '2026-11-17T12:00', result: '2026-12-09', days: [['2026-11-28'], ['2026-11-29']] },
  { c: 'bd', p: 61195, open: '2026-12-25T10:00', close: '2027-01-08T12:00', result: '2027-02-02', shop: 'https://jaeaexamfee.stores.jp/', days: [['2027-01-22'], ['2027-01-23']] }
];
