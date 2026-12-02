// The powers' marks on the clouds (src/sky/powerSky.js; the shared rule's SKY_DIST in
// src/sky/skyGlsl.js), without a browser:
//  1. The marks' GLSL (SKY_DISTURB_GLSL, run by scripts/lib/glslRun.mjs in 32-bit floats) is its JS
//     twin: every kind's signed distance, what a place keeps, the swirl, a line of sight's choice of
//     marks and the share of a stretch of it inside the gaps.
//  2. A line of sight takes every mark it passes within the margin of (a march of the line in 10 m
//     steps finds none it left out), and the share of a stretch in a gap is what that march finds.
//  3. A HOLE TAKES THE CLOUD OUT OF THE ONE RULE, every reader alike: the field's cloud
//     (skyLowDensity), the surface's search (hullSight: no heap found inside the hole's column, and
//     a heap cut by its wall found on the wall) and the shade on the land (skyShade), GLSL and JS;
//     none inside it, all of it far outside it. The march takes its steps' share outside the gaps,
//     its look toward the Sun and its storm cells too (its own text), the far shell, the upper shells,
//     the anvils and the fog their place's keep, and the shade atlas is drawn again when a mark moves.
//  4. A cut through every layer: no cloud on its plane from the ground to the high layer, all of it a
//     little way off the plane; a level cut only in its own slab.
//  5. A swirl turns the pattern round its axis, keeps every place's distance from it, does nothing
//     outside its radius, and the surface's search finds the turned heaps inside it and steps over
//     none (its steps shortened by the swirl's stretch, with twice the steps for such a line: the
//     GLSL's own text; --break swirl has the search read the heaps unturned).
//  6. The weather at the traveller (PowerSky.twinHere): under a hole no rain, no snow, no storm's
//     darkness, no overcast, no fog at the eye; far from it all as it was; the sky system asks it.
//  7. The pool: a mark opens, stays, closes and goes; the list never holds more than SKY_DIST.MAX;
//     end(); the governor's step (the THIN nearest, no lattice, no swirl); the shade atlas told
//     (SKY_DIST_STATE.version) when a shadow moves and not while nothing does; the clouds a power
//     makes handed to the sky system first, with their tints in their slots; glows from the camera.
//  8. The sky's programs fit a phone with the marks in: uniform vectors and textures a stage, as an
//     upper bound read from their text (the page counts the linked program: scripts/lib/glLimits.mjs).
//   node scripts/power-sky-test.mjs [--break disc|select|share|hole|swirl|twin|pack|version|budget|march]
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { havenProducer, tWeather } from './sky-scan.mjs';
import { sampler2D, sampler3D } from './lib/glslSamplers.mjs';
import { runGlsl } from './lib/glslRun.mjs';
import { PHONE } from './lib/glLimits.mjs';
import { cloudNoiseData } from '../src/sky/cloudNoiseData.js';
import {
  SKY_FIELD_GLSL, SKY_FIELD_UNIFORMS_GLSL, SKY_UNIFORMS, SKY_DIST, SKY_DIST_STATE, SKY_MID_H, SKY_HIGH_H, SKY_POWER_GLSL,
  steerQuat, skyRiseOf, skyToLowJS, skyFromLowJS, skyGapJS, skyKeepJS, skyGapSDJS, skySwirlJS, skySelectJS, skyGapShareJS, skyTubeSpanJS,
  skyLowDensityJS, skyShadeJS, skyDistValues, skyKeepPJS, skyLowJS,
} from '../src/sky/skyGlsl.js';
import { HULL, HULL_GLSL, hullLowJS, hullSightJS, hullBoundsJS, hullStretchJS } from '../src/sky/heapHull.js';
import { Steer } from '../src/weather/sky/steer.js';
import { PowerSky, POWER_SKY } from '../src/sky/powerSky.js';
import { SkySystem } from '../src/sky/skySystem.js';
import { CloudVolume } from '../src/sky/cloudVolume.js';
import { CloudLayer } from '../src/sky/clouds.js';
import { UpperClouds } from '../src/sky/upperClouds.js';
import { FogSheet } from '../src/sky/fogSheet.js';
import { CloudShade } from '../src/sky/cloudShade.js';
import { CELL_MAX, cellGeometry, setCellUniforms } from '../src/weather/sky/cellShape.js';
import haven from '../src/worlds/haven.js';

const BREAK = (() => { const i = process.argv.indexOf('--break'); return i > 0 ? process.argv[i + 1] : ''; })();
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const D = Math.PI / 180, R = haven.radius, REACH = haven.clouds.volume.reach, SCALE = haven.clouds.volume.scale;
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const frame = (lat, lon) => ({ up: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], east: [-Math.sin(lon), Math.cos(lon), 0], north: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)] });
const aim = (f, az, el) => norm(add(add(add([0, 0, 0], f.north, Math.cos(az) * Math.cos(el)), f.east, Math.sin(az) * Math.cos(el)), f.up, Math.sin(el)));
// a place `e` m east, `n` m north of the frame's foot, h m over the sea
const place = (f, e, n, h) => { const d = norm(add(add(f.up, f.east, e / R), f.north, n / R)); return [d[0] * (R + h), d[1] * (R + h), d[2] * (R + h)]; };
let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// the field, the noise and the steering of the heap-hull test's hour and place (heaps all round)
const t = tWeather(4), prod = havenProducer(null), snap = prod.snapshot(Math.floor(t / 120) * 120);
const maps = { A: sampler2D(snap.A, snap.width, snap.height, 4), B: sampler2D(snap.B, snap.width, snap.height, 4) };
const noise = sampler3D(cloudNoiseData(64), 64, 2);
const steer = new Steer(haven.weather, R), rise = skyRiseOf(steer, t), Q = steerQuat(steer.motion('low', t));
const LAT = -48.54992 * D, LON = 49.05567 * D, F = frame(LAT, LON), cam = add([0, 0, 0], F.up, R + 4500);
const sun = aim(F, 20 * D, 40 * D), PX = 2 * Math.tan(30 * D) / 129;
SKY_UNIFORMS.uCloudSteer.value.set(Q);
const base = { uSkyLow: [1 / SCALE, R, haven.clouds.shadow, 1], uCloudSteer: Array.from(Q), uCloudRise: [rise[0], rise[1], rise[2], 0] };
const uOf = (ps) => ({ ...base, uSkyDist: Float32Array.from(SKY_UNIFORMS.uSkyDist.value), uSkyDistN: Float32Array.from(SKY_UNIFORMS.uSkyDistN.value) });
const glslU = (u) => ({ ...u, tWxA: maps.A, tWxB: maps.B, tWxC: sampler2D(snap.C, snap.cWidth, snap.cHeight, 2), tCloudNoise: noise, uCloud: [0.5, 0, u.uSkyLow[0], REACH] });
// (--break disc: a disc's signed distance taken by the ring's rule, which is nought on its axis)
// (--break swirl: the surface's search reads the heaps unturned, where the march and the shells turn them)
const breakText = (s) => (BREAK === 'disc' ? s.replace('b.x > 0.0 ? max(b.x - dA, dA - a.w) : dA - a.w', 'max(b.x - dA, dA - a.w)') : BREAK === 'swirl' ? s.replace('q = skySwirl(q, uCloud.z); }', '}') : s);
const SRC = breakText(SKY_FIELD_UNIFORMS_GLSL + SKY_FIELD_GLSL + HULL_GLSL);
// (each probe begins as a shader does, with every mark taken: the runner keeps a shader's
// variables from one call to the next, and select() and share() set the mask)
const ALL = SKY_DIST.ALL.toFixed(1);
const PROBES = `
vec2 gap(float k, vec3 pl) { return skyGap(int(k), pl); }
float keepL(vec3 pl) { gSkyMask = ${ALL}; return skyKeepL(pl); }
float keepP(vec3 p) { gSkyMask = ${ALL}; return skyKeepP(p); }
float sd(vec3 pl) { gSkyMask = ${ALL}; return skyGapSD(pl); }
vec4 swirl(vec3 q, float s) { gSkyMask = ${ALL}; vec3 r = skySwirl(q, s); return vec4(r, gSkyStretch); }
float swirlNear(vec3 q, float s) { gSkyMask = ${ALL}; vec3 r = skySwirl(q, s); return gSkyNear; }
float select(vec3 o, vec3 d, float t0, float t1, float m) { skySelect(o, d, t0, t1, m); return gSkyMask; }
float share(vec3 o, vec3 d, float a, float b, float mask) { gSkyMask = mask; return skyGapShare(o, d, a, b); }
float density(vec3 p) { gSkyMask = ${ALL}; return skyLowDensity(p); }
vec4 shade(vec3 p, vec3 s) { gSkyMask = ${ALL}; return skyShade(p, s); }
vec4 hullSightAll(vec3 o, vec3 dir, vec3 oQ, vec3 dQ, vec3 sunQ, vec3 sun, float a, float b, float px, float budget, vec3 veil) { gSkyMask = ${ALL}; return hullSight(o, dir, oQ, dQ, sunQ, sun, a, b, px, budget, veil); }`;
const runAll = (u) => runGlsl('uniform vec4 uCloud;\n' + SRC + PROBES, glslU(u));
// the share of [a, b] a 1 m march finds in mark k's own gap
const marchShare = (dist, o, d, a, b, k) => { let n = 0, inn = 0; for (let x = a + 0.5; x < b; x += 1) { n++; if (skyGapJS(dist, k, add(o, d, x))[0] < 0) inn++; } return n ? inn / n : 0; };

// ---- the marks for checks 1 and 2: one of each kind round the place, all of them open ---------------
const ps = new PowerSky(null);
ps.setWorld(haven);
const P1 = place(F, 3000, 2000, 0), P2 = place(F, -6000, 5000, 0), P4 = place(F, 9000, -7000, 0), P5 = place(F, -8000, -9000, 0);
const A3 = place(F, -15000, -2000, 1200), B3 = place(F, 15000, 3000, 1200);
ps.hole({ at: P1, radius: 1500, grow: 0.5 });
ps.hole({ at: P2, radius: 2200, inner: 900, grow: 0.5 });
ps.cut({ a: A3, b: B3, halfWidth: 180, grow: 0.5 });
ps.lattice({ at: P4, radius: 3000, period: 700, halfWidth: 90, grow: 0.5 });
ps.swirl({ at: P5, radius: 4000, spin: 0.8, grow: 0.5 });
for (let i = 0; i < 20; i++) ps.update(0.1, 0.1 * i, { R });
const U1 = uOf(), DIST1 = { uSkyDist: U1.uSkyDist, uSkyDistN: U1.uSkyDistN };

// ---- 1. the GLSL is its JS twin -------------------------------------------------------------------
let G1 = null;
{
  let err = '';
  try { G1 = runAll(U1); } catch (e) { err = e.message; }
  check(!!G1 && !SKY_FIELD_GLSL.includes('`') && !SKY_POWER_GLSL.includes('`'), `the marks' GLSL runs as GLSL ES 3 with the field's rule and the surface's${err ? ': ' + err : ''}`);
  if (G1) {
    const n = SKY_DIST.MAX, counts = Array.from(U1.uSkyDistN);
    let wSd = 0, wKeep = 0, wQ = 0, wSt = 0, wNear = 0, masks = 0, wShare = 0, inside = 0, np = 0;
    const near = [P1, P2, P4, P5, add(A3, norm(sub(B3, A3)), 15000 * rnd())];
    for (let i = 0; i < 400; i++) {
      // (half of them round the marks themselves)
      const c = near[i % near.length], f2 = frame(Math.asin(norm(c)[2]), Math.atan2(c[1], c[0]));
      const p = i % 2 ? place(F, (rnd() - 0.5) * 36000, (rnd() - 0.5) * 30000, 12000 * rnd() ** 2) : place(f2, (rnd() - 0.5) * 7000, (rnd() - 0.5) * 7000, 12000 * rnd() ** 2), pl = skyToLowJS(Q, p);
      for (let k = 0; k < counts[0] + counts[1] + counts[2]; k++) {
        const a = G1.fn.gap(k, pl), b = skyGapJS(DIST1, k, pl);
        if (b[0] < 1e8) wSd = Math.max(wSd, Math.abs(a[0] - b[0]) / Math.max(1, Math.abs(b[0]) * 1e-6 + 1)); if (b[0] < 0) inside++;
      }
      wKeep = Math.max(wKeep, Math.abs(G1.fn.keepL(pl) - skyKeepJS(DIST1, pl)), Math.abs(G1.fn.keepP(p) - skyKeepPJS(DIST1, Q, p)));
      const qn = pl.map((x) => x / SCALE), sw = {}, aq = G1.fn.swirl(qn, 1 / SCALE), bq = skySwirlJS(DIST1, qn, 1 / SCALE, undefined, sw);
      wQ = Math.max(wQ, len(sub(aq.slice(0, 3), bq))); wSt = Math.max(wSt, Math.abs(aq[3] - sw.stretch));
      const nearA = G1.fn.swirlNear(qn, 1 / SCALE); if (sw.near < 1e8) wNear = Math.max(wNear, Math.abs(nearA - sw.near));
      np++;
    }
    for (let i = 0; i < 200; i++) {
      const o = place(F, (rnd() - 0.5) * 30000, (rnd() - 0.5) * 30000, 600 + 9000 * rnd()), d = aim(F, 2 * Math.PI * rnd(), (-30 + 50 * rnd()) * D);
      const oL = skyToLowJS(Q, o), dL = skyToLowJS(Q, d), t0 = 300 * rnd(), t1 = t0 + 20000 * rnd();
      const ma = G1.fn.select(oL, dL, t0, t1, SKY_DIST.MARGIN), mb = skySelectJS(DIST1, oL, dL, t0, t1, SKY_DIST.MARGIN);
      if (ma !== mb) masks++;
      const a = t0 + (t1 - t0) * rnd() * 0.8, b = a + 50 + 900 * rnd();
      wShare = Math.max(wShare, Math.abs(G1.fn.share(oL, dL, a, b, mb) - skyGapShareJS(DIST1, oL, dL, a, b, mb)));
    }
    check(counts.join(',') === '2,1,1,1' && inside > 20, `the list as packed: 2 holes (a disc and a ring), a cut, a lattice and a swirl (${counts.join(', ')}), ${inside} of the places tried inside a gap`);
    check(wSd < 0.25 && wKeep < 0.01, `each mark's signed distance in the GLSL is its twin's within ${wSd.toFixed(3)} m at ${np} places, what a place keeps within ${wKeep.toFixed(4)}`);
    check(wQ < 2e-4 && wSt < 1e-4 && wNear < 0.5, `the swirl turns the pattern as its twin does: within ${wQ.toExponential(1)} noise units, its stretch within ${wSt.toExponential(1)}, the distance to its edge within ${wNear.toFixed(2)} m`);
    check(masks <= 2 && wShare < 0.005, `a line of sight's choice of marks is its twin's on ${200 - masks} of 200 lines, and the share of a stretch in the gaps within ${wShare.toFixed(4)}`);
    // review B3: one rule near and far: no reader takes the cloud as denser beside a cut (the march and the
    // heaps' surface cannot, so none does: keep never over 1)
    {
      const k = DIST1.uSkyDistN[0], D0 = DIST1.uSkyDist, o = k * 12, mid = [D0[o], D0[o + 1], D0[o + 2]], bl = Math.hypot(D0[o + 4], D0[o + 5], D0[o + 6]);
      const n = [D0[o + 4] / bl, D0[o + 5] / bl, D0[o + 6] / bl], hw = D0[o + 7];
      let lip = 0; for (let x = 0; x < hw + 600; x += 10) lip = Math.max(lip, skyKeepJS(DIST1, add(mid, n, x)), G1 ? G1.fn.keepL(add(mid, n, x)) : 0);
      check(lip <= 1 + 1e-6, `beside a fresh cut no reader keeps more than the cloud (at most ${lip.toFixed(3)}, GLSL and JS)`);
    }
    // the field's rule with every kind of mark in: its cloud and its shade, GLSL against JS
    let wD = 0, wS = 0, cut = 0, n2 = 0, wet = 0, changed = 0;
    const sunS = aim(F, 120 * D, 35 * D);
    for (let i = 0; i < 160; i++) {
      const c = near[i % near.length], f2 = frame(Math.asin(norm(c)[2]), Math.atan2(c[1], c[0]));
      // (a place inside the low layer there, by the field's own base and top)
      const e0 = (rnd() - 0.5) * 8000, n0 = (rnd() - 0.5) * 8000, L0 = skyLowJS(maps, norm(place(f2, e0, n0, 0)));
      const p = place(f2, e0, n0, L0[2] + (L0[3] - L0[2]) * rnd()), g0 = place(f2, (rnd() - 0.5) * 8000, (rnd() - 0.5) * 8000, 400);
      const dj = skyLowDensityJS(maps, noise, U1, p), d0 = skyLowDensityJS(maps, noise, base, p);
      wD = Math.max(wD, Math.abs(G1.fn.density(p) - dj)); if (d0 > 0.05 && dj < d0 - 0.05) cut++; if (d0 > 0.05) wet++;
      const sj = skyShadeJS(maps, noise, U1, g0, sunS), sg = G1.fn.shade(g0, sunS), s0 = skyShadeJS(maps, noise, base, g0, sunS);
      if (s0.some((x, k) => Math.abs(x - sj[k]) > 0.01)) changed++;
      wS = Math.max(wS, ...sg.map((x, k) => Math.abs(x - sj[k]))); n2++;
    }
    check(wD < 3e-3 && wS < 3e-3 && changed >= 20, `the field's rule with a hole, a ring, a cut, a lattice and a swirl in: its cloud (skyLowDensity) and its shade (skyShade) in the GLSL as their twins, within ${wD.toExponential(1)} and ${wS.toExponential(1)} at ${n2} places (${changed} shaded otherwise because of the marks; ${wet} in cloud, ${cut} of them in cloud the marks took)`);
  }
}

// ---- 2. a line of sight takes every mark near it, and the share of a stretch is what a march finds ---------
{
  let missed = 0, taken = 0, lines = 0, wShare = 0, shares = 0;
  const NK = DIST1.uSkyDistN[0] + DIST1.uSkyDistN[1] + DIST1.uSkyDistN[2], NS = DIST1.uSkyDistN[3];
  for (let i = 0; i < 120; i++) {
    const o = place(F, (rnd() - 0.5) * 24000, (rnd() - 0.5) * 24000, 500 + 6000 * rnd()), d = aim(F, 2 * Math.PI * rnd(), (-25 + 40 * rnd()) * D);
    const oL = skyToLowJS(Q, o), dL = skyToLowJS(Q, d), t0 = 200, t1 = 16000;
    // (--break select: the line takes the marks it crosses, without the margin)
    const mask = skySelectJS(DIST1, oL, dL, t0, t1, BREAK === 'select' ? 0 : SKY_DIST.MARGIN);
    lines++;
    for (let k = 0; k < NK + NS; k++) {
      // (a place of the line within 0.9 of the margin of the mark's gap - a swirl's radius - must have it taken)
      let near = false;
      for (let x = t0; x < t1 && !near; x += 10) {
        const pl = add(oL, dL, x);
        if (k < NK) near = skyGapJS(DIST1, k, pl)[0] < 0.9 * SKY_DIST.MARGIN;
        else { const a = [DIST1.uSkyDist[12 * k], DIST1.uSkyDist[12 * k + 1], DIST1.uSkyDist[12 * k + 2]], al = dot(pl, a); near = al > 0 && len(sub(pl, a.map((v) => v * al))) < DIST1.uSkyDist[12 * k + 3] + 0.9 * SKY_DIST.MARGIN; }
      }
      const has = Math.floor(mask / 2 ** k) % 2 === 1;
      if (near) { if (has) taken++; else missed++; }
    }
    // the share of a few stretches in each hole's and cut's own gap, against a 1 m march
    for (let s = 0; s < 12; s++) {
      const a = t0 + (t1 - t0 - 1200) * rnd(), b = a + 100 + 1000 * rnd();
      for (let k = 0; k < DIST1.uSkyDistN[0] + DIST1.uSkyDistN[1]; k++) {
        const want = marchShare(DIST1, oL, dL, a, b, k);
        if (want <= 0) continue;
        const got = BREAK === 'share' ? 0 : skyGapShareJS(DIST1, oL, dL, a, b, 2 ** k);
        wShare = Math.max(wShare, Math.abs(got - want)); shares++;
      }
    }
  }
  check(missed === 0 && taken > 30, `of the marks a line of sight passes within the margin of (${SKY_DIST.MARGIN} m), every one is taken: ${taken} taken, ${missed} left out, on ${lines} lines`);
  check(shares > 40 && wShare < 0.01, `the share of a march's step in a hole's or a cut's gap is what a march in 1 m steps finds, within ${wShare.toFixed(4)} on ${shares} stretches`);
}

// ---- 2b. a sword's cut closes unevenly: the cloud flows back in pockets along it, GLSL as its twin -------
{
  const ps2 = new PowerSky(null);
  ps2.setWorld(haven);
  const A = place(F, -20000, 0, 1500), B = place(F, 20000, 1000, 1500);
  const h = ps2.cut({ a: A, b: B, halfWidth: 300, life: 100, grow: 0.5 });
  // (the share of the line still open, along its middle, as it lives)
  const openShare = () => { const d = { uSkyDist: SKY_UNIFORMS.uSkyDist.value, uSkyDistN: SKY_UNIFORMS.uSkyDistN.value }; let o = 0, n = 0; for (let x = -18000; x <= 18000; x += 100) { n++; const p = place(F, x, 500 + 25 * x / 1000, 1500); if (skyGapJS(d, 0, skyToLowJS(Q, p))[0] < 0) o++; } return o / n; };
  const shares = [];
  for (let t = 0; t <= 100; t += 0.5) { ps2.update(0.5, t, { R }); if (Math.abs(t % 10) < 1e-9) shares.push(h.alive ? openShare() : 0); }
  check(shares[0] > 0.95 && shares.some((x) => x > 0.15 && x < 0.85) && shares[shares.length - 1] === 0 && !h.alive, `a cut closes in pockets: the share of its line still open every 10 s ${shares.map((x) => x.toFixed(2)).join(' ')} (whole at first, part open part closed, then gone within its life)`);
  // the twin at an age when it is uneven
  const ps3 = new PowerSky(null); ps3.setWorld(haven);
  ps3.cut({ a: A, b: B, halfWidth: 300, life: 100, grow: 0.5 });
  for (let t = 0; t < 55; t += 0.5) ps3.update(0.5, t, { R });
  const U3 = uOf(), D3 = { uSkyDist: U3.uSkyDist, uSkyDistN: U3.uSkyDistN }, bl = Math.hypot(U3.uSkyDist[4], U3.uSkyDist[5], U3.uSkyDist[6]);
  let G3 = null; try { G3 = runAll(U3); } catch (e) { console.log(e.message); }
  let wSd = 0, wKeep = 0;
  if (G3) for (let i = 0; i < 300; i++) {
    const p = place(F, (rnd() - 0.5) * 40000, (rnd() - 0.5) * 3000, 600 + 3000 * rnd()), pl = skyToLowJS(Q, p);
    const a = G3.fn.gap(0, pl), b = skyGapJS(D3, 0, pl);
    wSd = Math.max(wSd, Math.abs(a[0] - b[0])); wKeep = Math.max(wKeep, Math.abs(G3.fn.keepL(pl) - skyKeepJS(D3, pl)));
  }
  check(!!G3 && bl > 1.3 && wSd < 0.25 && wKeep < 0.01, `... its waves (|n| = ${bl.toFixed(2)}) in the GLSL as in its twin: the signed distance within ${wSd.toFixed(3)} m, what a place keeps within ${wKeep.toFixed(4)} at 300 places`);
  // the signed distance is never more than the truth (the surface's search steps by it): against a 1 m search for the gap
  let over = 0;
  for (let i = 0; i < 200; i++) {
    const p = skyToLowJS(Q, place(F, (rnd() - 0.5) * 36000, (rnd() - 0.5) * 2000, 1500)), sd = skyGapJS(D3, 0, p)[0];
    if (!(sd > 2 && sd < 600)) continue;
    // (the nearest place inside the gap, along its thin axis and along the line, in 1 m steps)
    const n = [U3.uSkyDist[4] / bl, U3.uSkyDist[5] / bl, U3.uSkyDist[6] / bl], l = [U3.uSkyDist[8], U3.uSkyDist[9], U3.uSkyDist[10]];
    let best = Infinity;
    for (let a = -600; a <= 600; a += 5) for (let b = -600; b <= 600; b += 5) { if (Math.hypot(a, b) >= best) continue; const q = add(add(p, n, a), l, b); if (skyGapJS(D3, 0, q)[0] < 0) best = Math.hypot(a, b); }
    if (best < Infinity && sd > best + 5) over++;
  }
  check(over === 0, `... and its signed distance never overshoots the nearest gap (${over} places that do)`);
}

// ---- 2c. review B1, B2: cuts made one after another near the cool-down; a cut's end -------------------
{
  // B1: a cut every 3.5 s for a minute (a Qi's or a Cleave's), the list full: no cut's gap jumps wider in a
  // step, and none is dropped while it is still open (its U short of shut)
  const ps4 = new PowerSky(null); ps4.setWorld(haven);
  const prev = new Map(); let jump = 0, snapped = 0, steps = 0;
  for (let t = 0, c = 0; t < 70; t += 0.25) {
    if (t >= c * 3.5 && c < 18) { const e0 = place(F, -3000 + 400 * c, 2000, 1500); ps4.cut({ a: e0, b: add(e0, aim(F, 0, 0), 20000), halfWidth: 200, life: 120, grow: 0.5 }); c++; }
    const before = new Map(ps4.marks.map((m) => [m, ps4._shape(m).U]));
    ps4.update(0.25, t, { R }); steps++;
    for (const [m, U] of before) if (!m.alive && U < 0.95 * SKY_DIST.CUT_UMAX && m.k > 0) snapped++;
    for (const m of ps4.marks) { const z = ps4._shape(m), was = prev.get(m); if (was != null && m.age > 2 && z.hw > was * 1.05) jump++; prev.set(m, z.hw); }
  }
  check(jump === 0 && snapped === 0, `cuts every 3.5 s with the list full: no gap jumps wider in a step (${jump}), none dropped while still open (${snapped})`);
  // B2: a cut stepped to its end: just before it is dropped it keeps all the cloud on its own middle plane
  const ps5 = new PowerSky(null); ps5.setWorld(haven);
  const A5 = place(F, -10000, 0, 1500), h5 = ps5.cut({ a: A5, b: add(A5, aim(F, 0, 0), 20000), halfWidth: 300, life: 100, grow: 0.5 });
  let last = 0;
  for (let t = 0; t < 110 && h5.alive; t += 0.25) {
    ps5.update(0.25, t, { R });
    if (!h5.alive) break;
    const d = { uSkyDist: SKY_UNIFORMS.uSkyDist.value, uSkyDistN: SKY_UNIFORMS.uSkyDistN.value }, mid = [d.uSkyDist[0], d.uSkyDist[1], d.uSkyDist[2]];
    let k = 1; for (let x = -9000; x <= 9000; x += 300) k = Math.min(k, skyKeepJS(d, add(mid, [d.uSkyDist[8], d.uSkyDist[9], d.uSkyDist[10]], x)));
    last = k;
  }
  check(last >= 0.98, `a cut's last frame before it is dropped keeps the cloud along its middle (the least ${last.toFixed(3)}): it ends shut, not with a band half there`);
}

// ---- 3. a hole takes the cloud out of the one rule, every reader alike --------------------------------
// (where the heaps are: lines of sight from the eye that find one, as heap-hull-test's)
const ctx0 = { maps, noise, u: { ...base }, sun, reach: REACH };
const found = [];
for (let i = 0; i < 400 && found.length < 14; i++) {
  const dir = aim(F, 2 * Math.PI * rnd(), (-24 + 18 * rnd()) * D), c = hullSightJS(ctx0, cam, dir, HULL.NEAR, REACH, PX);
  if (c[3] > 0.98 && c[2] / c[3] > 2500) found.push({ dir, th: c[2] / c[3] });
}
{
  // (the field's cloud: places in a heap, and the same with a hole round them)
  const inCloud = [];
  for (let i = 0; i < 4000 && inCloud.length < 40; i++) {
    const p = place(F, (rnd() - 0.5) * 30000, (rnd() - 0.5) * 30000, 900 + 3500 * rnd());
    if (skyLowDensityJS(maps, noise, base, p) > 0.3) inCloud.push(p);
  }
  let emptied = 0, kept = 0, worst = 0, n = 0;
  const holes = new PowerSky(null); holes.setWorld(haven);
  for (const p of inCloud.slice(0, 20)) holes.hole({ at: p, radius: BREAK === 'hole' ? 1 : 700, grow: 0.1, life: 600 });
  // (six at most at once: four at a time)
  for (let j = 0; j + 4 <= 20; j += 4) {
    holes.clear();
    for (const p of inCloud.slice(j, j + 4)) holes.hole({ at: p, radius: BREAK === 'hole' ? 1 : 700, grow: 0.1, life: 600 });
    holes.update(1, 1, { R });
    const u = uOf(), g = runAll(u);
    for (const p of inCloud.slice(j, j + 4)) {
      const a = g.fn.density(p), b = skyLowDensityJS(maps, noise, u, p);
      worst = Math.max(worst, Math.abs(a - b)); n++;
      if (b === 0 && a === 0) emptied++;
    }
    // (and far from the holes the cloud is as it was)
    for (const p of inCloud.slice(20)) { const far = inCloud.slice(j, j + 4).every((h) => len(sub(h, p)) > 3000); if (far && skyLowDensityJS(maps, noise, u, p) === skyLowDensityJS(maps, noise, base, p)) kept++; }
  }
  check(inCloud.length >= 30 && emptied === n && worst < 3e-3, `the field's cloud (skyLowDensity): ${emptied} of ${n} places in a heap have none once a hole stands round them, the GLSL as its twin (within ${worst.toExponential(1)}); ${kept} places 3 km and more from them keep all of theirs`);
}
{
  // THE SURFACE: a hole round where a line of sight found a heap; the line then finds no heap in the
  // hole's column, and the heap it finds instead is found on the hole's wall if it is cut by it
  let ok = 0, n = 0, onWall = 0, wallErr = 0, worst = 0;
  const holes = new PowerSky(null); holes.setWorld(haven);
  for (const f of found) {
    holes.clear();
    const hp = add(cam, f.dir, f.th), r = 500;
    holes.hole({ at: hp, radius: BREAK === 'hole' ? 1 : r, grow: 0.1, life: 600 });
    holes.update(1, 1, { R });
    const u = uOf(), ctx = { maps, noise, u, sun, reach: REACH }, tr = { steps: 0, reads: 0, trace: [] };
    const b = hullSightJS(ctx, cam, f.dir, HULL.NEAR, REACH, PX, tr);
    const g = runAll(u), oQ = skyToLowJS(Q, cam), dQ = skyToLowJS(Q, f.dir), sunQ = skyToLowJS(Q, sun);
    const a = g.fn.hullSightAll(cam, f.dir, oQ, dQ, sunQ, sun, HULL.NEAR, REACH, PX, HULL.STEPS, [0, 3000, 7500]);
    n++;
    // (each hull the line met, where it met it: none inside the hole's column, and the one cut by the wall on the wall)
    const axis = norm(hp), dAof = (x) => { const at = add(cam, f.dir, x); return len(sub(at, axis.map((v) => v * dot(at, axis)))); };
    if (tr.trace.every((h) => h.alpha < 0.05 || dAof(h.th) > r - 25)) ok++;
    for (const h of tr.trace) { const dA = dAof(h.th); if (h.alpha > 0.05 && dA < r + 60) { onWall++; wallErr = Math.max(wallErr, Math.abs(dA - r)); } }
    if (a[3] > 0.2 && b[3] > 0.2) worst = Math.max(worst, Math.abs(a[2] / a[3] - b[2] / b[3]));
    else worst = Math.max(worst, Math.abs(a[3] - b[3]) * 1000);
  }
  check(n >= 10 && ok === n && onWall >= 5 && wallErr < 25, `the surface: of ${n} lines of sight that found a heap, ${ok} find none in a hole 500 m wide either side that stands round where it was (${onWall} hulls found on the hole's own wall, within ${wallErr.toFixed(1)} m of it: the face of the cut)`);
  check(worst < 40, `... the GLSL's search as its twin's (the distance within ${worst.toFixed(1)} m)`);
}
{
  // THE SHADE: places on the land whose Sun crosses a heap at its widest height; a hole round that
  let shaded = 0, cleared = 0, n = 0, worst = 0;
  const holes = new PowerSky(null); holes.setWorld(haven);
  const sunUp = aim(F, 80 * D, 55 * D);
  for (let i = 0; i < 3000 && n < 16; i++) {
    const g0 = place(F, (rnd() - 0.5) * 30000, (rnd() - 0.5) * 30000, 600);
    const s0 = skyShadeJS(maps, noise, base, g0, sunUp);
    if (s0[0] < 0.5) continue;
    shaded++;
    // where the Sun's ray from g0 crosses the height the heaps are widest at (skyShadeOf's own rule)
    const up = norm(g0), L0 = skyLowJS(maps, up), widest = L0[2] + (L0[3] - L0[2]) * 0.35, s = (widest - (len(g0) - R)) / Math.max(dot(up, sunUp), 0.08);
    holes.clear(); holes.hole({ at: add(g0, sunUp, s), radius: BREAK === 'hole' ? 1 : 600, grow: 0.1, life: 600 }); holes.update(1, 1, { R });
    const u = uOf(), a = runAll(u).fn.shade(g0, sunUp), b = skyShadeJS(maps, noise, u, g0, sunUp);
    worst = Math.max(worst, ...a.map((x, k) => Math.abs(x - b[k])));
    if (b[0] < 0.02) cleared++;
    n++;
  }
  check(n >= 10 && cleared === n && worst < 3e-3, `the shade on the land (skyShade): ${cleared} of ${n} places in a heap's shadow are in the Sun once a hole stands where their Sun crosses the heap, the GLSL as its twin (within ${worst.toExponential(1)})`);
}
{
  // THE OTHER READERS, by their own text: the march's steps, its look toward the Sun, its cells, its
  // sheets' entry and its rain; the far shell, the upper shells, the anvils, the fog and the atlas
  const vol = read('../src/sky/cloudVolume.js'), MARCH = vol.slice(vol.indexOf('const MARCH = /* glsl */`'), vol.indexOf('`;', vol.indexOf('const MARCH = /* glsl */`')));
  const fn = (src, name) => { const i = src.search(new RegExp(`\\b(?:float|vec[234]|void|bool)\\s+${name}\\s*\\(`)); let k = src.indexOf('{', i), dd = 0; for (; k < src.length; k++) { if (src[k] === '{') dd++; else if (src[k] === '}' && --dd === 0) break; } return src.slice(i, k + 1); };
  let step = fn(MARCH, 'cloudStep'), main = fn(MARCH, 'main');
  if (BREAK === 'march') step = step.replace('ld *= kGap;', '');
  const bad = [];
  if (!/kGap = \(1\.0 - skyGapShare\(gCamQ, gDirQ, t - 0\.5 \* dt, t \+ 0\.5 \* dt\)\)/.test(step)) bad.push('the step takes no share outside the gaps');
  if (!/ld \*= kGap;/.test(step)) bad.push("the layer's cloud is not cut by it");
  if (!/if \(!cloudPowerCell\(gCellK\[c\]\)\) d \*= kGap;/.test(step)) bad.push('a storm cell is not cut by it');
  if (!/keep2 = skyKeepL\(q2 \/ uCloud\.z\)/.test(step) || !/\* keep2;/.test(step)) bad.push("the look toward the Sun does not see a gap");
  if (!/qr = skySwirl\(qr, uCloud\.z\)/.test(step)) bad.push('the step is not swirled');
  if (!/skySelect\(skyToLow\(uCloudSteer, uCamPlanetPos\), skyToLow\(uCloudSteer, dir\), tA, tB/.test(main) || main.indexOf('skySelect') > main.indexOf('hullSight(')) bad.push('the line of sight chooses no marks before its search and its march');
  if (!/\* keep;\s*\}/.test(fn(MARCH, 'cloudLayerD'))) bad.push("the sheets' entry does not see a gap");
  if (!/rate \*= skyKeepL\(gCamQ \+ gDirQ \* t\)/.test(fn(MARCH, 'cloudShafts'))) bad.push('rain falls in a hole');
  const shell = read('../src/sky/clouds.js'), upper = read('../src/sky/upperClouds.js'), fog = read('../src/sky/fogSheet.js'), atlas = read('../src/sky/cloudShade.js');
  if (!/d = skyEdgeEat\(d, n\.y \* fine\) \* keep;/.test(shell) || !/float c = max\(L\.x, L\.y\) \* keepHere;/.test(shell)) bad.push('the far shell keeps its cloud in a gap');
  if (!/alpha \*= keep;/.test(upper) || !/dn \*= skyKeepP\(o \+ d \* t\)/.test(upper)) bad.push('the upper shells or the anvils keep their cloud in a gap');
  if (!/alpha \*= skyKeepP\(planetPos\);/.test(fog)) bad.push('the fog keeps its mist in a gap');
  if (!/SKY_DIST_STATE\.version !== this\._marks/.test(atlas)) bad.push('the shade atlas is not drawn again when a mark moves');
  check(!bad.length, `the march (its steps' share outside the gaps, its look toward the Sun, its cells, its sheets, its rain), the far shell, the upper shells and anvils, the fog and the shade atlas all take the marks${bad.length ? ': ' + bad.join('; ') : ''}`);
}

// ---- 4. a cut through every layer, and a level one ----------------------------------------------------
{
  const cuts = new PowerSky(null); cuts.setWorld(haven);
  const a = place(F, -12000, 0, 0), b = place(F, 12000, 0, 0);
  cuts.cut({ a, b, halfWidth: 200, grow: 0.1, life: 600 });
  // a level one 3 km up: a slab 150 m either side of its plane, 2 km across its line
  const a2 = place(F, 0, -10000, 3000), up2 = norm(a2), b2 = add(a2, norm(sub(place(F, 0, 10000, 3000), a2)), 20000);
  cuts.cut({ a: a2, b: b2, n: up2, halfWidth: 150, span: 1000, grow: 0.1, life: 600 });
  cuts.update(1, 1, { R });
  const u = uOf(), dist = { uSkyDist: u.uSkyDist, uSkyDistN: u.uSkyDistN }, g = runAll(u);
  let onPlane = 0, n = 0, off = 0, no = 0;
  for (let i = 0; i < 60; i++) {
    const e = (rnd() - 0.5) * 20000;
    for (const h of [300, 1500, 3500, SKY_MID_H, SKY_HIGH_H, 12000]) {
      // (on the vertical cut's plane: the great circle through a and b)
      const p = place(F, e, 0, h), q = place(F, e, 900, h);
      n++; if (g.fn.keepP(p) === 0 && skyKeepPJS(dist, Q, p) === 0) onPlane++;
      no++; if (skyKeepPJS(dist, Q, q) === 1 || len(sub(place(F, 0, 0, 3000), q)) < 11000) off++;
    }
  }
  let inSlab = 0, outSlab = 0, slabN = 0;
  // (the level cut's plane holds its line, a chord that dips under the height it starts at: the
  // places tried are put on that plane, then 600 m over it)
  const l2 = norm(sub(b2, a2)), n2 = norm(sub(up2, l2.map((v) => v * dot(up2, l2))));
  for (let i = 0; i < 60; i++) {
    // (clear of the other cut, which crosses its line half way)
    const s2 = rnd() < 0.5 ? 1000 + 7000 * rnd() : 12000 + 7000 * rnd(), across = (rnd() - 0.5) * 1600, w2 = cross(n2, l2);
    const ins = add(add(a2, l2, s2), w2, across), above = add(ins, n2, 600);
    slabN++; if (skyKeepPJS(dist, Q, ins) === 0) inSlab++;
    if (skyKeepPJS(dist, Q, above) === 1) outSlab++;
  }
  check(onPlane === n, `a cut through every layer: no cloud on its plane at ${onPlane} of ${n} places from 300 m to 12 km up (the low layer, the mid at ${SKY_MID_H} m, the high at ${SKY_HIGH_H} m)`);
  check(off >= 0.95 * no, `... and all of it 900 m off the plane (${off} of ${no})`);
  check(inSlab === slabN && outSlab === slabN, `a level cut takes the cloud of its own slab (${inSlab} places in it) and none 600 m over it (${outSlab} of ${slabN} kept)`);
}

// ---- 5. a swirl, and the surface's search inside it -----------------------------------------------------
{
  const sw = new PowerSky(null); sw.setWorld(haven);
  // a swirl round a place where a line of sight found a heap (check 3's), turned far
  const centre = found.length ? add(cam, found[0].dir, found[0].th) : place(F, 0, 6000, 2000);
  const fc = frame(Math.asin(norm(centre)[2]), Math.atan2(centre[1], centre[0]));
  sw.swirl({ at: centre, radius: 5000, spin: 1.2, grow: 0.1, life: 600 });
  const theta = Math.min(1.2 * 6, POWER_SKY.SWIRL_MAX);
  for (let i = 0; i < 60; i++) sw.update(0.1, 0.1 * i, { R });
  const u = uOf(), dist = { uSkyDist: u.uSkyDist, uSkyDistN: u.uSkyDistN }, axis = skyToLowJS(Q, norm(centre));
  let kept = 0, turned = 0, outside = 0, n = 0;
  for (let i = 0; i < 200; i++) {
    const p = place(fc, (rnd() - 0.5) * 16000, (rnd() - 0.5) * 16000, 2000), q = skyToLowJS(Q, p).map((x) => x / SCALE), o = {};
    const q2 = skySwirlJS(dist, q, 1 / SCALE, undefined, o), al = dot(q, axis), al2 = dot(q2, axis);
    const dA = len(sub(q, axis.map((v) => v * al))) * SCALE, dA2 = len(sub(q2, axis.map((v) => v * al2))) * SCALE;
    n++;
    if (Math.abs(dA - dA2) < 0.5 && Math.abs(len(q) - len(q2)) < 1e-5) kept++;
    if (dA < 4500 && len(sub(q, q2)) * SCALE > 50) turned++;
    if (dA > 5000 && len(sub(q, q2)) === 0) outside++;
  }
  check(kept === n && turned > 30 && outside > 20, `a swirl turns the pattern round its axis (${turned} places inside it moved), keeps every place's distance from its axis (${kept} of ${n}) and leaves the pattern alone outside its radius (${outside} places)`);
  // the search against a march in 10 m steps, with the swirl in (the GLSL's own text: --break swirl takes its stretch out)
  // (an eye 7 km from the swirl's middle, 4.5 km up: most of its lines meet the swirl's heaps first)
  const eye = place(fc, 0, -7000, 4500);
  const g = runAll(u), oQ = skyToLowJS(Q, eye), sunQ = skyToLowJS(Q, sun);
  const bounds = hullBoundsJS([snap], LAT, LON, REACH * 1.1, R);
  let inside = 0, miss = 0, late = 0;
  for (let j = 0; j < 260; j++) {
    // (lines aimed at places inside the swirl, between the layer's base and its top)
    const rr = 4600 * Math.sqrt(rnd()), az = 2 * Math.PI * rnd(), target = place(fc, rr * Math.sin(az), rr * Math.cos(az), bounds.base + (bounds.top - bounds.base) * rnd());
    const dir = norm(sub(target, eye));
    const st = hullStretchJS(eye, dir, R + bounds.base, R + bounds.top, HULL.NEAR, REACH);
    if (!st) continue;
    let ref = 0, deepest = 0, well = false;
    for (let tt = HULL.NEAR; tt < REACH && !well; tt += 10) {
      const m = hullLowJS(maps, noise, u, add(eye, dir, tt), true, REACH, tt), gg = m.depth > 300 ? m.heapG : 0;
      if (gg > 0) { if (!ref) ref = tt; if (gg > deepest) deepest = gg; well = deepest > 0.6 && tt - ref >= 2 * Math.min(Math.max(HULL.RIM_PX * PX * ref, HULL.RIM_MIN), HULL.RIM_MAX); } else { ref = 0; deepest = 0; }
    }
    if (!well) continue;
    // (only the lines whose heap is inside the swirl)
    const hp = add(eye, dir, ref), al = dot(skyToLowJS(Q, hp), axis);
    if (len(sub(skyToLowJS(Q, hp), axis.map((v) => v * al))) > 4800) continue;
    inside++;
    // (twice the steps, as the march gives a line of sight that passes a swirl: gSkySwirls)
    const c = g.fn.hullSightAll(eye, dir, oQ, skyToLowJS(Q, dir), sunQ, sun, st[0], st[1], PX, 2 * HULL.STEPS, [0, 3000, 7500]), dd = c[3] > 0.02 ? c[2] / c[3] : 0;
    if (c[3] < HULL.CUT1) miss++; else if (dd > ref + Math.max(80, 0.03 * ref)) late++;
  }
  check(inside >= 12 && miss + late <= Math.max(1, 0.05 * inside), `the surface's search inside a swirl turned ${theta.toFixed(1)} rad (its most, POWER_SKY.SWIRL_MAX): of ${inside} lines that go well inside a turned heap there, ${miss} not drawn and ${late} found late`);
}

// ---- 6. the weather at the traveller --------------------------------------------------------------------
{
  const tw = new PowerSky(null); tw.setWorld(haven);
  const me = place(F, 0, 0, 800);
  tw.hole({ at: me, radius: 1500, grow: 0.1, life: 600 });
  tw.update(1, 1, { R });
  const fresh = () => ({ rain: 4, snow: 1, overcast: 0.9, storm: 0.6, fog: 0.003, base: 1200, top: 4000, field: { heap: 0.8, sheet: 0.5, rain: 4, mid: 0.6, high: 0.3, base: 1200 } });
  const under = fresh(), far = fresh();
  let eye = 1;
  if (BREAK !== 'twin') { tw.twinHere(under, me, R); eye = tw.eyeKeep; tw.twinHere(far, place(F, 20000, 0, 800), R); }
  check(under.rain === 0 && under.snow === 0 && under.storm === 0 && under.overcast === 0 && under.fog === 0 && under.field.heap === 0 && under.field.mid === 0 && eye === 0,
    `under a hole no rain or snow falls, no storm darkens, nothing is overcast, no fog at the eye, the covers over it go (rain ${under.rain}, storm ${under.storm}, overcast ${under.overcast})`);
  check(JSON.stringify(far) === JSON.stringify(fresh()), '... and 20 km from it the weather is as the field gave it');
  const sys = read('../src/sky/skySystem.js');
  check(/this\.field\.at\(this\.hereAt, this\.t, this\.here\); f\.here = this\.here;[\s\S]{0,300}this\.powerSky\?\.twinHere\?\.\(this\.here, this\.hereAt, this\.world\.radius\)/.test(sys) && sys.indexOf('twinHere') < sys.indexOf('wx.update(rig, dt'),
    'the sky system asks it right after the field, before the weather reads the place');
}

// ---- 7. the pool ----------------------------------------------------------------------------------------
{
  const p = new PowerSky(null); p.setWorld(haven);
  const h = p.hole({ at: place(F, 0, 0, 0), radius: 1000, grow: 2, life: 20 });
  const rAt = () => p.packedCount ? SKY_UNIFORMS.uSkyDist.value[3] : 0;
  p.update(0.01, 0, { R }); const r0 = rAt();
  for (let i = 0; i < 30; i++) p.update(0.1, 0, { R }); const r3 = rAt(), v3 = SKY_DIST_STATE.version;
  p.update(0.1, 0, { R }); const vHold = SKY_DIST_STATE.version;
  for (let i = 0; i < 100; i++) p.update(0.1, 0, { R }); const r13 = rAt();
  for (let i = 0; i < 80; i++) p.update(0.1, 0, { R });
  check(r0 < 50 && Math.abs(r3 - 1000) < 1 && r13 > 0 && r13 < 900 && !h.alive && p.packedCount === 0,
    `a hole opens over its grow (${r0.toFixed(0)} m at once, ${r3.toFixed(0)} m at 3 s), stays, closes (${r13.toFixed(0)} m at 13 s of 20) and goes`);
  if (BREAK === 'version') SKY_DIST_STATE.version = v3;
  check(vHold === v3 && SKY_DIST_STATE.version > v3, `the shade atlas is told when a mark moves a shadow (the list's version ${v3} -> ${SKY_DIST_STATE.version} as it closed) and not while it stands still`);
  // more marks than the list holds
  for (let i = 0; i < 12; i++) p.hole({ at: place(F, 3000 * i, 0, 0), radius: 800, life: 100 });
  p.update(0.1, 0, { R });
  const closing = p.marks.filter((m) => m.closeFrom <= m.age + 1e-9 && m.age < m.life).length;
  check(p.marks.length === SKY_DIST.MAX && p.packedCount === SKY_DIST.MAX && closing >= 1, `twelve holes: the list holds ${p.marks.length} (SKY_DIST.MAX ${SKY_DIST.MAX}), the most closed go first and ${closing} of the oldest are closing to make room`);
  const e = p.marks[p.marks.length - 1]; e.end(1);
  for (let i = 0; i < 11; i++) p.update(0.1, 0, { R });
  check(!e.alive, 'end(1) closes a mark within a second');
  // the governor's step
  p.clear();
  p.hole({ at: place(F, 0, 0, 0), radius: 800 }); p.hole({ at: place(F, 50000, 0, 0), radius: 800 }); p.hole({ at: place(F, 90000, 0, 0), radius: 800 });
  p.cut({ a: place(F, 0, -5000, 0), b: place(F, 0, 5000, 0), halfWidth: 100 }); p.lattice({ at: place(F, 1000, 0, 0), radius: 2000 }); p.swirl({ at: place(F, -1000, 0, 0), radius: 3000, spin: 1 });
  p.sky = { eye: place(F, 0, 0, 1000) };
  p.saving(true); p.update(0.1, 0, { R });
  const N = Array.from(SKY_UNIFORMS.uSkyDistN.value), farHole = p.packed.some((m) => m.kind === 'hole' && dot(m.u, norm(skyToLowJS(Q, place(F, 90000, 0, 0)))) > 0.99999);
  p.saving(false); p.update(0.1, 0, { R });
  check(N[0] + N[1] === POWER_SKY.THIN && N[2] === 0 && N[3] === 0 && !farHole && p.packedCount === 6, `the governor's step 'power-sky': the ${POWER_SKY.THIN} nearest holes and cuts (${N.join(', ')}), no lattice, no swirl, the farthest hole left out; given back, all ${p.packedCount}`);
  // the clouds a power makes, handed to the sky system first, with their tints in their slots
  p.clear();
  // (one near, one farther than seven storms: by distance alone it would not be packed)
  const c1 = p.cell({ at: place(F, 180000, 0, 0), radius: 900, base: 600, top: 3000, tint: [0.3, 0.27, 0.24], grow: 1 });
  p.cell({ at: place(F, 500, 0, 0), radius: 400, base: 300, top: 1500, tint: [0.8, 0.8, 0.8], grow: 1 });
  for (let i = 0; i < 20; i++) p.update(0.1, 0, { R });
  const rig = { pos: new THREE.Vector3(...place(F, 0, 0, 1000)) };
  const field = [10, 20, 40, 80, 120, 150, 170, 190].map((km, i) => ({ x: norm(place(F, km * 1000, 0, 0))[0], y: norm(place(F, km * 1000, 0, 0))[1], z: norm(place(F, km * 1000, 0, 0))[2], radius: 4000, base: 1200, top: 9000, stage: 1.2, strength: 1, rain: 5, dist: km * 1000, id: i }));
  const fake = { _cellsAll: [], _geoms: [], world: { radius: R }, powerSky: p, noClouds: false, field: { on: false } };
  const merged = SkySystem.prototype._withPowerCells.call(fake, field, rig);
  // (--break pack: the cells packed as they were, the nearest CELL_MAX in their order, with no tint)
  if (BREAK === 'pack') { setCellUniforms(SKY_UNIFORMS, merged.slice(0, CELL_MAX).map((c) => cellGeometry(c, R)), []); SKY_UNIFORMS.uSkyTint.value.fill(0); }
  else SkySystem.prototype._cellUniforms.call(fake, merged);
  const sorted = merged.every((c, i) => i === 0 || merged[i - 1].dist <= c.dist), tint = SKY_UNIFORMS.uSkyTint.value, cells = SKY_UNIFORMS.uCells.value;
  const made = merged.filter((c) => c.power), slotOf = (c) => [0, 1, 2, 3, 4, 5, 6, 7].find((k) => Math.abs(cells[20 * k] - c.x) < 1e-6 && Math.abs(cells[20 * k + 1] - c.y) < 1e-6);
  const slots = made.map(slotOf), tinted = made.every((c, i) => slots[i] != null && tint[4 * slots[i] + 3] === 1 && Math.abs(tint[4 * slots[i]] - c.tint[0]) < 1e-6);
  check(sorted && merged.length === 10 && SKY_UNIFORMS.uCellCount.value === CELL_MAX && slots.join(',') === '0,1' && tinted && tint[11] === 0,
    `the clouds a power makes go among the cells in reach nearest first (${merged.length}), and are packed before the storms whatever their distance (slots ${slots.join(', ')}; ${SKY_UNIFORMS.uCellCount.value} of CELL_MAX ${CELL_MAX}) with their tints in their slots (${Array.from(tint.slice(0, 12)).map((x) => x.toFixed(2)).join(' ')})`);
  check(c1.strength > 0.9 && p.cellRecords[0].top > 2000 && p.cellRecords.every((c) => c.rain === 0 && c.power), `a made cloud rises and thickens as it grows (its top ${p.cellRecords[0].top.toFixed(0)} m, strength ${c1.strength.toFixed(2)}) and rains nothing`);
  // a made cloud ended early fades from where it is, and a full pool drops the one nearest its end
  {
    const q = new PowerSky(null); q.setWorld(haven);
    const old = q.cell({ at: place(F, 0, 0, 0), radius: 500, base: 500, top: 2000, grow: 1, life: 100 });
    for (let i = 0; i < 40; i++) q.update(0.5, 0, { R });
    const before = old.strength; old.end(6); q.update(0.05, 0, { R }); const after = old.strength;
    for (let i = 0; i < 61; i++) q.update(0.1, 0, { R });
    const young = [1, 2, 3, 4].map((i) => q.cell({ at: place(F, 1000 * i, 0, 0), radius: 500, base: 500, top: 2000, life: 100 - i }));
    q.update(0.05, 0, { R });
    const stem = q.cell({ at: place(F, 9000, 0, 0), radius: 300, base: 0, top: 2000 }), cap = q.cell({ at: place(F, 9000, 0, 0), radius: 900, base: 1800, top: 2800 });
    check(before > 0.99 && after > 0.95 && !old.alive && stem.alive && cap.alive && !young[3].alive && !young[2].alive && young[0].alive && young[1].alive && q.cells.length === POWER_SKY.CELLS,
      `a made cloud ended early fades from its strength (${before.toFixed(2)} -> ${after.toFixed(2)} the next frame, gone in 6 s); a full pool drops the cloud nearest its end, never the halves of a mushroom just made`);
  }
  // the benchmark's part left out: nothing of it reaches the shaders or the weather, and nothing is forgotten
  p.hole({ at: place(F, 0, 0, 0), radius: 800, grow: 0.1 }); p.update(0.5, 0, { R });
  p.partOut(true);
  const outN = Array.from(SKY_UNIFORMS.uSkyDistN.value).reduce((a, b) => a + b, 0), outCells = p.cellRecords.length;
  p.partOut(false);
  check(outN === 0 && outCells === 0 && p.packedCount === 1 && p.cellRecords.length === 2, `left out of the benchmark (partOut) the marks and the clouds reach nothing (${outN} marks, ${outCells} clouds), and are all there again after (${p.packedCount}, ${p.cellRecords.length})`);
  // glows, from the camera
  p.glow({ at: place(F, 200, 0, 0), radius: 2000, strength: 0.5, colour: [1, 0.5, 0.2], rise: 0.01 });
  p.glow({ at: place(F, 60000, 0, 0), radius: 2000, strength: 0.5 });
  p.glow({ at: place(F, -300, 0, 0), radius: 2000, strength: 0.4, rise: 0.01 });
  p.update(0.5, 0, { R }); p.beforeScene(rig);
  const G = SKY_UNIFORMS.uSkyGlow.value, rel0 = sub(place(F, 200, 0, 0), [rig.pos.x, rig.pos.y, rig.pos.z]);
  check(Math.abs(G[0] - rel0[0]) < 1e-3 * len(rel0) + 0.01 && G[3] === 2000 && Math.abs(G[4] - 0.5) < 1e-6 && G[11] === 2000, 'the two glows brightest at the eye go to the shaders from the camera, their colour times their strength (the far one left out)');
  p.clear();
}

// ---- 8. the sky's programs fit a phone ----------------------------------------------------------------
{
  // (an upper bound from the text: the uniforms a program declares and reads, unpacked, plus three's own)
  const PREFIX = { fragment: 6, vertex: 21 };
  const budget = (src, defines) => {
    const defs = new Map(Object.entries(defines || {}).map(([k, v]) => [k, String(v)])), live = [], lines = [];
    for (const raw of src.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n')) {
      const line = raw.replace(/\/\/.*$/, ''), m = /^\s*#\s*(ifdef|ifndef|if|else|endif|define)\b\s*(\w*)\s*(.*)$/.exec(line);
      const on = live.every((x) => x.on);
      if (!m) { if (on) lines.push(line); continue; }
      if (m[1] === 'ifdef') live.push({ on: defs.has(m[2]) }); else if (m[1] === 'ifndef') live.push({ on: !defs.has(m[2]) });
      else if (m[1] === 'if') live.push({ on: true }); else if (m[1] === 'else') live[live.length - 1].on = !live[live.length - 1].on;
      else if (m[1] === 'endif') live.pop(); else if (on) defs.set(m[2], m[3].trim());
    }
    // (an array's size may be an expression of the defines: uSliceZ[SLICES + 1])
    const code = lines.join('\n'), size = (s) => {
      if (s == null) return 1;
      const e = s.replace(/\b[A-Za-z_]\w*\b/g, (n) => defs.get(n) ?? 'NaN');
      return /^[\d\s+\-*/()]+$/.test(e) ? Function(`return (${e});`)() : NaN;
    };
    let vectors = 0, textures = 0;
    const unknown = [];
    for (const m of code.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;{}()]+);/g)) for (const d of m[2].split(',')) {
      const v = d.trim().match(/^(\w+)\s*(?:\[\s*([^\]]+?)\s*\])?$/);
      if (!v || (code.match(new RegExp('\\b' + v[1] + '\\b', 'g')) || []).length < 2) continue;
      const n = size(v[2]);
      if (!(n > 0)) { unknown.push(v[1]); continue; }
      if (/^sampler/.test(m[1])) textures += n; else vectors += ({ mat3: 3, mat4: 4 }[m[1]] || 1) * n;
    }
    if (unknown.length) throw new Error(`an array of a size not worked out: ${unknown.join(', ')}`);
    return { vectors, textures };
  };
  const cv = new CloudVolume(null), cl = new CloudLayer(null), up = new UpperClouds(null), fg = new FogSheet(null);
  const cs = new CloudShade({ shared: { tClouds: { value: null }, tCloudNoise: { value: null }, uCloud: { value: { x: 0, y: 0 } }, uCloudHeap: { value: null }, uCloudVol: { value: null } } });
  const progs = { march: cv.march, 'the surface laid': cv.hullMat, 'far shell': cl.mesh.material, 'upper shells': up.material, fog: fg.material, 'shade atlas': cs.material, "the atlas's world window": cs.worldMaterial };
  const rows = [], over = [];
  for (const [k, m] of Object.entries(progs)) {
    let fs = m.fragmentShader;
    if (BREAK === 'budget' && k === 'march') fs = 'uniform vec4 uFake[40];\nvec4 fake() { return uFake[3]; }\n' + fs;
    const f = budget(fs, m.defines), v = budget(m.vertexShader, m.defines);
    f.vectors += PREFIX.fragment; v.vectors += PREFIX.vertex;
    rows.push(`${k} ${f.vectors}/${f.textures}`);
    if (f.vectors > PHONE.fragVectors || v.vectors > PHONE.vertVectors || f.textures > PHONE.fragTextures || v.textures > PHONE.vertTextures) over.push(k);
  }
  check(!over.length, `every sky program fits a phone with the marks, glows and tints in (fragment vectors/textures, at most ${PHONE.fragVectors}/${PHONE.fragTextures}): ${rows.join(', ')}${over.length ? '; OVER: ' + over.join(', ') : ''}`);
}

console.log(failed ? `power-sky-test: ${failed} FAILED` : 'power-sky-test: all passed');
process.exit(failed ? 1 : 0);
