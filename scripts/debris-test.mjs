// Things thrown (src/powers/debris.js), without a browser, over a made-up ground (rolling hills on a
// world 250 km in radius, a lake in a hollow):
//  1. rocks, clods, chunks and trees thrown about come to rest, on the ground and not in it; trees
//     lie down; wood floats on the lake and stone sinks to its bed;
//  2. the pool never grows: 600 asked of 384, the oldest at rest are taken first, and past the
//     headroom the oldest begin to sink away;
//  3. the height function is asked no more than the budget a frame;
//  4. a body at rest falls into a crater made under it;
//  5. fields: a swirl lifts trees, a pull swallows what reaches its core;
//  6. the island: torn out with its trees riding, held, thrown, broken on the ground (onHit once),
//     its trees flung;
//  7. the trees' own make (a stand-in): added once, set while moving and not at rest, removed when let go;
//  8. burning bodies throw flame and smoke, a few bursts a frame.
//   node scripts/debris-test.mjs [--break ground|rest|sink|budget]
import * as THREE from 'three';
import { Debris, DEBRIS_N, DEBRIS_KINDS, DEBRIS_LIMITS, STATE, BODY, qrot } from '../src/powers/debris.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`); if (!ok) failed++; };

// ---- the made-up world: hills, and a lake whose surface is at 990 m in a hollow
const R = 250000, LAKE = 990;
let dig = null;                               // a crater: { at: unit dir, r: rad, depth: m }
let calls = 0;
const ground = (x, y, z) => {
  const lat = Math.asin(z), lon = Math.atan2(y, x);
  let h = 1000 + 25 * Math.sin(lat * 900) * Math.cos(lon * 700) + 8 * Math.sin(lon * 3100);
  if (dig) { const d = Math.acos(Math.min(1, x * dig.at[0] + y * dig.at[1] + z * dig.at[2])); if (d < dig.r) h -= dig.depth * (1 - (d / dig.r) ** 2); }
  return h;
};
const hs = {
  waterDepth: 0,
  height(x, y, z) { calls++; const h = ground(x, y, z); this.waterDepth = h < LAKE ? LAKE - h : 0; return h; },
};
const world = { radius: R, gravity: 9.81, surface: { dust: [0.2, 0.18, 0.12], rocks: { albedo: [0.24, 0.17, 0.12] } } };
const dirOf = (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
const onGround = (lat, lon, over = 0) => { const d = dirOf(lat, lon), h = ground(...d) + over; return d.map((x) => x * (R + h)); };

// stand-ins: the trees' own make, the particles, the app
const make = { adds: 0, sets: 0, removes: 0, live: new Map(), add(t, o) { this.adds++; const s = this.adds; this.live.set(s, o); return s; }, set(s) { this.sets++; if (!this.live.has(s)) throw new Error('set on a removed slot'); }, remove(s) { this.removes++; this.live.delete(s); } };
const parts = { bursts: 0, burst(b) { this.bursts++; return b.count || 1; } };
const app = { trees: { debris: make }, terrain: { deformSerial: 0 } };
const deb = new Debris(app, parts);
deb.setWorld(world, hs);
const rig = { pos: new THREE.Vector3(...onGround(0.001, 0.001, 100)) };
const step = (sec, each) => { for (let t = 0; t < sec; t += 1 / 30) { calls = 0; deb.update(1 / 30, rig, 0); each?.(); } };

if (brk === 'ground') { const c = deb._contact.bind(deb); deb._contact = function (i, dt, K) { if (this.kind[i] === BODY.rock) return; c(i, dt, K); }; }
if (brk === 'rest') for (const k of DEBRIS_KINDS) k.e = 1.3;
if (brk === 'sink') deb._sinkOldest = () => {};
if (brk === 'budget') DEBRIS_LIMITS.queries = 1e9;

// ---- 1. bodies thrown about come to rest
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const bodies = [];
for (let k = 0; k < 160; k++) {
  const lat = (rnd() - 0.5) * 0.0016, lon = (rnd() - 0.5) * 0.0016, at = onGround(lat, lon, 3 + 40 * rnd());
  const up = dirOf(lat, lon), side = [-up[1], up[0], 0];
  bodies.push(deb.rock({ at, size: 0.3 + 1.5 * rnd(), kind: ['rock', 'clod', 'chunk'][k % 3], vel: [0, 1, 2].map((j) => side[j] * (rnd() - 0.5) * 20 + up[j] * rnd() * 10), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 6) }));
}
const trees = [];
for (let k = 0; k < 60; k++) {
  const lat = (rnd() - 0.5) * 0.0012, lon = (rnd() - 0.5) * 0.0012, foot = onGround(lat, lon), up = dirOf(lat, lon), side = [-up[1], up[0], 0];
  trees.push(deb.tree({ tree: { at: foot, height: 8 + 14 * rnd(), crown: 3 }, vel: [0, 1, 2].map((j) => side[j] * (rnd() - 0.5) * 16 + up[j] * (4 + 8 * rnd())), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 2) }));
}
// (and a few over the lake: the hollow where the hills dip under 990 m)
let lakeAt = null;
for (let k = 0; k < 4000 && !lakeAt; k++) { const lat = (rnd() - 0.5) * 0.02, lon = (rnd() - 0.5) * 0.02; if (ground(...dirOf(lat, lon)) < LAKE - 4) lakeAt = [lat, lon]; }
// (a drowned wood on its bed, torn up: the trees thrown up out of the water fall back into it)
const lakeTrees = [], lakeRocks = [];
for (let k = 0; k < 6; k++) {
  const lat = lakeAt[0] + (rnd() - 0.5) * 1e-5, lon = lakeAt[1] + (rnd() - 0.5) * 1e-5, d = dirOf(lat, lon);
  lakeTrees.push(deb.tree({ tree: { at: onGround(lat, lon), height: 10, crown: 3 }, vel: d.map((x) => x * 14), spin: [0.8, 0.3, 0] }));
  lakeRocks.push(deb.rock({ at: d.map((x) => x * (R + LAKE + 4)), size: 0.6, kind: 'rock' }));
}
const most = { q: 0 };
step(22, () => { most.q = Math.max(most.q, calls); });
const stats = deb.stats();
const all = [...bodies, ...trees, ...lakeTrees, ...lakeRocks].filter((h) => h.alive);
const resting = all.filter((h) => deb.state[h.i] === STATE.resting).length;
check(resting >= 0.95 * all.length, `bodies thrown about come to rest in 22 s: ${resting} of ${all.length} (flying ${stats.flying})`);
// on the ground and not in it (by their lowest point; wood on water by the water's surface)
let worstIn = 0, worstOver = 0, lying = 0, treesSeen = 0, floating = 0, sunk = 0;
for (const h of all) {
  const i = h.i, o = i * 3, p = [deb.pos[o], deb.pos[o + 1], deb.pos[o + 2]], r = Math.hypot(...p), up = p.map((x) => x / r);
  const n = deb._points(i, up, deb.kind[i] === BODY.tree);
  let minH = Infinity; for (let k = 0; k < n; k++) minH = Math.min(minH, deb._pts[k].h);
  const g = ground(...up), water = g < LAKE ? LAKE - g : 0;
  const floor = deb.kind[i] === BODY.tree && water > 0 ? LAKE : g;
  const gap = minH - R - floor;
  if (deb.state[i] !== STATE.resting) continue;
  worstIn = Math.min(worstIn, gap); worstOver = Math.max(worstOver, gap);
  if (deb.kind[i] === BODY.tree) {
    const ax = qrot([deb.q[i * 4], deb.q[i * 4 + 1], deb.q[i * 4 + 2], deb.q[i * 4 + 3]], [deb.axis0[o], deb.axis0[o + 1], deb.axis0[o + 2]], [0, 0, 0]);
    treesSeen++; if (Math.abs(ax[0] * up[0] + ax[1] * up[1] + ax[2] * up[2]) < 0.5) lying++;
  }
}
check(worstIn > -0.35 && worstOver < 1.2, `at rest on the ground, not in it: lowest points from ${worstIn.toFixed(2)} to ${worstOver.toFixed(2)} m over it`);
check(lying >= 0.8 * treesSeen, `thrown trees lie down: ${lying} of ${treesSeen}`);
for (const h of lakeTrees) if (h.alive) { const o = h.i * 3, r = Math.hypot(deb.pos[o], deb.pos[o + 1], deb.pos[o + 2]); if (Math.abs(r - R - LAKE) < 1.5) floating++; }
for (const h of lakeRocks) if (h.alive) { const o = h.i * 3, r = Math.hypot(deb.pos[o], deb.pos[o + 1], deb.pos[o + 2]), up = [0, 1, 2].map((j) => deb.pos[o + j] / r); if (r - R < LAKE - 2 && r - R - ground(...up) < 1.5) sunk++; }
check(floating >= 5 && sunk >= 5, `on the lake: wood floats (${floating} of 6 trees at its surface), stone sinks to its bed (${sunk} of 6)`);
check(most.q <= 128, `the height function is asked at most 128 times a frame (most: ${most.q})`);

// ---- 7. the trees' own make
const setsAtRest = make.sets;
step(1);
check(make.adds === trees.length + lakeTrees.length && make.sets === setsAtRest, `the trees' make: ${make.adds} added (one a tree), nothing handed to it while they lie still (${make.sets - setsAtRest} in a second)`);

// ---- 4. a crater under bodies at rest
const victim = all.find((h) => deb.state[h.i] === STATE.resting && deb.kind[h.i] !== BODY.tree && h.alive);
const vo = victim.i * 3, vr = Math.hypot(deb.pos[vo], deb.pos[vo + 1], deb.pos[vo + 2]), vup = [0, 1, 2].map((j) => deb.pos[vo + j] / vr);
const before = vr - R;
dig = { at: vup, r: 40 / R, depth: 12 };
app.terrain.deformSerial++;
step(5);
const after = Math.hypot(deb.pos[vo], deb.pos[vo + 1], deb.pos[vo + 2]) - R;
check(before - after > 10, `a body at rest falls into a crater made under it: ${before.toFixed(1)} m -> ${after.toFixed(1)} m (the crater 12 m deep)`);
dig = null; app.terrain.deformSerial++; step(3);

// ---- 2. the pool never grows; the oldest at rest go first; past the headroom they sink away
const lengths = () => [deb.pos, deb.vel, deb.q, deb.w, deb.inst.iP.array, deb.inst.iQ.array].map((a) => a.length).join(',');
const len0 = lengths();
const early = all.filter((h) => h.alive)[0];
let thrown = 0;
const late = [];
for (let k = 0; k < 600; k++) {
  const lat = (rnd() - 0.5) * 0.002, lon = (rnd() - 0.5) * 0.002;
  const h = deb.rock({ at: onGround(lat, lon, 2), size: 0.4, kind: 'clod' });
  if (h.alive) { thrown++; late.push(h); }
  if (k % 50 === 0) step(0.5);
}
check(lengths() === len0 && deb.count <= DEBRIS_N, `the pool never grows (${deb.count} bodies of ${DEBRIS_N}; 600 asked)`);
check(!early.alive && late[late.length - 1].alive, 'the oldest at rest are taken first, the newest kept');
step(4);
const st2 = deb.stats();
check(deb.count <= DEBRIS_N - 48 + 2, `past the headroom the oldest at rest sink away: ${deb.count} left after 4 s (sinking now ${st2.sinking})`);
check(make.removes > 0 && [...make.live.keys()].length === trees.concat(lakeTrees).filter((h) => h.alive).length, `the trees' make: a tree let go is removed from it (${make.removes} removed, ${make.live.size} left)`);

// ---- 5. fields
deb.clear(); step(0.1);
const fAt = onGround(0.0005, -0.0004), fUp = fAt.map((x) => x / Math.hypot(...fAt));
const lifted = [];
for (let k = 0; k < 8; k++) { const foot = onGround(0.0005 + (rnd() - 0.5) * 1e-4, -0.0004 + (rnd() - 0.5) * 1e-4); lifted.push(deb.tree({ tree: { at: foot, height: 10, crown: 3 } })); }
const swirl = deb.field({ kind: 'swirl', at: fAt, radius: 80, strength: 70, axis: fUp });
let high = 0;
step(3, () => { for (const h of lifted) if (h.alive) { const o = h.i * 3; high = Math.max(high, Math.hypot(deb.pos[o], deb.pos[o + 1], deb.pos[o + 2]) - R - ground(...fUp)); } });
check(high > 15, `a swirl lifts trees off the ground (the highest ${high.toFixed(0)} m up in 3 s)`);
swirl.end();
const pull = deb.field({ kind: 'pull', at: fAt.map((x, j) => x + fUp[j] * 40), radius: 300, strength: 90, core: 6 });
step(6);
check(pull.swallowed >= 6, `a pull swallows what reaches its core (${pull.swallowed} of ${lifted.length})`);
pull.end();

// ---- 6. the island
deb.clear(); step(0.1);
const iAt = onGround(-0.0006, 0.0006), iUp = iAt.map((x) => x / Math.hypot(...iAt));
const riders = [0, 1, 2, 3, 4, 5].map((k) => ({ at: onGround(-0.0006 + (k - 2.5) * 1.5e-5, 0.0006), height: 9, crown: 2.5 }));
let hits = 0, hitAt = null;
const isl = deb.island({ at: iAt, radius: 20, trees: riders, onHit: (e) => { hits++; hitAt = e.at; } });
check(isl.alive && deb.stats().riding === 6, `the island takes its trees with it (${deb.stats().riding} riding)`);
isl.at = iAt.map((x, j) => x + iUp[j] * 60);
step(3);
const ip = isl.pos, ih = Math.hypot(...ip) - R - ground(...iUp);
const r0 = deb.stats().riding, rider = deb.handles.find((h) => h && deb.state[h.i] === STATE.riding);
const rh = rider ? Math.hypot(...rider.at) - R - ground(...iUp) : 0;
check(ih > 50 && r0 === 6 && rh > 45, `held, it floats 60 m up (${ih.toFixed(0)} m) and its trees with it (one at ${rh.toFixed(0)} m)`);
const east = [-iUp[1], iUp[0], 0].map((x) => x / Math.hypot(iUp[0], iUp[1]));
isl.throw(east.map((x, j) => x * 40 - iUp[j] * 10));
step(8);
check(hits === 1 && isl.landed && !isl.alive, `thrown, it breaks on the ground once (onHit ${hits} time${hits === 1 ? '' : 's'})`);
const hr = hitAt ? Math.hypot(...hitAt) - R - ground(...hitAt.map((x) => x / Math.hypot(...hitAt))) : 99;
check(Math.abs(hr) < 3, `where it struck is on the ground (${hr.toFixed(1)} m)`);
const s6 = deb.stats();
check(s6.riding === 0 && s6.bodies >= 6, `its trees are flung and its body broken into pieces (${s6.bodies} bodies, none riding)`);

// ---- 8. burning bodies
deb.clear(); step(0.1); parts.bursts = 0;
for (let k = 0; k < 40; k++) deb.rock({ at: onGround((rnd() - 0.5) * 1e-3, (rnd() - 0.5) * 1e-3, 1), size: 1, burning: true });
let mostBursts = 0;
step(2, () => { mostBursts = Math.max(mostBursts, parts.bursts); parts.bursts = 0; });
check(mostBursts > 0 && mostBursts <= 40, `burning bodies throw flame and smoke, at most ${mostBursts} bursts a frame for 40 of them`);
deb.clear();
check(deb.count === 0 && make.live.size === 0 && !deb.mesh.visible, 'clear(): nothing left, every tree let go of');

console.log(failed ? `\n${failed} FAILED` : '\ndebris: bodies come to rest, the pool holds, the island flies and breaks');
process.exit(failed ? 1 : 0);
