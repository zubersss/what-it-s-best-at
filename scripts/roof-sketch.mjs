// THE ROOF from straight above, without a browser in seconds: the crown pattern the ground's
// canopy carries where far trees are left out (life/farTreeForm.js ROOF_GLSL, the shader's
// own text run in Node), lit by the crowns' own rule. Columns: the share of trees not drawn
// (0.44: 600 m, 0.8: 1 km, 1); rows: the Sun's height. Prints, for each, the share of the
// ground under a crown and the mean of the Sun kept (what the roof must fade to where a crown
// is under a pixel).
//   node scripts/roof-sketch.mjs [--out file.png] [--span 160] [--px 0.4] [--sun 12,40,70] [--gone 0.44,0.8,1] [--tall 20]
import fs from 'node:fs';
import { runGlsl } from './lib/glslRun.mjs';
import { CROWN_GLSL, ROOF_GLSL, crownNeighbour } from '../src/life/farTreeForm.js';
import { png } from './lib/png.mjs';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'roof-sketch.png'), SPAN = +opt('span', 160), PX = +opt('px', 0.4), TALL = +opt('tall', 20);
const SUNS = opt('sun', '12,40,70').split(',').map(Number), GONE = opt('gone', '0.44,0.8,1').split(',').map(Number);
const g = runGlsl(CROWN_GLSL + ROOF_GLSL, {}, { f32: false });
const n1 = (x, y) => 0.25 * (Math.sin(x * 0.47 + 1.3 * Math.sin(y * 0.31)) + Math.sin(y * 0.53 + 1.7 * Math.sin(x * 0.29 + 2.0)));   // (a stand-in for the detail tile's 13 m blobs)
const C = Math.round(SPAN / PX), W = C * GONE.length, H = C * SUNS.length, img = new Uint8Array(W * H * 3);
const SUNC = [1.0, 0.95, 0.82], SKY = [0.16, 0.24, 0.40], LEAF = [0.30, 0.50, 0.16];
const tone = (v) => Math.round(255 * Math.min(1, Math.pow(Math.max(v, 0), 1 / 2.2)));
SUNS.forEach((sd, row) => GONE.forEach((gone, col) => {
  const sl = sd * Math.PI / 180, sun = [-Math.cos(sl), 0, Math.sin(sl)], su = Math.sin(sl), gap = Math.min(crownNeighbour(0.45 * TALL, 1, su), 0.85);
  let cover = 0, mean = 0, cnt = 0;
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const mx = x * PX, my = y * PX, uv = [mx / 64, my / 64];
    const rc = g.fn.roofCrowns(uv, [n1(mx, my), n1(my + 40, mx - 17)], gone, 16);
    let s = gap, paint = 1;
    if (rc[2] > 0) {
      const on = Math.min(1, rc[2] / 0.12);
      s = gap + (g.fn.roofSun(rc, [1, 0, 0], [0, 1, 0], [0, 0, 1], sun, 0.3 * TALL, 1) - gap) * on; paint = 1 + (0.55 + 0.57 * Math.min(1, rc[2] / 0.8) - 1) * on; cover++;
    }
    mean += s; cnt++;
    const o = ((row * C + y) * W + col * C + x) * 3;
    for (let k = 0; k < 3; k++) img[o + k] = tone(LEAF[k] * paint * (SUNC[k] * s * 0.8 + SKY[k] * 0.5));
  }
  console.log(`Sun ${sd} deg, ${Math.round(gone * 100)} in 100 not drawn: ${(100 * cover / cnt).toFixed(0)} % under a crown, mean Sun kept ${(mean / cnt).toFixed(3)} (the gaps keep ${gap.toFixed(3)})`);
}));
fs.writeFileSync(out, png(W, H, img));
console.log('wrote ' + out);
