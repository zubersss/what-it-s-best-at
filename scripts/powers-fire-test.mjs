// The fire's four abilities without a browser (docs/briefs/powers.md, section 7; src/powers/abilities/
// fire.js): each built against a stand-in of the services on Haven's own ground (scripts/lib/
// abilityCtx.mjs) and stepped through its life in 0.05 s steps at a tap and at full charge: it ends;
// it burns, cratters, lights fires and lays trees over as section 7 says, at its sizes; on water it
// steams and rings and lights no fire; its work a frame stays bounded; two runs give the same calls.
//   node scripts/powers-fire-test.mjs [--break crater|water|bound|random]
import { standIn, fingerprint, calls } from './lib/abilityCtx.mjs';
import { POWERS, size, FLOOR_MIN } from '../src/powers/powerDefs.js';
import { FIRE } from '../src/powers/abilities/fire.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };

const S = await standIn();
const defs = Object.fromEntries(POWERS[1].abilities.map((d) => [d.id, d]));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
if (brk === 'crater') FIRE.fireball = class extends FIRE.fireball { constructor(ctx, s, ...a) { super(ctx, { ...s, crater: s.crater * 0.5 }, ...a); } };
if (brk === 'water') FIRE.inferno = class extends FIRE.inferno { constructor(ctx, ...a) { const g = ctx.ground; ctx.ground = (p, o = {}) => { g(p, o); o.water = false; return o; }; super(ctx, ...a); ctx.ground = g; } };
if (brk === 'random') { const r = Math.random; FIRE.firestorm = class extends FIRE.firestorm { constructor(ctx, ...a) { const rr = ctx.random; ctx.random = () => r(); super(ctx, ...a); ctx.random = rr; } }; }
if (brk === 'bound') { const u = FIRE.stream.prototype.hold; FIRE.stream.prototype.hold = function (dt, c) { for (let i = 0; i < 30; i++) u.call(this, dt, c); }; }

const LAT = -58.68, LON = 26.99;
const flat = S.castAt(LAT, LON, { toward: 60, down: 8 });
const high = S.castAt(LAT, LON, { over: 150, toward: 60, down: 30 });
const shore = S.world.places.find((q) => q.id === 'eastshore') || { lat: LAT, lon: LON };
const water = S.findWater(shore.lat, shore.lon);
const wet = water ? S.castAt(water[0], water[1], { over: 40, toward: 0, down: 60 }) : null;
check('a dry place and water', flat.hit && !flat.water && high.hit && !high.water && !!wet && wet.water);

function bounded(name, frames, lim) {
  const worst = { treesIn: 0, ground: 0, particles: 0, marks: 0, deforms: 0, debris: 0, gusts: 0 };
  for (const f of frames) for (const k in worst) worst[k] = Math.max(worst[k], f[k]);
  const bad = Object.keys(lim).filter((k) => worst[k] > lim[k]);
  check(`${name}: its work a frame bounded`, !bad.length, Object.entries(worst).map(([k, v]) => `${k} ${v}`).join(', ') + (bad.length ? ` | over: ${bad}` : ''));
}
// (the inferno's cast frame asks the ground some 30 times: its eight fires and lakes looked for)
const LIM = { treesIn: 3, ground: 40, particles: 3000, marks: 14, deforms: 2, debris: 40, gusts: 2 };

for (const charge of [0.15, 1]) {
  const tag = `c=${charge}`;
  // ---- Fireball
  {
    const def = defs.fireball, s = size(def, charge), r = S.run(FIRE.fireball, def, charge, high);
    const fly = high.dist / s.speed;
    check(`fireball ${tag}: flies to the aim point, bursts, ends`, r.ended && r.age > fly && r.age < fly + 3, `${r.age.toFixed(2)} s, flight ${fly.toFixed(2)} s`);
    const cr = calls(r.ctx.log, 'deform');
    check(`fireball ${tag}: a crater of its size at the aim point`, cr.length === 1 && cr[0].kind === 'crater' && near(cr[0].radius, s.crater, 1e-6) && near(cr[0].depth, s.crater * s.craterDepthK, 1e-6) && dist(cr[0].at, high.at) < 2 * s.size + 1, cr[0] ? `R ${cr[0].radius.toFixed(1)} D ${cr[0].depth.toFixed(1)}, ${dist(cr[0].at, high.at).toFixed(1)} m from the aim` : 'none');
    const m = calls(r.ctx.log, 'mark');
    check(`fireball ${tag}: burnt to its burn radius, the middle gone`, m.some((x) => x.burn === 1 && near(x.r, s.burn, 1e-6)) && m.some((x) => x.gone === 0.6 && near(x.r, 0.4 * s.burn, 1e-6)));
    const ig = calls(r.ctx.log, 'ignite');
    check(`fireball ${tag}: a fire that spreads, to its most`, ig.length === 1 && near(ig[0].speed, s.spread, 1e-6) && near(ig[0].max, Math.max(s.burn, s.spreadMax), 1e-6));
    check(`fireball ${tag}: a flash, a light, a sound`, calls(r.ctx.log, 'flash').length >= 1 && calls(r.ctx.log, 'light').length >= 2 && calls(r.ctx.log, 'sound').some((x) => x.kind === 'explosion'));
    const th = calls(r.ctx.log, 'debris.tree');
    check(`fireball ${tag}: the trees inside 0.4 burn thrown burning`, th.every((t) => t.burning && dist(t.tree.at, cr[0].at) <= 0.4 * s.burn + 1) && th.length <= 40, `${th.length}`);
    bounded(`fireball ${tag}`, r.frames, LIM);
  }
  // ---- Flame Stream (held 3 s)
  {
    const def = defs.stream, s1 = size(def, 1), r = S.run(FIRE.stream, def, charge, flat, { hold: 3 });
    check(`stream ${tag}: lives while held, ends a second after`, r.ended && near(r.age, 4, 0.15), `${r.age.toFixed(2)} s`);
    const burns = calls(r.ctx.log, 'mark').filter((m) => m.burn === 1);
    check(`stream ${tag}: burns where it meets the ground every ${def.igniteEvery} s`, burns.length >= 3 / def.igniteEvery - 2 && burns.length <= 3 / def.igniteEvery + 1, `${burns.length} marks`);
    const ig = calls(r.ctx.log, 'ignite');
    const apart = ig.every((a, i) => ig.every((b, j) => i === j || dist(a.at, b.at) >= 15));
    check(`stream ${tag}: fires lit, never two within 15 m`, ig.length >= 1 && apart, `${ig.length}`);
    const reach = r.ability.reach;
    check(`stream ${tag}: its reach within the most it has`, reach > 5 && reach <= s1.reach + 1e-6, `${reach.toFixed(1)} m`);
    bounded(`stream ${tag}`, r.frames, LIM);
  }
  // ---- Firestorm
  {
    const def = defs.firestorm, s = size(def, charge), r = S.run(FIRE.firestorm, def, charge, high);
    check(`firestorm ${tag}: its comets fall over ${def.over} s, then it ends`, r.ended && r.age < def.over + 2.5, `${r.age.toFixed(2)} s`);
    const strikes = calls(r.ctx.log, 'mark').filter((m) => m.burn === 1 && near(m.r, s.burn, 1e-6));
    const wetStrikes = calls(r.ctx.log, 'water.ring').length;
    check(`firestorm ${tag}: every comet strikes inside its disc`, strikes.length + wetStrikes === Math.round(s.count) && strikes.every((m) => S.R * dist(m.at.map((x) => x / Math.hypot(...m.at)), high.at.map((x) => x / Math.hypot(...high.at))) <= s.r + 2), `${strikes.length} on land, ${wetStrikes} on water, of ${Math.round(s.count)}`);
    const cr = calls(r.ctx.log, 'deform');
    check(`firestorm ${tag}: craters few (at most 8), each of its size`, cr.length >= 1 && cr.length <= 8 && cr.every((d) => d.kind === 'crater' && near(d.radius, s.crater, 1e-6)), `${cr.length}`);
    check(`firestorm ${tag}: fires lit (at most 12), the clouds over it lit red, a pyrocumulus`, calls(r.ctx.log, 'ignite').length >= 1 && calls(r.ctx.log, 'ignite').length <= 12 && calls(r.ctx.log, 'sky.glow').length === 1 && calls(r.ctx.log, 'sky.cell').length === 1);
    bounded(`firestorm ${tag}`, r.frames, LIM);
  }
  // ---- Inferno
  {
    const def = defs.inferno, s = size(def, charge), r = S.run(FIRE.inferno, def, charge, high);
    check(`inferno ${tag}: ends`, r.ended && near(r.age, 12, 0.1));
    const m = calls(r.ctx.log, 'mark');
    const core = m.find((x) => x.shape === 'disc' && x.gone === 0.8), ring = m.find((x) => x.shape === 'ring' && x.burn === 1), lean = m.find((x) => x.lean);
    check(`inferno ${tag}: ash and char inside 0.6 r, burning to r, the wood beyond knocked outward to 1.3 r`,
      core && near(core.r, s.charK * s.r, 1e-6) && core.burn === 1 && ring && near(ring.r0, s.charK * s.r, 1e-6) && near(ring.r1, s.r, 1e-6) && lean && lean.lean.mode === 'out' && near(lean.r1, 1.3 * s.r, 1e-6));
    const cr = calls(r.ctx.log, 'deform');
    check(`inferno ${tag}: a crater of 0.08 r`, cr.length === 1 && near(cr[0].radius, s.craterK * s.r, 1e-6) && Math.hypot(...cr[0].at) - S.R - cr[0].depth > FLOOR_MIN);
    const ig = calls(r.ctx.log, 'ignite');
    check(`inferno ${tag}: fires round the edge (8 where it is dry)`, ig.length >= 4 && ig.length <= 8 && ig.every((f) => near(dist(f.at, high.at), s.r, 0.15 * s.r)), `${ig.length}`);
    const hole = calls(r.ctx.log, 'sky.hole'), cell = calls(r.ctx.log, 'sky.cell');
    check(`inferno ${tag}: a hole in the clouds 2 r, a mushroom ${s.plume.toFixed(0)} m high`, hole.length === 1 && near(hole[0].radius, s.r, 1e-6) && cell.length === (s.r >= 150 ? 2 : 1) && near(Math.max(...cell.map((x) => x.top)) - (Math.hypot(...high.at) - S.R), s.plume, 30));
    check(`inferno ${tag}: a white flash`, calls(r.ctx.log, 'flash').some((f) => f.power === 6));
    bounded(`inferno ${tag}`, r.frames, LIM);
  }
}
// ---- on water: steam and rings, no fire lit, no crater
if (wet) {
  for (const id of ['fireball', 'inferno']) {
    const r = S.run(FIRE[id], defs[id], 1, wet);
    check(`${id} on water: steam and rings, no fire, no crater`, calls(r.ctx.log, 'burst').some((b) => b.kind === 'steam') && calls(r.ctx.log, 'water.ring').length >= 1 && calls(r.ctx.log, 'deform').length === 0 && calls(r.ctx.log, 'ignite').every((f) => !S.groundOf(f.at.map((x) => x / Math.hypot(...f.at))).water), `${calls(r.ctx.log, 'ignite').length} fires on the shore`);
  }
}
// ---- deterministic
for (const id of ['fireball', 'stream', 'firestorm', 'inferno']) {
  const c = id === 'stream' ? flat : high;
  const a = fingerprint(S.run(FIRE[id], defs[id], 0.8, c).ctx.log), b = fingerprint(S.run(FIRE[id], defs[id], 0.8, c).ctx.log);
  check(`${id}: two runs give the same calls`, a === b, `${a.length} characters`);
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
