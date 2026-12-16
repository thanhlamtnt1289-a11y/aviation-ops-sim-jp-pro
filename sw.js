// Aviation Ops Sim JP Pro — service worker: mở app tức thì và chạy được khi mất mạng.
//
// Cách hoạt động: mỗi bản phát hành là một bộ file trọn vẹn. Khi có bản mới, file nào đổi mới tải về, kiểm tra mã băm
// từng file rồi mới kích hoạt; thiếu hoặc sai một file mã nguồn thì giữ nguyên bản cũ và thử lại lần sau.
// Nhờ vậy không bao giờ chạy lẫn file của hai bản, và mở app không phải chờ mạng.
//
// Danh sách file + mã băm do scripts/build_singlefile.py tự ghi. ĐỪNG sửa tay phần giữa hai dấu mốc.
/* __ASSETS_START__ */
const BUILD = 'ff563b6d9f1b';
const ASSETS = {
  "./index.html": "62cd51edfe096be8",
  "./src/styles/app.css": "7bee70267db4d55f",
  "./src/styles/learn.css": "9e17058c02a858f5",
  "./src/styles/mobile.css": "3ddb089454b5c89c",
  "./src/styles/uld.css": "b2511f867f1b5bef",
  "./vendor/BufferGeometryUtils.js": "c25b7930e570e9ec",
  "./vendor/GLTFLoader.js": "8a7db5a19d1018d7",
  "./vendor/three.module.min.js": "08fd7545d13d2c7f",
  "./src/core/commandPalette.js": "eae52d5b58a3dfeb",
  "./src/core/drillUtil.js": "de1dbcda3b65fecf",
  "./src/core/driveScenario.js": "c3f9a45390334827",
  "./src/core/jaPhraseWrap.js": "c889688ca1c493b6",
  "./src/core/licenseConfig.js": "f14ad7eff53b9466",
  "./src/core/licenseGate.js": "adf85f98ead4e78e",
  "./src/core/progress.js": "6074f7e5e2f526ff",
  "./src/core/quizEngine.js": "dd2e9d38d9a58f2d",
  "./src/core/roadmap.js": "788c3e4b491bbfab",
  "./src/core/state.js": "84aaca960a580a4f",
  "./src/core/turnaroundPlan.js": "4e05c99a137a3be5",
  "./src/core/uldBuild.js": "5d3d562287d4b530",
  "./src/core/version.js": "d5de21492f0ec4a3",
  "./src/core/watermark.js": "5532b25f109eaf40",
  "./src/core/wbScenario.js": "e38ee17876479d30",
  "./src/data/aircraft.js": "957c09737c62a486",
  "./src/data/airport_geo_data.js": "852135044e4918f3",
  "./src/data/airports.js": "4de1790c3c6baa10",
  "./src/data/centrairNgo.js": "7e687555b2dd8d87",
  "./src/data/dictionary.js": "3f6c1261f9e7b301",
  "./src/data/flightSchedule.js": "bd4e51c02cd7d9d2",
  "./src/data/ngoDriveScenarios.js": "566228774761248d",
  "./src/data/ngoDriveWorld.js": "7bd0528f4329a176",
  "./src/data/ngoLayout.js": "b89b48a31e525134",
  "./src/data/ngoOpsLayout.js": "f5287f8ff69a345e",
  "./src/data/quizBank.js": "ca915ffeb2db8098",
  "./src/data/quizBankPractical.js": "f64534803ec181de",
  "./src/data/quizBankS2Official.js": "2022c4e2bc19f1b9",
  "./src/data/quizBankTg2.js": "f43983c01f13ee41",
  "./src/data/quizVisuals.js": "cec903792329e7bb",
  "./src/data/uldBuildData.js": "4f7b397a5599cfae",
  "./src/engines/audioEngine.js": "76121c18c35858ef",
  "./src/engines/wbEngine.js": "21a0695cc8e752f9",
  "./src/main.js": "61e28b1420ce2cfe",
  "./src/modules/airport3dModule.js": "f18d07a3c3984363",
  "./src/modules/dashboard.js": "ea7cd499e505d195",
  "./src/modules/driveCoachUI.js": "3b1773fb12f1aae1",
  "./src/modules/fieldDrillsModule.js": "e30d51599babb730",
  "./src/modules/handsOnExam.js": "c3e196a71a8453d1",
  "./src/modules/opsModules.js": "8630e924ed75a9a6",
  "./src/modules/quizModule.js": "f7cb3e38e0936f71",
  "./src/modules/scheduleModule.js": "facd3c5b76055a0f",
  "./src/modules/shiftModule.js": "e2a5f2ae5ec8b969",
  "./src/modules/uldBuildupModule.js": "235ce75ae95b4e99",
  "./src/modules/wbModule.js": "8c263018954b3212",
  "./src/sim/ngoTraffic.js": "f6ea36c150fa79bf",
  "./src/sim/simColliders.js": "cfbeb0e39a3a390e",
  "./src/three3d/AirportScene3D.js": "85db2342a88a51f5",
  "./src/three3d/TurnaroundScene3D.js": "46b88335d8d29a7e",
  "./src/three3d/UldBuildupScene3D.js": "0622ba329655ed41",
  "./src/three3d/aircraftBuilder3D.js": "95d3fb9c2d14cc6d",
  "./src/three3d/aircraft_3d_models.js": "6cb05d48998803cb",
  "./src/three3d/crewBuilder3D.js": "7bf6e7fff42ca7ae",
  "./src/three3d/envLighting.js": "815a16cc8e740aa3",
  "./src/three3d/gseLibrary3D.js": "a0446edff06383f2",
  "./src/three3d/meshBatch.js": "1c182c9aa96e41a1",
  "./src/three3d/realism3D.js": "6a0bf1c88a11d52e",
  "./src/three3d/spotLayout.js": "57d1b5bb571f8014",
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
