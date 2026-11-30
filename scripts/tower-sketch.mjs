// A storm tower drawn alone, without a browser in seconds: its hull with the storm's bulges
// (sky/cloudLook.js stormBulgeJS, the march's own rule) found along each line of sight and given
// its two tones by which way it faces the Sun. A sketch of the FORM (a plain sky, no air, no
// anvil, no rain): for judging the bulges' size and depth before any picture of the game.
//   node scripts/tower-sketch.mjs [--t 8.25] [--cell <id>] [--from 225] (bearing from the cell, degrees) [--dist 22000] [--alt 6000]
//        [--fov 40] [--size 300x220] [--sun el,az] [--out file.png] [--set STORM_BULGE=0.8,STORM_BULGE0=0.2]
// Without --cell: the strongest cell of the hour. --set tries numbers of CLOUD_LOOK without editing the file.
import fs from 'node:fs';
import { havenProducer, tWeather } from './sky-scan.mjs';
import { png } from './lib/png.mjs';
import { sampler3D } from './lib/glslSamplers.mjs';
import { cloudNoiseData } from '../src/sky/cloudNoiseData.js';
import { cellGeometry, cellChord, cellDensity, cellLocal, cellLocalDir, cellDomeHeight } from '../src/weather/sky/cellShape.js';
import { CLOUD_LOOK } from '../src/sky/cloudLook.js';
import { Ephemeris, dateToJD } from '../src/core/ephemeris.js';
import { SOLAR_SYSTEM } from '../src/worlds/solarSystem.js';
import haven from '../src/worlds/haven.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const D = Math.PI / 180, R = haven.radius, H = Number(arg('t', 8.25));
const K = { ...CLOUD_LOOK };
for (const kv of String(arg('set', '')).split(',').filter(Boolean)) { const [k, v] = kv.split('='); if (!(k in K)) throw new Error(`no number ${k} in CLOUD_LOOK`); K[k] = Number(v); }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const prod = havenProducer(null), t = tWeather(H);
const cells = prod.cells(t).filter((c) => c.strength > 0.3);
const want = arg('cell', null);
const state = want ? cells.find((c) => String(c.id) === want) : cells.sort((a, b) => (b.top - b.base) * b.strength - (a.top - a.base) * a.strength)[0];
if (!state) { console.error('no such cell at this hour'); process.exit(1); }
const g = cellGeometry(state, R);
const up = [g.u0, g.u1, g.u2];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const east = norm([-up[1], up[0], 0]), north = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
const horiz = (az) => add(add([0, 0, 0], north, Math.cos(az)), east, Math.sin(az));
let sun;
if (arg('sun', null)) { const [el, az] = arg('sun').split(',').map((x) => Number(x) * D); sun = norm(add(add([0, 0, 0], horiz(az), Math.cos(el)), up, Math.sin(el))); }
else { const E = new Ephemeris(SOLAR_SYSTEM, haven.body); E.update(dateToJD(Date.parse(haven.scene.dateUTC)) + H / 24, []); sun = [...E.sunDir]; }
const from = Number(arg('from', 225)) * D, dist = Number(arg('dist', 22000)), alt = Number(arg('alt', 6000)), fov = Number(arg('fov', 40)) * D;
const [W, Hh] = arg('size', '300x220').split('x').map(Number), out = arg('out', 'tower-sketch.png');
const cam = add(add([0, 0, 0], up, R + alt), horiz(from), dist);
const mid = add([0, 0, 0], up, R + 0.5 * (state.base + state.top));
const fwd = norm(add(mid, cam, -1));
const right = norm([fwd[1] * up[2] - fwd[2] * up[1], fwd[2] * up[0] - fwd[0] * up[2], fwd[0] * up[1] - fwd[1] * up[0]]);
const camUp = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
const noise = sampler3D(cloudNoiseData(64), 64, 2), scale = 1 / haven.clouds.volume.scale;
const seedOff = (g.seed ?? 0) * 977, age = g.age ?? 0;
const OFF = [0.61, 0.29, 0.47];
// the cell's noise at p: [how solid with the bulges, the broad reading, q]
const at = (p) => {
  const e = cellDensity(g, p);
  if (e <= 0) return [0, 0, null];
  const l = cellLocal(g, p); l[2] -= K.CELL_BOIL * age;
  const q = [(l[0] + seedOff) * scale, (l[1] + seedOff) * scale, (l[2] + seedOff) * scale];
  const n = noise.sample([q[0] * 2.2, q[1] * 2.2, q[2] * 2.2]);
  const m = noise.sample([q[0] * K.CELL_LUMP_K + 0.37, q[1] * K.CELL_LUMP_K + 0.11, q[2] * K.CELL_LUMP_K + 0.73])[0];
  const b = noise.sample([q[0] * K.STORM_BULGE_K + OFF[0], q[1] * K.STORM_BULGE_K + OFF[1], q[2] * K.STORM_BULGE_K + OFF[2]])[0];
  const thr = Math.min(0.9, Math.max(0.03, K.STORM_BULGE0 + K.STORM_BULGE * (0.5 - b) + K.STORM_BULGE_FINE * (0.5 - m) + 0.1 * (0.5 - n[0])));
  return [sstep(thr, thr + K.STORM_BULGE_SOFT, e), b, q, 0.55 * n[0] + 0.45 * m];
};
const sunL = norm(cellLocalDir(g, sun));
const px = new Uint8Array(W * Hh * 3);
let hits = 0;
const t0 = Date.now();
for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
  const x = ((i + 0.5) / W * 2 - 1) * Math.tan(fov / 2) * (W / Hh), y = (1 - (j + 0.5) / Hh * 2) * Math.tan(fov / 2);
  const dir = norm(add(add(fwd, right, x), camUp, y));
  const sky = [70 + 60 * (j / Hh), 120 + 50 * (j / Hh), 190 + 20 * (j / Hh)];
  let col = sky;
  const ch = cellChord(g, cam, dir);
  if (ch[1] > ch[0]) {
    let lo = ch[0], hit = -1;
    for (let s = ch[0] + 60; s < ch[1]; s += 120) { if (at(add(cam, dir, s))[0] > 0.5) { hit = s; break; } lo = s; }
    if (hit >= 0) {
      for (let k = 0; k < 5; k++) { const md = 0.5 * (lo + hit); if (at(add(cam, dir, md))[0] > 0.5) hit = md; else lo = md; }
      const p = add(cam, dir, hit), a = at(p), l = cellLocal(g, p);
      // which way the hull faces there: the smooth hull's (the march's cloudCellFacing) and the bulge's own side
      const hd = cellDomeHeight(g.r, g.D), zd = g.D - hd;
      let nrm = [l[0] / (g.r * g.r), l[1] / (g.r * g.r), l[2] > zd ? (l[2] - zd) / (hd * hd) : 0];
      nrm[2] -= (1 - sstep(0, 400, l[2])) * 2 / g.r;
      let facing = dot(norm(add(nrm, [0, 0, 1e-12], 1)), sunL) + 0.1 + K.CELL_TURN_LUMP * ((a[3] ?? 0.5) - 0.5);
      if (a[2]) {
        const q2 = add(a[2], sunL, K.STORM_BULGE_LOOK * scale);
        const b2 = noise.sample([q2[0] * K.STORM_BULGE_K + OFF[0], q2[1] * K.STORM_BULGE_K + OFF[1], q2[2] * K.STORM_BULGE_K + OFF[2]])[0];
        facing += K.STORM_BULGE_TURN * (a[1] - b2);
      }
      const litK = sstep(-K.STORM_TURN, K.STORM_TURN, facing), low = 1 - sstep(100, 900, l[2]);
      const lit = [250, 244, 232], shade = [96 - 50 * low, 108 - 50 * low, 140 - 50 * low];
      col = [0, 1, 2].map((c) => shade[c] + (lit[c] - shade[c]) * litK);
      hits++;
    }
  }
  px.set(col.map((v) => Math.max(0, Math.min(255, Math.round(v)))), (j * W + i) * 3);
}
fs.writeFileSync(out, png(W, Hh, px));
console.log(`${out}: cell ${state.id} (radius ${Math.round(state.radius)} m, ${Math.round(state.base)} to ${Math.round(state.top)} m, stage ${state.stage.toFixed(2)}) from ${arg('from', 225)} deg, ${dist / 1000} km, ${alt} m; the tower on ${(100 * hits / (W * Hh)).toFixed(1)} % of the picture; ${((Date.now() - t0) / 1000).toFixed(1)} s`);
