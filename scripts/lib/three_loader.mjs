// Cho phép Node chạy các file import 'three' mà không cần npm install: trỏ về bản có sẵn trong vendor/.
// Dùng: node --import ./scripts/lib/three_loader.mjs scripts/<file>.mjs   (check_all.sh tự thêm)
import { register } from 'node:module';

const root = new URL('../../', import.meta.url);
const map = {
  three: new URL('vendor/three.module.min.js', root).href,
  'three/addons/loaders/GLTFLoader.js': new URL('vendor/GLTFLoader.js', root).href
};
register('data:text/javascript,' + encodeURIComponent(`
const M = ${JSON.stringify(map)};
export async function resolve(spec, ctx, next) { return M[spec] ? { url: M[spec], shortCircuit: true } : next(spec, ctx); }
`));
