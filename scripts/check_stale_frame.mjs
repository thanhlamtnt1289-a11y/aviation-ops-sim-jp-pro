// T10 gate — no coordinates from the pre-T09 (old z = −580) frame may survive in the 3D code.
// Old frame: TWY A z −415, B −335, C −235, taxilane −62, behind-stand road −38, perimeter −685, clamps −690/−698 & 330/340,
// Spot 6 at x −68, Spot 14 at x 98, dolly pool (−130, 42), T2 blast fence x −1012. Run: node scripts/check_stale_frame.mjs
import fs from 'node:fs';
const files = ['src/three3d/AirportScene3D.js', 'src/modules/airport3dModule.js', 'src/data/airports.js', 'src/three3d/TurnaroundScene3D.js', 'src/data/airport_geo_data.js'];
const banned = [
  [/[,(\s]-415(\.\d+)?\b/, 'old TWY A z −415'], [/[,(\s]-335(\.\d+)?\b(?!\s*,\s*-?\d+\s*\])/, 'old TWY B z −335'], [/[,(\s]-235(\.\d+)?\b/, 'old TWY C z −235'],
  [/[,(\s]-3[69]\.[26]\b/, 'old behind-stand road z −36.2/−39.6'], [/[,(\s]-685\b/, 'old perimeter road z −685'], [/-69[08]\b/, 'old z clamp −690/−698'],
  [/Math\.min\((330|340),/, 'old z clamp 330/340'], [/x1:\s*-72\b|x1:\s*99\b/, 'stale collider of old Spot 6 / Spot 14'], [/x:\s*-130,\s*z:\s*42/, 'old dolly pool (−130, 42)'],
  [/-101[26]\b/, 'old T2 blast fence x −1012'], [/createAirportFrame\(NGO_ORIGIN,\s*357\)/, 'NGO geo frame still on 357° (AIP: 348.79°)']
];
const errs = [];
for (const f of files) {
  if (!fs.existsSync(f)) continue;
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;                       // comments may mention history
    for (const [re, why] of banned) if (re.test(line)) errs.push(`${f}:${i + 1}  ${why}  →  ${line.trim().slice(0, 110)}`);
  });
}
if (errs.length) { console.error(`✗ ${errs.length} stale old-frame coordinate(s):\n  - ` + errs.join('\n  - ')); process.exit(1); }
console.log('✓ no stale pre-T09 coordinates');
