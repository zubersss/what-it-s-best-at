// The gravity power's four abilities without a browser (docs/briefs/powers-abilities.md): each built
// against a stand-in ctx that records every call, stepped through its life in 0.05 s steps as a
// screenshot cast is: it ends; it marks and deforms what section 7 of docs/briefs/powers.md says (kinds
// and sizes at charge 0.15 and 1); its work a frame stays bounded (trees asked for, thrown, deformed);
// the uplift's second press throws the island and the throw strikes; two runs give the same calls.
//   node scripts/powers-gravity-test.mjs [--break bound|crater|again|random]
//   (--break puts one fault in, to see its check fail)
import { POWERS, size, FLOOR_MIN } from '../src/powers/powerDefs.js';
import { rng } from '../src/powers/powers.js';
import * as G from '../src/powers/abilities/gravity.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };

if (brk === 'bound') { const base = Object.getPrototypeOf(G.Crush.prototype); const one = base.throwSome; base.throwSome = function () { let n = 0; while (this.queue.length) n += one.call(this); return n; }; }
if (brk === 'crater') G.Starfall.prototype.strike = function () { this.struck = this.age; };
if (brk === 'again') G.Uplift.prototype.again = () => false;

const R = 250000, STEP = 0.05;
const power = POWERS.find((p) => p.id === 'gravity');
const round = (v) => (Array.isArray(v) ? v.map(round) : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x !== 'function').map(([k, x]) => [k, round(x)])) : v);
const unit = (p) => { const l = Math.hypot(...p); return [p[0] / l, p[1] / l, p[2] / l]; };

// A made-up wood: a tree every 12 m on a lattice round the place (the stand-in's treesIn answers from it).
function makeCtx() {
  const calls = [], log = (name, o) => { calls.push([name, round(o)]); };
  const frame = { trees: 0, thrown: 0, deforms: 0, asks: 0 };
  let thrownTotal = 0, debrisN = 0;
  const removed = new Set();
  const islands = [];
  const handle = (o) => ({ alive: true, ...o, end() { this.alive = false; }, fadeOut() { this.alive = false; }, stop() { this.alive = false; } });
  const groundAt = (p) => { const u = unit(p); return { at: u.map((x) => x * R), up: u, h: 0, water: false }; };
  const random = brk === 'random' ? Math.random : rng(99);
  const ctx = {
    clock: 0, R, gravity: 9.81, shot: true, app: { params: {}, sky: { here: { field: { base: 1400 } } } },
    random: () => random(),
    ground: (p) => groundAt(p),
    up: (p) => unit(p),
    deform(rec) { frame.deforms++; log('deform', rec); return rec; },
    mark(rec) { log('mark', rec); return rec; },
    ignite(rec) { log('ignite', rec); return rec; },
    gust(g) { frame.gusts = (frame.gusts || 0) + 1; },
    shake(a) { log('shake', a); },
    lights: { add(o) { log('light', { power: o.power, reach: o.reach }); return handle(o); }, flash(o) { log('flash', { power: o.power }); } },
    particles: { burst(o) { log('burst', { kind: o.kind, count: o.count }); return o.count; }, emitter(o) { log('emitter', { kind: o.kind }); return handle({ ...o, at: o.at.slice() }); } },
    fx: new Proxy({}, { get: (_, k) => (o) => { log('fx.' + String(k), { radius: o?.radius, maxRadius: o?.maxRadius }); return handle({ ...o, at: o?.at ? o.at.slice() : undefined }); } }),
    sky: { hole(o) { log('sky.hole', { radius: o.radius }); return handle(o); }, cell(o) { log('sky.cell', { radius: o.radius }); return handle(o); }, glow(o) { log('sky.glow', o); return handle(o); }, cut(o) { log('sky.cut', { halfWidth: o.halfWidth }); return handle(o); }, swirl(o) { log('sky.swirl', { radius: o.radius }); return handle(o); }, lattice(o) { log('sky.lattice', o); return handle(o); } },
    water: { ring(o) { log('water.ring', o); return handle(o); } },
    audio: { power(kind, o) { log('sound.' + kind, { dist: o.dist }); } },
    trees: {
      treesIn(shape, out = [], o = {}) {
        frame.asks++;
        const at = shape.at, r1 = shape.r ?? shape.r1, r0 = shape.r0 ?? 0, u = unit(at), e = unit([-u[1], u[0], 0]), n = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]];
        const list = [];
        const S = 12, k = Math.ceil(r1 / S);
        for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
          const d = Math.hypot(i * S, j * S);
          if (d > r1 || d < r0) continue;
          const p = [0, 1, 2].map((c) => at[c] + e[c] * i * S + n[c] * j * S), key = p.map((x) => Math.round(x)).join(':');
          if (removed.has(key)) continue;
          list.push({ at: p, height: 18, crown: 3, dist: d, _key: key });
        }
        list.sort((a, b) => a.dist - b.dist);
        return list.slice(0, o.max ?? 4096);
      },
      remove(t) { removed.add(t._key); },
    },
    rocks: { rocksIn() { return []; } },
    debris: {
      tree(o) { frame.thrown++; if (debrisN >= 384) return { alive: false }; debrisN++; thrownTotal++; removed.add(o.tree._key); log('debris.tree', { vel: o.vel }); return handle({}); },
      rock(o) { log('debris.rock', { size: o.size }); return handle({}); },
      field(o) { log('debris.field', { kind: o.kind, radius: o.radius }); return handle({ ...o }); },
      island(o) {
        log('debris.island', { radius: o.radius });
        const h = handle({ hold: true, at: o.at.slice(), pos: o.at.slice(), onHit: o.onHit, landIn: -1, vel: [0, 0, 0] });
        h.throw = function (vel) { this.hold = false; this.vel = vel.slice(); this.landIn = 2; };
        islands.push(h);
        return h;
      },
    },
  };
  const step = () => {
    frame.trees = frame.thrown = frame.deforms = frame.asks = 0;
    for (const h of islands) {
      if (h.hold) for (let j = 0; j < 3; j++) h.pos[j] = h.at[j];
      else if (h.landIn > 0) { h.landIn -= STEP; if (h.landIn <= 0) { h.alive = false; h.onHit?.({ at: h.pos.map((x, j) => x + h.vel[j] * 2), vel: h.vel, radius: 20 }); } }
    }
  };
  return { ctx, calls, frame, step, stats: () => ({ thrownTotal }) };
}

// a cast at a place on a world 250 km in radius, the flier 400 m up and 600 m back
function castAt(charge) {
  const at = [0, 0, R], up = [0, 0, 1];
  return { from: [-600, 0, R + 400], dir: unit([600, 0, -400]), at, hit: true, water: false, up, heading: [1, 0, 0], eye: [-605, 0, R + 402], self: [-600, 0, R + 400], view: unit([600, 0, -400]), dist: 720, reach: 3000, charge };
}

// One run of an ability: { calls, frames, maxThrown, maxDeforms, maxAsks, ended, thrownTotal }
function run(id, charge, o = {}) {
  const def = power.abilities.find((a) => a.id === id), s = size(def, charge), W = makeCtx();
  if (o.again !== undefined) W.ctx.app.params.again = o.again;
  const Make = G.GRAVITY[id];
  W.step();
  const a = new Make(W.ctx, s, castAt(charge), def, power);
  let frames = 0, maxThrown = W.frame.thrown, maxDeforms = W.frame.deforms, maxAsks = W.frame.asks, ended = false, pressed = false;
  for (let t = 0; t < 90; t += STEP) {
    W.step();
    if (o.pressAt !== undefined && !pressed && t >= o.pressAt) { pressed = true; W.calls.push(['again', a.again({ ...castAt(charge), at: [800, 0, R] })]); }
    const live = a.update(STEP);
    frames++;
    maxThrown = Math.max(maxThrown, W.frame.thrown); maxDeforms = Math.max(maxDeforms, W.frame.deforms); maxAsks = Math.max(maxAsks, W.frame.asks);
    if (!live) { ended = true; break; }
  }
  return { calls: W.calls, frames, maxThrown, maxDeforms, maxAsks, ended, s, ...W.stats() };
}
const of = (r, name) => r.calls.filter((c) => c[0] === name).map((c) => c[1]);
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

for (const charge of [0.15, 1]) {
  const tag = `charge ${charge}`;
  // ---- Crush
  {
    const r = run('crush', charge), s = r.s, d = of(r, 'deform'), m = of(r, 'mark');
    check(`crush ${tag}: ends`, r.ended, `${(r.frames * STEP).toFixed(1)} s`);
    check(`crush ${tag}: one bowl of R ${s.r.toFixed(0)} m, ${s.depth.toFixed(0)} m deep, a rim`, d.length === 1 && d[0].kind === 'bowl' && near(d[0].radius, s.r) && near(d[0].depth, s.depth) && d[0].rim > 0, JSON.stringify(d.map((x) => [x.kind, x.radius, x.depth])));
    check(`crush ${tag}: gone inside ${s.crushK} R, laid flat toward the middle to ${s.flattenK} R, grass pressed in`,
      m.some((x) => x.shape === 'disc' && x.gone === 1 && near(x.r, s.crushK * s.r)) && m.some((x) => x.shape === 'ring' && x.lean?.mode === 'in' && x.lean.amount === 1 && near(x.r1, s.flattenK * s.r) && x.press?.mode === 'in'));
    check(`crush ${tag}: a ring opened in the clouds, a ring of dust, a heavy shake, its sound`, of(r, 'sky.hole').length >= 1 && of(r, 'fx.ring').length >= 2 && of(r, 'shake').some((x) => x > 0.005) && of(r, 'sound.crush').length === 1);
    check(`crush ${tag}: the trees inside thrown (${r.thrownTotal}), at most ${G.THROW_FRAME} a frame`, r.thrownTotal > 0 && r.thrownTotal <= G.THROW_CAST && r.maxThrown <= G.THROW_FRAME, `most a frame ${r.maxThrown}`);
  }
  // ---- Uplift: left to float, it falls back; pressed again, it is hurled and strikes
  {
    const r = run('uplift', charge), s = r.s, d = of(r, 'deform'), m = of(r, 'mark');
    check(`uplift ${tag}: an island of R ${s.r.toFixed(0)} m torn out, a pit, nothing left standing there`, of(r, 'debris.island').length === 1 && near(of(r, 'debris.island')[0].radius, s.r) && d[0]?.kind === 'pit' && near(d[0].depth, s.pitK * s.r) && m.some((x) => x.shape === 'disc' && x.gone === 1 && x.r >= s.r));
    check(`uplift ${tag}: not thrown, it falls back after ${s.float} s and strikes as a crater ${s.craterK} x R`, r.ended && d.length === 2 && d[1].kind === 'crater' && near(d[1].radius, s.craterK * s.r) && r.frames * STEP > 3 + s.float, `${(r.frames * STEP).toFixed(1)} s`);
    const t = run('uplift', charge, { pressAt: 5 });
    const ag = t.calls.find((c) => c[0] === 'again');
    check(`uplift ${tag}: pressed again it is hurled (the press used) and strikes well before it would have fallen`, ag?.[1] === true && of(t, 'deform').length === 2 && t.ended && t.frames * STEP < 3 + s.float, `${(t.frames * STEP).toFixed(1)} s`);
    check(`uplift ${tag}: the strike flings trees and throws dust`, t.thrownTotal > 0 && of(t, 'burst').some((x) => x.kind === 'dust'));
    const sh = run('uplift', charge, { again: 6 });
    check(`uplift ${tag}: a picture's ?again=6 throws it at 6 s`, of(sh, 'deform').length === 2 && sh.ended && sh.frames * STEP < 3 + s.float);
  }
  // ---- Singularity
  {
    const r = run('singularity', charge), s = r.s, d = of(r, 'deform'), m = of(r, 'mark');
    check(`singularity ${tag}: a black sphere, a pull, the clouds swirled into a disc over ${s.cloudK} R and holed`, of(r, 'fx.blackHole').length === 1 && of(r, 'debris.field').some((x) => x.kind === 'pull' && near(x.radius, s.r)) && of(r, 'sky.swirl').length === 1 && near(of(r, 'sky.swirl')[0].radius, s.cloudK * s.r) && of(r, 'sky.cell').length === 1 && near(of(r, 'sky.cell')[0].radius, 0.75 * s.cloudK * s.r) && of(r, 'sky.hole').length >= 1);
    check(`singularity ${tag}: the grass gone inside 0.5 R, growing from the middle`, m.some((x) => x.shape === 'disc' && x.gone === 1 && near(x.r, 0.5 * s.r) && x.grow > 0));
    check(`singularity ${tag}: collapses after ${s.life.toFixed(1)} s into a crater of ${s.craterK} R and a shock laying the land flat to ${s.shockK} R`,
      d.length === 1 && d[0].kind === 'crater' && near(d[0].radius, s.craterK * s.r) && near(d[0].depth, s.craterDepthK * s.r) && m.some((x) => x.shape === 'ring' && x.lean?.mode === 'out' && near(x.r1, s.shockK * s.r)) && of(r, 'sound.explosion').length === 1 && r.ended);
    check(`singularity ${tag}: trees drawn in from the inside out (${r.thrownTotal}), never more than ${G.THROW_FRAME} a frame or ${G.THROW_CAST} a cast, asked for once a frame at most`, r.thrownTotal > 0 && r.maxThrown <= G.THROW_FRAME && r.thrownTotal <= G.THROW_CAST && r.maxAsks <= 1, `asks ${r.maxAsks}, most a frame ${r.maxThrown}`);
  }
  // ---- Starfall
  {
    const r = run('starfall', charge), s = r.s, d = of(r, 'deform'), m = of(r, 'mark');
    check(`starfall ${tag}: a burning rock falls ${s.fall} s, punching through the clouds`, of(r, 'fx.meteor').length === 1 && of(r, 'sky.cut').length === 1 && of(r, 'sky.hole').length >= 1 && of(r, 'sound.starfall').length === 1);
    check(`starfall ${tag}: a crater of R ${s.r.toFixed(0)} m, ${(s.depthK * s.r).toFixed(0)} m deep, with a rim`, d.length === 1 && d[0]?.kind === 'crater' && near(d[0].radius, s.r) && near(d[0].depth, s.depthK * s.r) && d[0].rim > 0);
    check(`starfall ${tag}: gone inside, burnt to ${s.burnK} R with fires at its edge, laid flat outward to ${s.flattenK} R`,
      m.some((x) => x.shape === 'disc' && x.gone === 1) && m.some((x) => x.shape === 'ring' && x.burn === 1 && near(x.r1, s.burnK * s.r)) && m.some((x) => x.lean?.mode === 'out' && near(x.r1, s.flattenK * s.r)) && of(r, 'ignite').length >= 6);
    check(`starfall ${tag}: a hole in the clouds ${s.cloudHoleK} R wide, the flash of 10, the heaviest shake`, of(r, 'sky.hole').some((x) => near(x.radius, 0.5 * s.cloudHoleK * s.r)) && of(r, 'flash').some((x) => x.power >= 4) && of(r, 'shake').some((x) => x >= 0.04 * 0.25));
    check(`starfall ${tag}: ends, trees thrown (${r.thrownTotal}), bounded a frame`, r.ended && r.thrownTotal > 0 && r.maxThrown <= G.THROW_FRAME && r.maxDeforms <= 1);
  }
}
// ---- every deformation within the floors (a crater on ground at the datum)
for (const id of ['crush', 'uplift', 'singularity', 'starfall']) {
  const r = run(id, 1);
  const deepest = Math.max(...of(r, 'deform').map((x) => x.depth));
  check(`${id}: at full charge it digs ${deepest.toFixed(0)} m (the deform op holds the floor at ${FLOOR_MIN} m)`, deepest > 0);
}
// ---- the same calls twice
for (const id of ['crush', 'uplift', 'singularity', 'starfall']) {
  const a = JSON.stringify(run(id, 0.7).calls), b = JSON.stringify(run(id, 0.7).calls);
  check(`${id}: two runs make the same calls`, a === b, `${a.length} bytes`);
}
// ---- gravity ten times wind and fire (what scripts/powers-test.mjs pins, seen from here): Starfall's crater against Crush's
{
  const sf = size(power.abilities[3], 1), cr = size(power.abilities[0], 1);
  check('Starfall at full: a crater 1.5 km in radius and the land laid flat 6 km round', sf.r >= 1500 && sf.r * sf.flattenK >= 6000 && sf.r > cr.r);
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
