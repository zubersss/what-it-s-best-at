// The wind's four abilities without a browser (docs/briefs/powers.md, section 7; src/powers/abilities/
// wind.js): each built against a stand-in of the services on Haven's own ground (scripts/lib/
// abilityCtx.mjs) and stepped through its life in the screenshot casts' 0.05 s steps, at a tap (0.15)
// and at full charge: it ends; it leaves the marks and the ground's shape section 7 says, of the kinds
// and sizes its numbers give; its work a frame stays bounded (tree lists asked, ground asked, particles,
// marks, shapes of the ground); two runs give the same calls. Some seconds.
//   node scripts/powers-wind-test.mjs [--break mark|bound|random|end]
import { standIn, fingerprint, calls } from './lib/abilityCtx.mjs';
import { POWERS, size } from '../src/powers/powerDefs.js';
import { WIND } from '../src/powers/abilities/wind.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };

const S = await standIn();
const defs = Object.fromEntries(POWERS[0].abilities.map((d) => [d.id, d]));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// (the faults --break puts in)
if (brk === 'mark') WIND.cyclone = class extends WIND.cyclone { constructor(ctx, ...a) { const m = ctx.mark; ctx.mark = (x) => (x.lean ? null : m(x)); super(ctx, ...a); ctx.mark = m; } };
if (brk === 'random') { const r = Math.random; WIND.gale = class extends WIND.gale { constructor(ctx, ...a) { const rr = ctx.random; ctx.random = () => r(); super(ctx, ...a); ctx.random = rr; } }; }
if (brk === 'end') { const u = WIND.blade.prototype.update; WIND.blade.prototype.update = function (dt) { u.call(this, dt); return true; }; }
if (brk === 'bound') { const t = WIND.tornado.prototype._tick; WIND.tornado.prototype.update = function (dt) { this.age += dt; this._tick({ water: false, up: [0, 0, 1] }); this.budget.times.length = 0; return this.age < this.s.life; }; }

// the opening view (woods and meadow), looking along the ground; a cast from 120 m up for the cyclone
const LAT = -58.68, LON = 26.99;
const flat = S.castAt(LAT, LON, { toward: 60, down: 4 });
const high = S.castAt(LAT, LON, { over: 120, toward: 60, down: 35 });
const shore = S.world.places.find((q) => q.id === 'eastshore') || { lat: LAT, lon: LON };
const water = S.findWater(shore.lat, shore.lon);
const wet = water ? S.castAt(water[0], water[1], { over: 40, toward: 0, down: 60 }) : null;
check('a dry place and water near the opening view', flat.hit && !flat.water && !!wet && wet.water, water ? `water at ${water.map((x) => x.toFixed(3))}` : 'none');

// each ability's work a frame: bounded
function bounded(name, frames, lim) {
  let worst = { treesIn: 0, ground: 0, particles: 0, marks: 0, deforms: 0, debris: 0, gusts: 0 };
  for (const f of frames) for (const k in worst) worst[k] = Math.max(worst[k], f[k]);
  const bad = Object.keys(lim).filter((k) => worst[k] > lim[k]);
  check(`${name}: its work a frame bounded`, !bad.length, Object.entries(worst).map(([k, v]) => `${k} ${v}`).join(', ') + (bad.length ? ` | over: ${bad}` : ''));
}
const LIM = { treesIn: 2, ground: 40, particles: 2500, marks: 6, deforms: 1, debris: 40, gusts: 2 };

for (const charge of [0.15, 1]) {
  const tag = `c=${charge}`;
  // ---- Gale
  {
    const def = defs.gale, s = size(def, charge), r = S.run(WIND.gale, def, charge, flat);
    check(`gale ${tag}: ends after its life`, r.ended && near(r.age, s.life, 0.2), `${r.age.toFixed(2)} s for ${s.life.toFixed(2)}`);
    const press = calls(r.ctx.log, 'mark').filter((m) => m.press);
    check(`gale ${tag}: the grass pressed along the wind, rising again over 20 s`, press.length === 1 && press[0].press.mode === 'along' && press[0].heal === 20 && press[0].reach >= 0.5 * s.reach, press.map((m) => `${m.shape} reach ${m.reach?.toFixed(0)}`).join());
    const gusts = calls(r.ctx.log, 'gust');
    check(`gale ${tag}: a gust along the aim every frame of its life`, gusts.length >= Math.floor(s.life / 0.05) - 1 && gusts.every((g) => g.mode === 'along' && near(g.radius, s.reach / 2 + 5, 0.01)), `${gusts.length}`);
    const thrown = calls(r.ctx.log, 'debris.tree');
    check(`gale ${tag}: trees thrown only from 0.7 (${charge >= s.uprootFrom ? 'some' : 'none'})`, charge >= s.uprootFrom ? thrown.length > 0 && thrown.length <= 40 : thrown.length === 0, `${thrown.length}`);
    check(`gale ${tag}: leaves torn off the trees in the cone`, calls(r.ctx.log, 'leaves.burst').length > 0);
    bounded(`gale ${tag}`, r.frames, LIM);
  }
  // ---- Wind Blade
  {
    const def = defs.blade, s = size(def, charge), r = S.run(WIND.blade, def, charge, flat);
    const cuts = calls(r.ctx.log, 'mark').filter((m) => m.cut !== undefined);
    const mown = cuts.filter((m) => m.cut < 0.2);
    check(`blade ${tag}: ends`, r.ended && r.age < s.range / s.speed + 1, `${r.age.toFixed(2)} s`);
    check(`blade ${tag}: a strip cut, its width the blade's`, cuts.length >= 3 && cuts.every((m) => m.shape === 'capsule' && near(m.r, s.width / 2, 1e-6)), `${cuts.length} marks, ${mown.length} mown to stubble`);
    const len = cuts.reduce((a, m) => a + dist(m.a, m.b), 0);
    const end = r.ability.why;
    check(`blade ${tag}: the strip as long as its flight (to its range or a rise it strikes)`, end === 'wall' ? len > 10 : len > 0.6 * s.range, `${len.toFixed(0)} m of ${s.range.toFixed(0)}, ended by ${end}`);
    const gouge = calls(r.ctx.log, 'deform');
    check(`blade ${tag}: it ends in a gouge 6 m long, 1.2 m deep`, gouge.length === 1 && gouge[0].kind === 'cut' && near(dist(gouge[0].a, gouge[0].b), 6, 0.01) && gouge[0].depth === 1.2);
    const tops = calls(r.ctx.log, 'debris.tree');
    check(`blade ${tag}: trees cut, their tops thrown the way it flew`, tops.length > 0 && tops.length <= 40 && tops.every((t) => t.cut !== undefined), `${tops.length}`);
    bounded(`blade ${tag}`, r.frames, LIM);
  }
  // ---- Tornado
  {
    const def = defs.tornado, s = size(def, charge), r = S.run(WIND.tornado, def, charge, flat);
    check(`tornado ${tag}: lives its life, then fades`, r.ended && near(r.age, s.life + 2, 0.2), `${r.age.toFixed(1)} s for ${s.life.toFixed(1)}`);
    const track = calls(r.ctx.log, 'mark').filter((m) => m.gone === 1 && m.shape === 'capsule');
    const walked = track.reduce((a, m) => a + dist(m.a, m.b), 0);
    check(`tornado ${tag}: its track torn bare (gone), width 1.4 r, as far as it walked`, track.length > 0 && track.every((m) => near(m.r, 0.7 * s.r, 1e-6)) && near(walked, s.speed * s.life, 0.15 * s.speed * s.life), `${track.length} marks, ${walked.toFixed(0)} m of ${(s.speed * s.life).toFixed(0)}`);
    const thrown = calls(r.ctx.log, 'debris.tree');
    check(`tornado ${tag}: trees thrown up the funnel, never more than 40 in the air`, thrown.length > 0, `${thrown.length} in all`);
    check(`tornado ${tag}: a funnel cloud over it, a hole after`, calls(r.ctx.log, 'sky.cell').length === 1 && calls(r.ctx.log, 'sky.hole').length === 1);
    check(`tornado ${tag}: a swirl every frame`, calls(r.ctx.log, 'gust').every((g) => g.mode === 'swirl'));
    bounded(`tornado ${tag}`, r.frames, LIM);
    let inAir = 0, worst = 0; const times = [];
    r.frames.forEach((f, i) => { for (let k = 0; k < f.debris; k++) times.push(i * 0.05); const now = i * 0.05; worst = Math.max(worst, times.filter((t) => now - t < 5.99).length); });
    check(`tornado ${tag}: at most 40 trees thrown within any 6 s`, worst <= 40, `${worst}`);
  }
  // ---- Cyclone
  {
    const def = defs.cyclone, s = size(def, charge), r = S.run(WIND.cyclone, def, charge, high);
    check(`cyclone ${tag}: ends after its ring`, r.ended && near(r.age, s.grow + 1.5, 0.1));
    const m = calls(r.ctx.log, 'mark');
    const lean = m.find((x) => x.lean), press = m.find((x) => x.press);
    check(`cyclone ${tag}: every tree inside laid flat outward, growing with the ring`, lean && lean.shape === 'disc' && lean.lean.mode === 'out' && lean.lean.amount === 1 && near(lean.r, s.r, 1e-6) && lean.grow === s.grow);
    check(`cyclone ${tag}: the grass pressed outward, rising over 40 s`, press && press.press.mode === 'out' && press.heal === 40 && near(press.r, s.r, 1e-6));
    const hole = calls(r.ctx.log, 'sky.hole');
    check(`cyclone ${tag}: a clear eye in the clouds 3 r wide`, hole.length === 1 && near(2 * hole[0].radius, s.cloudHoleK * s.r, 1e-6) && hole[0].life === 300);
    const thrown = calls(r.ctx.log, 'debris.tree'), mid = high.at;
    check(`cyclone ${tag}: the inner third thrown outward`, thrown.length > 0 && thrown.length <= 40 && thrown.every((t) => dist(t.tree.at, mid) <= s.uprootK * s.r + 5), `${thrown.length}`);
    check(`cyclone ${tag}: no ground moved (wind)`, calls(r.ctx.log, 'deform').length === 0);
    bounded(`cyclone ${tag}`, r.frames, LIM);
  }
}
// ---- on water: spray and rings, no marks of dry land where it does not belong
if (wet) {
  const r = S.run(WIND.cyclone, defs.cyclone, 1, wet);
  check('cyclone on water: rings on the water', calls(r.ctx.log, 'water.ring').length === 1);
  const g = S.run(WIND.gale, defs.gale, 1, wet);
  check('gale on water: spray and a ring', calls(g.ctx.log, 'burst').some((b) => b.kind === 'spray') && calls(g.ctx.log, 'water.ring').length >= 1);
}
// ---- deterministic: two runs, the same calls
for (const id of ['gale', 'blade', 'tornado', 'cyclone']) {
  const c = id === 'cyclone' ? high : flat;
  const a = fingerprint(S.run(WIND[id], defs[id], 0.8, c).ctx.log), b = fingerprint(S.run(WIND[id], defs[id], 0.8, c).ctx.log);
  check(`${id}: two runs give the same calls`, a === b, `${a.length} characters`);
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
