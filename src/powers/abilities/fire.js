// The fire power's four abilities (docs/briefs/powers.md, section 4 and section 7): Fireball, Flame
// Stream, Firestorm, Inferno. Made with (ctx, s, cast, def, power); through ctx only; every size from
// s; randomness from ctx.random(), time from dt. Orange and red. What stays is the record's: ground
// and trees burnt (the damage map), fires that go on spreading downwind (ignite), craters (deform),
// trees laid over by a blast (lean); what passes is the flame, smoke, light, steam and shapes.
import { Ability } from './base.js';
import { size } from '../powerDefs.js';
import {
  add, sub, scale, dot, cross, len, dist, norm, along, upOf, clamp, flat, anyFlat,
  groundAt, overGround, heard, nearness, sound, spinOf, inDisc,
} from './abilityKit.js';

const ORANGE = [1.0, 0.5, 0.18];
const THROWN = 40;                // trees in the air at once (the brief: 40 for fire)

// A blast of fire at a place on the ground or the water: what every fire strike shares (the fireball's
// arrival, each comet of the firestorm). o: { at (ground), water, up, crater (m, 0: none), depth, burn
// (m), spread, spreadMax, ignite (bool), k (0..1: how big, for the particles and the light), deform
// (bool), throwR (m: trees inside thrown burning; 0 none), budget (trees that may still be thrown) }.
// Returns how many trees it threw.
function strike(ctx, o) {
  const { at, up, k } = o;
  ctx.lights.add({ at: along(at, up, 3 + 0.3 * o.burn), colour: ORANGE, power: 2 + 6 * k, reach: 4 * o.burn, life: 6, rise: 0.03, flicker: 0.5 });
  ctx.lights.flash({ colour: [1, 0.75, 0.45], power: 0.4 + 1.6 * k, life: 0.45, at, reach: 1500 + 3000 * k });
  // flame and sparks up and out, smoke rising after, earth thrown
  ctx.particles.burst({ kind: 'flame', at: along(at, up, 1), radius: 0.3 * o.burn, outward: 6 + 18 * k, upward: 6 + 12 * k, spread: 5, count: Math.round(40 + 160 * k), size: [1 + 2 * k, 3 + 6 * k], life: [0.5, 1.3] });
  ctx.particles.burst({ kind: 'spark', at, radius: 1, upward: 10 + 15 * k, spread: 20 + 20 * k, count: Math.round(30 + 120 * k), life: [0.5, 1.4] });
  ctx.particles.burst({ kind: 'ember', at, radius: 0.3 * o.burn, upward: 4, spread: 6, count: Math.round(20 + 80 * k), life: [2, 5], birth: 1.5 });
  ctx.particles.burst({ kind: o.water ? 'steam' : 'smoke', at: along(at, up, 2), radius: 0.25 * o.burn, upward: 3, spread: 3, count: Math.round(16 + 50 * k), size: [2 + 3 * k, 8 + 20 * k], life: [4, 9], birth: 1.2 });
  if (o.water) {
    // (on water: a burst of steam, rings, no fire)
    ctx.particles.burst({ kind: 'steam', at, radius: 0.2 * o.burn, upward: 6, spread: 4, count: Math.round(40 + 100 * k), size: [2, 10 + 10 * k], life: [2, 5] });
    ctx.particles.burst({ kind: 'spray', at, radius: 1, upward: 10 + 10 * k, spread: 10, count: Math.round(40 + 100 * k), size: [0.2, 0.7], life: [0.8, 2] });
    ctx.water?.ring?.({ at, energy: 0.4 + 2 * k, speed: 12 });
    ctx.mark({ shape: 'disc', at, r: 0.5 * o.burn, heat: 1, cool: 6 });
    return 0;
  }
  ctx.particles.burst({ kind: 'chip', at, radius: 0.3 * (o.crater || 2), upward: 8 + 14 * k, outward: 4 + 8 * k, spread: 6, count: Math.round(20 + 80 * k), size: [0.15, 0.3], life: [1.2, 3] });
  if (o.crater > 0 && o.deform) ctx.deform({ kind: 'crater', at, radius: o.crater, depth: o.depth, rim: 0.12 * o.crater });
  ctx.mark({ shape: 'disc', at, r: o.burn, burn: 1, heat: 1, cool: 20, edge: 0.15 * o.burn });
  ctx.mark({ shape: 'disc', at, r: 0.4 * o.burn, burn: 1, gone: 0.6, heat: 1, cool: 25, edge: 0.1 * o.burn });
  if (o.ignite) ctx.ignite({ at, r0: Math.max(3, 0.7 * o.burn), speed: o.spread, max: Math.max(o.burn, o.spreadMax), burnFor: 25 });
  let n = 0;
  if (o.throwR > 0 && o.budget > 0 && ctx.trees?.treesIn && ctx.debris?.tree) {
    for (const t of ctx.trees.treesIn({ at, r: o.throwR }, [], { max: o.budget })) {
      const out = flat(sub(t.at, at), t.up) || anyFlat(t.up);
      const h = ctx.debris.tree({ tree: t, vel: add(scale(out, 10 + 20 * k), scale(t.up, 8 + 14 * k)), spin: spinOf(ctx, 1.5), burning: true });
      if (h?.alive) n++;
    }
  }
  return n;
}

// ---- F1 Fireball: a burning sphere from the hand to the aim point; a blast, a crater, a fire that spreads
class Fireball extends Ability {
  constructor(ctx, s, cast) {
    super(ctx, s, cast);
    const c = cast.charge;
    this.p = cast.from.slice(); this.dir = cast.dir.slice(); this.goal = cast.at.slice();
    this.fly = Math.max(0.05, dist(this.p, this.goal) / s.speed); this.hitAt = -1;
    this.ball = ctx.fx.fireball({ at: this.p, radius: s.size, heat: 0.9, corona: 0.8 });
    this.trail = ctx.particles.emitter({ kind: 'flame', at: this.p, radius: 0.5 * s.size, spread: 1.5, rate: 60 + 60 * c, size: [0.6 * s.size, 1.4 * s.size], life: [0.25, 0.6] });
    this.smoke = ctx.particles.emitter({ kind: 'smoke', at: this.p, radius: 0.4 * s.size, spread: 1, rate: 12 + 16 * c, size: [0.8 * s.size, 3 * s.size], life: [2, 4] });
    const self = this;
    this.light = ctx.lights.add({ at: this.p, colour: ORANGE, power: 1 + 2 * c, reach: 6 * s.size + 10, life: this.fly + 0.2, flicker: 0.3, follow: () => self.p });
    sound(ctx, 'whoosh', 0.6 + 0.4 * c, cast.from);
    sound(ctx, 'fireball', 0.5 + 0.5 * c, cast.from);
  }
  update(dt) {
    this.age += dt;
    const ctx = this.ctx, s = this.s;
    if (this.hitAt < 0) {
      const t = Math.min(1, this.age / this.fly), g = {};
      this.p = along(this.cast.from, this.dir, t * dist(this.cast.from, this.goal));
      // (a hill in the way: it bursts where it meets the ground)
      const under = overGround(ctx, this.p, g) < 0.3 * s.size;
      this.ball.at = this.p.slice(); this.trail.at = this.p.slice(); this.smoke.at = this.p.slice();
      if (t >= 1 || under) this._burst(under ? g : null);
      return true;
    }
    // the blast's ball of fire swells, rises a little, dims to smoke
    const a = this.age - this.hitAt, b = this.ball;
    if (b) { b.radius = this.blastR * Math.min(1, 0.35 + a / 0.35); b.heat = Math.max(0.2, 1 - a / 1.2); b.at = along(this.blastAt, this.up, 0.3 * this.blastR + 4 * a); }
    return a < 2.5;
  }
  _burst(g0) {
    const ctx = this.ctx, s = this.s, c = this.cast.charge;
    this.hitAt = this.age;
    this.trail.stop(); this.smoke.stop(); this.light.life = 0;
    const g = g0 || groundAt(ctx, this.p), onGround = !!g0 || this.cast.hit || overGround(ctx, this.p, {}) < 2 * s.size;
    const at = onGround ? g.at : this.p, up = g.up, k = (c - 0.15) / 0.85;
    this.blastAt = at; this.up = up; this.blastR = 1.5 * s.size + 0.12 * s.burn;
    this.ball.end?.();
    this.ball = ctx.fx.fireball({ at, radius: this.blastR * 0.35, heat: 1, corona: 1.2, life: 2.5 });
    if (onGround) this.thrown = strike(ctx, { at, up, water: g.water, k, crater: s.crater, depth: s.crater * s.craterDepthK, burn: s.burn, spread: s.spread, spreadMax: s.spreadMax, ignite: true, deform: true, throwR: 0.4 * s.burn, budget: THROWN });
    else {
      // (it met nothing within its reach: it bursts in the air)
      ctx.lights.flash({ colour: [1, 0.75, 0.45], power: 0.4 + 1.2 * k, life: 0.4, at, reach: 2000 });
      ctx.particles.burst({ kind: 'flame', at, radius: s.size, outward: 10 + 15 * k, spread: 4, count: Math.round(60 + 140 * k), size: [1 + 2 * k, 3 + 5 * k], life: [0.5, 1.2] });
      ctx.particles.burst({ kind: 'smoke', at, radius: s.size, outward: 3, spread: 2, count: Math.round(12 + 30 * k), size: [2, 10 + 10 * k], life: [4, 8], birth: 1 });
    }
    ctx.fx.ring?.({ at, up, radius: 1, width: 0.12 * s.burn + 1, speed: 2.5 * s.burn, maxRadius: 1.2 * s.burn, life: 1.2, dust: true, drape: !g.water, colour: [0.25, 0.22, 0.2] });
    ctx.fx.shimmer?.({ at: along(at, up, 0.3 * s.burn), radius: 0.5 * s.burn, strength: 0.001, life: 5 });
    ctx.sky?.glow?.({ at: along(at, up, 50), radius: 1500, strength: 0.4, colour: [1, 0.45, 0.15], life: 3 });
    sound(ctx, 'explosion', 0.3 + 0.5 * c, at);
    ctx.shake((0.15 + 0.35 * c) * nearness(ctx, at, 3 * s.burn), 3);
  }
  end() { super.end(); this.ball?.end?.(); this.trail?.stop(); this.smoke?.stop(); }
}

// ---- F2 Flame Stream: held, a stream of fire from the hand along the aim, setting alight what it touches
const STREAM_SAMPLES = 10;
const FLAME_DRAWN = 0.45;        // the drawn flame's half angle, of the cone it burns
const FLAME_GLOW = 0.06;         // and its glow: its fire is 3 to 4 times a white surface, and at 0.6 or 0.22 the tone curve flattened all of it to a cream balloon; here its tongues and their orange show
class Stream extends Ability {
  constructor(ctx, s, cast, def) {
    super(ctx, s, cast);
    this.def = def; this.held = true; this.since = 0; this.fires = []; this.lit = 0;
    this.reach = s.reach; this.from = cast.from.slice(); this.dir = cast.dir.slice(); this.end_ = along(this.from, this.dir, this.reach);
    // (the flame drawn narrower than the cone it burns: drawn whole, 12 degrees was a glowing tube 40 m
    // across that filled the view from behind the flier and took the picture's exposure down)
    this.shape = ctx.fx.flame({ from: this.from, dir: this.dir, reach: this.reach, half: FLAME_DRAWN * s.halfAngle * Math.PI / 180, glow: FLAME_GLOW });
    this.flames = ctx.particles.emitter({ kind: 'flame', at: this.from, radius: 0.3, cone: { dir: this.dir, half: 0.7 * s.halfAngle * Math.PI / 180 }, vel: scale(this.dir, 1.4 * this.reach), spread: 2, rate: 60, size: [0.4, 1.8], life: [0.4, 0.75], wind: 0.2 });
    this.smoke = ctx.particles.emitter({ kind: 'smoke', at: this.end_, radius: 2, spread: 1.5, rate: 14, size: [2, 8], life: [3, 6] });
    const self = this;
    this.light = ctx.lights.add({ at: this.end_, colour: ORANGE, power: 2, reach: 25, life: 1e6, flicker: 0.6, follow: () => self.end_ });
    this.loop = sound(ctx, 'roar', 0.6, cast.from);
    sound(ctx, 'whoosh', 0.5, cast.from);
  }
  hold(dt, cast) {
    if (!this.held || !cast) return;
    const ctx = this.ctx, s = size(this.def, cast.charge), half = s.halfAngle * Math.PI / 180;
    this.s = s; this.cast = cast;
    this.from = cast.from.slice(); this.dir = cast.dir.slice();
    // where it meets the ground or the water, within its reach (the reach grows as it is held)
    let hitT = -1; const g = {};
    for (let i = 1; i <= STREAM_SAMPLES; i++) {
      const t = s.reach * i / STREAM_SAMPLES;
      if (overGround(ctx, along(this.from, this.dir, t), g) < 0.5) { hitT = t; break; }
    }
    this.reach = hitT > 0 ? hitT : s.reach;
    this.end_ = along(this.from, this.dir, this.reach);
    this.wet = hitT > 0 && g.water; this.hit = hitT > 0;
    const sh = this.shape; sh.from = this.from; sh.dir = this.dir; sh.reach = this.reach; sh.half = FLAME_DRAWN * half;
    const fl = this.flames; fl.at = this.from; fl.cone = { dir: this.dir, half: 0.7 * half }; fl.vel = scale(this.dir, 1.4 * this.reach); fl.rate = 40 + 0.8 * this.reach;     // (at 120 + 2.5 per m some 300 glowing flames lay five deep: a white balloon over the view)
    this.smoke.at = this.end_; this.smoke.kind = this.wet ? 'steam' : 'smoke'; this.smoke.rate = this.hit ? 14 + 0.3 * this.reach : 3;
    this.light.power = 1 + 0.03 * this.reach; this.light.reach = 10 + 0.4 * this.reach;
    this.loop?.set?.(0.5 + 0.5 * cast.charge, heard(ctx, this.from));
    ctx.gust({ at: along(this.from, this.dir, 0.5 * this.reach), radius: 0.5 * this.reach + 4, mode: 'along', axis: this.dir, speed: 6 });
    this.since += dt;
    if (this.hit && this.since >= s.igniteEvery) { this.since = 0; this._touch(g); }
  }
  // where it meets the ground, every igniteEvery s: burnt, and a fire that spreads (one within 15 m is
  // the same fire); on water, steam and boiling
  _touch(g) {
    const ctx = this.ctx, s = this.s, at = g.at;
    if (this.wet) {
      ctx.mark({ shape: 'disc', at, r: s.burn, heat: 1, cool: 4 });
      ctx.particles.burst({ kind: 'steam', at, radius: 0.4 * s.burn, upward: 5, spread: 3, count: 30, size: [1.5, 7], life: [1.5, 3.5] });
      return;
    }
    ctx.mark({ shape: 'disc', at, r: s.burn, burn: 1, heat: 1, cool: 15, edge: 0.3 * s.burn });
    ctx.particles.burst({ kind: 'ember', at, radius: 0.5 * s.burn, upward: 3, spread: 4, count: 20, life: [1.5, 3.5] });
    if (!this.fires.some((f) => dist(f, at) < 15)) { this.fires.push(at); ctx.ignite({ at, r0: Math.max(3, 0.6 * s.burn), speed: s.spread, max: s.spreadMax, burnFor: 20 }); }
  }
  release() {
    if (!this.held) return;
    this.held = false; this.endAt = this.age + 1;
    this.shape.fadeOut ? this.shape.fadeOut(0.3) : this.shape.end?.();
    this.flames.stop(); this.smoke.stop(); this.loop?.stop?.();
    this.light.life = this.light.age + 0.5;
  }
  update(dt) {
    this.age += dt;
    return this.alive && (this.held || this.age < this.endAt);
  }
  end() { super.end(); this.release(); this.shape?.end?.(); }
}

// ---- F3 Firestorm: comets of fire falling over a disc round the aim point
const COMET_FALL = 1.3;           // s from `height` to the ground
const MAX_CRATERS = 8;            // deformations a firestorm makes (each rebuilds ground)
const MAX_FIRES = 12;             // fires it lights that spread
class Firestorm extends Ability {
  constructor(ctx, s, cast) {
    super(ctx, s, cast);
    const c = cast.charge, g = groundAt(ctx, cast.at), n = Math.round(s.count);
    this.at = g.at; this.up = g.up;
    // (the comets come in slanted from one side, the same for all)
    const side = anyFlat(g.up), a = ctx.random() * Math.PI * 2, slant = add(scale(side, Math.cos(a)), scale(norm(cross(g.up, side)), Math.sin(a)));
    this.comets = []; this.slant = slant;
    for (let i = 0; i < n; i++) {
      // (where it falls is asked of the ground when it sets off: a few a frame, not all at the cast)
      this.comets.push({ aim: inDisc(ctx, this.at, s.r, g.up), to: null, t0: ctx.random() * s.over, ball: null, trail: null, done: false, i });
    }
    this.comets.sort((x, y) => x.t0 - y.t0);
    this.craters = 0; this.fires = 0; this.thrown = 0; this.left = n;
    this.every = Math.max(1, Math.ceil(n / MAX_FIRES)); this.craterEvery = Math.max(1, Math.ceil(n / MAX_CRATERS));
    // the clouds over it lit red from below, and a pyrocumulus rising over the burning ground
    // (the sky's recipes, docs/briefs/powers-sky-report.md)
    const h0 = len(this.at) - ctx.R;
    this.glow = ctx.sky?.glow?.({ at: along(this.at, g.up, 300), radius: 1.5 * s.r + 1200, strength: 0.3, colour: [1, 0.4, 0.12], life: s.over + COMET_FALL + 12 }) || null;
    ctx.sky?.cell?.({ at: this.at, radius: s.r, base: Math.max(1200, h0 + 700), top: Math.max(4500, h0 + 3500), tint: [0.55, 0.52, 0.5], life: 240, grow: 25 });
    this.light = ctx.lights.add({ at: along(this.at, g.up, 0.3 * s.r), colour: ORANGE, power: 2 + 4 * c, reach: 1.5 * s.r, life: s.over + COMET_FALL + 8, flicker: 0.4 });
  }
  update(dt) {
    this.age += dt;
    const ctx = this.ctx, s = this.s, c = this.cast.charge, k = 0.3 + 0.4 * (c - 0.15) / 0.85;
    let flying = 0;
    for (const m of this.comets) {
      if (m.done || this.age < m.t0) { if (!m.done) flying++; continue; }
      const f = (this.age - m.t0) / COMET_FALL;
      if (!m.ball) {
        const q = groundAt(ctx, m.aim);
        m.to = q.at; m.water = q.water; m.up = q.up; m.from = add(along(q.at, q.up, s.height), scale(this.slant, 0.35 * s.height));
        m.ball = ctx.fx.fireball({ at: m.from, radius: 1.5 + 1.5 * k, heat: 1, corona: 1.2 });
        m.trail = ctx.particles.emitter({ kind: 'flame', at: m.from, radius: 1, spread: 2, rate: 50, size: [1.5, 3.5], life: [0.3, 0.7] });
        if (m.i % 4 === 0) sound(ctx, 'whoosh', 0.6, m.from);
      }
      if (f < 1) {
        const p = [m.from[0] + (m.to[0] - m.from[0]) * f, m.from[1] + (m.to[1] - m.from[1]) * f, m.from[2] + (m.to[2] - m.from[2]) * f];
        m.ball.at = p; m.trail.at = p; flying++;
        continue;
      }
      // the strike
      m.done = true; this.left--;
      m.ball.end?.(); m.trail.stop();
      const big = this.craters < MAX_CRATERS && m.i % this.craterEvery === 0, fire = this.fires < MAX_FIRES && m.i % this.every === 0;
      if (big && !m.water) this.craters++;
      if (fire && !m.water) this.fires++;
      this.thrown += strike(ctx, { at: m.to, up: m.up, water: m.water, k, crater: s.crater, depth: 0.35 * s.crater, burn: s.burn, spread: 0.5, spreadMax: s.spreadMax, ignite: fire, deform: big, throwR: big ? 0.3 * s.burn : 0, budget: Math.min(6, THROWN - this.thrown) });
      if (m.i % 3 === 0) sound(ctx, 'explosion', 0.25 + 0.2 * k, m.to);
      ctx.shake(0.12 * nearness(ctx, m.to, 3 * s.burn), 4);
    }
    return this.alive && (flying > 0 || this.age < s.over + COMET_FALL + 0.5);
  }
  end() { super.end(); for (const m of this.comets) { m.ball?.end?.(); m.trail?.stop(); } if (this.glow) this.glow.alive = false; }
}

// ---- F4 Inferno: a white flash, a fireball rising into a mushroom, everything round it burnt and blown down
class Inferno extends Ability {
  constructor(ctx, s, cast) {
    super(ctx, s, cast);
    const c = cast.charge, g = groundAt(ctx, cast.at), at = g.at, up = g.up, r = s.r, k = (c - 0.15) / 0.85;
    this.at = at; this.up = up;
    ctx.lights.flash({ colour: [1, 0.95, 0.85], power: 6, life: 1.2, at, reach: 3 * r + 2000 });
    ctx.fx.flash?.({ colour: [1, 0.96, 0.88], power: 0.6 + 0.6 * k, life: 0.6, at, reach: 4 * r + 2000 });
    this.light = ctx.lights.add({ at: along(at, up, 0.3 * r), colour: ORANGE, power: 6 + 10 * k, reach: 2 * r, life: 12, rise: 0.05, flicker: 0.3 });
    // the shock: a wall of dust racing out to 1.3 r, a bright front before it
    const speed = 1.3 * r / 1.6;
    ctx.fx.ring({ at, up, radius: 2, width: 0.08 * r + 4, speed, maxRadius: 1.3 * r, life: 3, dust: true, colour: [0.24, 0.2, 0.17] });
    ctx.fx.ring({ at, up, radius: 3, width: 0.02 * r + 2, speed: 1.1 * speed, maxRadius: 1.3 * r, life: 1.7, glow: 3, colour: [1, 0.6, 0.3] });
    // what stays: ash and char inside, burning to r, the wood beyond knocked outward
    ctx.mark({ shape: 'disc', at, r: s.charK * r, burn: 1, gone: 0.8, heat: 1, cool: 40, edge: 0.05 * r, grow: 0.6 });
    ctx.mark({ shape: 'ring', at, r0: s.charK * r, r1: r, burn: 1, heat: 1, cool: 30, edge: 0.06 * r, grow: 1.2 });
    ctx.mark({ shape: 'ring', at, r0: r, r1: 1.3 * r, lean: { mode: 'out', amount: 0.7 }, edge: 0.05 * r, grow: 1.6 });
    // the crater, and fires round the edge going on downwind
    if (!g.water) ctx.deform({ kind: 'crater', at, radius: s.craterK * r, depth: s.craterK * r * s.craterDepthK, rim: 0.15 * s.craterK * r });
    const e = anyFlat(up), n = cross(up, e);
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.3 * ctx.random()) * Math.PI / 4, q = groundAt(ctx, add(at, add(scale(e, Math.cos(a) * r), scale(n, Math.sin(a) * r))));
      if (!q.water) ctx.ignite({ at: q.at, r0: 0.08 * r, speed: 0.8, max: 0.35 * r + 40, burnFor: 30 });
    }
    // lakes inside boil
    for (let i = 0; i < 10; i++) {
      const q = groundAt(ctx, inDisc(ctx, at, r, up));
      if (q.water) ctx.particles.burst({ kind: 'steam', at: q.at, radius: 0.08 * r, upward: 6, spread: 3, count: 50, size: [4, 20], life: [3, 7], birth: 4 });
    }
    if (g.water) ctx.water?.ring?.({ at, energy: 2 + 4 * k, speed: 0.8 * speed });
    // the trees inside 0.3 r thrown burning
    let thrown = 0;
    if (ctx.trees?.treesIn && ctx.debris?.tree) for (const t of ctx.trees.treesIn({ at, r: 0.3 * r }, [], { max: THROWN })) {
      const out = flat(sub(t.at, at), t.up) || anyFlat(t.up);
      if (ctx.debris.tree({ tree: t, vel: add(scale(out, 30 + 40 * k), scale(t.up, 20 + 30 * k)), spin: spinOf(ctx, 2), burning: true })?.alive) thrown++;
    }
    this.thrown = thrown;
    // the fireball: swelling to 0.25 r, rising to 0.8 r, then smoke; the mushroom and the hole in the clouds
    this.ball = ctx.fx.fireball({ at, radius: 0.05 * r, heat: 1, corona: 1.5, glow: 2 });
    this.column = ctx.particles.emitter({ kind: 'smoke', at, radius: 0.06 * r, upward: 0.04 * r, spread: 0.02 * r, rate: 40 + 50 * k, size: [0.03 * r, 0.1 * r], life: [5, 10] });
    this.flames = ctx.particles.emitter({ kind: 'flame', at, radius: 0.12 * r, spread: 0.03 * r, rate: 80 + 80 * k, size: [0.04 * r, 0.1 * r], life: [0.5, 1.2] });
    ctx.particles.burst({ kind: 'dust', at, shape: 'ring', radius: 0.15 * r, outward: 0.25 * r, upward: 6, spread: 6, count: Math.round(200 + 300 * k), size: [4, 0.05 * r + 10], life: [3, 7] });
    ctx.particles.burst({ kind: 'ember', at, radius: 0.3 * r, upward: 15, spread: 15, count: Math.round(150 + 300 * k), life: [2, 6], birth: 3 });
    // the mushroom as two clouds, a stem and a cap s.plume high over the ground; the hole 2 r wide, a glow on the clouds
    const h0 = len(at) - ctx.R;
    // (a blast at a tap has no stem: a tube 2 km tall over a blast 60 m round was a pillar of light)
    if (r >= 150) ctx.sky?.cell?.({ at, radius: 0.06 * r + 60, base: h0 + 0.3 * r, top: h0 + 0.75 * s.plume, tint: [0.42, 0.38, 0.34], life: 300, grow: 6 });   // (a stem 540 m wide from the ground was a dark wall before the eye)
    ctx.sky?.cell?.({ at, radius: 0.6 * r + 600, base: h0 + 0.6 * s.plume, top: h0 + s.plume, tint: [0.35, 0.31, 0.28], life: 300, grow: 8 });
    ctx.sky?.hole?.({ at, radius: 0.5 * s.cloudHoleK * r, life: 300, grow: 8 });
    ctx.sky?.glow?.({ at: along(at, up, 600), radius: 2500, strength: 0.4 + 1.1 * k, colour: [1, 0.55, 0.2], life: 6 });
    ctx.fx.shimmer?.({ at: along(at, up, 0.2 * r), radius: 0.25 * r, strength: 0.0008, life: 10 });     // (over the fireball only: across the whole view it wobbled the picture and the figure)
    sound(ctx, 'explosion', 1 + k, at);
    sound(ctx, 'rumble', 0.5 + 0.5 * k, at);
    ctx.shake((0.5 + 0.6 * k) * nearness(ctx, at, 2 * r), 1.5);
  }
  update(dt) {
    this.age += dt;
    const s = this.s, r = s.r, a = this.age, b = this.ball;
    const rise = Math.min(1, a / 8), rad = 0.25 * r * Math.min(1, 0.2 + a / 1.5);
    const p = along(this.at, this.up, 0.8 * r * rise * (2 - rise) + 0.5 * rad);
    if (b) { b.at = p; b.radius = rad; b.heat = Math.max(0.15, 1 - a / 7); if (a > 9 && !b.fade) b.fadeOut?.(2); }
    this.column.at = p; this.flames.at = p; this.flames.rate = a < 6 ? this.flames.rate : 0;
    if (a > 9) this.column.stop();
    return this.alive && a < 12;
  }
  end() { super.end(); this.ball?.end?.(); this.column?.stop(); this.flames?.stop(); }
}

export const FIRE = { fireball: Fireball, stream: Stream, firestorm: Firestorm, inferno: Inferno };
