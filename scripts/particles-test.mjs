// The powers' particles (src/fx/particles.js), without a browser:
//  1. the closed form the vertex shader moves a particle by (its own GLSL text, run in Node with 32-bit
//     floats) against a step-by-step sum of the motion it stands for (gravity, buoyancy, drag toward
//     the wind it was born into), for every kind's numbers; and the JS twin against the GLSL;
//  2. the ring of writes: a burst writes only its own stretch (wrapping at the end), hands over only
//     that stretch, the oldest are written over first, the pools never grow, one burst takes at most
//     a quarter of its pool, glowing kinds go to their own pool;
//  3. clearing and the clock starting again leave no particle alive (no ghost flares up);
//  4. the anchor moving 100 km keeps every particle in flight where it was;
//  5. emitters keep their rate; the governor's share thins;
//  6. the look: every kind covers something at its middle and nothing outside its quad;
//  7. what goes to the GPU: the anchor's move hands over every particle it moved, whatever burst
//     follows in the same frame; clear() hands the lives over whole, and nothing when nothing lives;
//  8. the height over the ground under a burst, in 32 bits (the shader's own text) on Earth, Mars and
//     Haven: no two numbers of a planet's size taken from each other (a fade a quarter of a metre wide).
//   node scripts/particles-test.mjs [--break decay|ring|ghost|anchor|streak|height]
import * as THREE from 'three';
import { runGlsl } from './lib/glslRun.mjs';
import {
  Particles, POOL, RULES, KINDS, KIND, GLOWING, PARTICLE_MOTION_GLSL, PARTICLE_LOOK_GLSL, particleAtJS, terminalVelocity, pDecayJS,
} from '../src/fx/particles.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`); if (!ok) failed++; };

// ---- 1. the closed form against a step-by-step sum
let motion = PARTICLE_MOTION_GLSL;
if (brk === 'decay') motion = motion.replace('(1.0 - exp(-kt)) / k', '(1.0 - exp(-kt)) / (k * 1.05)');
const g = runGlsl(motion).fn;
const R = 250000, up = [0.6, 0, 0.8], gravity = 9.81;
let worst = 0, worstWhat = '', worstTwin = 0;
for (const kind of KINDS) {
  const r = RULES[kind];
  for (const v0 of [[0, 0, 0], [12, -4, 20], [-30, 25, 5]]) {
    for (const wind of [[0, 0, 0], [6, 3, 0]]) {
      const k = Math.max(0.05, r.drag);
      const u = terminalVelocity(wind, r.wind, up, r.lift, r.fall, gravity, k);
      // the motion it stands for: dv/dt = up (lift - g fall) + k (w windShare - v), summed in steps of a millisecond (Runge-Kutta)
      const a = up.map((x) => x * (r.lift - gravity * r.fall)), w = wind.map((x) => x * r.wind);
      const x = [10, -5, 3], v = v0.slice(), dt = 1e-3, life = r.life[1];
      const acc = (vi, i) => a[i] + k * (w[i] - vi);
      let t = 0, next = 0;
      while (t < life - 1e-9) {
        for (let i = 0; i < 3; i++) {
          const k1v = acc(v[i], i), k1x = v[i];
          const k2v = acc(v[i] + 0.5 * dt * k1v, i), k2x = v[i] + 0.5 * dt * k1v;
          const k3v = acc(v[i] + 0.5 * dt * k2v, i), k3x = v[i] + 0.5 * dt * k2v;
          const k4v = acc(v[i] + dt * k3v, i), k4x = v[i] + dt * k3v;
          x[i] += dt / 6 * (k1x + 2 * k2x + 2 * k3x + k4x); v[i] += dt / 6 * (k1v + 2 * k2v + 2 * k3v + k4v);
        }
        t += dt;
        if (t >= next) {
          const gp = g.pMotion([10, -5, 3], v0, u, k, t), jp = particleAtJS([10, -5, 3], v0, u, k, t);
          const span = Math.max(1, Math.hypot(x[0] - 10, x[1] + 5, x[2] - 3));
          const err = Math.hypot(gp[0] - x[0], gp[1] - x[1], gp[2] - x[2]) / span;
          if (err > worst) { worst = err; worstWhat = `${kind} at ${t.toFixed(2)} s (v0 ${v0}, wind ${wind})`; }
          worstTwin = Math.max(worstTwin, Math.hypot(gp[0] - jp[0], gp[1] - jp[1], gp[2] - jp[2]) / span);
          next += life / 7;
        }
      }
    }
  }
}
check(worst < 2e-5, `the closed form (the shader's own text, 32-bit) follows the step-by-step motion of every kind: worst ${(worst * 100).toExponential(2)} % of the way flown (${worstWhat})`);
check(worstTwin < 1e-5, `the JS twin agrees with the shader's text (worst ${(worstTwin * 100).toExponential(2)} %)`);
{
  const k = 1e-3 / 0.6, lo = pDecayJS(k, 0.5999), hi = pDecayJS(k, 0.6001), exact = (t) => (1 - Math.exp(-k * t)) / k;
  check(Math.abs(lo - exact(0.5999)) < 1e-9 && Math.abs(hi - exact(0.6001)) < 1e-9, 'the series for a small k t joins the exact form');
}

// ---- 2. the ring of writes
const parts = new Particles(null);
parts.setWorld({ radius: R, gravity, surface: { dust: [0.2, 0.18, 0.12] } }, null);
const rig = { pos: new THREE.Vector3(R + 100, 0, 0), fov: 60 };
parts.update(0, rig, 0);
const at = [R + 10, 0, 0];
const lit = parts.lit, glow = parts.glow;
const lengths = () => [lit, glow].flatMap((p) => Object.values(p.attrs).map((a) => a.array.length)).join(',');
const sizes0 = lengths();
if (brk === 'ring') { const t = lit.touch.bind(lit); lit.touch = (s, n) => t(s, Math.max(1, n - 1)); }
const ranges = (p) => p.attrs.iA.updateRanges.map((r) => [r.start / 4, r.count / 4]);
const handed = (p) => { for (const a of Object.values(p.attrs)) a.clearUpdateRanges(); };
handed(lit); handed(glow);
let n = parts.burst({ kind: 'smoke', at, count: 300 });
check(n === 300 && JSON.stringify(ranges(lit)) === JSON.stringify([[0, 300]]) && glow.attrs.iA.updateRanges.length === 0,
  `a burst of 300 smoke writes slots 0..299 of the lit pool and hands over that stretch only (${JSON.stringify(ranges(lit))})`);
handed(lit);
n = parts.burst({ kind: 'spark', at, count: 50 });
check(JSON.stringify(ranges(glow)) === JSON.stringify([[0, 50]]) && lit.attrs.iA.updateRanges.length === 0, 'sparks go to the glowing pool');
handed(glow);
// fill the lit pool to its end and past it
const before0 = lit.attrs.iA.array[3];
let written = 300;
while (written + 2000 <= POOL.lit) { parts.burst({ kind: 'dust', at, count: 2000 }); written += 2000; }
handed(lit);
parts.update(0.5, rig, 0);
const left = POOL.lit - written;
n = parts.burst({ kind: 'steam', at, count: left + 40 });
check(JSON.stringify(ranges(lit)) === JSON.stringify([[written, left], [0, 40]]), `a burst over the end of the ring wraps: two stretches handed over (${JSON.stringify(ranges(lit))})`);
check(lit.attrs.iA.array[3] > before0, 'the oldest particles are the ones written over');
n = parts.burst({ kind: 'smoke', at, count: 1e6 });
check(n === POOL.lit >> 2, `one burst takes at most a quarter of its pool (${n})`);
check(lengths() === sizes0 && lit.geo.instanceCount <= POOL.lit && glow.geo.instanceCount <= POOL.glow, 'the pools never grow');
for (const kind of KINDS) {
  handed(lit); handed(glow);
  parts.burst({ kind, at, count: 3 });
  const into = GLOWING.has(kind) ? glow : lit, other = into === glow ? lit : glow;
  if (into.attrs.iA.updateRanges.length !== 1 || other.attrs.iA.updateRanges.length !== 0) check(false, `${kind} written into the wrong pool`);
  const s = (into.next + into.n - 3) % into.n;
  if (Math.floor(into.attrs.iE.array[s * 4 + 2]) !== KIND[kind]) check(false, `${kind}: its kind is not what is written`);
}
check(true, 'every kind is written into its own pool with its kind');

// ---- 3. clearing, and the clock starting again
const alive = (p) => { let k = 0; for (let i = 0; i < p.n; i++) { const t = parts.clock - p.attrs.iA.array[i * 4 + 3], l = p.attrs.iB.array[i * 4 + 3]; if (l > 0 && t >= 0 && t < l) k++; } return k; };
check(alive(lit) > 0, `particles live before clearing (${alive(lit)})`);
parts.clear();
check(alive(lit) === 0 && alive(glow) === 0 && !lit.mesh.visible, 'clear(): none alive');
parts.clock = 0.5;
parts.burst({ kind: 'smoke', at, count: 100, life: [2, 2] });
if (brk === 'ghost') lit.kill = () => {};
let again = -1;
for (let i = 0; i < 60 && again < 0; i++) { const c = parts.clock; parts.update(100, rig, 0); if (parts.clock < c) again = c + 100; }
check(again > 3600 && parts.clock === 0, `the clock starts again from nought once nothing flies after an hour (at ${again.toFixed(0)} s)`);
// a particle born at 0.5 s of the old clock must not come back as the new clock passes 0.5 s
let ghost = 0;
for (let i = 0; i < 30; i++) { parts.update(0.1, rig, 0); ghost = Math.max(ghost, alive(lit)); }
check(ghost === 0, `no particle of before comes back to life as the new clock passes its birth (${ghost})`);

// ---- 4. the anchor moves with the bursts, what flies stays where it is
parts.clear(); parts.update(0, rig, 0);
parts.burst({ kind: 'smoke', at, count: 10, seed: 3, life: [9, 9] });
handed(lit); handed(glow);                       // (handed over, as the frame's upload does)
const ver0 = [lit.attrs.iA.version, lit.attrs.iE.version];
const s0 = 0, worldOf = (i) => [parts.anchor[0] + lit.attrs.iA.array[i * 4], parts.anchor[1] + lit.attrs.iA.array[i * 4 + 1], parts.anchor[2] + lit.attrs.iA.array[i * 4 + 2]];
const w0 = worldOf(s0);
if (brk === 'anchor') parts._setAnchor = function (a) { this.anchor[0] = a[0]; this.anchor[1] = a[1]; this.anchor[2] = a[2]; this.anchorR = Math.hypot(...a); this.anchored = true; };
parts.burst({ kind: 'smoke', at: [R * Math.cos(0.5), R * Math.sin(0.5), 0], count: 10 });
const w1 = worldOf(s0);
check(Math.hypot(parts.anchor[0] - at[0], parts.anchor[1] - at[1]) > 1e5 && Math.hypot(w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]) < 0.05,
  `a burst 120 km away moves the anchor there; a particle in flight stays where it was (moved ${Math.hypot(w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]).toFixed(3)} m)`);
// ---- 7. ... and what it moved goes to the GPU: the burst that moved the anchor adds its own stretch
// after the move (three uploads only the listed stretches when any are listed: with the move's list
// cleared and the burst's stretch alone in it, every older particle stayed 100 km off on the GPU)
const span = (a) => { const r = a.updateRanges.map((x) => [x.start, x.start + x.count]).sort((p, q) => p[0] - q[0]); let end = 0; for (const [s, e] of r) { if (s > end) return end; end = Math.max(end, e); } return end; };
const whole = (a, v, n) => a.version > v && (a.updateRanges.length === 0 || span(a) >= n);
check(whole(lit.attrs.iA, ver0[0], lit.used * 4) && whole(lit.attrs.iE, ver0[1], lit.used * 4),
  `the anchor's move hands over every particle it moved, the burst after it merged in (iA up to ${span(lit.attrs.iA)} of ${lit.used * 4} floats: ${JSON.stringify(lit.attrs.iA.updateRanges.slice(0, 3))})`);
// (an emitter left behind at the old place: the anchor goes back the same frame, and both bursts are handed over)
parts.burst({ kind: 'smoke', at, count: 10 });
check(whole(lit.attrs.iA, ver0[0], lit.used * 4) && whole(lit.attrs.iE, ver0[1], lit.used * 4), `... and when it moves back in the same frame (iA up to ${span(lit.attrs.iA)} of ${lit.used * 4})`);
// clear() while things live: every life handed over, a burst before the flush merged in
handed(lit); handed(glow);
const verB = lit.attrs.iB.version;
parts.clear();
parts.burst({ kind: 'smoke', at, count: 5 });
check(whole(lit.attrs.iB, verB, lit.used * 4), `clear() hands every life over, a burst after it in the same frame merged in (iB up to ${span(lit.attrs.iB)} of ${lit.used * 4})`);
// clear() with nothing alive hands nothing over again (a clear asked every frame costs nothing)
parts.clear(); parts.update(0, rig, 0); handed(lit); handed(glow);
const verC = [lit.attrs.iB.version, glow.attrs.iB.version];
parts.clear(); parts.clear(); parts.update(1 / 30, rig, 0);
check(lit.attrs.iB.version === verC[0] && glow.attrs.iB.version === verC[1], `clear() with nothing alive hands nothing over (iB versions ${verC} -> ${lit.attrs.iB.version},${glow.attrs.iB.version})`);

// ---- 5. emitters and the governor's share
parts.clear(); parts.update(0, rig, 0);
const before = parts.written;
const em = parts.emitter({ kind: 'flame', at: [R + 5, 0, 0], rate: 120 });
for (let i = 0; i < 30; i++) { em.at[1] += 0.5; parts.update(1 / 30, rig, 0); }
const made = parts.written - before;
check(Math.abs(made - 120) <= 6, `an emitter of 120 a second makes ${made} in a second`);
em.stop(); parts.update(1 / 30, rig, 0);
check(parts.emitters.length === 0, 'a stopped emitter is let go');
parts.setShare(0.5);
const b2 = parts.burst({ kind: 'smoke', at, count: 400 });
check(b2 === 200, `the governor's share halves a burst (${b2} of 400)`);
parts.setShare(1);

// ---- 6. the look
let look = PARTICLE_LOOK_GLSL;
if (brk === 'streak') look = look.replace('if (kind < 8.5) return vec3(0.0);', 'if (kind < 9.5) return vec3(0.0);');
const L = runGlsl(look).fn;
const bad = [];
for (const kind of KINDS) {
  const i = KIND[kind];
  const mid = GLOWING.has(kind) ? Math.max(...L.pGlowLook([0.05, 0.02], i, 0.3, 0.37, 1.0)) : L.pLitLook([0.05, 0.02], i, 0.3, 0.37, [0.3, 0.4, 0.8])[0];
  const out = GLOWING.has(kind) ? Math.max(...L.pGlowLook([0.8, 0.7], i, 0.3, 0.37, 1.0)) : L.pLitLook([0.8, 0.7], i, 0.3, 0.37, [0.3, 0.4, 0.8])[0];
  if (!(mid > 0.01) || out !== 0) bad.push(`${kind} (${mid.toFixed(3)} in the middle, ${out} outside)`);
}
check(bad.length === 0, `every kind shows at its middle and nothing outside its quad${bad.length ? ': ' + bad.join('; ') : ''}`);

// ---- 8. the height over the ground under a burst, in 32 bits (the vertex shader's own text)
{
  let text = PARTICLE_MOTION_GLSL;
  if (brk === 'height') text = text.replace(/float pHeight\(vec4 a, vec3 p, float g\) \{[^}]*\}/, 'float pHeight(vec4 a, vec3 p, float g) { return length(a.xyz + p) - (a.w + g); }');
  const Hf = runGlsl(text).fn, f = Math.fround;
  if (!Hf.pHeight) check(false, 'the motion text has no pHeight (the height over the ground under a burst)');
  const rows = [];
  let bad = 0;
  for (const [world, Rw] of (Hf.pHeight ? [['Earth', 6371000], ['Mars', 3389500], ['Haven', 250000]] : [])) {
    const l = Math.hypot(0.31, -0.52, 0.795), up = [0.31 / l, -0.52 / l, 0.795 / l];
    const el = Math.hypot(up[0], up[1]), east = [-up[1] / el, up[0] / el, 0], north = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
    const A = up.map((x) => x * (Rw + 812.37)), AR = Math.hypot(...A), gh = 805.21, g = Rw + gh - AR;
    let worst = 0;
    // (a puff drifting through the lowest metre and a half: by the burst, and 3 km off)
    for (const off of [0, 3000]) for (let k = 0; k <= 600; k++) {
      const x = off + 0.037 * k, y = 0.011 * k, z = -0.5 + 1.5 * k / 600;
      const p = [0, 1, 2].map((j) => east[j] * x + north[j] * y + up[j] * (z + gh - 812.37));
      const truth = Math.hypot(A[0] + p[0], A[1] + p[1], A[2] + p[2]) - (Rw + gh);
      const got = Hf.pHeight([f(A[0]), f(A[1]), f(A[2]), f(AR)], p.map(f), f(g));
      worst = Math.max(worst, Math.abs(got - truth));
    }
    rows.push(`${world} ${(worst * 100).toFixed(2)} cm`);
    if (!(worst < 0.02)) bad++;
  }
  check(bad === 0, `the height over the ground under a burst, in 32 bits, within 2 cm on every world (${rows.join(', ')})`);
}

console.log(failed ? `\n${failed} FAILED` : '\nparticles: the closed form, the ring and the look hold');
process.exit(failed ? 1 : 0);
