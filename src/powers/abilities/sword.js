// The sword dao's four abilities (docs/briefs/powers.md, section 4 "Sword dao" and section 7): the
// supreme power, ten times gravity. White gold light with a cyan edge.
//
//   qi      Sword Qi: a level crescent of sword light from the blade, along the aim; everything above
//           its plane in its swath cut off (crowns, trunks, hilltops shaved), the clouds it rises into
//           sliced along its plane.
//   myriad  Myriad Swords: a ring of spectral swords forms in the sky over the aim point and rains
//           down in waves on the lines of a lattice: the ground scored with crossing gashes, every
//           tree diced, the grass cut, swords of light left standing in the ground, fading.
//   cleave  Heaven-Splitting Cleave: a colossal sword rises behind the flier and falls along the
//           view's heading: a line of light runs along the ground and a canyon opens behind it,
//           through hills and sea; the clouds cut along the whole line (no light left in the sky).
//   domain  Sword Domain: a dome of sword light round the flier: the ground carved in a lattice,
//           everything inside cut to the root, the trees diced, the clouds above cut into blocks.
//
// Each is made with (ctx, s, cast, def, power) and acts only through ctx (abilities/base.js). Every
// number is from `s` (powerDefs.js at the charge reached) or a constant here; randomness only from
// ctx.random(), time only from dt. Work a frame is bounded: trees are asked for once a stretch
// (treesIn), thrown at most THROW_FRAME a frame from a queue, the ground asked at most GROUND_FRAME
// times a frame, particles burst a few times a frame. Deformations are few and large (one plane a
// stretch of the qi, one lattice, one cut, one lattice).
import { Ability } from './base.js';
import { qiSurface, cleaveSurface, along, QI_SPAN0, QI_GROW } from '../swordSurface.js';
export { QI_CUT_H } from '../swordSurface.js';

export const SWORD_COLOUR = [1.0, 0.92, 0.7];
export const SWORD_EDGE = [0.55, 0.95, 1.0];
export const THROW_FRAME = 10;          // trees (or their pieces) thrown a frame, at most
export const GROUND_FRAME = 12;         // questions of the height function a frame, at most
export const TREES_MAX = 120;           // trees thrown by one cast (the debris pool takes 384)
export const LEAF_BURSTS = 8;          // bursts of leaves torn off the trees thrown, a cast (the leaves' pool has 24)
export const LOGS_MAX = 80;             // logs of diced trunks thrown by one cast
export const QI_TREES_REACH = 600;     // m each side of the qi's line: the trees thrown (beyond, cut where they stand: the mark)
export const QI_STRETCH = 5000;         // m: the qi's swath is cut and marked in stretches this long (at most 6)
export const SKY_CUT_LIFE = 120;       // s: a sword's cut in the clouds closes over this (the owner: "they should fill back up better")

// ---- small vector helpers (arrays [x, y, z], planet metres)
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const upOf = (p) => norm(p);
// a unit vector along the ground at p (v with its part along up taken away); fallback if v is vertical
function level(v, up, fallback) {
  const d = dot(v, up), h = [v[0] - up[0] * d, v[1] - up[1] * d, v[2] - up[2] * d];
  return len(h) < 1e-4 ? norm(fallback) : norm(h);
}
// east and north at a place (as the deform op's lattice takes them)
function eastNorth(up) {
  let e = [-up[1], up[0], 0]; const l = Math.hypot(e[0], e[1]);
  e = l < 1e-9 ? [1, 0, 0] : [e[0] / l, e[1] / l, 0];
  return [e, cross(up, e)];
}

// The common part: sound, distance, the ground (budgeted), trees thrown from a queue.
class SwordAbility extends Ability {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast);
    this.def = def; this.power = power?.id || 'sword';
    this.colour = power?.colour || SWORD_COLOUR;
    this.queue = [];             // trees (or pieces) waiting to be thrown: { tree, vel, spin, cut, remove, t }
    this.thrown = 0; this.logs = 0; this.trunks = 0; this.leafBursts = 0;   // (things thrown; logs; trees taken)
    this._asked = 0; this._askFrame = -1;
    if (ctx.hero) ctx.hero.swordGlow = 1;
  }
  // m from the listener (the camera)
  dist(p) { const e = this.ctx.rig?.pos; return e ? Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z) : 0; }
  sound(kind, at, power = 1, extra) { this.ctx.audio?.power?.(kind, { power, dist: this.dist(at), ...extra }); }
  // the ground under p ({ at, up, h, water }) while this frame's questions last; null after
  ground(p) {
    if (this._askFrame !== this.frame) { this._askFrame = this.frame; this._asked = 0; }
    if (this._asked >= GROUND_FRAME) return null;
    this._asked++;
    return this.ctx.ground(p);
  }
  // the trees in a shape, nearest first, at most n (and what is left of this cast's share)
  // (pick: a list of the nearest `ask` handed back to choose `want` of; the rest are not counted)
  trees(shape, n, pick = null, ask = n) {
    const t = this.ctx.trees;
    if (!t?.treesIn) return [];
    const want = Math.max(0, Math.min(n, TREES_MAX - this.trunks));
    if (!want) return [];
    let list = t.treesIn(shape, [], { max: pick ? Math.max(want, ask) : want }) || [];
    if (pick) list = pick(list, want);
    this.trunks += list.length;
    return list;
  }
  // the queue thrown, THROW_FRAME a frame at most, each when its time has come
  throwSome() {
    const d = this.ctx.debris;
    let n = 0, leaves = 0;
    for (let i = 0; i < this.queue.length && n < THROW_FRAME; ) {
      const q = this.queue[i];
      if (q.t > this.age) { i++; continue; }
      this.queue.splice(i, 1); n++; this.thrown++;
      if (q.remove) this.ctx.trees?.remove?.(q.tree);
      if (q.log) d?.rock?.({ at: q.at, size: q.size, vel: q.vel, spin: q.spin, kind: 'chunk', colour: q.colour });
      else {
        d?.tree?.({ tree: q.tree, vel: q.vel, spin: q.spin, cut: q.cut });
        // (its leaves shaken loose: a burst of the leaves' pool, LEAF_BURSTS a cast, two a frame)
        if (this.leafBursts < LEAF_BURSTS && leaves < 2 && this.ctx.leaves?.burst) {
          const t = q.tree, H = t.height || 12;
          leaves++; this.leafBursts++;
          this.ctx.leaves.burst({ at: t.at, vel: q.vel, strength: 1, colour: t.leaf || null, crownH: H * 0.7, crownR: t.crown || null, outward: 5, count: 32 });
        }
      }
    }
  }
  // a tree cut into pieces: its top above `cut` thrown, and logs of its trunk tumbling (diced)
  dice(tree, t, out, push) {
    const r = this.ctx.random, H = Math.max(2, tree.height || 12), up = tree.up || upOf(tree.at);
    const cut = H * (0.3 + 0.3 * r());
    const away = level(sub(tree.at, out), up, [1, 0, 0]);
    const side = cross(up, away);
    const k = push * (0.5 + r());
    this.queue.push({ tree, t, cut, vel: add(add(scale(away, k), up, 2 + 6 * r()), side, (r() - 0.5) * k), spin: add(scale(side, (r() - 0.5) * 4), away, (r() - 0.5) * 3) });
    // (logs of the trunk under the cut: one for the nearer trees, LOGS_MAX a cast)
    if (this.logs >= LOGS_MAX) return;
    const logs = 1, trunk = tree.trunk || [0.2, 0.13, 0.08];
    this.logs++;
    for (let j = 0; j < logs; j++) {
      const h = cut * (j + 0.5) / logs;
      this.queue.push({ log: true, t: t + 0.02, at: add(tree.at, up, h), size: Math.max(0.4, Math.min(2.5, cut / logs * 0.5)), colour: trunk,
        vel: add(add(scale(away, k * (0.4 + 0.6 * r())), up, 3 + 5 * r()), side, (r() - 0.5) * k), spin: [(r() - 0.5) * 8, (r() - 0.5) * 8, (r() - 0.5) * 8] });
    }
  }
  update(dt) {
    this.age += dt; this.frame = (this.frame || 0) + 1;
    // (Powers sets hero.cast after the ability is made: an ability that goes on acting holds the pose from its first frame)
    if (this.holds && !this._held && this.ctx.hero?.cast) { this._held = this.ctx.hero.cast; this._held.hold = true; }
    this.throwSome();
    return this.alive;
  }
  letGo() { if (this._held) { this._held.hold = false; this._held = null; } this.holds = false; }
  end() { this.alive = false; this.queue.length = 0; this.endFx?.(); }
}

// ------------------------------------------------------------------------------------------------
// Sword Qi: a crescent of sword light along one ribbon (swordSurface.js qiSurface: the dive from the
// hand to the aim point, then the sweep, level at the aim point, on to the range); what the ribbon
// meets is cut there: trunks where it crosses them, the ground above it shaved down to it, the clouds
// only where it passes through them.
class Qi extends SwordAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const blade = ctx.hero?.blade;
    const surf = this.surf = qiSurface(cast, s);
    const from = surf.from;
    this.from = from; this.P0 = surf.P0; this.f = surf.f; this.n = surf.n; this.d = surf.d; this.across = surf.across;
    this.span = s.span; this.range = s.range; this.speed = s.speed || 1500;
    // the stretches of the sweep, cut and marked as the crescent reaches each (the dive at once: it is short)
    this.stretches = Math.max(1, Math.min(6, Math.ceil(s.range / QI_STRETCH)));
    this.done = 0;
    this.lead = surf.lead;                // m from the hand to the sweep's start (the dive, flown first)
    this.travelled = 0;
    this.events = [];            // places along the swath to throw dust at when the crescent passes: { t, p, n, d }
    const start = blade?.tip ? blade.tip.slice() : from;
    this.cr = ctx.fx?.crescent?.({ from: start, dir: norm(sub(this.P0, from)), up: surf.parts[0].n, span: Math.min(s.span, QI_SPAN0), colour: this.colour, edge: SWORD_EDGE, glow: 5, streak: 0, thickness: Math.max(0.6, s.span * 0.025), trail: Math.min(400, s.span * 0.6), bow: 0.3 }) || null;
    // (its light rides with it and goes out with it: nothing glows after the blade has gone)
    this.light = ctx.lights?.add?.({ at: from.slice(), colour: [1, 0.95, 0.85], power: 2 + 4 * s.charge, reach: Math.max(40, s.span * 0.6), life: (this.lead + s.range) / this.speed + 0.3, rise: 0.02 });
    this.sound('slash', from, 0.6 + 0.6 * s.charge);
    ctx.shake?.(0.03 + 0.02 * s.charge, 3);
    // the clouds sliced only where the ribbon passes through them: a thin slab along each part
    for (const p of surf.parts) ctx.sky?.cut?.({ a: p.a, b: p.b, n: p.n, halfWidth: 80, span: p.half, speed: this.speed, life: SKY_CUT_LIFE });
    // the dive: cut at once (the crescent is through it in a fraction of a second)
    if (surf.parts.length > 1) this.cutPart(surf.parts[0], surf.parts[0].a, surf.parts[0].b, 0, 30, true);
    this.end_ = surf.parts[surf.parts.length - 1].b;
  }
  // where the crescent is after `m` metres of flight, and the way it flies there
  place(m) {
    if (m < this.lead) { const u = norm(sub(this.P0, this.from)); return [add(this.from, u, m), u]; }
    return [add(this.P0, this.f, m - this.lead), this.f];
  }
  update(dt) {
    super.update(dt);
    const s = this.s, ctx = this.ctx;
    this.travelled += this.speed * dt;
    const m = Math.min(this.travelled, this.lead + this.range);
    const [at, way] = this.place(m);
    if (this.cr?.alive) {
      this.cr.at = at; this.cr.dir = way;
      if (m >= this.lead) this.cr.up = this.n;
      this.cr.span = Math.min(s.span, QI_SPAN0 + QI_GROW * m);
      if (m >= this.lead + this.range) this.cr.fadeOut?.(0.3);
    }
    if (this.light) this.light.at = at;
    // a stretch of the sweep reached: cut it (the ground's plane, the mark, the cut tops)
    const flown = m - this.lead, sweep = this.surf.parts[this.surf.parts.length - 1];
    while (this.done < this.stretches && flown >= (this.done / this.stretches) * this.range - 1e-6 && this.age > 0) {
      const k = this.done++, L = this.range / this.stretches;
      this.cutPart(sweep, add(this.P0, this.f, k * L), add(this.P0, this.f, (k + 1) * L), this.age, k === 0 ? 60 : 20, k === 0);
    }
    for (let i = 0; i < this.events.length; ) {
      const ev = this.events[i];
      if (ev.t > this.age) { i++; continue; }
      const g = this.ground(ev.p);
      if (!g) break;
      this.events.splice(i, 1);
      if (dot(ev.n, g.at) - ev.d <= 0) continue;
      ctx.particles?.burst?.({ kind: 'dust', at: g.at, vel: scale(ev.f, 30), spread: 10 + 0.02 * s.span, count: 30, size: [3, 6 + 0.04 * s.span], life: [3, 7], radius: ev.half * 0.6, upward: 6 });
      ctx.particles?.burst?.({ kind: 'chip', at: g.at, vel: add(scale(ev.f, 20), g.up, 12), spread: 14, count: 24, radius: Math.min(60, ev.half * 0.4) });
    }
    const left = this.travelled < this.lead + this.range + this.speed * 0.4 || this.queue.length > 0 || this.events.length > 0;
    if (!left) this.alive = false;
    return this.alive;
  }
  // one stretch [a, b] of a part of the ribbon: the ground above it shaved, everything standing above
  // it cut (the mark), the nearest trees it crosses cut where it crosses them, their tops thrown the
  // way the blade flew (whole trees where it passes under their feet: the ground there is shaved
  // away); dust where it shaves the hills, each when the crescent passes
  cutPart(p, a, b, t0, nTrees, first) {
    const s = this.s, ctx = this.ctx, f = norm(sub(b, a)), L = len(sub(b, a)), across = norm(cross(f, p.n));
    // (square ended, all three: the stretch cuts between its two ends and nothing round them: not behind
    // the aim point, not behind the hand, not round the flier. A stretch of no length along the ground,
    // a blade thrown straight up or down, cuts nothing there)
    if (Math.acos(clamp(dot(norm(a), norm(b)), -1, 1)) * ctx.R < 0.5) return;
    ctx.deform({ kind: 'plane', a, b, span: p.half, n: p.n, d: p.d, shave: s.shave, square: true });
    ctx.mark({ shape: 'capsule', a, b, r: p.half, cutPlane: { n: p.n, d: p.d }, edge: Math.max(2, p.half * 0.02), square: true });
    // (the trees thrown: those within QI_TREES_REACH of the line; the band's width beyond is cut where it
    // stands by the mark, the stumps drawn by the damage map: the query's work does not grow with the band)
    const near = this.trees({ a, b: add(a, f, Math.min(L, 1500)), r: Math.min(p.half, QI_TREES_REACH), square: true }, nTrees);
    const r = ctx.random;
    for (const tree of near) {
      const up = tree.up || upOf(tree.at), nu = dot(p.n, up);
      if (nu < 0.05) continue;
      const cut = (p.d - dot(p.n, tree.at)) / nu, H = tree.height || 12;
      if (cut > H - 0.5) continue;
      // (the crescent reaches it: the dive's from the hand, the sweep's from the stretch's start)
      const arrive = t0 + Math.max(0, dot(sub(tree.at, a), f)) / this.speed;
      const v = add(add(scale(f, 6 + 10 * r()), up, 1 + 2 * r()), across, (r() - 0.5) * 3);
      const spin = add(scale(across, -(0.6 + 0.8 * r())), up, (r() - 0.5) * 0.4);
      // (taken out whole only where the blade passes under its foot: the ground there is shaved away;
      // a blade lowered to a hand's breadth leaves a stump that low)
      if (cut <= 0) this.queue.push({ tree, t: arrive, vel: add(v, up, 4), spin, remove: true });
      else this.queue.push({ tree, t: arrive, cut, vel: v, spin });
    }
    const N = p.dive ? 3 : 8;
    for (let i = 0; i < N; i++) this.events.push({ t: t0 + (i + 0.5) / N * L / this.speed, p: add(a, f, (i + 0.5) / N * L), n: p.n, d: p.d, f, half: p.half });
    if (first && !p.dive) {
      // where the sweep first bites: a glint of light along its edge, and the ring of the strike
      ctx.particles?.burst?.({ kind: 'glint', at: a, vel: scale(f, 40), spread: 6, count: 40, shape: 'line', to: add(a, across, p.half), colour: [6, 5.6, 4.2], life: [0.3, 0.8] });
      ctx.particles?.burst?.({ kind: 'glint', at: a, vel: scale(f, 40), spread: 6, count: 40, shape: 'line', to: add(a, across, -p.half), colour: [3.5, 5.5, 6], life: [0.3, 0.8] });
      if (this.cast.water) { ctx.water?.ring?.({ at: this.cast.at, energy: 0.5 + 1.5 * s.charge, speed: 14 }); ctx.particles?.burst?.({ kind: 'spray', at: this.cast.at, vel: add(scale(f, 20), this.cast.up, 10), spread: 10, count: 60, radius: p.half * 0.4 }); }
    }
  }
  endFx() { this.cr?.end?.(); if (this.light) this.light.life = 0; }
}

// ------------------------------------------------------------------------------------------------
// Myriad Swords: swords of light form in a ring in the sky and fall in waves on a lattice's lines.
const MY_FORM = 0.8;          // s the ring takes to form
const MY_FALL = 0.35;         // s a sword falls
const MY_STAND = 1.2;         // s a sword stands in the ground, then fades over a second (nothing glows long after the strike)
class Myriad extends SwordAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const r = ctx.random;
    const g = cast.hit ? { at: cast.at, up: cast.up, water: cast.water } : ctx.ground(cast.at);
    this.at = g.at.slice(); this.up = g.up.slice(); this.water = !!(cast.water || g.water);
    this.angle = r() * Math.PI;
    const [e, nn] = eastNorth(this.up), ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    this.e1 = norm(add(scale(e, ca), nn, sa)); this.e2 = norm(add(scale(e, -sa), nn, ca));
    this.R = s.r; this.H = Math.max(120, 0.7 * s.r);      // the ring's height over the ground
    this.len = clamp(s.r * 0.045, 5, 28);                  // a sword's length (m)
    this.sw = ctx.fx?.swords?.({ count: Math.round(s.count), colour: this.colour, glow: 3, width: clamp(this.len / 8, 0.8, 3) }) || { count: 0, set() {} };
    const n = this.sw.count || 0;
    // each sword: where it waits in the sky, where it strikes (on a gash's line), when
    this.sky = new Float64Array(n * 3); this.hit = new Float64Array(n * 3); this.tHit = new Float32Array(n); this.face = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.2, rr = s.r * (0.55 + 0.45 * r());
      const pS = add(add(add(this.at, this.up, this.H + (r() - 0.5) * 0.25 * this.H), this.e1, Math.cos(a) * rr), this.e2, Math.sin(a) * rr);
      // a point on one of the lattice's lines, inside the disc
      const fam = r() < 0.5, k = Math.round((r() * 2 - 1) * s.r / s.spacing), off = k * s.spacing;
      const half = Math.sqrt(Math.max(0, s.r * s.r - off * off)), t = (r() * 2 - 1) * half * 0.95;
      const lineDir = fam ? this.e2 : this.e1;
      const pH = add(add(this.at, fam ? this.e1 : this.e2, off), lineDir, t);
      const w = i % s.waves;
      this.tHit[i] = MY_FORM + (w + 0.15 + 0.7 * r()) / s.waves * s.over;
      this.sky.set(pS, i * 3); this.hit.set(pH, i * 3); this.face.set(lineDir, i * 3);
    }
    this.first = MY_FORM + 0.15 / s.waves * s.over;
    this.struck = 0; this.order = [...Array(n).keys()].sort((a, b) => this.tHit[a] - this.tHit[b]);
    this.ringFx = null; this.marked = false;
    this.light = ctx.lights?.add?.({ at: add(this.at, this.up, this.H), colour: [1, 0.93, 0.78], power: 1.5 + 3 * s.charge, reach: s.r * 1.2, life: MY_FORM + s.over + MY_FALL + 0.3, rise: MY_FORM, flicker: 0.25 });
    this.sound('ring', this.at, 0.8);
    this.sound('swords', this.at, 0.6 + 0.6 * s.charge, { count: n, over: s.over });
    this._p = [0, 0, 0]; this._d = [0, 0, 0];
    this.lifeEnd = MY_FORM + s.over + MY_FALL + MY_STAND + 1.2;
  }
  update(dt) {
    super.update(dt);
    const s = this.s, ctx = this.ctx, t = this.age, n = this.sw.count || 0;
    const down = scale(this.up, -1);
    // the swords: forming in the sky, falling, standing, fading
    for (let i = 0; i < n; i++) {
      const th = this.tHit[i], o = i * 3;
      let alpha, p;
      if (t < th - MY_FALL) {
        alpha = smooth(0, MY_FORM, t - (i % 7) * 0.02);
        p = [this.sky[o], this.sky[o + 1], this.sky[o + 2]];
        const bob = Math.sin(t * 3 + i) * 0.01 * this.H; p = add(p, this.up, bob);
        this.sw.set(i, p, down, this.face.subarray(o, o + 3), this.len, alpha);
      } else if (t < th) {
        const f = 1 - (th - t) / MY_FALL, ff = f * f;
        const hit = [this.hit[o], this.hit[o + 1], this.hit[o + 2]], sky = [this.sky[o], this.sky[o + 1], this.sky[o + 2]];
        p = add(sky, sub(hit, sky), ff);
        const dir = norm(add(sub(hit, sky), down, 0.2 * this.H));
        this.sw.set(i, add(p, dir, -this.len), dir, this.face.subarray(o, o + 3), this.len * (1 + 0.6 * f), 1);
      } else {
        // standing: two fifths of the blade in the ground, then fading
        const fade = 1 - smooth(MY_STAND, MY_STAND + 1, t - th);
        const hit = [this.hit[o], this.hit[o + 1], this.hit[o + 2]];
        this.sw.set(i, add(hit, this.up, this.len * 0.6), down, this.face.subarray(o, o + 3), this.len, 0.9 * fade);
      }
    }
    // the first strike: the ground scored, everything inside cut, the trees diced
    if (!this.marked && t >= this.first) this.strikeFirst();
    // strikes this frame: a few bursts of dust and sparks for them (grouped), a shake each wave
    let k = 0, made = 0;
    while (this.struck < n && this.tHit[this.order[this.struck]] <= t) {
      const i = this.order[this.struck++]; k++;
      if (made < 4 && (k === 1 || k % 25 === 0)) {
        made++;
        const p = [this.hit[i * 3], this.hit[i * 3 + 1], this.hit[i * 3 + 2]];
        ctx.particles?.burst?.({ kind: this.water ? 'spray' : 'dust', at: p, vel: scale(this.up, 6), spread: 6 + 0.01 * s.r, count: 24, size: [1.5, 3 + 0.02 * s.r], life: [2, 4], radius: Math.min(40, s.r * 0.08), upward: 4 });
        ctx.particles?.burst?.({ kind: 'spark', at: p, vel: scale(this.up, 8), spread: 20, count: 16, colour: [6, 5.5, 4] });
      }
    }
    if (k) { ctx.shake?.(0.012 + 0.012 * s.charge, 5); }
    if (k && !this._slashAt) { this._slashAt = t; }
    if (this.light) this.light.power = (1.5 + 3 * s.charge) * (t < this.first ? 0.6 : 1);
    if (t >= this.lifeEnd && !this.queue.length) this.alive = false;
    return this.alive;
  }
  strikeFirst() {
    this.marked = true;
    const s = this.s, ctx = this.ctx, r = ctx.random;
    ctx.deform({ kind: 'lattice', at: this.at, radius: s.r, spacing: s.spacing, width: s.gash, depth: s.gashDepth, angle: this.angle });
    ctx.mark({ shape: 'lattice', at: this.at, r: s.r, spacing: s.spacing, width: s.gash * 1.4, angle: this.angle, gone: 1, edge: 2 });
    ctx.mark({ shape: 'disc', at: this.at, r: s.r, cut: 0.3, edge: Math.max(3, s.r * 0.03) });
    // the trees inside, diced: over the strikes, the nearer first
    const trees = this.trees({ at: this.at, r: s.r }, TREES_MAX);
    trees.forEach((tree, j) => this.dice(tree, this.first + (j / Math.max(1, trees.length)) * s.over * 0.8 + r() * 0.1, this.at, 4 + 0.01 * s.r));
    this.ringFx = ctx.fx?.ring?.({ at: this.at, up: this.up, radius: s.r, width: Math.max(3, s.r * 0.025), colour: this.colour, glow: 3, life: s.over + MY_FALL });
    ctx.fx?.ring?.({ at: this.at, up: this.up, radius: s.r * 0.3, speed: s.r * 0.5, maxRadius: s.r * 1.3, width: s.r * 0.08, dust: true, life: 4 });
    ctx.lights?.flash?.({ colour: [1, 0.95, 0.85], power: 0.4 + 0.8 * s.charge, life: 0.3, at: this.at, reach: s.r * 8 });
    if (this.water) ctx.water?.ring?.({ at: this.at, energy: 1 + 3 * s.charge, speed: 16 });
  }
  endFx() { this.sw?.end?.(); this.ringFx?.end?.(); if (this.light) this.light.life = 0; }
}

// ------------------------------------------------------------------------------------------------
// Heaven-Splitting Cleave: a colossal sword rises behind the flier, falls along the heading; a line
// of light runs along the ground and the canyon opens behind it.
const CL_RISE = 1.0;          // s the sword takes to rise
const CL_FALL = 0.45;         // s it takes to fall
const CL_RUN = 1.4;           // s the line of light takes to run the whole length
const CL_SPLIT = 0.25;        // s after the light passes a place, the ground there splits (dust thrown)
const CL_GONE = 0.85;         // share of the half-width inside which what stands goes with the ground (to the middle of the walls)
const CL_LIP = 8;             // m beyond the canyon's edge where what stands is cut at ...
const CL_STUMP = 1.2;         // ... this height (m): stumps on the brink
const CL_SKY_PIECE = 20000;   // m: a line longer than this is cut in the clouds as two boxes
const CL_COVER = 8;           // s after the fall: the dust covers a stretch still being built at most this long ...
const CL_COVER_LEN = 3000;    // ... m of it from the start (what is seen)
const CL_FILL = 40;           // m/s: the water coming into a cut joined to it runs along it at least this fast ...
const CL_FILL_MAX = 25;       // ... and fills the longest reach within this many seconds
class Cleave extends SwordAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const R = ctx.R;
    // the sheet it cuts (swordSurface.js cleaveSurface: the marker shows the same)
    const surf = this.surf = cleaveSurface(cast, s, R, (p) => ctx.ground(p));
    this.a = surf.a; this.u = surf.u; this.t = surf.t; this.side = surf.side; this.L = surf.L; this.b = surf.b;
    this.self = cast.self.slice();
    // the sword: it rises out of the light at the start of the line (in front of the flier, where it can
    // be seen whole: over the flier's own shoulder the eye was inside its glow), leaning back toward the
    // flier, then falls forward along the heading and lies along the line it cuts
    const su = this.u;
    this.guard = add(this.a, su, 2);
    this.su = su;
    this.giant = ctx.fx?.giantSword?.({ at: this.guard, dir: norm(add(su, this.t, -0.25)), up: this.side, length: 1, width: Math.max(12, s.width * 0.35), colour: this.colour, glow: 4, aura: 0.6 }) || null;
    this.holds = true;
    this.sound('ring', this.self, 1);
    this.ran = 0;                // m the light has run
    this.split = 0;              // m along which the ground has been split (dust thrown)
    this.lit = 0;                // m along which the light has been laid
    this.rocks = 0;              // rocks thrown out of the canyon (40 at most)
    // (its light goes out when the line of light has run its length: nothing glows after the blade)
    this.light = ctx.lights?.add?.({ at: this.guard.slice(), colour: [1, 0.95, 0.85], power: 3 + 5 * s.charge, reach: Math.max(200, s.width * 4), life: CL_RISE + CL_FALL + CL_RUN, rise: CL_RISE });
    this.lifeEnd = CL_RISE + CL_FALL + CL_RUN + CL_SPLIT + 3;
  }
  point(m, h = 0) { return along(this.u, this.t, m, this.ctx.R, len(this.a) + h); }
  update(dt) {
    super.update(dt);
    const s = this.s, ctx = this.ctx, t = this.age;
    const T1 = CL_RISE, T2 = CL_RISE + CL_FALL;
    const H = s.swordHeight;
    // the sword: rising (growing out of the light), then falling forward along the heading
    if (this.giant?.alive) {
      if (t < T1) {
        const f = smooth(0, T1, t);
        this.giant.length = Math.max(1, H * f);
        this.giant.dir = norm(add(this.su, this.t, -0.25));
        this.giant.alpha = f;
        ctx.hero && (ctx.hero.swordGlow = 1);
      } else if (t < T2) {
        const f = (t - T1) / CL_FALL, a = -0.25 + (Math.PI / 2 + 0.25) * f * f;     // the angle from up toward the heading
        this.giant.length = H;
        this.giant.dir = norm(add(scale(this.su, Math.cos(a)), this.t, Math.sin(a)));
      } else if (!this._fell) {
        this._fell = true;
        this.giant.dir = norm(add(scale(this.su, -0.05), this.t, 1));
        this.giant.fadeOut?.(1.2);
        this.strike();
      }
      if (this.light) this.light.at = add(this.guard, this.giant.dir, this.giant.length * 0.6);
    } else if (t >= T2 && !this._fell) { this._fell = true; this.strike(); }
    // the line of light running along the ground, and the ground splitting behind it
    // (its water asked on the fourth frame of the rise, away from the cast's and the strike's frames)
    if (this.frame >= 4 && !this._fell && !this._asked) this._asked = this.ctx.resolveAsync ? this.ctx.resolveAsync(this.recOf()) : (this.cutRec(), true);
    // (the trees on the canyon's lips: one lip a frame after the strike)
    if (this.lips?.length && !this._struckNow) {
      const sd = this.lips.shift(), hw = s.width / 2, w = (hw * (1 - CL_GONE) + CL_LIP) / 2;
      this.treesAlong(this.a, this.point(Math.min(this.L, 2500)), w, Math.ceil(TREES_MAX / 4), sd * (hw * CL_GONE + w));
    }
    this._struckNow = false;
    if (this._fell) {
      const run = clamp((t - T2) / CL_RUN, 0, 1);
      this.ran = run * this.L;
      const head = this.point(this.ran, 20);
      // (the line of light along the ground: glints laid from where the head was to where it is)
      if (this.ran > this.lit) {
        const p0 = this.point(this.lit, 6);
        ctx.particles?.burst?.({ kind: 'glint', at: p0, to: this.point(this.ran, 6), shape: 'line', vel: scale(upOf(p0), 3), spread: 1, count: 48, size: [Math.max(1.5, s.width * 0.12), 0.5], life: [0.4, 0.9], radius: s.width * 0.15, colour: [6, 5.6, 4.4] });
        this.lit = this.ran;
      }
      if (this.light && t > T2 + 0.2) this.light.at = head;
      const done = clamp((t - T2 - CL_SPLIT) / CL_RUN, 0, 1) * this.L;
      // (dust and rock thrown up along the stretch split since the last frame: one or two bursts)
      if (done > this.split) {
        const from = this.split, to = done; this.split = done;
        const pieces = Math.min(2, Math.ceil((to - from) / Math.max(200, this.L / 20)));
        for (let k = 0; k < pieces; k++) {
          const m0 = from + (to - from) * k / pieces, m1 = from + (to - from) * (k + 1) / pieces;
          const p0 = this.point(m0), p1 = this.point(m1), up = upOf(p0);
          ctx.particles?.burst?.({ kind: 'dust', at: p0, to: p1, shape: 'line', vel: scale(up, 25 + 30 * s.charge), spread: 12 + 0.06 * s.width, count: 60, size: [4, 10 + 0.12 * s.width], life: [4, 9], radius: s.width * 0.6, upward: 10 });
          ctx.particles?.burst?.({ kind: 'chip', at: p0, to: p1, shape: 'line', vel: scale(up, 30), spread: 25, count: 30, size: [0.3, 0.3], radius: s.width * 0.5 });
        }
        // rocks thrown out of the canyon, near the start where they can be seen
        if (from < 3000 && this.rocks < 40) {
          const r = ctx.random;
          for (let k = 0; k < 3; k++) {
            const m = from + (to - from) * r(), p = this.point(m, 2), up = upOf(p), sd = r() < 0.5 ? -1 : 1;
            this.rocks++;
            ctx.debris?.rock?.({ at: add(p, this.side, sd * s.width * 0.3 * r()), size: 1 + 3 * r() * s.charge + 1, kind: 'rock', vel: add(scale(up, 25 + 35 * r()), this.side, sd * (8 + 20 * r())), spin: [(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 4] });
          }
        }
      }
    }
    // (while the ground it cut is still being built again for the picture, the blade's own dust hangs over
    // the near stretch of the line: never a glimpse of the old ground through the strike, at most CL_COVER s;
    // not in screenshot mode, where the picture waits for the ground)
    const busy = this._fell && !ctx.shot && ctx.terrain?.deformBusy && t > T2 + CL_SPLIT + CL_RUN && t < T2 + CL_COVER;
    if (busy && t >= (this.coverAt || 0)) {
      this.coverAt = t + 0.4;
      const m1 = Math.min(this.L, CL_COVER_LEN), p0 = this.point(0), p1 = this.point(m1), up = upOf(p0);
      ctx.particles?.burst?.({ kind: 'dust', at: p0, to: p1, shape: 'line', vel: scale(up, 6), spread: 8 + 0.05 * s.width, count: 40, size: [5, 12 + 0.12 * s.width], life: [3, 6], radius: s.width * 0.6, upward: 4 });
    }
    if (busy) this.lifeEnd = Math.max(this.lifeEnd, t + 0.5);
    if (t >= this.lifeEnd && !this.queue.length) { this.alive = false; this.letGo(); }
    return this.alive;
  }
  // the sword lands: the cut, the marks, the sky, the water, the trees, the flash
  strike() {
    const s = this.s, ctx = this.ctx, r = ctx.random, T2 = CL_RISE + CL_FALL, hw = s.width / 2;
    this.letGo();
    const rec = ctx.deform(this.cutRec());
    // what stands: inside the canyon (to the middle of its walls) it goes with the ground; on its lips
    // (to CL_LIP beyond its edge) it is cut at CL_STUMP, the stumps left standing on the brink
    // (square ended, as the canyon is: nothing cut behind its start or past its end)
    ctx.mark({ shape: 'capsule', a: this.a, b: this.b, r: hw + CL_LIP, cut: CL_STUMP, edge: 2, square: true });
    ctx.mark({ shape: 'capsule', a: this.a, b: this.b, r: hw * CL_GONE, gone: 1, edge: Math.max(2, hw * 0.1), square: true });
    // the clouds cut only where the sheet stands in them: over the line, under the sword's top (a box
    // from the ground to the top along the line; two where the line is long, so that the box's chord
    // does not sag under the curve of the world)
    this.skyCut(s.swordHeight);
    // (no line of light is left in the sky over the cut: the owner, 2026-12-02, "there's a giant light
    // left behind after a cut I don't like that, it should just displace the clouds". The clouds are
    // cut along the line above; the line along the ground goes with the sword.)
    // the water: where the cut is joined to the sea, a lake or a river it fills to that water's level
    // (height/deform.js resolveDeform: rec.flood, each stretch with where its water comes in), the water
    // coming in along it from there over seconds; with none, the water it crossed parted for a while
    this.fillWater(rec?.flood, hw);
    ctx.lights?.flash?.({ colour: [1, 0.96, 0.88], power: 2 + 3 * s.charge, life: 0.5, at: this.a, reach: Math.min(this.L, 8000) });
    ctx.fx?.flash?.({ colour: [1, 0.97, 0.92], power: 0.6 + 0.8 * s.charge, life: 0.45 });
    ctx.shake?.(0.04 + 0.02 * s.charge, 1.5);
    this.sound('cleave', this.a, 0.7 + 0.6 * s.charge);
    this.sound('rumble', this.a, 1);
    // the trees near the line (the nearest stretch: what can be seen): those inside fall into the
    // canyon as it opens (asked now); those on its lips are cut and their tops topple in (asked over the
    // next two frames, one lip a frame: the nearest to the line would all be inside it)
    this.treesAlong(this.a, this.point(Math.min(this.L, 2500)), hw * CL_GONE, Math.ceil(TREES_MAX / 2));
    this.lips = [-1, 1]; this._struckNow = true;
    if (this.cast.water) ctx.water?.ring?.({ at: this.a, energy: 4 + 10 * s.charge, speed: 25 });
  }
  // the canyon's record, its water asked once (on a frame of the rise, not the strike's: resolveDeform)
  recOf() {
    if (!this._rec) { const s = this.s; this._rec = { kind: 'cut', a: this.a, b: this.b, width: s.width, depth: s.depth }; }
    return this._rec;
  }
  // (asked of a worker on the rise, recOf and ctx.resolveAsync; on the page here only if its answer has not
  // come by the strike)
  cutRec() {
    const rec = this.recOf();
    if (rec.flood === undefined || rec.low === undefined) this.ctx.resolve?.(rec);
    return rec;
  }
  fillWater(flood, hw) {
    const ctx = this.ctx;
    if (!Array.isArray(flood) || !flood.length) { ctx.water?.part?.({ a: this.a, b: this.b, halfWidth: hw, life: 10 }); return; }
    // (the two longest reaches from where the water comes in: a stretch's water spreads both ways from it)
    const reaches = [];
    for (const [m0, m1, , src] of flood) {
      const at = Math.min(m1, Math.max(m0, src ?? m0));
      if (m1 - at > 1) reaches.push([at, m1]);
      if (at - m0 > 1) reaches.push([at, m0]);
    }
    reaches.sort((p, q) => Math.abs(q[1] - q[0]) - Math.abs(p[1] - p[0]));
    for (const [from, to] of reaches.slice(0, 2)) {
      const L = Math.abs(to - from);
      ctx.water?.part?.({ a: this.point(from), b: this.point(to), halfWidth: hw, fill: Math.max(CL_FILL, L / CL_FILL_MAX) });
    }
  }
  // the trees in a strip along the line (a capsule a..b of radius r, or beside it: off m to the side), queued
  treesAlong(a, b, r, n, off = 0) {
    const s = this.s, rr = this.ctx.random, T2 = CL_RISE + CL_FALL, hw = s.width / 2;
    const shape = off ? { a: add(a, this.side, off), b: add(b, this.side, off), r, square: true } : { a, b, r, square: true };
    for (const tree of this.trees(shape, n)) {
      const up = tree.up || upOf(tree.at), m = Math.max(0, dot(sub(tree.at, this.a), this.t));
      const across = dot(sub(tree.at, this.a), this.side), sd = across < 0 ? -1 : 1, H = tree.height || 12;
      const when = Math.max(this.age, T2 + CL_SPLIT + (m / this.L) * CL_RUN + rr() * 0.1);
      if (Math.abs(across) < hw * CL_GONE) {
        // (down into the opening canyon, a little toward its middle, turning over)
        this.queue.push({ tree, t: when, remove: true, vel: add(add(scale(up, 2 + 4 * rr()), this.side, -sd * (2 + 4 * rr())), this.t, (rr() - 0.5) * 3), spin: add(scale(this.t, -sd * (0.6 + 1.2 * rr())), up, (rr() - 0.5) * 0.5) });
      } else if (Math.abs(across) < hw + CL_LIP && H > CL_STUMP + 1) {
        // (cut at the stump's height: the top topples into the canyon)
        this.queue.push({ tree, t: when + 0.15, cut: CL_STUMP, vel: add(add(scale(up, 1 + 2 * rr()), this.side, -sd * (3 + 5 * rr())), this.t, (rr() - 0.5) * 2), spin: add(scale(this.t, -sd * (0.8 + 1.2 * rr())), up, (rr() - 0.5) * 0.3) });
      }
    }
  }
  // the clouds cut along the line, from the ground to `top` m over it, running from the start at the
  // line of light's own speed (it runs the length in CL_RUN). A long line is two boxes, each carried past
  // the joint by as much as the two chords part there over its height, so that no wedge stays uncut
  // between them (review B4); the second begins when the light reaches it.
  skyCut(top) {
    const s = this.s, R = this.ctx.R, pieces = this.L > CL_SKY_PIECE ? 2 : 1, speed = this.L / CL_RUN;
    for (let i = 0; i < pieces; i++) {
      const m0 = this.L * i / pieces, m1 = this.L * (i + 1) / pieces, l = m1 - m0;
      const sag = l * l / (8 * R);          // (the chord under the curve of the world, at its middle)
      const ext = pieces > 1 ? (top + sag) * l / (2 * R) + Math.max(60, s.width / 2) : 0;
      const a0 = i > 0 ? m0 - ext : m0, b1 = i < pieces - 1 ? m1 + ext : m1;
      const h = top / 2 + sag / 2;
      this.ctx.sky?.cut?.({ a: this.point(a0, h), b: this.point(b1, h), n: this.side, halfWidth: Math.max(60, s.width / 2), span: top / 2 + sag / 2, speed, life: SKY_CUT_LIFE, delay: Math.max(0, a0) / speed });
    }
  }
  endFx() { this.giant?.end?.(); if (this.light) this.light.life = 0; this.letGo(); }
}

// ------------------------------------------------------------------------------------------------
// Sword Domain: a dome of sword light round the flier; everything inside cut, the ground carved.
const DM_GROW = 0.5;          // s the dome takes to open
class Domain extends SwordAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const g = ctx.ground(cast.self);
    this.at = g.at.slice(); this.up = g.up.slice(); this.water = !!g.water;
    this.angle = ctx.random() * Math.PI;
    const [e, nn] = eastNorth(this.up), ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    this.e1 = norm(add(scale(e, ca), nn, sa)); this.e2 = norm(add(scale(e, -sa), nn, ca));
    this.dome = ctx.fx?.dome?.({ at: this.at, up: this.up, radius: 1, colour: this.colour, glow: 2 }) || null;
    this.holds = true;
    this.sound('domain', this.at, 0.7 + 0.5 * s.charge);
    this.light = ctx.lights?.add?.({ at: add(this.at, this.up, s.r * 0.3), colour: [1, 0.94, 0.82], power: 2 + 3 * s.charge, reach: s.r * 1.3, life: s.life, rise: DM_GROW, flicker: 0.15 });
    this.carved = false;
  }
  update(dt) {
    super.update(dt);
    const s = this.s, ctx = this.ctx, t = this.age, r = ctx.random;
    const fade = 1 - smooth(s.life - 1, s.life, t);
    if (this.dome?.alive) { this.dome.radius = s.r * smooth(0, DM_GROW, t) ** 0.5 + 1; this.dome.alpha = fade; }
    if (!this.carved && t >= DM_GROW) this.carve();
    // glints over the dome (a few a frame)
    if (t < s.life - 0.5) {
      for (let k = 0; k < 2; k++) {
        const a = r() * Math.PI * 2, el = Math.acos(r());   // (over the hemisphere)
        const rr = (this.dome?.radius ?? s.r) * 0.98;
        const p = add(add(add(this.at, this.up, Math.cos(el) * rr), this.e1, Math.sin(el) * Math.cos(a) * rr), this.e2, Math.sin(el) * Math.sin(a) * rr);
        ctx.particles?.burst?.({ kind: 'glint', at: p, vel: [0, 0, 0], spread: 2, count: 6, radius: rr * 0.05, size: [0.6 + rr * 0.004, 0.2], colour: k ? [3.5, 5.5, 6] : [6, 5.6, 4.2] });
      }
    }
    if (t >= s.life && !this.queue.length) { this.alive = false; this.letGo(); }
    return this.alive;
  }
  carve() {
    this.carved = true;
    const s = this.s, ctx = this.ctx, r = ctx.random;
    ctx.deform({ kind: 'lattice', at: this.at, radius: s.r, spacing: s.spacing, width: s.gash, depth: s.gashDepth, angle: this.angle });
    ctx.mark({ shape: 'lattice', at: this.at, r: s.r, spacing: s.spacing, width: s.gash * 1.4, angle: this.angle, gone: 1, edge: 2 });
    ctx.mark({ shape: 'disc', at: this.at, r: s.r, cut: 0.2, edge: Math.max(3, s.r * 0.02) });
    // the clouds above diced into blocks, only where the dome reaches into them: the column as wide as
    // the dome is where it meets the cloud's base (the sky's lattice; without it, three cuts each way)
    const layer = ctx.sky?.lowLayer?.(), over = layer ? layer.base - (len(this.at) - ctx.R) : 0;
    const rc = over < s.r ? Math.sqrt(Math.max(0, s.r * s.r - Math.max(0, over) ** 2)) : 0;
    if (rc < 50) { /* the dome does not reach the clouds */ }
    else if (ctx.sky?.lattice) ctx.sky.lattice({ at: this.at, radius: rc, period: Math.max(120, rc / 4), halfWidth: Math.max(15, rc / 40), heading: this.e1, life: SKY_CUT_LIFE });
    else for (let fam = 0; fam < 2; fam++) {
      const dir = fam ? this.e2 : this.e1, nrm = fam ? this.e1 : this.e2;
      for (let k = -1; k <= 1; k++) {
        const mid = add(add(this.at, this.up, Math.max(0, over) + 500), nrm, k * rc * 0.5);
        ctx.sky?.cut?.({ a: add(mid, dir, -rc), b: add(mid, dir, rc), n: nrm, halfWidth: Math.max(15, rc * 0.02), life: SKY_CUT_LIFE });
      }
    }
    // the trees inside, diced: over the dome's life, the nearest first
    const trees = this.trees({ at: this.at, r: s.r }, TREES_MAX);
    const span = Math.max(0.5, s.life - DM_GROW - 1);
    trees.forEach((tree, j) => this.dice(tree, DM_GROW + (j / Math.max(1, trees.length)) * span + r() * 0.05, this.at, 3 + 0.004 * s.r));
    ctx.fx?.ring?.({ at: this.at, up: this.up, radius: s.r, width: Math.max(3, s.r * 0.02), colour: this.colour, glow: 3, life: s.life - DM_GROW });
    ctx.fx?.ring?.({ at: this.at, up: this.up, radius: 5, speed: s.r * 1.2, maxRadius: s.r, width: Math.max(4, s.r * 0.06), dust: true, life: 3 });
    ctx.particles?.burst?.({ kind: 'dust', at: this.at, shape: 'disc', radius: s.r * 0.9, vel: scale(this.up, 4), spread: 5, count: 120, size: [3, 6 + 0.01 * s.r], life: [3, 6] });
    ctx.lights?.flash?.({ colour: [1, 0.95, 0.85], power: 0.6 + 1.2 * s.charge, life: 0.35, at: this.at, reach: s.r * 6 });
    ctx.shake?.(0.03 + 0.02 * s.charge, 2.5);
    if (this.water) ctx.water?.ring?.({ at: this.at, energy: 1 + 4 * s.charge, speed: 18 });
  }
  endFx() { this.dome?.end?.(); if (this.light) this.light.life = 0; this.letGo(); }
}

export const SWORD = { qi: Qi, myriad: Myriad, cleave: Cleave, domain: Domain };
