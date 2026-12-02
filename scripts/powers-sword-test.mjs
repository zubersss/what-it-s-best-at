// The sword dao's four abilities (src/powers/abilities/sword.js) against a stand-in ctx that records
// every call, each stepped through its life in 0.05 s steps at charge 0.15 and 1 (no browser, a second):
//   - it ends (well within a minute of powers' clock)
//   - it deforms and marks what docs/briefs/powers.md section 7 says, of the kinds and sizes of powerDefs
//   - its work a frame stays bounded (trees thrown, trees asked for, the ground asked, bursts)
//   - two runs give the same calls (randomness only from ctx.random, time only from dt)
//   node scripts/powers-sword-test.mjs [--verbose]
import { SWORD, THROW_FRAME, GROUND_FRAME, TREES_MAX, LOGS_MAX, QI_STRETCH } from '../src/powers/abilities/sword.js';
import { POWERS, size } from '../src/powers/powerDefs.js';
// mulberry32 (as powers.js rng: that file brings three in)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const verbose = process.argv.includes('--verbose');
const R = 250000, GROUND = 100;                       // a smooth world at 100 m, with one hill (for the qi's shave)
const POWER = POWERS.find((p) => p.id === 'sword');
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FAIL ' + what); } else if (verbose) console.log('ok   ' + what); };

const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angleOf = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b)))));

// the aim: a place on the equator, the view looking east and down
const U0 = [1, 0, 0], EAST = [0, 1, 0], HILL = norm([1, 2500 / R, 0]);
const hAt = (u) => GROUND + 150 * Math.max(0, 1 - angleOf(u, HILL) * R / 600);      // a hill 150 m high 2.5 km on
const at = U0.map((x) => x * (R + hAt(U0)));

// a made-up wood: a tree every 20 m within 4 km of the aim along the way east, 2 km across
function makeWood() {
  const list = [];
  for (let x = -1000; x <= 4000; x += 20) for (let y = -2000; y <= 2000; y += 20) {
    const u = norm([1, x / R, y / R]), h = hAt(u);
    list.push({ at: u.map((c) => c * (R + h)), up: u, height: 14 + ((x * 7 + y * 13) % 9), crown: 3, trunk: [0.2, 0.13, 0.08], leaf: [0.1, 0.2, 0.05] });
  }
  return list;
}
const WOOD = makeWood();
function inShape(shape, p) {
  if (shape.at) return { d: Math.hypot(p[0] - shape.at[0], p[1] - shape.at[1], p[2] - shape.at[2]), ok: null, r: shape.r };
  const a = shape.a, b = shape.b, ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = dot(ab, ab);
  const t = Math.max(0, Math.min(1, dot([p[0] - a[0], p[1] - a[1], p[2] - a[2]], ab) / L2));
  const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
  return { d: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), r: shape.r };
}

function makeCtx(log) {
  let frame = 0;
  const per = new Map();                   // calls a frame by kind
  const count = (k) => { const m = per.get(frame) || {}; m[k] = (m[k] || 0) + 1; per.set(frame, m); };
  const rec = (k, o) => { count(k); log.push([frame, k, JSON.parse(JSON.stringify(o ?? null, (key, v) => (typeof v === 'number' ? +v.toFixed(4) : v)))]); };
  const handle = (k, o) => { rec('fx.' + k, o); return { alive: true, ...o, end() { this.alive = false; }, fadeOut() { this.fading = true; } }; };
  const random = rng(99);
  const removed = new Set();
  const swordsSet = { n: 0 };
  const ctx = {
    R, clock: 0, gravity: 9.81, shot: false,
    random: () => random(),
    rig: { pos: { x: at[0] + 300, y: at[1] - 400, z: at[2] } },
    hero: { swordGlow: 0, cast: { power: 'sword', t: 0, weight: 1 }, blade: { tip: [at[0] + 200, at[1] - 300, at[2]], dir: [0, 1, 0] }, hands: null },
    deform: (o) => rec('deform', o), mark: (o) => rec('mark', o), ignite: (o) => rec('ignite', o),
    gust: (o) => rec('gust', o), shake: (a) => rec('shake', a),
    ground(p) { count('ground'); const u = norm(p), h = hAt(u); return { at: u.map((c) => c * (R + h)), up: u, h, water: false }; },
    up: (p) => norm(p),
    trees: {
      treesIn(shape, out = [], o = {}) {
        count('treesIn');
        const hits = [];
        for (const t of WOOD) { if (removed.has(t)) continue; const s = inShape(shape, t.at); if (s.d <= s.r) hits.push([s.d, t]); }
        hits.sort((a, b) => a[0] - b[0]);
        return hits.slice(0, o.max ?? 4096).map((h) => h[1]);
      },
      remove(t) { for (const x of Array.isArray(t) ? t : [t]) removed.add(x); rec('trees.remove', 1); },
    },
    debris: { tree: (o) => { rec('debris.tree', { cut: o.cut ?? null, vel: o.vel }); return { alive: true }; }, rock: (o) => { rec('debris.rock', { kind: o.kind, size: o.size }); return { alive: true }; } },
    leaves: { burst: (o) => { rec('leaves', { count: o.count }); return 0; } },
    particles: { burst: (o) => { rec('burst', { kind: o.kind, count: o.count }); return o.count; } },
    lights: { add: (o) => { rec('light', { power: o.power }); return { ...o }; }, flash: (o) => rec('flash', o) },
    fx: {
      crescent: (o) => handle('crescent', o), giantSword: (o) => handle('giant', o), dome: (o) => handle('dome', o),
      ring: (o) => handle('ring', o), skyLine: (o) => handle('skyLine', o), flash: (o) => rec('fx.flash', o),
      swords: (o) => { rec('fx.swords', o); const h = handle('swordsH', { count: o.count }); h.set = (i, pos, dir, up, length, alpha) => { swordsSet.n++; swordsSet.sum = ((swordsSet.sum || 0) * 31 + Math.round(pos[0] * 7 + pos[1] * 3 + pos[2] + alpha * 100)) % 1e9; if (!(i >= 0 && i < h.count) || !Number.isFinite(pos[0] + dir[0] + length + alpha)) swordsSet.bad = true; }; return h; },
    },
    sky: { cut: (o) => rec('sky.cut', o), lattice: (o) => rec('sky.lattice', o), hole: (o) => rec('sky.hole', o), cell: (o) => rec('sky.cell', o), glow: (o) => rec('sky.glow', o) },
    water: { ring: (o) => rec('water.ring', o), part: (o) => rec('water.part', o) },
    audio: { power: (k, o) => rec('audio', { k, ...o }) },
  };
  return { ctx, per, swordsSet, setFrame: (f) => { frame = f; } };
}

// the cast: from the blade, aimed down at `at` (a hit on the ground), the view's heading east
function castOf(kind) {
  const from = [at[0] + 200, at[1] - 300, at[2]], d = norm([at[0] - from[0], at[1] - from[1], at[2] - from[2]]);
  return { from, dir: d, at: at.slice(), hit: true, water: false, up: U0.slice(), heading: EAST.slice(), eye: [at[0] + 300, at[1] - 400, at[2]], self: from.slice(), view: d, dist: 360, charge: 1 };
}

function run(id, charge) {
  const def = POWER.abilities.find((a) => a.id === id), s = size(def, charge), log = [];
  const { ctx, per, swordsSet, setFrame } = makeCtx(log);
  const cast = castOf(id); cast.charge = s.charge;
  setFrame(0);
  const a = new SWORD[id](ctx, s, cast, def, POWER);
  let f = 0, t = 0;
  for (; f < 1200; f++) { setFrame(f + 1); t += 0.05; if (!a.update(0.05) || !a.alive) break; }
  log.push(['end', 'swords', swordsSet.sum ?? 0, swordsSet.n]);
  return { def, s, log, per, frames: f + 1, ended: f < 1200, swordsSet, ctx, a };
}
const of = (log, k) => log.filter((e) => e[1] === k).map((e) => e[2]);
const close = (x, y, tol = 1e-3) => Math.abs(x - y) <= tol * Math.max(1, Math.abs(y));

for (const id of ['qi', 'myriad', 'cleave', 'domain']) {
  for (const charge of [0.15, 1]) {
    const r = run(id, charge), { s, log } = r, tag = `${id} @${charge}`;
    check(r.ended, `${tag}: ends (${(r.frames * 0.05).toFixed(1)} s)`);
    check(r.ctx.hero.swordGlow === 1, `${tag}: the jian glows`);
    check(of(log, 'audio').length >= 1, `${tag}: a sound`);
    // work a frame
    let worst = {};
    for (const [fr, m] of r.per) { if (fr > 0) { for (const k in m) worst[k] = Math.max(worst[k] || 0, m[k]); worst.thrown = Math.max(worst.thrown || 0, (m['debris.tree'] || 0) + (m['debris.rock'] || 0)); } }
    const thrown = worst.thrown || 0;
    check(thrown <= THROW_FRAME + 3, `${tag}: things thrown a frame ${thrown} <= ${THROW_FRAME + 3}`);
    check((worst.treesIn || 0) <= 2, `${tag}: trees asked for ${worst.treesIn || 0} times a frame at most`);
    check((worst.ground || 0) <= GROUND_FRAME, `${tag}: the ground asked ${worst.ground || 0} times a frame <= ${GROUND_FRAME}`);
    check((worst.burst || 0) <= 12, `${tag}: bursts a frame ${worst.burst || 0} <= 12`);
    check((worst.leaves || 0) <= 2 && of(log, 'leaves').length <= 8, `${tag}: leaf bursts ${of(log, 'leaves').length} (<= 2 a frame, 8 a cast)`);
    const trees = of(log, 'debris.tree').length, logs = of(log, 'debris.rock').length;
    check(trees <= TREES_MAX && trees + logs <= 2 * TREES_MAX, `${tag}: trees thrown ${trees} <= ${TREES_MAX}, with logs and rocks ${trees + logs} <= ${2 * TREES_MAX}`);
    const D = of(log, 'deform'), M = of(log, 'mark'), C = of(log, 'sky.cut');
    if (verbose) console.log(`     ${tag}: ${D.length} deforms, ${M.length} marks, ${C.length} sky cuts, ${trees} trees ${logs} rocks/logs thrown, ${r.frames} frames`);
    if (id === 'qi') {
      const n = Math.max(1, Math.min(6, Math.ceil(s.range / QI_STRETCH)));
      check(D.length === n && D.every((d) => d.kind === 'plane' && close(d.span, s.span / 2) && close(d.shave, s.shave)), `${tag}: ${n} plane(s) of span ${s.span / 2}, shave ${s.shave}`);
      const tot = D.reduce((x, d) => x + Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1], d.b[2] - d.a[2]), 0);
      check(close(tot, s.range, 1e-3), `${tag}: the swath is the range long (${tot.toFixed(0)} m)`);
      check(M.length === n && M.every((m) => m.shape === 'capsule' && m.cutPlane && close(m.r, s.span / 2)), `${tag}: capsule marks with the cut plane`);
      // the plane 4 m over the aim, level there
      const d0 = D[0], hp = d0.d - dot(d0.n, at);
      check(Math.abs(hp - 4) < 0.01 && angleOf(d0.n, U0) < 1e-6, `${tag}: the plane level, ${hp.toFixed(2)} m over the aim point`);
      check(C.length === 1, `${tag}: the clouds sliced along its plane`);
      check(trees > 0 && of(log, 'debris.tree').some((x) => x.cut > 0), `${tag}: cut tops thrown`);
      check(of(log, 'fx.crescent').length === 1, `${tag}: a crescent`);
    }
    if (id === 'myriad') {
      check(D.length === 1 && D[0].kind === 'lattice' && close(D[0].radius, s.r) && close(D[0].spacing, s.spacing) && close(D[0].width, s.gash) && close(D[0].depth, s.gashDepth), `${tag}: one lattice r ${s.r.toFixed(0)}, gash ${s.gash.toFixed(1)} x ${s.gashDepth.toFixed(1)}`);
      check(M.some((m) => m.shape === 'lattice' && m.gone === 1) && M.some((m) => m.shape === 'disc' && m.cut === 0.3 && close(m.r, s.r)), `${tag}: the lattice gone, the disc cut at 0.3 m`);
      const sw = of(log, 'fx.swords')[0];
      check(sw && sw.count === Math.round(s.count), `${tag}: ${Math.round(s.count)} swords`);
      check(r.a.struck === Math.round(s.count), `${tag}: every sword struck (${r.a.struck})`);
      check(!r.swordsSet.bad, `${tag}: every sword set in range with finite numbers`);
      check(trees > 0 && logs >= Math.min(trees, LOGS_MAX), `${tag}: the trees diced (${trees} tops, ${logs} logs)`);
    }
    if (id === 'cleave') {
      check(D.length === 1 && D[0].kind === 'cut' && close(D[0].width, s.width) && close(D[0].depth, s.depth), `${tag}: one cut ${s.width.toFixed(0)} wide, ${s.depth.toFixed(0)} deep`);
      const L = angleOf(D[0].a, D[0].b) * R;
      check(close(L, s.length, 1e-3), `${tag}: the cut is the length along the ground (${L.toFixed(0)} m)`);
      const head = norm([D[0].b[0] - D[0].a[0], D[0].b[1] - D[0].a[1], D[0].b[2] - D[0].a[2]]);
      check(dot(head, EAST) > 0.99 * Math.cos(L / R / 2), `${tag}: along the heading`);
      check(M.length === 1 && M[0].shape === 'capsule' && M[0].gone === 1 && close(M[0].r, s.width), `${tag}: the strip gone`);
      check(C.length === 1 && C[0].life >= 600 && angleOf(C[0].a, C[0].b) * R > s.length + 59000, `${tag}: the clouds cut along the whole line and 30 km past its ends`);
      check(of(log, 'water.part').length === 1, `${tag}: the water parted`);
      check(of(log, 'fx.giant').length === 1 && of(log, 'fx.skyLine').length === 0, `${tag}: the colossal sword, and no line of light left in the sky (the owner, 2026-12-02)`);
      check(of(log, 'flash').length >= 1 && of(log, 'shake').some((x) => x >= 0.04), `${tag}: a flash and the heaviest shake`);
      check(trees > 0, `${tag}: trees near the line thrown (${trees})`);
      check(!r.ctx.hero.cast.hold, `${tag}: the pose let go`);
    }
    if (id === 'domain') {
      check(D.length === 1 && D[0].kind === 'lattice' && close(D[0].radius, s.r) && close(D[0].spacing, s.spacing) && close(D[0].depth, s.gashDepth), `${tag}: one lattice r ${s.r.toFixed(0)}`);
      check(M.some((m) => m.shape === 'lattice' && m.gone === 1) && M.some((m) => m.shape === 'disc' && m.cut === 0.2 && close(m.r, s.r)), `${tag}: the lattice gone, everything cut to 0.2 m`);
      { const Lt = of(log, 'sky.lattice'); check(Lt.length === 1 && close(Lt[0].radius, s.r), `${tag}: the clouds diced in a lattice over it`); }
      check(of(log, 'fx.dome').length === 1, `${tag}: a dome`);
      check(trees > 0 && logs >= Math.min(trees, LOGS_MAX), `${tag}: the trees diced (${trees} tops, ${logs} logs)`);
      check(!r.ctx.hero.cast.hold, `${tag}: the pose let go`);
    }
    // the same twice
    const again = run(id, charge);
    check(JSON.stringify(again.log) === JSON.stringify(log), `${tag}: two runs give the same ${log.length} calls`);
  }
}
// the sizes grow with the charge (the cleave's canyon at full: 64 km x 250 m x 1 km)
{
  const c = size(POWER.abilities[2], 1);
  check(c.length === 64000 && c.width === 250 && c.depth === 1000, 'the cleave at full charge: 64 km, 250 m, 1 km');
}
console.log(failed ? `powers-sword-test: ${failed} failed` : 'powers-sword-test: all passed');
process.exit(failed ? 1 : 0);
