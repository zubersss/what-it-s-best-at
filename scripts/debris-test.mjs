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
//  8. burning bodies throw flame and smoke, a few bursts a frame;
//  9. what the damage map did to a tree goes with it: charred stays charred, a cut tree is its stump;
// 10. a deformation wakes only the bodies at rest it reaches, and a body at rest asks again once in
//     60 frames (the bodies at rest cost nothing);
// 11. the drawn rock touches the ground where it is drawn, and a slab comes to rest on its face;
// 12. the island's index is filled once (an index goes up at the draw itself, inside the picture);
// 13. the eye's slice: a body or an island nearer than the terrain's near plane is drawn again there.
//   node scripts/debris-test.mjs [--break ground|rest|sink|budget|wakeall|point|keep]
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
const make = { adds: 0, sets: 0, removes: 0, live: new Map(), burnt: new Map(), add(t, o) { this.adds++; const s = this.adds; this.live.set(s, o); this.burnt.set(s, o.burnt); return s; }, set(s, at, q, burnt) { this.sets++; if (!this.live.has(s)) throw new Error('set on a removed slot'); this.burnt.set(s, burnt); }, remove(s) { this.removes++; this.live.delete(s); } };
const parts = { bursts: 0, burst(b) { this.bursts++; return b.count || 1; } };
// (the terrain: its serial and its local test, as Terrain.deformedSince answers: a log of what changed where)
const terrain = {
  deformSerial: 0, log: [],
  deform(dir, reach) { this.log.push({ serial: ++this.deformSerial, dir, reach }); },
  deformedSince(since, c, r) {
    const l = Math.hypot(c[0], c[1], c[2]);
    return this.log.some((e) => e.serial > since && R * Math.acos(Math.min(1, (c[0] * e.dir[0] + c[1] * e.dir[1] + c[2] * e.dir[2]) / l)) < r + e.reach);
  },
};
if (brk === 'wakeall') delete terrain.deformedSince;
// (the rule that keeps what lies about within bounds is checked by itself, in 14: out of the way until then)
const KEEP = { ...DEBRIS_LIMITS };
DEBRIS_LIMITS.restKeep = 1e9; DEBRIS_LIMITS.restFar = 1e9;
const app = { trees: { debris: make }, terrain };
const deb = new Debris(app, parts);
deb.setWorld(world, hs);
const rig = { pos: new THREE.Vector3(...onGround(0.001, 0.001, 100)) };
const step = (sec, each) => { for (let t = 0; t < sec; t += 1 / 30) { calls = 0; deb.update(1 / 30, rig, 0); each?.(); } };

if (brk === 'ground') { const c = deb._contact.bind(deb); deb._contact = function (i, dt, K) { if (this.kind[i] === BODY.rock) return; c(i, dt, K); }; }
if (brk === 'rest') for (const k of DEBRIS_KINDS) k.e = 1.3;
if (brk === 'sink') deb._sinkOldest = () => {};
if (brk === 'budget') DEBRIS_LIMITS.queries = 1e9;
if (brk === 'point') deb._points = function (i, up, tree) { const o = i * 3, out = this._pts; if (tree) return Debris.prototype._points.call(this, i, up, tree); const s = this.size[i] * (this.kind[i] === BODY.chunk ? 0.5 : 0.8), r0 = Math.hypot(this.pos[o], this.pos[o + 1], this.pos[o + 2]); out[0].r[0] = -up[0] * s; out[0].r[1] = -up[1] * s; out[0].r[2] = -up[2] * s; out[0].h = r0 - s; return 1; };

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
// ---- 11. the drawn rock touches the ground where it is drawn: its lowest drawn corner (the make's
// own template times what the make is handed: stretch, size, turn, place), not the contact's own point
{
  const tpl = deb.rockGeo.attributes.position, IP = deb.inst.iP.array, IQ = deb.inst.iQ.array, IS = deb.inst.iS.array;
  let under = 0, over = 0, slabs = 0, flat = 0, n = 0;
  for (const h of all) {
    const i = h.i;
    if (deb.kind[i] === BODY.tree || deb.state[i] !== STATE.resting) continue;
    const o = 2 * i * 4, q = [IQ[o], IQ[o + 1], IQ[o + 2], IQ[o + 3]], c = [0, 1, 2].map((j) => deb.anchor[j] + IP[o + j]);
    const r = Math.hypot(...c), up = c.map((x) => x / r), g = ground(...up), w = deb.gWater[i];
    let low = Infinity;
    for (let k = 0; k < tpl.count; k++) {
      const v = qrot(q, [tpl.getX(k) * IS[o] * IP[o + 3], tpl.getY(k) * IS[o + 1] * IP[o + 3], tpl.getZ(k) * IS[o + 2] * IP[o + 3]], [0, 0, 0]);
      low = Math.min(low, Math.hypot(c[0] + v[0], c[1] + v[1], c[2] + v[2]) - R - g);
    }
    const size = IP[o + 3];
    under = Math.min(under, low / size); over = Math.max(over, low / size); n++;
    if (deb.kind[i] === BODY.chunk) { slabs++; const z = qrot(q, [0, 0, 1], [0, 0, 0]); if (Math.abs(z[0] * up[0] + z[1] * up[1] + z[2] * up[2]) > 0.8) flat++; }
  }
  check(n > 50 && under > -0.12 && over < 0.12, `a rock at rest is drawn on the ground: its lowest drawn corner from ${under.toFixed(2)} to ${over.toFixed(2)} of its size over the ground (${n} rocks, clods and chunks)`);
  check(slabs > 10 && flat >= 0.8 * slabs, `a slab comes to rest on its face: ${flat} of ${slabs} chunks flat (a turn at random: one in five)`);
}
for (const h of lakeTrees) if (h.alive) { const o = h.i * 3, r = Math.hypot(deb.pos[o], deb.pos[o + 1], deb.pos[o + 2]); if (Math.abs(r - R - LAKE) < 1.5) floating++; }
for (const h of lakeRocks) if (h.alive) { const o = h.i * 3, r = Math.hypot(deb.pos[o], deb.pos[o + 1], deb.pos[o + 2]), up = [0, 1, 2].map((j) => deb.pos[o + j] / r); if (r - R < LAKE - 2 && r - R - ground(...up) < 1.5) sunk++; }
check(floating >= 5 && sunk >= 5, `on the lake: wood floats (${floating} of 6 trees at its surface), stone sinks to its bed (${sunk} of 6)`);
check(most.q <= 128, `the height function is asked at most 128 times a frame (most: ${most.q})`);

// ---- 7. the trees' own make
const setsAtRest = make.sets;
let mostQ = 0;
step(1, () => { mostQ = Math.max(mostQ, deb.queriesLast); });
check(make.adds === trees.length + lakeTrees.length && make.sets === setsAtRest, `the trees' make: ${make.adds} added (one a tree), nothing handed to it while they lie still (${make.sets - setsAtRest} in a second)`);
// ---- 10. the bodies at rest cost (nearly) nothing: one in 60 asks again each frame
const restingNow = deb.stats().resting;
check(mostQ <= Math.ceil(restingNow / 60) + 1, `${restingNow} bodies at rest ask the ground at most ${mostQ} times a frame (one in 60 a frame: ${Math.ceil(restingNow / 60)})`);
// ... and a deformation far away wakes none of them, nor moves one
{
  const before = all.filter((h) => h.alive).map((h) => [h.i, deb.pos[h.i * 3], deb.pos[h.i * 3 + 1], deb.pos[h.i * 3 + 2]]);
  terrain.deform(dirOf(0.3, 0.2), 40);
  let flying = 0;
  step(0.5, () => { flying = Math.max(flying, deb.stats().flying); });
  let moved = 0;
  for (const [i, x, y, z] of before) moved = Math.max(moved, Math.hypot(deb.pos[i * 3] - x, deb.pos[i * 3 + 1] - y, deb.pos[i * 3 + 2] - z));
  check(flying === 0 && moved === 0, `a crater 80 km away wakes no body at rest (${flying} woken, the most moved ${moved.toFixed(3)} m)`);
}

// ---- 4. a crater under bodies at rest
const victim = all.find((h) => deb.state[h.i] === STATE.resting && deb.kind[h.i] !== BODY.tree && h.alive);
const vo = victim.i * 3, vr = Math.hypot(deb.pos[vo], deb.pos[vo + 1], deb.pos[vo + 2]), vup = [0, 1, 2].map((j) => deb.pos[vo + j] / vr);
const before = vr - R;
dig = { at: vup, r: 40 / R, depth: 12 };
terrain.deform(vup, 40);
step(5);
const after = Math.hypot(deb.pos[vo], deb.pos[vo + 1], deb.pos[vo + 2]) - R;
check(before - after > 10, `a body at rest falls into a crater made under it: ${before.toFixed(1)} m -> ${after.toFixed(1)} m (the crater 12 m deep)`);
dig = null; terrain.deform(vup, 40); step(3);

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
const idxV = deb.islands.map((x) => x.geo.index.version);
const isl = deb.island({ at: iAt, radius: 20, trees: riders, onHit: (e) => { hits++; hitAt = e.at; } });
check(isl.alive && deb.stats().riding === 6, `the island takes its trees with it (${deb.stats().riding} riding)`);
// ---- 12. its index is the one filled once: never handed over again (three sends an index at the draw itself)
{
  const g = deb.islands.find((x) => x.on).geo, I = g.index.array, V = g.attributes.position.count;
  let bad = 0; for (let k = 0; k < g.drawRange.count; k++) if (I[k] >= V) bad++;
  check(deb.islands.every((x, k) => x.geo.index.version === idxV[k]) && g.drawRange.count > 0 && g.drawRange.count <= I.length && bad === 0,
    `the island's index is filled once and never handed over again (versions ${idxV} -> ${deb.islands.map((x) => x.geo.index.version)}, ${g.drawRange.count} drawn of ${I.length}, ${bad} past its ${V} corners)`);
}
// ---- 13. the eye's slice: what is nearer than the terrain's near plane is drawn again there, and only then
{
  const drawn = [], renderer = { render(m) { if (m.visible) drawn.push(m.name); } };
  const cam = isl.at.map((x, j) => x + iUp[j] * 3);           // (3 m over its middle, the island's top within reach)
  const eyeRig = { pos: new THREE.Vector3(...cam), camera: new THREE.PerspectiveCamera() };
  deb.update(1 / 30, eyeRig, 0);
  const has = typeof deb.drawEye === 'function';
  if (has) deb.drawEye({ renderer, rig: eyeRig, near: 12 });
  const near = drawn.slice();
  drawn.length = 0;
  if (has) deb.drawEye({ renderer, rig: { pos: new THREE.Vector3(...isl.at.map((x, j) => x + iUp[j] * 400)), camera: eyeRig.camera }, near: 12 });
  check(has && near.some((n) => /island/.test(n)) && drawn.length === 0 && !deb.islands.some((x) => x.eyeMesh?.visible),
    `the eye's slice draws the island when it is nearer than the near plane (${near.join(', ') || 'nothing'}), nothing from 400 m (${drawn.join(', ') || 'nothing'})`);
}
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
// ---- 9. what the damage map did to a tree goes with it
deb.clear(); step(0.1);
{
  const foot = onGround(0.0002, 0.0002), foot2 = onGround(0.00022, 0.0002), foot3 = onGround(0.00024, 0.0002);
  const charred = deb.tree({ tree: { at: foot, height: 12, crown: 3, burnt: 1, cut: -1 }, vel: [0, 0, 0] });
  const afire = deb.tree({ tree: { at: foot2, height: 12, crown: 3, burnt: 0, cut: -1 }, vel: [0, 0, 0], burning: true });
  const stump = deb.tree({ tree: { at: foot3, height: 14, crown: 3, burnt: 0, cut: 3 }, vel: [0, 0, 0] });
  const sc = deb.meta[charred.i].slot, sa = deb.meta[afire.i].slot, ss = deb.meta[stump.i].slot;
  const added = [make.live.get(sc)?.burnt, make.live.get(sa)?.burnt];
  let leastC = 1, leastA = 1;
  step(20, () => { leastC = Math.min(leastC, make.burnt.get(sc) ?? 0); leastA = Math.min(leastA, make.burnt.get(sa) ?? 0); });
  // (its fire out, it is moved again: a crater made beside it wakes it, and it is written again)
  const fo = afire.i * 3, fr = Math.hypot(deb.pos[fo], deb.pos[fo + 1], deb.pos[fo + 2]);
  const setsBefore = make.sets;
  terrain.deform([deb.pos[fo] / fr, deb.pos[fo + 1] / fr, deb.pos[fo + 2] / fr], 5);
  step(1, () => { leastC = Math.min(leastC, make.burnt.get(sc) ?? 0); leastA = Math.min(leastA, make.burnt.get(sa) ?? 0); });
  if (make.sets === setsBefore) check(false, 'the burnt-out tree was not moved again by the crater beside it (the check below asks nothing)');
  check(added[0] === 1 && leastC === 1, `a tree the fire had charred flies charred: handed to the make at ${added[0]}, at least ${leastC} in every frame after`);
  check(added[1] === 1 && leastA === 1 && deb.burn[afire.i] < 0.35, `a tree thrown burning stays charred when its fire is out (its fire at ${deb.burn[afire.i].toFixed(2)}, charred at least ${leastA})`);
  check(make.live.get(ss)?.below === 3 && make.live.get(ss)?.cut === undefined && Math.abs(deb.len[stump.i] - 3) < 1e-6, `a tree the map cut at 3 m flies as its stump (the make draws what stood below ${make.live.get(ss)?.below} m; the body ${deb.len[stump.i]} m long)`);
}

// ---- 14. what lies about is kept within bounds (the owner: cutting a wood down made the game slow): past
// restKeep bodies at rest the farthest from the traveller sink away first; one at rest restFar from the
// traveller ALONG THE GROUND, restFarS old, sinks away (a flier high over its felled wood keeps it); the
// governor's share never sinks what lies about (the cold review of 2026-12-02, its findings 3 and 5)
{
  if (brk !== 'keep') Object.assign(DEBRIS_LIMITS, { restKeep: KEEP.restKeep, restFar: KEEP.restFar, restFarS: KEEP.restFarS });
  const alive = (hs) => hs.filter((h) => h.alive && deb.state[h.i] === STATE.resting).length;
  // (a) 150 at the traveller's feet, 50 some 1 km off (0.004 rad on this world): the far ones go first
  deb.clear(); step(0.1);
  const near = [], mid = [];
  for (let k = 0; k < 150; k++) { const lat = (rnd() - 0.5) * 0.0012, lon = (rnd() - 0.5) * 0.0012; near.push(deb.rock({ at: onGround(lat, lon, 1), size: 0.4, kind: 'clod' })); }
  for (let k = 0; k < 50; k++) { const lat = 0.004 + (rnd() - 0.5) * 2e-4, lon = (rnd() - 0.5) * 2e-4; mid.push(deb.rock({ at: onGround(lat, lon, 1), size: 0.4, kind: 'clod' })); }
  step(8);
  const nearA = alive(near), midA = mid.filter((h) => h.alive && deb.state[h.i] === STATE.resting).length, allA = nearA + midA;
  check(allA <= KEEP.restKeep && nearA >= 145 && midA <= 12, `past ${KEEP.restKeep} at rest the farthest sink away first (after 8 s: ${nearA} of 150 at the traveller's feet at rest, ${midA} of 50 a kilometre off; ${allA} in all)`);
  // (b) the far rule, by the distance along the ground: 6 pieces 1.5 km off go after restFarS; 40 straight
  // under a flier 700 m up stay
  deb.clear(); step(0.1);
  const far = [], under = [];
  for (let k = 0; k < 6; k++) { const lat = 0.006 + (rnd() - 0.5) * 1e-4, lon = (rnd() - 0.5) * 1e-4; far.push(deb.rock({ at: onGround(lat, lon, 1), size: 0.4, kind: 'clod' })); }
  for (let k = 0; k < 40; k++) { const lat = 0.001 + (rnd() - 0.5) * 6e-4, lon = 0.001 + (rnd() - 0.5) * 6e-4; under.push(deb.rock({ at: onGround(lat, lon, 1), size: 0.4, kind: 'clod' })); }
  const pos0 = rig.pos.clone(); rig.pos.set(...onGround(0.001, 0.001, 700));
  step(8);
  const farAt8 = far.filter((h) => h.alive).length;
  step(DEBRIS_LIMITS.restFarS + 6);
  const farLeft = far.filter((h) => h.alive).length, underLeft = alive(under);
  rig.pos.copy(pos0);
  check(farAt8 === 6 && farLeft === 0 && underLeft === 40, `one at rest ${KEEP.restFar} m off along the ground sinks once ${KEEP.restFarS} s old (${farAt8} of 6 there at 8 s, ${farLeft} at ${KEEP.restFarS + 14} s), and the 40 under a flier 700 m up stay (${underLeft})`);
  // (c) the governor's share on for 4 s and put back: nothing that lay about sinks for it
  deb.clear(); step(0.1);
  const lying = [];
  for (let k = 0; k < 150; k++) { const lat = (rnd() - 0.5) * 0.0012, lon = (rnd() - 0.5) * 0.0012; lying.push(deb.rock({ at: onGround(lat, lon, 1), size: 0.4, kind: 'clod' })); }
  step(8);
  const before = alive(lying);
  deb.setShare(0.5); step(4); deb.setShare(1); step(4);
  const after = alive(lying);
  check(before >= 145 && after === before, `the governor's share on for 4 s and put back sinks nothing that lies about (${before} at rest before, ${after} after)`);
}

deb.clear();
check(deb.count === 0 && make.live.size === 0 && !deb.mesh.visible, 'clear(): nothing left, every tree let go of');

console.log(failed ? `\n${failed} FAILED` : '\ndebris: bodies come to rest, the pool holds, the island flies and breaks');
process.exit(failed ? 1 : 0);
