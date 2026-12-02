// The heaps as a surface (src/sky/heapHull.js), without a browser:
//  1. The shader's own text (HULL_GLSL, run by scripts/lib/glslRun.mjs with the game's field and
//     noise) gives a line of sight the same hull as its JS twin: how far, how high in the heap,
//     which way it faces, how far inside the outline.
//  2. The search does not step over a heap: lines of sight that a march in 10 m steps finds going
//     well inside one are drawn, from where they enter; lines that meet no cloud draw none.
//  3. NOTHING OF A HEAP HANGS ON WHERE THE TRAVELLER STANDS: the same place in the world, looked
//     at from two eyes, is found at the same place and given the same tone.
//  4. The layer's bounds (hullBoundsJS, from every texel of the field) are never under a heap's
//     top nor over its base anywhere within reach, at 400 eyes; the bounds as they were (49 looks
//     5 km apart round the traveller) are, and cut the tallest heaps flat (--break looks).
//  5. The march's step counts are whole (a stretch's steps add up to the stretch, and none lands
//     beyond its end): --break steps puts the fractional count back.
//  1b. Under a front's sheets the same, and the surface is the heaps' alone.
//  6. A rain shaft's streaks hang down the place's own vertical (--break streak).
//   node scripts/heap-hull-test.mjs [--break looks|steps|eye|streak|twice|veil|bent|rings|jump]
import fs from 'node:fs';
import { havenProducer, tWeather } from './sky-scan.mjs';
import { sampler2D, sampler3D } from './lib/glslSamplers.mjs';
import { runGlsl } from './lib/glslRun.mjs';
import { cloudNoiseData } from '../src/sky/cloudNoiseData.js';
import { SKY_FIELD_GLSL, SKY_FIELD_UNIFORMS_GLSL, steerQuat, skyRiseOf, skyLowJS, skyToLowJS, skyLowOfJS, skyLowSheetDepthJS } from '../src/sky/skyGlsl.js';
import { Steer } from '../src/weather/sky/steer.js';
import { HULL, HULL_GLSL, hullLowJS, hullSightJS, hullBoundsJS, hullTurnJS, marchStepsJS, hullStretchJS, sheetStandJS, SHEET_STAND_GLSL, BENT_LOOKS, BENT_K } from '../src/sky/heapHull.js';
import { FIELD_GLSL, ENC } from '../src/weather/sky/format.js';
import { skyLowDensityJS, skyDistValues } from '../src/sky/skyGlsl.js';
import { shaftStreakQJS } from '../src/sky/cloudLook.js';
import haven from '../src/worlds/haven.js';

const BREAK = (() => { const i = process.argv.indexOf('--break'); return i > 0 ? process.argv[i + 1] : ''; })();
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const D = Math.PI / 180, R = haven.radius, REACH = haven.clouds.volume.reach;
const t = tWeather(4), prod = havenProducer(null), snap = prod.snapshot(Math.floor(t / 120) * 120);
const maps = { A: sampler2D(snap.A, snap.width, snap.height, 4) };
const noise = sampler3D(cloudNoiseData(64), 64, 2);
const steer = new Steer(haven.weather, R), rise = skyRiseOf(steer, t);
const u = { uSkyLow: [1 / haven.clouds.volume.scale, R, haven.clouds.shadow, 1], uCloudSteer: steerQuat(steer.motion('low', t)), uCloudRise: [rise[0], rise[1], rise[2], 0] };
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const frame = (lat, lon) => ({ up: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], east: [-Math.sin(lon), Math.cos(lon), 0], north: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)] });
const aim = (f, az, el) => norm(add(add(add([0, 0, 0], f.north, Math.cos(az) * Math.cos(el)), f.east, Math.sin(az) * Math.cos(el)), f.up, Math.sin(el)));
const LAT = -48.54992 * D, LON = 49.05567 * D, F = frame(LAT, LON), cam = add([0, 0, 0], F.up, R + 4500);
const sun = aim(F, 20 * D, 40 * D), PX = 2 * Math.tan(30 * D) / 129;
const ctx = { maps, noise, u, sun, reach: REACH };
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// ---- 1. the shader's text against its twin --------------------------------------------------
{
  const head = 'uniform vec4 uCloud;\n' + SKY_FIELD_UNIFORMS_GLSL + SKY_FIELD_GLSL;
  let g = null, err = '';
  try { g = runGlsl(head + HULL_GLSL, { uCloud: [0.5, 0, u.uSkyLow[0], REACH], uSkyLow: u.uSkyLow, uCloudSteer: u.uCloudSteer, uCloudRise: u.uCloudRise, tWxA: maps.A, tWxB: maps.A, tWxC: maps.A, tCloudNoise: noise, ...skyDistValues() }); } catch (e) { err = e.message; }
  check(!!g && !HULL_GLSL.includes('`'), `the surface's GLSL runs as GLSL ES 3${err ? ': ' + err : ''}`);
  if (g) {
    const oQ = skyToLowJS(u.uCloudSteer, cam), sunQ = skyToLowJS(u.uCloudSteer, sun);
    let worst = [0, 0, 0, 0], hits = 0, n = 0;
    for (let i = 0; i < 60; i++) {
      const dir = aim(F, rnd() * 2 * Math.PI, (-25 + 22 * rnd()) * D), dQ = skyToLowJS(u.uCloudSteer, dir);
      const a = g.fn.hullSight(cam, dir, oQ, dQ, sunQ, sun, HULL.NEAR, REACH, PX, HULL.STEPS, [0, 3000, 7500]), b = hullSightJS(ctx, cam, dir, HULL.NEAR, REACH, PX);
      n++;
      if (b[3] > 0.3) hits++;
      // (compared as the picture is read: the alpha, and what is divided by it where there is any)
      const da = Math.abs(a[3] - b[3]);
      const ds = b[3] > 0.2 && a[3] > 0.2 ? Math.abs(a[0] / a[3] - b[0] / b[3]) : 0, dy = b[3] > 0.2 && a[3] > 0.2 ? Math.abs(a[1] / a[3] - b[1] / b[3]) : 0, dt = b[3] > 0.2 && a[3] > 0.2 ? Math.abs(a[2] / a[3] - b[2] / b[3]) : 0;
      worst = [Math.max(worst[0], ds), Math.max(worst[1], dy), Math.max(worst[2], dt), Math.max(worst[3], da)];
    }
    check(hits >= 8 && worst[0] < 0.06 && worst[1] < 0.02 && worst[2] < 25 && worst[3] < 0.06, `the shader's line of sight is its twin's on ${n} lines (${hits} on cloud): the tone within ${worst[0].toFixed(3)}, the height ${worst[1].toFixed(4)}, the distance ${worst[2].toFixed(1)} m, the edge's ramp ${worst[3].toFixed(3)}`);
  }
}

// ---- 1b. ... and under a front's sheets the surface is the heaps' alone -----------------------
{
  const t2 = tWeather(33), snap2 = prod.snapshot(Math.floor(t2 / 120) * 120), maps2 = { A: sampler2D(snap2.A, snap2.width, snap2.height, 4) };
  const rise2 = skyRiseOf(steer, t2), u2 = { uSkyLow: u.uSkyLow, uCloudSteer: steerQuat(steer.motion('low', t2)), uCloudRise: [rise2[0], rise2[1], rise2[2], 0] };
  const F2 = frame(-48.51554 * D, 48.64021 * D), cam2 = add([0, 0, 0], F2.up, R + 1500), sun2 = aim(F2, 300 * D, 12 * D), ctx2 = { maps: maps2, noise, u: u2, sun: sun2, reach: REACH };
  const g = runGlsl('uniform vec4 uCloud;\n' + SKY_FIELD_UNIFORMS_GLSL + SKY_FIELD_GLSL + HULL_GLSL, { uCloud: [0.5, 0, u.uSkyLow[0], REACH], uSkyLow: u2.uSkyLow, uCloudSteer: u2.uCloudSteer, uCloudRise: u2.uCloudRise, tWxA: maps2.A, tWxB: maps2.A, tWxC: maps2.A, tCloudNoise: noise, ...skyDistValues() });
  const oQ = skyToLowJS(u2.uCloudSteer, cam2), sunQ = skyToLowJS(u2.uCloudSteer, sun2);
  let worst = [0, 0, 0, 0], hits = 0, n = 0, inSheet = 0, onHeap = 0, bare = 0, hulls = 0, veiled = 0;
  const VEIL = BREAK === 'veil' ? null : { k: 0.08, z: [3000, 7500] };
  for (let i = 0; i < 80; i++) {
    const dir = aim(F2, rnd() * 2 * Math.PI, (2 + 30 * rnd()) * D);
    const tr = { steps: 0, reads: 0, trace: [] };
    const a = g.fn.hullSight(cam2, dir, oQ, skyToLowJS(u2.uCloudSteer, dir), sunQ, sun2, HULL.NEAR, REACH, PX, HULL.STEPS, [0.08, 3000, 7500]), b = hullSightJS(ctx2, cam2, dir, HULL.NEAR, REACH, PX, tr, HULL.STEPS, VEIL);
    for (const h of tr.trace) { hulls++; if (h.veil > 0.5) veiled++; }
    n++;
    const both = a[3] > 0.2 && b[3] > 0.2;
    worst = [Math.max(worst[0], both ? Math.abs(a[0] / a[3] - b[0] / b[3]) : 0), Math.max(worst[1], both ? Math.abs(a[1] / a[3] - b[1] / b[3]) : 0), Math.max(worst[2], both ? Math.abs(a[2] / a[3] - b[2] / b[3]) : 0), Math.max(worst[3], Math.abs(a[3] - b[3]))];
    for (const h of tr.trace) if (h.alpha > 0.9) {
      // (where each hull stands: is there a heap there, and what of a sheet?)
      hits++;
      const m = hullLowJS(maps2, noise, u2, add(cam2, dir, h.th + 15), true, REACH, h.th);
      if (m.heapG > 0) onHeap++; else bare++;
      if (m.sheet > 0.3) inSheet++;
    }
  }
  check(hits >= 10 && worst[0] < 0.06 && worst[1] < 0.02 && worst[2] < 40 && worst[3] < 0.06, `under a front's sheets the shader's line of sight is its twin's on ${n} lines (${hits} on a heap, ${inSheet} of them in a deck): the tone within ${worst[0].toFixed(3)}, the height ${worst[1].toFixed(4)}, the distance ${worst[2].toFixed(1)} m, the edge's ramp ${worst[3].toFixed(3)}`);
  // (a line that meets two hulls is held at their mean distance, which may stand between them)
  // A HEAP BEHIND A DECK is the deck's (--break veil): of the hulls found under the front, those with a deck's sheet in front of them are faded by it
  check(veiled >= 3, `a heap behind a deck is veiled by it: of ${hulls} hulls found under the front, ${veiled} have over half of the line of sight taken by the sheet in front of them`);
  check(bare <= 0.1 * hits && !/skySheetAt/.test(HULL_GLSL), `the surface is the heaps' alone: the hulls found stand on heaps (${onHeap} of ${hits}; the rest are two hulls' mean), and its rule asks nothing of a sheet`);
}

// ---- 2. the search does not step over a heap ------------------------------------------------
{
  let inside = 0, miss = 0, late = 0, clear = 0, extra = 0, steps = 0, reads = 0, lines = 0;
  const bounds = hullBoundsJS([snap], LAT, LON, REACH * 1.1, R);     // (between the layer's bounds, as the game's march is)
  for (let j = 0; j < 30; j++) for (let i = 0; i < 64; i++) {
    const dir = aim(F, (i / 64) * 2 * Math.PI, (-28 + 30 * (j + 0.5) / 30) * D), count = { steps: 0, reads: 0 };
    const st = hullStretchJS(cam, dir, R + bounds.base, R + bounds.top, HULL.NEAR, REACH);
    const c = st ? hullSightJS(ctx, cam, dir, st[0], st[1], PX, count) : [0, 0, 0, 0], dist = c[3] > 0.02 ? c[2] / c[3] : 0;
    steps += count.steps; reads += count.reads; lines++;
    // (the reference: a march in 10 m steps. "Well inside a heap": in cloud for twice the edge's ramp
    // at that distance without a break, and deep in it somewhere on the way)
    let ref = 0, deepest = 0, any = false, well = false;
    for (let tt = HULL.NEAR; tt < REACH && !well; tt += 10) {
      const m = hullLowJS(maps, noise, u, add(cam, dir, tt), true, REACH, tt), g = m.depth > 300 ? m.heapG : 0;     // (a speck some tens of metres deep at the cover's edge is no heap)
      if (m.g > 0) any = true;                // (a sheet's slab is cloud too, as far as "meets no cloud" goes)
      if (g > 0) { if (!ref) ref = tt; if (g > deepest) deepest = g; well = deepest > 0.6 && tt - ref >= 2 * Math.min(Math.max(HULL.RIM_PX * PX * ref, HULL.RIM_MIN), HULL.RIM_MAX); } else { ref = 0; deepest = 0; }
    }
    if (!well) deepest = 0;
    if (deepest > 0.6) { inside++; if (c[3] < HULL.CUT1) miss++; else if (dist > ref + Math.max(80, 0.03 * ref)) late++; }
    if (!any) { clear++; if (c[3] > HULL.CUT0) extra++; }
  }
  check(inside > 80 && miss + late <= 0.03 * inside && extra === 0, `of ${inside} lines of sight that go well inside a heap, ${miss} are not drawn and ${late} found late (3 % allowed); of ${clear} that meet no cloud, ${extra} drawn`);
  check(steps / lines < HULL.STEPS * 0.75, `a line of sight takes ${(steps / lines).toFixed(1)} steps and ${(reads / lines).toFixed(0)} texture reads on average from 4.5 km, among the heaps (the most allowed ${HULL.STEPS} steps)`);
}

// ---- 3. the same place from two eyes ---------------------------------------------------------
{
  // an eye, a line of sight that finds a hull; then a second eye some hundreds of metres off,
  // looking at that very place: it must find it there, and in the same tone
  let n = 0, worstT = 0, flips = 0, worstS = 0;
  for (let i = 0; i < 400 && n < 60; i++) {
    const dir = aim(F, rnd() * 2 * Math.PI, (-22 + 16 * rnd()) * D);
    const c = hullSightJS(ctx, cam, dir, HULL.NEAR, REACH, PX);
    if (c[3] < 0.98) continue;
    const dist = c[2] / c[3], place = add(cam, dir, dist);
    // (the second eye: back along the line a little and well to the side and up: the hull faces it too, or nearly)
    let eye2 = add(add(cam, F.east, 300 * (rnd() - 0.5)), F.north, 300 * (rnd() - 0.5)); eye2 = add(eye2, F.up, 150 * rnd());
    const d2 = norm([place[0] - eye2[0], place[1] - eye2[1], place[2] - eye2[2]]), want = Math.hypot(place[0] - eye2[0], place[1] - eye2[1], place[2] - eye2[2]);
    const ctx2 = BREAK === 'eye' ? { ...ctx, sun: norm(add(sun, d2, 0.8)) } : ctx;     // (--break eye: a tone that takes the line of sight into account)
    const c2 = hullSightJS(ctx2, eye2, d2, HULL.NEAR, REACH, PX);
    if (c2[3] < 0.98) continue;
    const got = c2[2] / c2[3];
    if (Math.abs(got - want) > 120) continue;       // (another bulge stands in the second eye's way: another place)
    n++;
    worstT = Math.max(worstT, Math.abs(got - want));
    const s1 = c[0] / c[3], s2 = c2[0] / c2[3];
    worstS = Math.max(worstS, Math.abs(s1 - s2));
    if (hullTurnJS(s1) > 0.5 !== hullTurnJS(s2) > 0.5 && Math.abs(s1 - s2) > 0.25) flips++;
  }
  check(n >= 30 && flips <= 0.05 * n, `a place on a heap seen from two eyes some hundreds of metres apart is the same tone: ${flips} of ${n} places change sides (found within ${worstT.toFixed(0)} m of each other; the tone before its turn differs by ${worstS.toFixed(2)} at most)`);
}

// ---- 4. the layer's bounds are never inside a heap -------------------------------------------
{
  // the field's own top and base at a place, as the shader reads the maps
  const topAt = (lat, lon) => { const f = frame(lat, lon), a = maps.A.sample([Math.atan2(f.up[1], f.up[0]) / (2 * Math.PI), Math.acos(f.up[2]) / Math.PI]), L = skyLowOfJS(a); L.push(skyLowSheetDepthJS(a)); return Math.max(L[0], L[1]) < 0.01 ? null : L; };
  // (as they were: the lowest base and the highest top among 49 looks 5.9 km apart round the traveller, a step of margin)
  const looks = (lat, lon) => {
    let lo = Infinity, hi = -Infinity;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const la = lat + j * REACH / 3 * 1.1 / R, lo2 = lon + i * REACH / 3 * 1.1 / R / Math.cos(lat), L = skyLowJS(maps, frame(la, lo2).up);
      if (L[2] < lo) lo = L[2];
      if (L[3] > hi) hi = L[3];
    }
    return { base: Math.floor((lo - 250) / 250) * 250, top: Math.ceil((hi + 250) / 250) * 250 };
  };
  let eyes = 0, over = 0, worst = 0, under = 0, none = 0, sheetOut = 0;
  for (let e = 0; e < 400; e++) {
    const lat = LAT + (rnd() - 0.5) * 0.5, lon = LON + (rnd() - 0.5) * 0.8;
    const b = BREAK === 'looks' ? looks(lat, lon) : hullBoundsJS([snap], lat, lon, REACH * 1.1, R);
    eyes++;
    for (let k = 0; k < 150; k++) {
      const rr = REACH * Math.sqrt(rnd()), az = rnd() * 2 * Math.PI;
      const L = topAt(lat + rr * Math.cos(az) / R, lon + rr * Math.sin(az) / R / Math.cos(lat));
      if (!L) continue;
      if (!b) { none++; continue; }
      if (L[3] > b.top + 1) { over++; worst = Math.max(worst, L[3] - b.top); }
      if (L[2] < b.base - 1) under++;
      // (and the sheets' own slab, which the slices that march the sheets are bounded by)
      if (BREAK !== 'looks' && L[1] > 0.02 && (L[2] < b.sheetBase - 1 || L[2] + Math.min(1.12 * L[4], L[3] - L[2]) > b.sheetTop + 1)) sheetOut++;
    }
  }
  check(over === 0 && under === 0 && none === 0 && sheetOut === 0, `at ${eyes} eyes, no low cloud within reach stands over the bounds' top or under their base (${over} places over, by ${worst.toFixed(0)} m at most; ${under} under; ${none} with no bounds at all), and no sheet outside the sheets' own slab (${sheetOut})`);
}

// ---- 5. whole steps --------------------------------------------------------------------------
{
  let bad = 0, n = 0, worst = 0;
  for (let i = 0; i < 2000; i++) {
    const want = 2 + 14 * rnd(), a = 900 * rnd(), L = 50 + 4000 * rnd();
    const ns = BREAK === 'steps' ? Math.max(want, 2) : marchStepsJS(want);
    // (the loop of the march: i < ns, t = a + L (i + 0.5 + jitter) / ns, dt = L / ns)
    let sum = 0, last = 0;
    for (let k = 0; k < 16; k++) { if (k >= ns) break; sum += L / ns; last = a + L * (k + 0.5 + 0.5) / ns; }
    n++;
    if (Math.abs(sum - L) > 1e-6 * L || last > a + L + 1e-6) bad++;
    worst = Math.max(worst, Math.abs(sum - L) / L);
  }
  check(bad === 0, `a stretch's steps add up to the stretch and none lands beyond its end, at ${n} step counts (${bad} do not; the sum is off by ${(100 * worst).toFixed(0)} % at most)`);
  // ONE MARCH A RAY: the march's three stretches (the layer up to the first cell, the cell, the
  // layer after it), replayed with the ends as the shader sets them: with no cell on the ray the
  // stretches must add up to the ray's stretch ONCE. (--break twice: the cell's end at minus
  // infinity when there is none, as it was: the whole stretch a second time.)
  {
    const src = fs.readFileSync(new URL('../src/sky/cloudVolume.js', import.meta.url), 'utf8');
    const m = src.match(/float c0 = gCells > 0 \? gCellT\[0\]\.x : (-?1e30), c1 = gCells > 0 \? gCellT\[0\]\.y : (-?1e30);/);
    const none0 = m ? Number(m[1]) : NaN, none1 = BREAK === 'twice' ? -1e30 : m ? Number(m[2]) : NaN;
    const total = (mA, mB, cell) => {
      const c0 = cell ? cell[0] : none0, c1 = cell ? cell[1] : none1;
      let sum = 0;
      for (let seg = 0; seg < 3; seg++) { const a = seg === 0 ? mA : seg === 1 ? Math.max(mA, c0) : Math.max(mA, c1), b = seg === 0 ? Math.min(mB, c0) : seg === 1 ? Math.min(mB, c1) : mB; if (b > a) sum += b - a; }
      return sum;
    };
    const plain = total(300, 900, null), withCell = total(300, 900, [500, 700]);
    check(!!m && Math.abs(plain - 600) < 1e-9 && Math.abs(withCell - 600) < 1e-9, `a ray is marched once: its three stretches add up to ${plain} m of a 600 m stretch with no cell on it, ${withCell} m with one`);
  }
  const march = fs.readFileSync(new URL('../src/sky/cloudVolume.js', import.meta.url), 'utf8');
  check(/ns = marchSteps\(/.test(march) && !/ns = max\(ns, 2\.0\);/.test(march), "the march takes its step counts through marchSteps()");
}

// ---- 6. a rain shaft's streaks hang down the place's own vertical ----------------------------
{
  // two places one over the other must read the noise along the local vertical, close together
  // (a streak is long downward); two places side by side at one height, far apart (fine across).
  // (--break streak: stretched along the pattern's third axis, as it was)
  const rn = R * u.uSkyLow[0], upQ = skyToLowJS(u.uCloudSteer, F.up), eQ = skyToLowJS(u.uCloudSteer, F.east);
  const old = (p) => { const q = skyToLowJS(u.uCloudSteer, p).map((x) => x * u.uSkyLow[0]); return [q[0] * 15.3, q[1] * 15.3, q[2] * 1.7]; };
  const now = (p) => { const l = Math.hypot(p[0], p[1], p[2]); return shaftStreakQJS(skyToLowJS(u.uCloudSteer, [p[0] / l, p[1] / l, p[2] / l]), rn, (l - R) * u.uSkyLow[0], 0); };
  const at = BREAK === 'streak' ? old : now;
  const base = add([0, 0, 0], F.up, R + 800), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const down = d(at(base), at(add(base, F.up, 100))), across = d(at(base), at(add(base, F.east, 100)));
  check(across > 5 * down, `a shaft's streaks are fine across and long down the place's own vertical: 100 m up moves the reading ${down.toFixed(3)} of the noise's period, 100 m sideways ${across.toFixed(3)} (${(across / down).toFixed(1)} times)`);
  const march = fs.readFileSync(new URL('../src/sky/cloudVolume.js', import.meta.url), 'utf8');
  check(/shaftStreakQ\(normalize\(gCamQ \+ gDirQ \* tS\)/.test(march) && !/vec3\(15\.3, 15\.3, 1\.7\)/.test(march), 'the march reads the streaks by shaftStreakQ, at a place of the world');
}

// ---- 7. a slice of the sheets is laid where its cloud stands --------------------------------
// (The three slices behind the surface's tile are sheets, each once laid flat where its slice
// begins: a front's deck 12 km off was drawn over mountains 8 km off. --break bent lays them flat.)
{
  const t2 = tWeather(33), snap2 = prod.snapshot(Math.floor(t2 / 120) * 120);
  const maps2 = { A: sampler2D(snap2.A, snap2.width, snap2.height, 4), B: sampler2D(snap2.B, snap2.width, snap2.height, 4) };
  const rise2 = skyRiseOf(steer, t2), u2 = { uSkyLow: u.uSkyLow, uCloudSteer: steerQuat(steer.motion('low', t2)), uCloudRise: [rise2[0], rise2[1], rise2[2], 0] };
  const F2 = frame(-48.51554 * D, 48.64021 * D), cam2 = add([0, 0, 0], F2.up, R + 1625);
  const g = runGlsl('uniform sampler2D tWxA, tWxB;\n' + FIELD_GLSL + SHEET_STAND_GLSL, { tWxA: maps2.A, tWxB: maps2.B });
  const stand = (dir, a, b, rain) => (BREAK === 'bent' ? a : sheetStandJS(maps2, R, cam2, dir, a, b, rain));
  let worst = 0, n = 0, far = 0, early = 0, late = 0, out = 0;
  for (let i = 0; i < 160; i++) {
    const dir = aim(F2, rnd() * 2 * Math.PI, (1 + 24 * rnd()) * D);
    for (const [a, b] of [[900, 3000], [3000, 7500], [7500, REACH]]) {
      const js = sheetStandJS(maps2, R, cam2, dir, a, b, true), gl = g.fn.sheetStand(cam2, dir, a, b, R, true);
      worst = Math.max(worst, Math.abs(js - gl)); n++;
      // where the shared rule's own cloud first stands in this slice, by 25 m steps
      // (the sheets' own cloud: these slices march no heap; where its sum passes the same measure)
      let first = 0, sum = 0;
      for (let tt = a; tt < b; tt += 25) {
        const pp = add(cam2, dir, tt), d = skyLowDensityJS(maps2, noise, u2, pp);
        if (d > 0.01 && !(hullLowJS(maps2, noise, u2, pp, true, REACH, tt).g > 0)) sum += d * 25 * BENT_K;
        if (sum >= 0.3) { first = tt; break; }
      }
      const look = (b - a) / BENT_LOOKS, s = stand(dir, a, b, false);
      if (!(s >= a && s <= b)) out++;
      if (first > a + 2 * look) { far++; if (s < first - 2 * look) early++; if (s > first + look) late++; }
    }
  }
  check(worst < 5, `the bent sheet's rule in GLSL is its twin on ${n} stretches (within ${worst.toFixed(2)} m)`);
  // ... and it moves smoothly as the eye does: a sheet whose distance jumped would pop over a ridge.
  // (--break jump: the distance snapped to whole looks, as its first form had it)
  // (Eight samples of its own, seeded 1..8, after the shared generator's: it once passed by the luck of
  // the one sample the sections before it left, and failed on four of these eight.)
  {
    let most = 0, steps = 0;
    const keep = seed;
    for (let i = 0; i < 480; i++) {
      if (i % 60 === 0) seed = i / 60 + 1;
      const dir = aim(F2, rnd() * 2 * Math.PI, (1 + 24 * rnd()) * D), go = aim(F2, rnd() * 2 * Math.PI, 0);
      const [a, b] = [[900, 3000], [3000, 7500], [7500, REACH]][i % 3], look = (b - a) / BENT_LOOKS;
      let last = null, lastA = 0;
      const seen = { a: 0 };
      for (let k = 0; k < 40; k++) {
        let s = sheetStandJS(maps2, R, add(cam2, go, 5 * k), dir, a, b, true, seen);
        if (BREAK === 'jump') s = a + Math.round((s - a) / look) * look;
        // (where the slice shows anything: a sheet that takes under a twentieth of the line of sight may stand where it likes)
        if (last !== null && seen.a > 0.05 && lastA > 0.05) { most = Math.max(most, Math.abs(s - last) / look); steps++; }
        last = s; lastA = seen.a;
      }
    }
    seed = keep;
    check(most < 0.2, `a bent sheet's distance moves smoothly with the eye: over ${steps} steps of 5 m (eight samples), at most ${most.toFixed(3)} of a look's length a step`);
  }
  // WHICH SLICES A SHEET CAN STAND IN (hullBoundsJS's rings): a slice the rings call empty is neither
  // marched nor laid, so no sheet's cloud may be found in one (--break rings: asked for an eye 6 km off)
  {
    let dry = 0, wrong = 0, eyes = 0, wetN = 0, wetHit = 0, rainHit = 0, rainWrong = 0;
    const mapsB = sampler2D(snap.B, snap.width, snap.height, 4);
    for (let e = 0; e < 120; e++) {
      const la = LAT + (rnd() - 0.5) * 6 * D, lo = LON + (rnd() - 0.5) * 8 * D, alt = 500 + 5000 * rnd(), Fe = frame(la, lo), eye = add([0, 0, 0], Fe.up, R + alt);
      const z = [900, 3000, 7500, REACH], rings = { alt, z, go: 300, wet: [false, false, false], rain: [false, false, false] };
      hullBoundsJS([snap], la + (BREAK === 'rings' ? 6000 / R : 0), lo, REACH * 1.1 + 300, R, rings);
      eyes++;
      // (the eye may have gone 300 m since the rings were asked)
      const eye2 = add(add(eye, aim(Fe, rnd() * 2 * Math.PI, 0), 300 * rnd()), Fe.up, 300 * (rnd() - 0.5));
      for (let i = 0; i < 40; i++) {
        const dir = aim(Fe, rnd() * 2 * Math.PI, (-30 + 60 * rnd()) * D);
        for (let k = 0; k < 3; k++) {
          let hit = false;
          for (let tt = z[k] + 50; tt < z[k + 1] && !hit; tt += 150) {
            const m = hullLowJS(maps, noise, u, add(eye2, dir, tt), false, REACH, tt);
            hit = m.sheet > 0.03 && m.yL > 0 && m.yL < m.share * 0.8;
          }
          if (rings.wet[k]) { wetN++; if (hit) wetHit++; } else { dry++; if (hit) wrong++; }
          // (and the rain: under a base, where the field's B map says it rains)
          let wetHere = false;
          for (let tt = z[k] + 50; tt < z[k + 1] && !wetHere; tt += 150) {
            const pp = add(eye2, dir, tt), rr = Math.hypot(pp[0], pp[1], pp[2]), up = pp.map((x) => x / rr);
            const uv = [Math.atan2(up[1], up[0]) / (2 * Math.PI), Math.acos(up[2]) / Math.PI];
            wetHere = Math.pow(2, mapsB.sample(uv)[2] * 255 / ENC.RAIN_K) - 1 > 0.05 && rr - R < maps.A.sample(uv)[2] * 255 * ENC.BASE_STEP && rr > R;
          }
          if (rings.rain[k]) { if (wetHere) rainHit++; } else if (wetHere) rainWrong++;
        }
      }
    }
    check(dry >= 200 && wetHit >= 50 && wrong === 0 && rainWrong === 0, `a slice the rings call empty holds no sheet: ${dry} stretches of empty slices from ${eyes} eyes on a fair morning (${wetHit} of the ${wetN} stretches of slices that may hold one do meet a sheet), ${wrong} with a sheet's cloud on them; rain met on ${rainHit} stretches of slices that may hold it and on ${rainWrong} of those called dry`);
  }
  check(far >= 30 && early <= 0.2 * far && late <= 0.1 * far && out === 0, `a slice whose cloud begins well inside it is laid there, not where the slice begins: of ${far} such stretches under the front, ${early} are laid over two looks too near and ${late} over a look too far (a fifth and a tenth allowed); none outside its slice`);
}

console.log(failed ? `heap-hull-test: ${failed} FAILED` : 'heap-hull-test: all passed');
process.exit(failed ? 1 : 0);
