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
//           through hills and sea; the clouds cut along the whole line, a line of light in the sky.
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

export const SWORD_COLOUR = [1.0, 0.92, 0.7];
export const SWORD_EDGE = [0.55, 0.95, 1.0];
export const THROW_FRAME = 10;          // trees (or their pieces) thrown a frame, at most
export const GROUND_FRAME = 12;         // questions of the height function a frame, at most
export const TREES_MAX = 120;           // trees thrown by one cast (the debris pool takes 384)
export const LEAF_BURSTS = 8;          // bursts of leaves torn off the trees thrown, a cast (the leaves' pool has 24)
export const LOGS_MAX = 80;             // logs of diced trunks thrown by one cast
export const QI_STRETCH = 5000;         // m: the qi's swath is cut and marked in stretches this long (at most 6)
export const QI_CUT_H = 4;              // m over the aim point: the qi's plane (trunks cut, tops slide off)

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
// a point `s` metres along the great circle from p (unit u at p) toward the unit tangent t, at height r
function along(u, t, s, R, r) {
  const a = s / R, c = Math.cos(a), si = Math.sin(a);
  return [(u[0] * c + t[0] * si) * r, (u[1] * c + t[1] * si) * r, (u[2] * c + t[2] * si) * r];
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
  trees(shape, n) {
    const t = this.ctx.trees;
    if (!t?.treesIn) return [];
    const want = Math.max(0, Math.min(n, TREES_MAX - this.trunks));
    if (!want) return [];
    const list = t.treesIn(shape, [], { max: want }) || [];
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
// Sword Qi: a level crescent of sword light; its plane cuts everything above it in its swath.
class Qi extends SwordAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const blade = ctx.hero?.blade;
    const from = blade?.tip ? blade.tip.slice() : cast.from.slice();
    this.from = from;
    // The plane: through the aim point (QI_CUT_H over the ground it meets), level there, flying on
    // along the aim's way over the ground; met nothing, through the blade along the aim itself.
    let P0, f, n;
    if (cast.hit) {
      const up = cast.up;
      P0 = add(cast.at, up, QI_CUT_H);
      f = level(cast.dir, up, cast.heading);
      n = up.slice();
    } else {
      P0 = from.slice();
      f = cast.dir.slice();
      const across = norm(cross(f, upOf(P0)));
      n = len(cross(f, upOf(P0))) < 1e-4 ? upOf(P0) : norm(cross(across, f));
    }
    this.P0 = P0; this.f = f; this.n = n; this.d = dot(n, P0);
    this.across = norm(cross(f, n));
    this.span = s.span; this.range = s.range; this.speed = s.speed || 1500;
    // the stretches of the swath, cut and marked as the crescent reaches each
    this.stretches = Math.max(1, Math.min(6, Math.ceil(s.range / QI_STRETCH)));
    this.done = 0;
    this.lead = len(sub(P0, from));       // m from the blade to the plane's start (flown first)
    this.travelled = 0;
    this.events = [];            // places along the swath to throw dust at when the crescent passes: { t, p }
    this.cr = ctx.fx?.crescent?.({ from, dir: norm(sub(P0, from)), up: n, span: Math.min(s.span, 8), colour: this.colour, edge: SWORD_EDGE, glow: 5, streak: 0, thickness: Math.max(0.6, s.span * 0.025), trail: Math.min(400, s.span * 0.6), bow: 0.3 }) || null;
    this.light = ctx.lights?.add?.({ at: from.slice(), colour: [1, 0.95, 0.85], power: 2 + 4 * s.charge, reach: Math.max(40, s.span * 0.6), life: (this.lead + s.range) / this.speed + 0.5, rise: 0.02 });
    this.sound('slash', from, 0.6 + 0.6 * s.charge);
    ctx.shake?.(0.03 + 0.02 * s.charge, 3);
    // the clouds sliced along the plane, the whole way (the sky decides where it meets cloud)
    const end = add(P0, f, s.range);
    ctx.sky?.cut?.({ a: P0, b: end, n, halfWidth: 80, span: s.span / 2, speed: this.speed, life: 400 });
    this.end_ = end;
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
      this.cr.span = Math.min(s.span, 8 + 1.4 * m);
      if (m >= this.lead + this.range) this.cr.fadeOut?.(0.3);
    }
    if (this.light) this.light.at = at;
    // a stretch of the swath reached: cut it (the ground's plane, the mark, the cut tops)
    const flown = m - this.lead;
    while (this.done < this.stretches && flown >= (this.done / this.stretches) * this.range - 1e-6 && this.age > 0) this.stretch(this.done++);
    for (let i = 0; i < this.events.length; ) {
      const ev = this.events[i];
      if (ev.t > this.age) { i++; continue; }
      const g = this.ground(ev.p);
      if (!g) break;
      this.events.splice(i, 1);
      if (dot(this.n, g.at) - this.d <= 0) continue;
      ctx.particles?.burst?.({ kind: 'dust', at: g.at, vel: scale(this.f, 30), spread: 10 + 0.02 * s.span, count: 30, size: [3, 6 + 0.04 * s.span], life: [3, 7], radius: s.span * 0.3, upward: 6 });
      ctx.particles?.burst?.({ kind: 'chip', at: g.at, vel: add(scale(this.f, 20), g.up, 12), spread: 14, count: 24, radius: Math.min(60, s.span * 0.2) });
    }
    const left = this.travelled < this.lead + this.range + this.speed * 0.4 || this.queue.length > 0 || this.events.length > 0;
    if (!left) this.alive = false;
    return this.alive;
  }
  stretch(k) {
    const s = this.s, ctx = this.ctx, L = this.range / this.stretches;
    const a = add(this.P0, this.f, k * L), b = add(this.P0, this.f, (k + 1) * L);
    ctx.deform({ kind: 'plane', a, b, span: s.span / 2, n: this.n, d: this.d, shave: s.shave });
    ctx.mark({ shape: 'capsule', a, b, r: s.span / 2, cutPlane: { n: this.n, d: this.d }, edge: Math.max(2, s.span * 0.01) });
    // the nearest trees above the plane: their tops slide off the way the blade flew (whole trees
    // where the plane passes under their feet: the ground there is shaved away)
    const near = this.trees({ a, b: add(a, this.f, Math.min(L, 1500)), r: s.span / 2 }, k === 0 ? 60 : 20);
    const r = ctx.random, t0 = this.age;
    for (const tree of near) {
      const up = tree.up || upOf(tree.at), nu = dot(this.n, up);
      if (nu < 0.05) continue;
      const cut = (this.d - dot(this.n, tree.at)) / nu, H = tree.height || 12;
      if (cut > H - 0.5) continue;
      const arrive = t0 + Math.max(0, dot(sub(tree.at, a), this.f)) / this.speed;
      const v = add(add(scale(this.f, 6 + 10 * r()), up, 1 + 2 * r()), this.across, (r() - 0.5) * 3);
      const spin = add(scale(this.across, -(0.6 + 0.8 * r())), up, (r() - 0.5) * 0.4);
      if (cut <= 0.5) this.queue.push({ tree, t: arrive, vel: add(v, up, 4), spin, remove: true });
      else this.queue.push({ tree, t: arrive, cut, vel: v, spin });
    }
    // dust and rock chips where it shaves the hills: the ground along the stretch asked at a few
    // places, each when the crescent passes it
    const N = 8;
    for (let i = 0; i < N; i++) {
      const p = add(a, this.f, (i + 0.5) / N * L);
      this.events.push({ t: t0 + (i + 0.5) / N * L / this.speed, p });
    }
    if (k === 0) {
      // where it first bites: a cut glint of light along its edge, and the ring of the strike
      ctx.particles?.burst?.({ kind: 'glint', at: this.P0, vel: scale(this.f, 40), spread: 6, count: 40, shape: 'line', to: add(this.P0, this.across, s.span / 2), colour: [6, 5.6, 4.2] });
      ctx.particles?.burst?.({ kind: 'glint', at: this.P0, vel: scale(this.f, 40), spread: 6, count: 40, shape: 'line', to: add(this.P0, this.across, -s.span / 2), colour: [3.5, 5.5, 6] });
      if (this.cast.water) { ctx.water?.ring?.({ at: this.cast.at, energy: 0.5 + 1.5 * s.charge, speed: 14 }); ctx.particles?.burst?.({ kind: 'spray', at: this.cast.at, vel: add(scale(this.f, 20), this.cast.up, 10), spread: 10, count: 60, radius: s.span * 0.2 }); }
    }
  }
  endFx() { this.cr?.end?.(); if (this.light) this.light.life = 0; }
}

// ------------------------------------------------------------------------------------------------
// Myriad Swords: swords of light form in a ring in the sky and fall in waves on a lattice's lines.
const MY_FORM = 0.8;          // s the ring takes to form
const MY_FALL = 0.35;         // s a sword falls
const MY_STAND = 4;           // s a sword stands in the ground, then fades over a second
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
    this.light = ctx.lights?.add?.({ at: add(this.at, this.up, this.H), colour: [1, 0.93, 0.78], power: 1.5 + 3 * s.charge, reach: s.r * 1.2, life: MY_FORM + s.over + 1.5, rise: MY_FORM, flicker: 0.25 });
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
    this.ringFx = ctx.fx?.ring?.({ at: this.at, up: this.up, radius: s.r, width: Math.max(3, s.r * 0.025), colour: this.colour, glow: 3, life: s.over + MY_STAND });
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
class Cleave extends SwordAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const R = ctx.R;
    const g = cast.hit ? { at: cast.at, up: cast.up } : ctx.ground(cast.at);
    this.a = g.at.slice(); this.u = upOf(this.a);
    this.t = level(cast.heading, this.u, cast.dir);
    this.side = norm(cross(this.u, this.t));
    this.L = s.length;
    this.b = along(this.u, this.t, s.length, R, len(this.a));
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
    this.light = ctx.lights?.add?.({ at: this.guard.slice(), colour: [1, 0.95, 0.85], power: 3 + 5 * s.charge, reach: Math.max(200, s.width * 4), life: CL_RISE + CL_FALL + CL_RUN + 2, rise: CL_RISE });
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
    if (this._fell) {
      const run = clamp((t - T2) / CL_RUN, 0, 1);
      this.ran = run * this.L;
      const head = this.point(this.ran, 20);
      // (the line of light along the ground: glints laid from where the head was to where it is)
      if (this.ran > this.lit) {
        const p0 = this.point(this.lit, 6);
        ctx.particles?.burst?.({ kind: 'glint', at: p0, to: this.point(this.ran, 6), shape: 'line', vel: scale(upOf(p0), 3), spread: 1, count: 48, size: [Math.max(1.5, s.width * 0.12), 0.5], life: [1.2, 2.2], radius: s.width * 0.15, colour: [6, 5.6, 4.4] });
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
    if (t >= this.lifeEnd && !this.queue.length) { this.alive = false; this.letGo(); }
    return this.alive;
  }
  // the sword lands: the cut, the marks, the sky, the water, the trees, the flash
  strike() {
    const s = this.s, ctx = this.ctx, r = ctx.random, T2 = CL_RISE + CL_FALL;
    this.letGo();
    ctx.deform({ kind: 'cut', a: this.a, b: this.b, width: s.width, depth: s.depth });
    ctx.mark({ shape: 'capsule', a: this.a, b: this.b, r: s.width, gone: 1, edge: Math.max(4, s.width * 0.15) });
    // (carried 30 km past both ends of the canyon: across the whole sky; running from the start at 6 km/s)
    { const ca = this.point(-30000), cb = this.point(this.L + 30000);
      ctx.sky?.cut?.({ a: ca, b: cb, n: norm(cross(ca, cb)), halfWidth: Math.max(120, s.width), speed: 6000, life: 600 }); }
    // the line of light: along the ground as it runs, then left in the sky over the line, fading
    ctx.fx?.skyLine?.({ a: this.point(-0.05 * this.L, 2500 + 0.04 * this.L), b: this.point(1.05 * this.L, 2500 + 0.04 * this.L), width: s.skyLine, colour: this.colour, glow: 4, life: 90, fadeEnd: 30 });
    ctx.water?.part?.({ a: this.a, b: this.b, halfWidth: s.width / 2, life: 10 });
    ctx.lights?.flash?.({ colour: [1, 0.96, 0.88], power: 2 + 3 * s.charge, life: 0.5, at: this.a, reach: this.L });
    ctx.fx?.flash?.({ colour: [1, 0.97, 0.92], power: 0.6 + 0.8 * s.charge, life: 0.45 });
    ctx.shake?.(0.04 + 0.02 * s.charge, 1.5);
    this.sound('cleave', this.a, 0.7 + 0.6 * s.charge);
    this.sound('rumble', this.a, 1);
    // the trees near the line thrown aside and up (the nearest stretch: what can be seen)
    const near = this.trees({ a: this.a, b: this.point(Math.min(this.L, 2500)), r: s.width * 1.5 }, TREES_MAX);
    for (const tree of near) {
      const up = tree.up || upOf(tree.at), m = Math.max(0, dot(sub(tree.at, this.a), this.t));
      const sd = dot(sub(tree.at, this.a), this.side) < 0 ? -1 : 1;
      const when = T2 + CL_SPLIT + (m / this.L) * CL_RUN + r() * 0.1;
      this.queue.push({ tree, t: when, remove: true, vel: add(add(scale(up, 15 + 30 * r()), this.side, sd * (10 + 25 * r())), this.t, (r() - 0.3) * 10), spin: add(scale(this.t, sd * (1 + 2 * r())), up, (r() - 0.5)) });
    }
    if (this.cast.water) ctx.water?.ring?.({ at: this.a, energy: 4 + 10 * s.charge, speed: 25 });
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
    this.light = ctx.lights?.add?.({ at: add(this.at, this.up, s.r * 0.3), colour: [1, 0.94, 0.82], power: 2 + 3 * s.charge, reach: s.r * 1.3, life: s.life + 0.5, rise: DM_GROW, flicker: 0.15 });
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
    // the clouds above diced into blocks (the sky's lattice; without it, three cuts each way)
    if (ctx.sky?.lattice) ctx.sky.lattice({ at: this.at, radius: s.r, period: s.r / 4, halfWidth: s.r / 40, heading: this.e1, life: 300 });
    else for (let fam = 0; fam < 2; fam++) {
      const dir = fam ? this.e2 : this.e1, nrm = fam ? this.e1 : this.e2;
      for (let k = -1; k <= 1; k++) {
        const mid = add(add(this.at, this.up, 2500), nrm, k * s.r * 0.5);
        ctx.sky?.cut?.({ a: add(mid, dir, -s.r * 1.2), b: add(mid, dir, s.r * 1.2), n: nrm, halfWidth: Math.max(15, s.r * 0.02), life: 300 });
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
