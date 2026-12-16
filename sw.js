// Aviation Ops Sim JP Pro — service worker: mở app tức thì và chạy được khi mất mạng.
//
// Cách hoạt động: mỗi bản phát hành là một bộ file trọn vẹn. Khi có bản mới, file nào đổi mới tải về, kiểm tra mã băm
// từng file rồi mới kích hoạt; thiếu hoặc sai một file mã nguồn thì giữ nguyên bản cũ và thử lại lần sau.
// Nhờ vậy không bao giờ chạy lẫn file của hai bản, và mở app không phải chờ mạng.
//
// Danh sách file + mã băm do scripts/build_singlefile.py tự ghi. ĐỪNG sửa tay phần giữa hai dấu mốc.
/* __ASSETS_START__ */
const BUILD = 'c24e579d23d9';
const ASSETS = {
  "./index.html": "5c78e64dc1d68b40",
  "./src/styles/app.css": "874d1d81eaada4d0",
  "./src/styles/learn.css": "3d27bf8039dcc2e8",
  "./src/styles/mobile.css": "3634d75daab6355a",
  "./src/styles/sim3d.css": "dae0ea3ee6e291af",
  "./vendor/BufferGeometryUtils.js": "c25b7930e570e9ec",
  "./vendor/GLTFLoader.js": "8a7db5a19d1018d7",
  "./vendor/three.module.min.js": "08fd7545d13d2c7f",
  "./src/core/commandPalette.js": "d4589c8fdc890208",
  "./src/core/drillUtil.js": "de1dbcda3b65fecf",
  "./src/core/driveScenario.js": "5079e9785e983204",
  "./src/core/examCalendar.js": "6f1a3879e09658af",
  "./src/core/jaPhraseWrap.js": "c889688ca1c493b6",
  "./src/core/licenseConfig.js": "f14ad7eff53b9466",
  "./src/core/licenseGate.js": "adf85f98ead4e78e",
  "./src/core/progress.js": "38b8fedbe050cbc4",
  "./src/core/quizEngine.js": "dd2e9d38d9a58f2d",
  "./src/core/roadmap.js": "788c3e4b491bbfab",
  "./src/core/state.js": "4d93429ee153f037",
  "./src/core/tabReveal.js": "bc28e4e4bd42c02b",
  "./src/core/turnaroundPlan.js": "4e05c99a137a3be5",
  "./src/core/uldBuild.js": "5d3d562287d4b530",
  "./src/core/version.js": "06a6dae8aa86fede",
  "./src/core/watermark.js": "5532b25f109eaf40",
  "./src/core/wbScenario.js": "e38ee17876479d30",
  "./src/data/aircraft.js": "957c09737c62a486",
  "./src/data/airport_geo_data.js": "4f6df35478276ae9",
  "./src/data/airports.js": "f8aa0b85d4024fb6",
  "./src/data/centrairNgo.js": "5a60ffaf351421dd",
  "./src/data/dictionary.js": "7834c0509c89c617",
  "./src/data/examSchedule.js": "fcd4db756139aaaa",
  "./src/data/flightSchedule.js": "bd4e51c02cd7d9d2",
  "./src/data/ngoDriveScenarios.js": "3b8cfe64b8a05ae8",
  "./src/data/ngoDriveWorld.js": "7bd0528f4329a176",
  "./src/data/ngoLayout.js": "b89b48a31e525134",
  "./src/data/ngoOpsLayout.js": "f5287f8ff69a345e",
  "./src/data/quizBank.js": "be54106181f6fe25",
  "./src/data/quizBankPractical.js": "8be8cb84c15c3937",
  "./src/data/quizBankS2Official.js": "2022c4e2bc19f1b9",
  "./src/data/quizBankTg2.js": "30dd0672ee63ac2e",
  "./src/data/quizVisuals.js": "cec903792329e7bb",
  "./src/data/uldBuildData.js": "4f7b397a5599cfae",
  "./src/engines/audioEngine.js": "76121c18c35858ef",
  "./src/engines/wbEngine.js": "21a0695cc8e752f9",
  "./src/main.js": "f2872a8144166214",
  "./src/modules/airport3dModule.js": "f18d07a3c3984363",
  "./src/modules/dashboard.js": "dff62aaa6e21f8e7",
  "./src/modules/driveCoachUI.js": "3b1773fb12f1aae1",
  "./src/modules/examCalendarUI.js": "f425707e01901b21",
  "./src/modules/fieldDrillsModule.js": "62ca04c34b58dc32",
  "./src/modules/handsOnExam.js": "c2e3a072b7834c4d",
  "./src/modules/opsModules.js": "7acf992e6980ad33",
  "./src/modules/quizModule.js": "f7cb3e38e0936f71",
  "./src/modules/scheduleModule.js": "1b1625966e2ce4d7",
  "./src/modules/shiftModule.js": "e2a5f2ae5ec8b969",
  "./src/modules/uldBuildupModule.js": "235ce75ae95b4e99",
  "./src/modules/wbModule.js": "8c263018954b3212",
  "./src/sim/ngoTraffic.js": "f6ea36c150fa79bf",
  "./src/sim/simColliders.js": "cfbeb0e39a3a390e",
  "./src/three3d/AirportScene3D.js": "85db2342a88a51f5",
  "./src/three3d/TurnaroundScene3D.js": "019c0659fab17f61",
  "./src/three3d/UldBuildupScene3D.js": "0622ba329655ed41",
  "./src/three3d/aircraftBuilder3D.js": "95d3fb9c2d14cc6d",
  "./src/three3d/aircraft_3d_models.js": "5580804a43e005f0",
  "./src/three3d/crewBuilder3D.js": "a304c44583ef72e6",
  "./src/three3d/envLighting.js": "815a16cc8e740aa3",
  "./src/three3d/gseLibrary3D.js": "ebdfc3e988a84403",
  "./src/three3d/meshBatch.js": "1c182c9aa96e41a1",
  "./src/three3d/realism3D.js": "6a0bf1c88a11d52e",
  "./src/three3d/spotLayout.js": "a63340117ae11c74",
  "./src/three3d/standGseLayout.js": "3782cdf00e21a63b",
  "./src/three3d/uldCargoModels.js": "e4c5b2a17952ac65",
  "./src/three3d/uldDrape.js": "24809f6785923c77",
  "./src/three3d/uldShapes.js": "ddbe02b851326199",
  "./vendor/models/A320_nologo.glb": "08cc60caafe3d093",
  "./vendor/models/A350_nologo.glb": "d91061ecff300c4e",
  "./vendor/models/B737_nologo.glb": "fa1f96261ac9e29d",
  "./vendor/models/B787_nologo.glb": "3d7e235d73f071fe",
  "./public/manifest.json": "392a3526609e9a70",
  "./public/icon.svg": "45234dae3fa37ee7",
  "./public/icon-192.png": "4ebd4fb32ac3a6a7",
  "./public/apple-touch-icon.png": "8e25d998747d519b"
};
/* __ASSETS_END__ */
const PREFIX = 'aviation-ops-sim-jp-pro';
const CACHE_NAME = `${PREFIX}-${BUILD}`;
const FONT_CACHE = `${PREFIX}-fonts`;
const OPTIONAL = /\.(glb|png|svg|json)$/i;   // thiếu các file này app vẫn chạy, nên không chặn cài đặt

async function sha(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  return [...d.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function store(cache, url) {
  const want = ASSETS[url];
  const old = await caches.match(url);
  if (old && old.headers.get('x-asset') === want) return cache.put(url, old); // file không đổi: dùng lại, đỡ tốn dữ liệu
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = await res.arrayBuffer();
  if (await sha(body) !== want) throw new Error(`${url}: chưa phải bản mới`);
  return cache.put(url, new Response(body, { headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'x-asset': want } }));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME), urls = Object.keys(ASSETS);
    try {
      await Promise.all(urls.filter(u => !OPTIONAL.test(u)).map(u => store(cache, u)));
    } catch (err) {
      await caches.delete(CACHE_NAME);
      throw err;                              // bản cũ tiếp tục phục vụ; trình duyệt sẽ thử cài lại
    }
    await Promise.allSettled(urls.filter(u => OPTIONAL.test(u)).map(u => store(cache, u)));
    await self.skipWaiting();
  })());
});

// Chỉ xoá bộ nhớ của chính app này: cùng tên miền github.io có thể còn app khác
async function dropOld() {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE_NAME && k !== FONT_CACHE).map(k => caches.delete(k)));
}

self.addEventListener('activate', event => {
  event.waitUntil(dropOld().then(() => self.clients.claim()));
});

const ROOT = new URL('./', self.location).pathname;

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const page = req.mode === 'navigate' && (url.pathname === ROOT || url.pathname === `${ROOT}index.html`);
    if (req.mode === 'navigate') event.waitUntil(dropOld()); // bản cũ có thể kịp ghi lại bộ nhớ của nó ngay lúc đổi bản
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(page ? './index.html' : req, { ignoreSearch: true })) || fetch(req);
    })());
  } else if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE), hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    })());
  }
});
