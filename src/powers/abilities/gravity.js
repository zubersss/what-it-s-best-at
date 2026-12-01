// The gravity power's four abilities (docs/briefs/powers.md, section 4 and section 7): Crush,
// Uplift, Singularity, Starfall. Violet and black; ten times wind and fire. Each is a class extending
// Ability (./base.js), made with (ctx, s, cast, def, power), acting on the world through ctx only,
// every size from s (the numbers at the charge reached), randomness from ctx.random() and time from
// its own age (screenshot casts step it in 0.05 s steps: the same calls every run).
//
// The work a frame is bounded: trees are asked for once a stage (at the strike, or every 0.25 s while
// a singularity pulls) and thrown at most THROW_FRAME a frame and THROW_CAST a cast (the debris pool
// holds 384); the rest of an area is answered by its marks (gone, lean, press), which every tree,
// blade and flower reads in every make. Deformations are few and large (one to three a cast).
import { Ability } from './base.js';

const VIOLET = [0.62, 0.38, 1.0];
const DEEP = [0.34, 0.16, 0.7];          // the violet of a glow in shade (light on the land)
const WHITE_V = [0.92, 0.86, 1.0];       // a flash: white with a violet cast
const FIRE = [1.0, 0.55, 0.2];
export const THROW_FRAME = 12;           // trees handed to the debris a frame
export const THROW_CAST = 120;           // ... and a cast at most (section 7: 120 for gravity at once)
const ROCKS_CAST = 40;                   // rocks and chunks thrown by a strike

// ---- small vector helpers (planet-fixed metres)
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ease = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
// east and north in the ground's plane at a place (up: the unit vertical there)
function frameAt(up) {
  let e = cross([0, 0, 1], up);
  if (len(e) < 1e-6) e = [1, 0, 0];
  e = norm(e);
  return { e, n: cross(up, e) };
}

// Things every gravity ability does at a place: the ground under it, the view's distance, the sound.
class GravityAbility extends Ability {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast);
    this.def = def; this.power = power;
    this.queue = []; this.thrown = 0;            // trees waiting to be thrown, and thrown so far
    this.colour = power?.colour || VIOLET;
    this.timers = [];                            // [age, fn]: things to do at an age (a push field let go)
  }
  after(t, fn) { this.timers.push([this.age + t, fn]); }
  tick() { for (let i = this.timers.length - 1; i >= 0; i--) if (this.age >= this.timers[i][0]) { const f = this.timers[i][1]; this.timers.splice(i, 1); f(); } }
  // a push on every body near for a moment (debris fields have no life of their own)
  push(at, radius, strength, life) { const f = this.ctx.debris?.field?.({ kind: 'push', at, radius, strength }); if (f) this.after(life, () => { f.alive = false; }); }
  // the ground (or the water's surface) under a place: { at, up, h, water }
  ground(p) { return this.ctx.ground(p, {}); }
  dist(p) { const e = this.cast.eye || this.cast.self || p; return Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]); }
  sound(kind, p, power = 1, extra = {}) { this.ctx.audio?.power?.(kind, { power: power * (0.55 + 0.45 * this.s.charge), dist: this.dist(p), ...extra }); }
  // the view shaken by a blow at p of size r (m): full near, less far off
  shakeAt(p, amount, r, decay = 2) { const d = this.dist(p), k = 1 / (1 + (d / Math.max(50, 3 * r)) ** 2); this.ctx.shake(amount * Math.max(0.25, k), decay); }
  // the trees standing in a shape (a fresh list: kept over frames), nearest its middle first
  treesIn(shape, max = THROW_CAST) { return this.ctx.trees?.treesIn?.(shape, [], { max }) || []; }
  // trees to throw: velocity(tree) -> { vel, spin, burning, pull }; thrown over the coming frames
  enqueue(list, velocity) {
    for (const t of list) {
      if (this.thrown + this.queue.length >= THROW_CAST) break;
      this.queue.push({ t, velocity });
    }
  }
  // a frame's share of the queue; a tree the debris pool has no room for is taken out where it
  // stood (the area's marks answer for it in every make)
  throwSome() {
    const debris = this.ctx.debris;
    let n = 0;
    while (this.queue.length && n < THROW_FRAME) {
      const { t, velocity } = this.queue.shift(), v = velocity(t);
      const h = debris?.tree?.({ tree: t, vel: v.vel, spin: v.spin, burning: !!v.burning, pull: v.pull });
      if (!h || !h.alive) this.ctx.trees?.remove?.(t);
      else this.thrown++;
      n++;
    }
    return n;
  }
  // rocks near a place thrown out (rocks.rocksIn: part F), and chunks of the ground itself
  throwRocks(at, up, r, count, speed) {
    const rnd = this.ctx.random, { e, n } = frameAt(up);
    const rocks = this.ctx.rocks?.rocksIn?.({ at, r }, { max: count }) || [];
    let k = 0;
    for (const rk of rocks) {
      if (k >= count) break;
      const d = norm(add(sub(rk.at, at), up, 0.5));
      this.ctx.debris?.rock?.({ at: rk.at, size: rk.size || rk.radius || 0.8, kind: 'rock', vel: add(d.map((x) => x * speed * (0.4 + 0.6 * rnd())), up, speed * 0.6 * rnd()), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 6) });
      k++;
    }
    for (; k < count; k++) {
      const a = 2 * Math.PI * rnd(), rr = r * (0.3 + 0.7 * Math.sqrt(rnd())), ca = Math.cos(a), sa = Math.sin(a);
      const dir = [e[0] * ca + n[0] * sa, e[1] * ca + n[1] * sa, e[2] * ca + n[2] * sa];
      const p0 = add(add(at, dir, rr), up, 2 + 4 * rnd()), g = this.ground(p0), p = add(g.at, g.up, 1 + 2 * rnd());
      const out = speed * (0.4 + 0.6 * rnd());
      this.ctx.debris?.rock?.({ at: p, size: Math.max(0.5, r * (0.006 + 0.014 * rnd())), kind: rnd() < 0.5 ? 'chunk' : 'clod', vel: add(dir.map((x) => x * out), up, speed * (0.5 + 0.8 * rnd())), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 5) });
    }
  }
  // leaves and petals torn off a few of the trees of a list (the leaves' bursts: a few at a strike),
  // blown out from `at` at `speed`
  leafBursts(list, at, speed, n = 4) {
    const L = this.ctx.leaves;
    if (!L?.burst || !list.length) return;
    const step = Math.max(1, Math.floor(list.length / n));
    for (let k = 0, i = 0; k < n && i < list.length; k++, i += step) {
      const t = list[i], o = norm(sub(t.at, at));
      L.burst({ at: t.at, crownH: 0.7 * (t.height || 12), crownR: t.crown, vel: o.map((x) => x * speed), outward: 3 + 0.2 * speed, strength: 1, life: 10 });
    }
  }
  // a ring on any water near the strike
  waterRing(at, energy, speed) {
    const g = this.ground(at);
    if (g.water || this.cast.water) this.ctx.water?.ring?.({ at: g.at, energy, speed });
    return !!(g.water || this.cast.water);
  }
  end() { this.queue.length = 0; for (const [, f] of this.timers) f(); this.timers.length = 0; super.end(); }
}

// ---- G1 Crush: a pillar of force slams down on the aim point; the ground pressed into a bowl with
// a broken rim, the trees inside crushed and thrown down and out, those round it laid flat toward
// the middle, the grass pressed in, a ring of dust racing out, a ring opened in the clouds.
export class Crush extends GravityAbility {
  static SLAM = 0.5;           // s from the cast to the blow
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const g = this.ground(cast.at);
    this.at = g.at; this.up = g.up;
    const r = s.r, col = this.colour;
    this.top = 0.9 * r + 120;    // (m over the ground: where the pillar's rings come down from)
    // the pillar: rings of violet light coming down round the aim point, and streaks falling inside
    this.rings = [0, 1, 2].map((k) => ctx.fx.ring({ at: add(this.at, this.up, this.top * (1 + 0.25 * k)), up: this.up, radius: r * (0.7 + 0.1 * k), width: Math.max(4, 0.05 * r), colour: col, glow: 1.5, drape: false, life: Crush.SLAM + 0.15 }));
    ctx.particles.burst({ kind: 'streak', at: add(this.at, this.up, this.top), shape: 'disc', radius: 0.8 * r, count: Math.round(80 + 160 * s.charge), vel: this.up.map((x) => -x * (this.top / Crush.SLAM)), spread: 4, size: [Math.max(0.6, 0.006 * r), Math.max(0.3, 0.003 * r)], life: [Crush.SLAM * 0.9, Crush.SLAM * 1.1], colour: [col[0] * 2.5, col[1] * 2.5, col[2] * 2.5], drag: 0.05, stretch: 0.12 });
    this.glow = ctx.lights.add({ at: add(this.at, this.up, 0.3 * r), colour: DEEP, power: 1.2 * (0.5 + s.charge), reach: 1.2 * r, life: Crush.SLAM + 1.2, rise: Crush.SLAM * 0.8 });
    this.sound('rumble', this.at, 0.6);
    this.struck = false;
  }
  update(dt) {
    this.age += dt;
    const s = this.s, ctx = this.ctx, r = s.r;
    if (!this.struck) {
      const k = Math.min(1, this.age / Crush.SLAM), f = k * k;
      for (let i = 0; i < this.rings.length; i++) {
        const h = this.rings[i];
        if (!h.alive) continue;
        const hgt = this.top * (1 + 0.25 * i) * (1 - f);
        h.at = add(this.at, this.up, hgt); h.radius = r * (0.7 + 0.1 * i) * (1 - 0.25 * f);
      }
      // (the air pressed down: grass and crowns bent in and down)
      ctx.gust({ at: this.at, radius: s.flattenK * r, axis: null, mode: 'in', speed: 20 + 40 * k });
      if (this.age >= Crush.SLAM) this.strike();
    }
    this.tick();
    if (this.queue.length) this.throwSome();
    if (this.struck && this.age < Crush.SLAM + 1.5) ctx.gust({ at: this.at, radius: s.flattenK * r * Math.min(1, (this.age - Crush.SLAM) * 2 + 0.3), axis: null, mode: 'out', speed: 50 * (1 - (this.age - Crush.SLAM) / 1.5) });
    return this.alive = this.queue.length > 0 || this.age < Crush.SLAM + 3;
  }
  strike() {
    this.struck = true;
    const s = this.s, ctx = this.ctx, r = s.r, at = this.at, up = this.up, rnd = ctx.random, col = this.colour;
    // the ground pressed into a bowl with a broken raised rim
    ctx.deform({ kind: 'bowl', at, radius: r, depth: s.depth, rim: s.rimK * r });
    // what stood inside crushed; round it laid flat toward the middle; the grass pressed in
    const inner = s.crushK * r, outer = s.flattenK * r;
    const trees = this.treesIn({ at, r: inner });
    ctx.mark({ shape: 'disc', at, r: inner, gone: 1, edge: Math.max(3, 0.06 * r) });
    // (the bowl's walls: fresh earth a little darkened, so the rim and the slope read from above)
    ctx.mark({ shape: 'ring', at, r0: 0.45 * r, r1: 1.05 * r, burn: 0.3, edge: Math.max(4, 0.06 * r) });
    // (the ring of fallen timber: laid flat toward the middle; a share of the wood broken outright,
    // so the ring reads pale from the air where a lying tree is a few pixels)
    ctx.mark({ shape: 'ring', at, r0: inner * 0.9, r1: outer, lean: { mode: 'in', amount: 1 }, press: { mode: 'in', amount: 1, heal: 0 }, gone: 0.55, edge: Math.max(4, 0.08 * r) });
    this.leafBursts(this.treesIn({ at, r0: inner, r1: outer }, 24), at, 14, 5);
    // (the trees: splinters thrown down and out, broken; the nearest first)
    this.enqueue(trees, (t) => {
      const d = sub(t.at, at), dl = len(d) || 1, o = [d[0] / dl, d[1] / dl, d[2] / dl], sp = 8 + 22 * rnd();
      return { vel: add(o.map((x) => x * sp), up, 4 + 10 * rnd()), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 4) };
    });
    // a ring of dust racing out over the land, a ring of light under it, dust thrown up from the rim
    ctx.fx.ring({ at, up, radius: inner * 0.6, width: Math.max(20, 0.3 * r), dust: true, speed: outer / 2.2, maxRadius: outer * 1.3, life: 7 });
    ctx.fx.ring({ at, up, radius: inner * 0.5, width: Math.max(6, 0.06 * r), colour: col, glow: 4, speed: outer / 1.1, maxRadius: outer, life: 1.6 });
    ctx.particles.burst({ kind: 'dust', at, shape: 'ring', radius: 0.85 * r, count: Math.round(250 + 550 * s.charge), outward: 15 + 0.08 * r, upward: 8 + 0.04 * r, size: [0.08 * r, 0.3 * r], life: [5, 10], opacity: 0.85 });
    ctx.particles.burst({ kind: 'dust', at, shape: 'disc', radius: 0.6 * r, count: Math.round(60 + 120 * s.charge), upward: 3, size: [0.03 * r, 0.1 * r], life: [2, 5] });
    ctx.particles.burst({ kind: 'chip', at: add(at, up, 2), shape: 'disc', radius: inner, count: 120, upward: 14, spread: 18, size: [0.2, 0.2], life: [1.5, 3] });
    this.throwRocks(at, up, inner, Math.round(ROCKS_CAST * (0.3 + 0.7 * s.charge)), 16 + 0.04 * r);
    this.push(add(at, up, 10), outer, 30, 0.8);
    // the sky: a ring opened in the clouds over it
    ctx.sky?.hole?.({ at, inner: 1.2 * r, radius: Math.max(1.8, s.cloudHoleK + 0.3) * r, life: 300, grow: 4 });
    // light, flash, sound, shake, water
    ctx.lights.flash({ colour: WHITE_V, power: 0.8 + 1.4 * s.charge, life: 0.5, at, reach: 6 * r });
    ctx.fx.flash?.({ colour: WHITE_V, power: 0.2 + 0.3 * s.charge, life: 0.35, at, reach: 8 * r });
    if (this.glow) { this.glow.power = 3 * (0.5 + s.charge); }
    this.sound('crush', at, 1);
    this.shakeAt(at, 0.02 + 0.025 * s.charge, r, 2.5);
    this.waterRing(at, 0.6 + 2.5 * s.charge, 14 + 0.05 * r);
    for (const h of this.rings) h.end?.();
  }
}

// ---- G2 Uplift: the disc of ground under the aim point torn out with everything on it and lifted;
// it floats until the button is pressed again (or `float` s pass), then is hurled along the aim and
// strikes as a crater, flinging its trees.
export class Uplift extends GravityAbility {
  static RISE = 3;             // s to lift
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const g = this.ground(cast.at), r = s.r;
    this.at = g.at; this.up = g.up;
    // the island first (it is built from the ground as it was, its trees and rocks riding on it),
    // then the pit it leaves and the mark that nothing stands there now
    this.island = ctx.debris?.island?.({ at: this.at, radius: r, depth: 0.6 * r, rise: Uplift.RISE, onHit: (h) => this.hit(h) }) || null;
    this.floatAt = add(this.at, this.up, s.rise);
    ctx.deform({ kind: 'pit', at: this.at, radius: r, depth: s.pitK * r });
    ctx.mark({ shape: 'disc', at: this.at, r: r * 1.02, gone: 1, edge: Math.max(2, 0.05 * r) });
    ctx.mark({ shape: 'ring', at: this.at, r0: r, r1: 1.8 * r, press: { mode: 'in', amount: 0.7, heal: 30 }, edge: 3 });
    // torn out: dust and earth round the rim, a crack of violet light under it
    ctx.particles.burst({ kind: 'dust', at: this.at, shape: 'ring', radius: r, count: Math.round(60 + 120 * s.charge), outward: 4, upward: 8, size: [0.08 * r, 0.25 * r], life: [2, 5] });
    ctx.particles.burst({ kind: 'chip', at: this.at, shape: 'ring', radius: r, count: 80, upward: 10, spread: 8, size: [0.25, 0.25], life: [1.5, 3] });
    ctx.fx.ring({ at: this.at, up: this.up, radius: r, width: Math.max(2, 0.08 * r), colour: this.colour, glow: 3, life: Uplift.RISE });
    this.light = ctx.lights.add({ at: this.at, colour: DEEP, power: 1 + s.charge, reach: 2 * r, life: s.float + 2, rise: 0.3, follow: () => this.island?.pos || this.at });
    // dust and stones falling off its underside while it floats
    this.dust = ctx.particles.emitter?.({ kind: 'dust', at: this.at, rate: 18 + 25 * s.charge, radius: 0.4 * r, spread: 2, size: [0.03 * r, 0.1 * r], life: [2, 4], fall: 0.25, wind: 0.5 });
    this.sound('rumble', this.at, 0.7);
    this.shakeAt(this.at, 0.012 + 0.012 * s.charge, r, 2);
    this.state = 'rise'; this.thrownAt = -1; this.hitAt = -1; this.nextStone = 0.6;
    this.shotThrow = ctx.shot ? (ctx.app?.params?.again != null ? +ctx.app.params.again : NaN) : NaN;     // (pictures: ?again=<s> throws then)
  }
  // the island's place now (or where it was made)
  get pos() { return this.island?.pos || this.at; }
  update(dt) {
    this.age += dt;
    const s = this.s, ctx = this.ctx, isl = this.island;
    if (this.state === 'rise' || this.state === 'float') {
      const k = ease(this.age / Uplift.RISE);
      if (isl?.alive) for (let j = 0; j < 3; j++) isl.at[j] = this.at[j] + this.up[j] * s.rise * k;
      if (this.age >= Uplift.RISE) this.state = 'float';
      const under = add(this.pos, this.up, -0.4 * s.r);
      if (this.dust) { this.dust.at[0] = under[0]; this.dust.at[1] = under[1]; this.dust.at[2] = under[2]; }
      // (now and then a stone falls off)
      if (this.age >= this.nextStone) {
        const rnd = ctx.random, { e, n } = frameAt(this.up), a = 2 * Math.PI * rnd(), rr = s.r * 0.8 * rnd();
        const p = add(add(add(this.pos, e, rr * Math.cos(a)), n, rr * Math.sin(a)), this.up, -0.3 * s.r);
        ctx.debris?.rock?.({ at: p, size: 0.4 + 0.03 * s.r * rnd(), kind: rnd() < 0.5 ? 'clod' : 'rock', vel: [0, 0, 0], spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5] });
        this.nextStone = this.age + 0.35 + 0.5 * rnd();
      }
      if (Number.isFinite(this.shotThrow) && this.age >= this.shotThrow && this.state !== 'thrown') this.again({ ...this.cast, at: add(this.cast.at, this.cast.heading, 6 * s.r) });
      // not thrown in time: it falls back into its pit
      else if (this.age >= Uplift.RISE + s.float && this.state !== 'thrown') this.drop();
      if (isl && !isl.alive && this.state !== 'thrown') { this.dust?.stop?.(); return this.alive = false; }
    }
    this.tick();
    if (this.queue.length) this.throwSome();
    if (this.state === 'thrown' && this.hitAt < 0 && this.age - this.thrownAt > 30) this.hit({ at: this.pos, vel: [0, 0, 0], radius: s.r });
    return this.alive = this.queue.length > 0 || this.hitAt < 0 || this.age - this.hitAt < 3;
  }
  // pressed again while it floats: hurled at the aim point of the moment, aimed to land there
  again(cast) {
    if (this.state === 'thrown' || this.hitAt >= 0) return false;
    if (this.state === 'rise' && this.age < 0.6) return false;
    const s = this.s, from = this.pos, to = cast.at || add(from, cast.dir, 500);
    const d = sub(to, from), dist = len(d) || 1, T = dist / s.throwSpeed;
    // (the speed along the line, and what gravity takes on the way given back upward)
    const vel = add(d.map((x) => x / dist * s.throwSpeed), norm(from), 0.5 * (this.ctx.gravity || 9.81) * T);
    this._throw(vel);
    this.sound('whoosh', from, 1);
    return true;
  }
  drop() { this._throw([0, 0, 0]); }
  _throw(vel) {
    this.state = 'thrown'; this.thrownAt = this.age;
    this.dust?.stop?.();
    if (this.island?.throw) this.island.throw(vel);
    else this.hit({ at: this.at, vel, radius: this.s.r });
  }
  // where it strikes: a crater 1.6 times its size, its trees flung, the trees round it thrown, dust
  hit(h) {
    if (this.hitAt >= 0) return;
    this.hitAt = this.age;
    const s = this.s, ctx = this.ctx, rnd = ctx.random, g = this.ground(h.at), at = g.at, up = g.up;
    const rc = s.craterK * s.r, speed = len(h.vel || [0, 0, 0]);
    ctx.deform({ kind: 'crater', at, radius: rc, depth: 0.35 * rc, rim: 0.08 * rc });
    ctx.mark({ shape: 'disc', at, r: rc, gone: 1, edge: Math.max(3, 0.08 * rc) });
    ctx.mark({ shape: 'ring', at, r0: rc, r1: 2.2 * rc, lean: { mode: 'out', amount: 0.9 }, press: { mode: 'out', amount: 1, heal: 0 }, edge: 4 });
    const trees = this.treesIn({ at, r: 1.3 * rc }, 60);
    this.enqueue(trees, (t) => {
      const o = norm(sub(t.at, at)), sp = 10 + 0.15 * speed + 15 * rnd();
      return { vel: add(o.map((x) => x * sp), up, 8 + 12 * rnd()), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 3) };
    });
    ctx.particles.burst({ kind: 'dust', at, shape: 'ring', radius: 0.8 * rc, count: 200, outward: 18 + 0.1 * speed, upward: 8, size: [0.1 * rc, 0.3 * rc], life: [3, 7] });
    ctx.fx.ring({ at, up, radius: 0.5 * rc, width: Math.max(6, 0.15 * rc), dust: true, speed: 2.2 * rc / 1.5, maxRadius: 2.4 * rc, life: 3 });
    this.throwRocks(at, up, rc, Math.round(ROCKS_CAST * 0.5), 14 + 0.08 * speed);
    ctx.lights.flash({ colour: WHITE_V, power: 0.6 + s.charge, life: 0.4, at, reach: 6 * rc });
    this.sound('crush', at, 0.8);
    this.shakeAt(at, 0.02 + 0.02 * s.charge, rc, 2.5);
    this.waterRing(at, 1 + 2 * s.charge, 14);
  }
  end() { this.dust?.stop?.(); this.island?.end?.(); super.end(); }
}

// ---- G3 Singularity: a black sphere over the aim point that drinks the light round it; trees
// uprooted from the inside out and drawn spiralling in, swallowed; the grass torn away; the clouds
// swirled into a dark disc; at the end it collapses: a flash, a crater and a shock that lays the land
// flat.
export class Singularity extends GravityAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const g = this.ground(cast.at), r = s.r;
    this.ground0 = g.at; this.up = g.up;
    // (over the ground where the reticle met it; in the air at reach otherwise)
    this.at = cast.hit ? add(g.at, g.up, s.lift + s.core) : cast.at.slice();
    this.hole = ctx.fx.blackHole({ at: this.at, radius: s.core, disc: s.core * 11, colour: [0.5, 0.26, 1.0], glow: 0.15, rise: 1.2 });
    this.field = ctx.debris?.field?.({ kind: 'pull', at: this.at, radius: r, strength: 35 + 45 * s.charge, axis: this.up, core: Math.max(4, 1.2 * s.core) });
    // the clouds over it swirled into a dark disc, drawn down; a hole opening in its middle
    // (the sky part's recipe: a swirl over 4 R and a dark disc of cloud 3 R round at the cloud base)
    const cloud = Math.max(g.h + 600, ctx.app?.sky?.here?.field?.base || g.h + 1500);
    this.swirl = ctx.sky?.swirl?.({ at: this.at, radius: s.cloudK * r, spin: 0.5, life: s.life, grow: 2 });
    this.cell = ctx.sky?.cell?.({ at: this.at, radius: 0.75 * s.cloudK * r, base: cloud - 150, top: cloud + 150, spin: 0.8, tint: [0.25, 0.22, 0.3], life: s.life + 6, grow: 0.5 * s.life, drift: false });
    // the grass torn away from the middle out, the land round it pulled in
    ctx.mark({ shape: 'disc', at: this.ground0, r: 0.5 * r, gone: 1, grow: 0.8 * s.life, edge: Math.max(4, 0.04 * r) });
    ctx.mark({ shape: 'ring', at: this.ground0, r0: 0.4 * r, r1: r, press: { mode: 'in', amount: 1, heal: 0 }, lean: { mode: 'in', amount: 0.35 }, grow: s.life, edge: 6 });
    this.light = ctx.lights.add({ at: this.at, colour: DEEP, power: 1.5 + 1.5 * s.charge, reach: 0.4 * r, life: s.life, rise: 1 });
    // dust drawn in round it, and a ring of light at the edge of its pull
    this.dust = ctx.particles.emitter?.({ kind: 'dust', at: this.ground0, rate: 30 + 50 * s.charge, shape: 'ring', radius: 0.7 * r, outward: -(10 + 0.05 * r), upward: 6, spread: 4, size: [0.015 * r, 0.05 * r], life: [3, 6], wind: 0 });
    this.streaks = ctx.particles.emitter?.({ kind: 'streak', at: this.at, rate: 30, shape: 'ball', radius: 0.15 * r, outward: -(0.15 * r), spread: 2, size: [Math.max(0.3, 0.002 * r), 0.15], life: [0.7, 1.0], colour: [0.3, 0.12, 0.75], drag: 0.05 });
    this.edge = ctx.fx.ring({ at: this.ground0, up: this.up, radius: r, width: Math.max(4, 0.01 * r), colour: this.colour, glow: 1.2, life: s.life });
    this.sound('rumble', this.at, 1);
    this.reach = 0; this.nextAsk = 0; this.done = new Set();
    this.collapsed = -1;
  }
  update(dt) {
    this.age += dt;
    const s = this.s, ctx = this.ctx, r = s.r, rnd = ctx.random;
    if (this.collapsed < 0 && this.age >= s.life) this.collapse();
    if (this.collapsed < 0) {
      const k = Math.min(1, this.age / s.life);
      // the pull's reach grows from the inside out
      this.reach = r * (0.12 + 0.88 * ease(k / 0.8));
      ctx.gust({ at: this.ground0, radius: this.reach * 1.1, axis: this.up, mode: 'swirl', speed: 25 + 35 * s.charge });
      if (this.hole) this.hole.radius = s.core * (0.6 + 0.4 * ease(this.age / 1.2)) * (1 + 0.25 * k);
      ctx.shake(0.003 + 0.004 * s.charge * (1 / (1 + (this.dist(this.at) / (2 * r)) ** 2)), 6);
      // trees asked for four times a second, the nearest not yet taken thrown spiralling in
      if (this.age >= this.nextAsk) {
        this.nextAsk = this.age + 0.25;
        const list = this.treesIn({ at: this.ground0, r: this.reach }, 400).filter((t) => !this.done.has(key(t.at)));
        for (const t of list) this.done.add(key(t.at));
        this.leafBursts(list.slice(0, 8), this.at, -10, 1);
        const at = this.at, up = this.up;
        this.enqueue(list, (t) => {
          const d = sub(at, t.at), dl = len(d) || 1, i = [d[0] / dl, d[1] / dl, d[2] / dl], sw = norm(cross(up, i)), sp = 6 + 10 * rnd();
          return { vel: add(add(i.map((x) => x * sp), sw, sp * 0.8), up, 10 + 8 * rnd()), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 2), pull: this.field };
        });
      }
    }
    this.tick();
    if (this.queue.length) this.throwSome();
    return this.alive = this.queue.length > 0 || this.collapsed < 0 || this.age - this.collapsed < 4;
  }
  // it collapses: a flash, a crater under it, a shock that lays the land flat out to shockK x r
  collapse() {
    this.collapsed = this.age;
    this.queue.length = 0;
    const s = this.s, ctx = this.ctx, r = s.r, g = this.ground0, up = this.up, rnd = ctx.random;
    const rc = s.craterK * r, outer = s.shockK * r;
    this.hole?.fadeOut?.(0.25); this.dust?.stop?.(); this.streaks?.stop?.(); this.edge?.fadeOut?.(0.3);
    if (this.field) this.field.alive = false;
    ctx.deform({ kind: 'crater', at: g, radius: rc, depth: s.craterDepthK * r, rim: 0.05 * rc });
    ctx.mark({ shape: 'disc', at: g, r: rc * 1.1, gone: 1, edge: Math.max(4, 0.05 * rc) });
    ctx.mark({ shape: 'ring', at: g, r0: 0.5 * rc, r1: 1.1 * rc, burn: 0.35, edge: Math.max(6, 0.05 * rc) });
    ctx.mark({ shape: 'ring', at: g, r0: rc, r1: outer, lean: { mode: 'out', amount: 1 }, press: { mode: 'out', amount: 1, heal: 0 }, gone: 0.5, grow: outer / 900, edge: 8 });
    this.push(this.at, outer, 60, 1);
    // what it still held flung out
    const trees = this.treesIn({ at: g, r: 1.15 * rc }, 60);
    this.enqueue(trees, (t) => { const o = norm(sub(t.at, g)), sp = 20 + 30 * rnd(); return { vel: add(o.map((x) => x * sp), up, 10 + 15 * rnd()), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 4) }; });
    ctx.fx.ring({ at: g, up, radius: rc, width: Math.max(10, 0.03 * r), colour: WHITE_V, glow: 5, speed: 900, maxRadius: outer, life: 2.2 });
    ctx.fx.ring({ at: g, up, radius: rc * 0.8, width: Math.max(20, 0.08 * r), dust: true, speed: 450, maxRadius: outer * 1.1, life: 5 });
    ctx.particles.burst({ kind: 'dust', at: g, shape: 'ring', radius: rc, count: 700, outward: 40 + 0.05 * r, upward: 15, size: [0.1 * rc, 0.35 * rc], life: [6, 12], opacity: 0.85 });
    ctx.particles.burst({ kind: 'glint', at: this.at, count: 160, spread: 120, size: [1.2, 0.3], life: [0.4, 1.0], colour: [3, 2, 6] });
    this.throwRocks(g, up, rc, ROCKS_CAST, 25 + 0.03 * r);
    ctx.sky?.hole?.({ at: g, radius: 1.5 * r, life: 400, grow: 6 });
    ctx.sky?.glow?.({ at: add(g, up, 800), radius: 3 * r, strength: 1.2, colour: WHITE_V, life: 3 });
    this.cell?.end?.(4);
    ctx.lights.flash({ colour: WHITE_V, power: 2 + 3 * s.charge, life: 0.7, at: g, reach: 4 * r });
    ctx.fx.flash?.({ colour: WHITE_V, power: 0.4 + 0.6 * s.charge, life: 0.5, at: g, reach: 6 * r });
    ctx.lights.add({ at: add(g, up, 0.1 * r), colour: WHITE_V, power: 6 * (0.5 + s.charge), reach: r, life: 1.6, rise: 0.02 });
    this.sound('explosion', g, 1);
    this.shakeAt(g, 0.03 + 0.025 * s.charge, r, 1.8);
    this.waterRing(g, 1.5 + 4 * s.charge, 20 + 0.02 * r);
  }
  end() { this.dust?.stop?.(); this.streaks?.stop?.(); this.swirl?.end?.(2); this.cell?.end?.(2); if (this.field) this.field.alive = false; super.end(); }
}
const key = (p) => `${Math.round(p[0] * 4)}:${Math.round(p[1] * 4)}:${Math.round(p[2] * 4)}`;

// ---- G4 Starfall: a burning rock pulled down from space onto the aim point, punching a tunnel
// through the clouds; the strike: a crater with a raised rim, a flash, a wall of dust, the trees laid
// flat outward to 4 R and burnt to 1.5 R, a hole in the clouds 6 R wide, a great ring on any water.
export class Starfall extends GravityAbility {
  constructor(ctx, s, cast, def, power) {
    super(ctx, s, cast, def, power);
    const g = this.ground(cast.at), r = s.r;
    this.at = g.at; this.up = g.up;
    // (it comes in steeply from beyond the aim point and a little to the side, so that whoever looks
    // at the target sees it come down over the land, its trail slanting across the sky)
    const ahead = cast.heading || frameAt(g.up).e, side = norm(cross(g.up, ahead));
    this.from = add(add(add(g.at, g.up, s.from), ahead, 0.4 * s.from), side, 0.15 * s.from);
    this.rockR = s.rockK * r;
    this.meteor = ctx.fx.meteor({ from: this.from, to: this.at, radius: this.rockR, colour: FIRE, glow: 1.2 });
    this.trail = ctx.particles.emitter?.({ kind: 'smoke', at: this.from, rate: 60, radius: 0.8 * this.rockR, spread: 3, size: [0.6 * this.rockR, 2.2 * this.rockR], life: [4, 9], colour: [0.09, 0.08, 0.09], lift: 0.5, wind: 0.6 });
    this.fire = ctx.particles.emitter?.({ kind: 'flame', at: this.from, rate: 90, radius: 0.6 * this.rockR, spread: 4, size: [0.5 * this.rockR, 1.4 * this.rockR], life: [0.3, 0.8], lift: 0 });
    this.light = ctx.lights.add({ at: this.from, colour: FIRE, power: 2 + 2 * s.charge, reach: 6 * this.rockR + 400, life: s.fall + 0.1, rise: 0.4, follow: () => this.pos });
    this.sound('starfall', this.at, 1, { time: s.fall });
    this.pos = this.from.slice();
    this.punched = false; this.struck = -1;
  }
  // where it is at an age: falling faster as it comes (t^1.6 of the way)
  posAt(age) {
    const f = Math.min(1, Math.pow(Math.max(0, age) / this.s.fall, 1.6));
    return add(this.from, sub(this.at, this.from), f);
  }
  update(dt) {
    this.age += dt;
    const s = this.s, ctx = this.ctx;
    if (this.struck < 0) {
      this.pos = this.posAt(this.age);
      if (this.meteor) this.meteor.at = this.pos;
      for (const e of [this.trail, this.fire]) if (e) { e.at[0] = this.pos[0]; e.at[1] = this.pos[1]; e.at[2] = this.pos[2]; }
      // (a tunnel punched through the clouds as it passes their layer)
      const hgt = dot(sub(this.pos, this.at), this.up);
      if (!this.punched && hgt < 5000) {
        // (the tunnel: a cut along its path, from where it enters the clouds to the strike)
        this.punched = true;
        const path = norm(sub(this.at, this.from)), n = norm(cross(path, this.up));
        ctx.sky?.cut?.({ a: this.pos, b: this.at, n, halfWidth: 0.3 * s.r, span: 0.3 * s.r, grow: 0.3, life: 120 });
      }
      if (this.age >= s.fall) this.strike();
    }
    this.tick();
    if (this.queue.length) this.throwSome();
    return this.alive = this.queue.length > 0 || this.struck < 0 || this.age - this.struck < 5;
  }
  strike() {
    this.struck = this.age;
    const s = this.s, ctx = this.ctx, r = s.r, at = this.at, up = this.up, rnd = ctx.random;
    this.meteor?.end?.(); this.trail?.stop?.(); this.fire?.stop?.();
    const outer = s.flattenK * r, burnR = s.burnK * r;
    // the ground: a crater with a raised rim
    ctx.deform({ kind: 'crater', at, radius: r, depth: s.depthK * r, rim: 0.07 * r });
    // what stood: gone inside, burnt to 1.5 R, laid flat outward to 4 R (the ring racing out)
    ctx.mark({ shape: 'disc', at, r: r * 1.15, gone: 1, burn: 1, heat: 1, cool: 60, edge: Math.max(6, 0.04 * r) });
    ctx.mark({ shape: 'ring', at, r0: r, r1: burnR, burn: 1, heat: 0.7, cool: 40, grow: burnR / 1200, edge: Math.max(8, 0.03 * r) });
    ctx.mark({ shape: 'ring', at, r0: r, r1: outer, lean: { mode: 'out', amount: 1 }, press: { mode: 'out', amount: 1, heal: 0 }, grow: outer / 900, edge: 12 });
    // fires round the edge of the burnt land
    const { e, n } = frameAt(up), fires = 8;
    for (let k = 0; k < fires; k++) {
      const a = (k + rnd() * 0.6) / fires * 2 * Math.PI, p = add(add(at, e, burnR * 0.95 * Math.cos(a)), n, burnR * 0.95 * Math.sin(a));
      ctx.ignite({ at: this.ground(p).at, r0: 20, speed: 0.6 + 0.6 * s.charge, max: 0.4 * r });
    }
    this.leafBursts(this.treesIn({ at, r0: 1.6 * r, r1: 3 * r }, 24), at, 30, 6);
    // the trees just beyond the crater thrown out burning
    const trees = this.treesIn({ at, r0: r * 0.9, r1: 1.6 * r }, THROW_CAST);
    this.enqueue(trees, (t) => { const o = norm(sub(t.at, at)), sp = 30 + 40 * rnd(); return { vel: add(o.map((x) => x * sp), up, 15 + 25 * rnd()), spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 4), burning: rnd() < 0.7 }; });
    // a wall of dust racing out, a ring of light, fire and rock thrown up
    ctx.fx.ring({ at, up, radius: 0.8 * r, width: Math.max(30, 0.12 * r), dust: true, speed: Math.max(250, outer / 6), maxRadius: outer, life: 9 });
    ctx.fx.ring({ at, up, radius: r, width: Math.max(15, 0.04 * r), colour: [1.0, 0.75, 0.5], glow: 6, speed: 1500, maxRadius: 1.3 * outer, life: 2.6 });
    ctx.fx.fireball?.({ at: add(at, up, 0.25 * r), radius: 0.45 * r, heat: 1, corona: 1.2, colour: FIRE, glow: 1.5, life: 2.5 });
    ctx.particles.burst({ kind: 'dust', at, shape: 'ring', radius: r, count: 600, outward: 60 + 0.05 * r, upward: 25, size: [0.05 * r, 0.2 * r], life: [6, 12] });
    ctx.particles.burst({ kind: 'smoke', at: add(at, up, 0.1 * r), radius: 0.5 * r, count: 200, upward: 40, spread: 20, size: [0.08 * r, 0.3 * r], life: [8, 14], lift: 3 });
    ctx.particles.burst({ kind: 'ember', at: add(at, up, 5), shape: 'disc', radius: r, count: 400, upward: 60, spread: 50, life: [2, 5] });
    ctx.particles.burst({ kind: 'spark', at: add(at, up, 5), count: 300, upward: 80, spread: 120, life: [0.6, 1.4] });
    this.throwRocks(at, up, r, ROCKS_CAST, 40 + 0.03 * r);
    this.push(at, outer, 80, 1.2);
    // the sky: a hole in the clouds 6 R wide, spreading
    ctx.sky?.hole?.({ at, radius: 0.5 * s.cloudHoleK * r, life: 180, grow: 8 });
    const gh = this.ground(at).h;
    ctx.sky?.cell?.({ at, radius: 0.55 * r, base: gh, top: gh + 0.6 * r + 500, tint: [0.5, 0.44, 0.38], life: 25, grow: 6, drift: true });
    ctx.sky?.glow?.({ at: add(at, up, 1500), radius: 3 * r, strength: 2, colour: FIRE });
    // light, flash, sound, shake, water
    ctx.lights.flash({ colour: [1, 0.92, 0.8], power: 10 * (0.4 + 0.6 * s.charge), life: 1.2, at, reach: 10 * r });
    ctx.fx.flash?.({ colour: [1, 0.95, 0.88], power: 0.8 + 0.8 * s.charge, life: 0.8, at, reach: 15 * r });
    ctx.lights.add({ at: add(at, up, 0.2 * r), colour: FIRE, power: 8 * (0.5 + s.charge), reach: 1.5 * r, life: 6, rise: 0.02, flicker: 0.3 });
    ctx.fx.shimmer?.({ at, radius: 1.5 * r, strength: 0.004, life: 8 });
    this.sound('explosion', at, 1.5);
    this.shakeAt(at, 0.04 + 0.02 * s.charge, r, 1);
    this.waterRing(at, 3 + 9 * s.charge, 30 + 0.02 * r);
  }
  end() { this.trail?.stop?.(); this.fire?.stop?.(); super.end(); }
}

export const GRAVITY = { crush: Crush, uplift: Uplift, singularity: Singularity, starfall: Starfall };
