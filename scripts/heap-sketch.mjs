// The low heaps seen from a place in the air, drawn AS A SURFACE without a browser in seconds:
// along each line of sight the place where the cloud is ENTERED is found (steps as long as the
// cloud's own rule says the cloud is far, then halvings), and that one place is given its tone
// (the Sun's or the shade's, by the cloud a little way toward the Sun and away from it). The
// rule is sky/heapHull.js's, the same numbers the game's shader is made from: a sketch of the
// form and the light alone (a plain sky, no air, no ground), for judging the surface before any
// picture of the game, and for counting what a line of sight costs.
//   node scripts/heap-sketch.mjs [--t 4] [--lat .. --lon ..] [--alt 4500] [--heading 30] [--pitch -12] [--fov 60]
//        [--sun 40,20] (height and bearing, degrees) [--size 275x129] [--up 4] [--out file.png] [--check]
// --check: against a march in 10 m steps, how many lines of sight miss the cloud or find it late.
import fs from 'node:fs';
import { havenProducer, tWeather } from './sky-scan.mjs';
import { png } from './lib/png.mjs';
import { sampler2D, sampler3D } from './lib/glslSamplers.mjs';
import { cloudNoiseData } from '../src/sky/cloudNoiseData.js';
import { steerQuat, skyRiseOf } from '../src/sky/skyGlsl.js';
import { Steer } from '../src/weather/sky/steer.js';
import { HULL, hullLowJS, hullSightJS, hullTurnJS, hullBoundsJS, hullStretchJS } from '../src/sky/heapHull.js';
import { CLOUD_LOOK as K } from '../src/sky/cloudLook.js';
import haven from '../src/worlds/haven.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes('--' + k);
const D = Math.PI / 180;
const H = Number(arg('t', 4)), lat = Number(arg('lat', -48.54992)) * D, lon = Number(arg('lon', 49.05567)) * D;
const alt = Number(arg('alt', 4500)), heading = Number(arg('heading', 30)) * D, pitch = Number(arg('pitch', -12)) * D, fov = Number(arg('fov', 60)) * D;
const [sunEl, sunAz] = arg('sun', '40,20').split(',').map((x) => Number(x) * D);
const [W, Hh] = arg('size', '275x129').split('x').map(Number), UP = Number(arg('up', 4)), out = arg('out', 'heap-sketch.png');
const R = haven.radius, t = tWeather(H), prod = havenProducer(null);
const s = prod.snapshot(Math.floor(t / 120) * 120);
const maps = { A: sampler2D(s.A, s.width, s.height, 4) };
const noise = sampler3D(cloudNoiseData(64), 64, 2);
const steer = new Steer(haven.weather, R), rise = skyRiseOf(steer, t);
const u = { uSkyLow: [1 / haven.clouds.volume.scale, R, haven.clouds.shadow, 1], uCloudSteer: steerQuat(steer.motion('low', t)), uCloudRise: [rise[0], rise[1], rise[2], 0] };
const REACH = haven.clouds.volume.reach, SIGMA = 0.012 * (haven.clouds.volume.dense ?? 1);

const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const upv = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
const east = [-Math.sin(lon), Math.cos(lon), 0], north = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
const horiz = (az) => add(add([0, 0, 0], north, Math.cos(az)), east, Math.sin(az));
const fwd = add(add([0, 0, 0], horiz(heading), Math.cos(pitch)), upv, Math.sin(pitch));
const right = add(add([0, 0, 0], north, -Math.sin(heading)), east, Math.cos(heading));
const camUp = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
const sun = add(add([0, 0, 0], horiz(sunAz), Math.cos(sunEl)), upv, Math.sin(sunEl));
const cam = add([0, 0, 0], upv, R + alt);
const low = (p, fine) => hullLowJS(maps, noise, u, p, fine, REACH, Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]));

const ctx = { maps, noise, u, sun, reach: REACH };
const count = { steps: 0, reads: 0 };
// one line of sight, as the small picture holds it: [sunward a, height a, distance a, a]
// (between the lowest base and the highest top within reach, as the game's march is bounded)
const bounds = hullBoundsJS([{ A: s.A, width: s.width, height: s.height }], lat, lon, REACH * 1.1, R) || { base: 0, top: 0 };
const stretch = (dir) => hullStretchJS(cam, dir, R + bounds.base, R + bounds.top, HULL.NEAR, REACH);
const sight = (dir) => { const st = stretch(dir); return st ? hullSightJS(ctx, cam, dir, st[0], st[1], 2 * Math.tan(fov / 2) / Hh, count) : [0, 0, 0, 0]; };
const rayOf = (i, j, w, h) => {
  const x = ((i + 0.5) / w * 2 - 1) * Math.tan(fov / 2) * (w / h), y = (1 - (j + 0.5) / h * 2) * Math.tan(fov / 2);
  const d = add(add(fwd, right, x), camUp, y), l = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
};

const t0 = Date.now();
const tile = new Float32Array(W * Hh * 4);
let hitN = 0;
for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
  const c = sight(rayOf(i, j, W, Hh));
  tile.set(c, (j * W + i) * 4);
  if (c[3] > 0.5 * (HULL.CUT0 + HULL.CUT1)) hitN++;        // (over the middle of the clean cut: drawn)
}
const stepSum = count.steps, readSum = count.reads;
// laid over a plain sky as the game lays its small picture: read between its pixels, the edge cut clean
const OW = W * UP, OH = Hh * UP, px = new Uint8Array(OW * OH * 3);
const tex = (x, y, k) => { x = Math.min(W - 1, Math.max(0, x)); y = Math.min(Hh - 1, Math.max(0, y)); return tile[(y * W + x) * 4 + k]; };
const sm = (a, b, x) => { const f = Math.min(1, Math.max(0, (x - a) / (b - a))); return f * f * (3 - 2 * f); };
for (let j = 0; j < OH; j++) for (let i = 0; i < OW; i++) {
  const fx = (i + 0.5) / UP - 0.5, fy = (j + 0.5) / UP - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
  const c = [0, 1, 2, 3].map((k) => (tex(x0, y0, k) * (1 - ax) + tex(x0 + 1, y0, k) * ax) * (1 - ay) + (tex(x0, y0 + 1, k) * (1 - ax) + tex(x0 + 1, y0 + 1, k) * ax) * ay);
  const dir = rayOf(i, j, OW, OH), e = dir[0] * upv[0] + dir[1] * upv[1] + dir[2] * upv[2];
  const bg = e > -0.02 ? [0.22 + 0.3 * Math.exp(-e * 6), 0.42 + 0.25 * Math.exp(-e * 6), 0.72] : [0.25, 0.36, 0.3];
  const a = sm(HULL.CUT0, HULL.CUT1, c[3]);
  let col = [0, 0, 0];
  if (a > 0) {
    // the turn from the shade's tone to the Sun's, made here, at the screen's own pixels
    const tone = hullTurnJS(c[0] / c[3]), y = c[1] / c[3];
    const litC = [1.0, 0.95, 0.86], skyC = [0.3, 0.42, 0.62];
    const under = K.UNDER + (1 - K.UNDER) * sm(0.02, 0.3, y);
    col = [0, 1, 2].map((k) => litC[k] * (K.SHADE * K.SHADE_TINT[k] * under * (1 - tone) + K.LIT * tone) + skyC[k] * 0.55 * (0.45 + 0.55 * y));
  }
  for (let k = 0; k < 3; k++) { const v = col[k] * a + bg[k] * (1 - a); px[(j * OW + i) * 3 + k] = Math.round(255 * Math.pow(Math.min(1, v / (0.9 + v) * 1.75), 1 / 1.2)); }
}
fs.writeFileSync(out, png(OW, OH, px));
const n = W * Hh;
console.log(`the layer within reach: base ${bounds.base} m, top ${bounds.top} m`);
console.log(`${out}: ${W}x${Hh} lines of sight in ${((Date.now() - t0) / 1000).toFixed(1)} s; cloud on ${(100 * hitN / n).toFixed(0)} %; steps a line ${(stepSum / n).toFixed(1)}, texture reads a line ${(readSum / n).toFixed(1)}`);

if (has('check')) {
  // against a march in 10 m steps: lines whose cloud the long steps miss, or find late
  let miss = 0, late = 0, both = 0, extra = 0, clear = 0;
  for (let j = 2; j < Hh; j += 4) for (let i = 2; i < W; i += 4) {
    const dir = rayOf(i, j, W, Hh), c = sight(dir), dist = c[3] > 0.02 ? c[2] / c[3] : 0;
    let ref = 0, deepest = 0, any = false, well = false;
    const PXs = 2 * Math.tan(fov / 2) / Hh;
    for (let tt = HULL.NEAR; tt < REACH && !well; tt += 10) {
      const m = low(add(cam, dir, tt), true), g = m.depth > 300 ? m.heapG : 0;
      if (g > 0) { any = true; if (!ref) ref = tt; if (g > deepest) deepest = g; well = deepest > 0.6 && tt - ref >= 2 * Math.min(Math.max(HULL.RIM_PX * PXs * ref, HULL.RIM_MIN), HULL.RIM_MAX); } else { ref = 0; deepest = 0; }
    }
    if (!well) deepest = 0;
    // (a line that goes well inside a heap must be drawn, from where it enters; one that meets no cloud must not)
    if (deepest > 0.6) { both++; if (c[3] < HULL.CUT1) miss++; else if (dist > ref + Math.max(80, 0.03 * ref)) late++; }
    if (!any) { clear++; if (c[3] > HULL.CUT0) extra++; }
  }
  console.log(`check: of ${both} lines that go well inside a heap, ${miss} not drawn and ${late} found late; of ${clear} lines that meet no cloud, ${extra} drawn`);
  if (miss + late > 0.04 * both || extra > 0) { console.log('FAIL: more than 4 % of the lines miss their cloud'); process.exit(1); }
}
