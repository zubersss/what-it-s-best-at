// The wind power's four abilities (docs/briefs/powers.md, section 4 and section 7): Gale, Wind
// Blade, Tornado, Cyclone. Each is made with (ctx, s, cast, def, power) and acts on the world only
// through ctx; every size is s's (powerDefs.size at the charge reached); randomness only from
// ctx.random(), time only from dt. Pale jade streaks; what stays is the record's (marks: grass
// pressed, trees laid over or gone, meadow mown; a gouge in the ground), what passes is the gusts,
// the particles and the shapes.
import { Ability } from './base.js';
import {
  add, sub, scale, dot, cross, len, dist, norm, along, lerp3, upOf, clamp, flat, across, anyFlat, turn,
  groundAt, overGround, heard, nearness, sound, spinOf, ThrowBudget,
} from './abilityKit.js';

const JADE = [0.62, 0.95, 0.82];
const DUST = [0.3, 0.27, 0.21];
// a place `h` m up from `p`
const upAt = (p, h) => along(p, upOf(p), h);
const GRASS = [0.2, 0.32, 0.1];
const THROWN = 40;                // trees in the air at once (the brief: 40 for wind)
// the low clouds' base over the sea at the traveller (m), or a fair guess without a sky
const cloudBase = (ctx) => { const h = ctx.app?.sky?.here; return h && h.base > 0 ? h.base : h?.field?.base > 0 ? h.field.base : 1600; };

// How much a tree's leaves fly off in a gust: a burst from its crown (life/leaves.js Kicked.burst).
function leavesOff(ctx, t, vel, strength) {
  if (!ctx.leaves?.burst || !t) return;
  const h = t.height || 10;
  ctx.leaves.burst({ at: t.at, vel, strength, crownH: 0.65 * h, crownR: t.crown, outward: 0.3 * len(vel) });
}

// ---- W1 Gale: a cone of wind from the hand along the aim
class Gale extends Ability {
  constructor(ctx, s, cast) {
    super(ctx, s, cast);
    const c = cast.charge, dir = cast.dir, from = cast.from, half = s.halfAngle * Math.PI / 180;
    this.dir = dir.slice(); this.from = from.slice();
    // the stretch of the cone that reaches the ground (16 samples along its line)
    let tIn = -1, tOut = -1, wet = 0, dry = 0;
    const g = {}, foot = [];
    for (let i = 0; i <= 16; i++) {
      const t = s.reach * i / 16, p = along(from, dir, t), h = overGround(ctx, p, g);
      if (h < t * Math.tan(half) + 3) { if (tIn < 0) tIn = t; tOut = t; foot.push({ at: g.at, water: g.water }); if (g.water) wet++; else dry++; }
    }
    this.foot = foot;
    // the grass pressed flat away from the hand, rising again over 20 s
    if (foot.length) {
      const a = foot[0].at, up = upOf(a), fd = flat(dir, up);
      const reach = (tOut - tIn) + tOut * Math.tan(half) + 4;
      if (fd) {
        const apex = along(a, fd, -Math.min(tIn, 0.25 * reach));
        this.cone = { at: apex, dir: fd, reach: reach + dist(apex, a), half };
        ctx.mark({ shape: 'cone', ...this.cone, press: { mode: 'along', dir: fd, amount: 0.9, heal: 20 }, heal: 20, edge: 4 });
      } else {
        // (straight down: a ring blown out from where it strikes)
        const r = Math.max(6, tOut * Math.tan(half));
        this.cone = { at: a, dir: anyFlat(up), reach: r, half: Math.PI };
        ctx.mark({ shape: 'disc', at: a, r, press: { mode: 'out', amount: 0.9, heal: 20 }, heal: 20, edge: 4 });
      }
      // dust and spray where the wind meets the ground or the water, carried along it
      const mid = foot[Math.floor(foot.length / 2)].at, last = foot[foot.length - 1].at;
      if (dry) ctx.particles.burst({ kind: 'dust', at: a, to: last, shape: 'line', vel: scale(fd || dir, 0.5 * s.force), upward: 2 + 0.1 * s.force, spread: 4, count: Math.round((40 + 160 * c) * dry / foot.length), size: [1, 4 + 4 * c], life: [1.5, 3.5], birth: 0.3 * s.life });
      if (wet) {
        ctx.particles.burst({ kind: 'spray', at: a, to: last, shape: 'line', vel: scale(fd || dir, 0.6 * s.force), upward: 3, spread: 3, count: Math.round((60 + 200 * c) * wet / foot.length), size: [0.2, 0.6], birth: 0.4 * s.life });
        ctx.water?.ring?.({ at: mid, energy: 0.15 + 0.35 * c, speed: 6 });
      }
    }
    // the streaks of the wind itself, along the cone over its life
    ctx.particles.burst({ kind: 'streak', at: from, radius: 1, vel: scale(dir, 1.2 * s.reach), cone: { dir, half: 0.8 * half }, spread: 2, count: Math.round(60 + 220 * c), size: [0.5 + 1.2 * c, 0.2], life: [0.55, 0.9], colour: [0.32 * (1 + c), 0.62 * (1 + c), 0.5 * (1 + c)], birth: s.life, wind: 0 });
    // the trees in the cone: leaves and petals torn off; from 0.7 the small ones in its near half thrown
    if (this.cone && ctx.trees?.treesIn) {
      const trees = ctx.trees.treesIn({ at: this.cone.at, dir: this.cone.dir, reach: this.cone.reach, half: this.cone.half }, [], { max: 64 });
      for (let i = 0; i < Math.min(8, trees.length); i++) leavesOff(ctx, trees[i], scale(dir, 0.5 * s.force), 0.4 + 0.6 * c);
      if (c >= s.uprootFrom && ctx.debris?.tree) {
        const small = 8 + 20 * (c - s.uprootFrom) / (1 - s.uprootFrom), up0 = upOf(this.cone.at);
        let n = 0;
        for (const t of trees) {
          if (n >= THROWN) break;
          if (dist(t.at, this.cone.at) > 0.5 * this.cone.reach || t.height > small) continue;
          const v = add(scale(dir, 0.6 * s.force), scale(up0, 0.3 * s.force));
          const h = ctx.debris.tree({ tree: t, vel: add(v, scale([ctx.random() - 0.5, ctx.random() - 0.5, ctx.random() - 0.5], 4)), spin: spinOf(ctx, 1.5) });
          if (h?.alive) n++;
        }
        this.thrown = n;
      }
    }
    sound(ctx, 'gust', 0.4 + 0.6 * c, from);
    sound(ctx, 'whoosh', 0.5 + 0.5 * c, from);
    ctx.shake(0.04 + 0.08 * c, 4);
  }
  update(dt) {
    this.age += dt;
    const s = this.s, k = Math.max(0, 1 - this.age / s.life);
    if (k > 0) this.ctx.gust({ at: along(this.from, this.dir, s.reach / 2), radius: s.reach / 2 + 5, mode: 'along', axis: this.dir, speed: s.force * Math.sqrt(k) });
    return this.alive && this.age < s.life + 0.1;
  }
}

// ---- W2 Wind Blade: a crescent of air thrown along the aim, mowing what it skims and cutting what it passes
const BLADE_STEP = 4;             // m: the blade's path is followed in steps no longer than this
const BLADE_MARK = 0.25;          // s: one cut mark for so much of its flight
class Blade extends Ability {
  constructor(ctx, s, cast) {
    super(ctx, s, cast);
    const c = cast.charge;
    this.p = cast.from.slice(); this.v = cast.dir.slice(); this.went = 0; this.skim = false; this.done = false;
    this.segA = this.p.slice(); this.segT = 0; this.segH = Infinity; this.segWet = false; this.thrown = 0;
    this.shape = ctx.fx.crescent({ from: this.p, dir: this.v, up: upOf(this.p), span: s.width, thickness: 0.6 + 0.08 * s.width, glow: 2.5 + 2 * c, colour: JADE, trail: s.width * 0.6, life: 60 });
    this.streaks = ctx.particles.emitter({ kind: 'streak', at: this.p, vel: scale(this.v, 20), spread: 3, radius: s.width * 0.4, rate: 120 + 200 * c, size: [0.5 + 0.6 * c, 0.15], life: [0.3, 0.6], colour: [0.4, 0.8, 0.65], wind: 0 });
    this.clip = null;
    sound(ctx, 'blade', 0.5 + 0.5 * c, cast.from);
    ctx.shake(0.03 + 0.05 * c, 5);
  }
  update(dt) {
    this.age += dt;
    const ctx = this.ctx, s = this.s;
    if (this.done) { this.clip?.stop(); this.streaks?.stop(); return this.age < this.endAt; }
    let go = s.speed * dt;
    const g = {};
    while (go > 1e-6 && !this.done) {
      const ds = Math.min(BLADE_STEP, go); go -= ds;
      const q = along(this.p, this.v, ds), h = overGround(ctx, q, g), up = g.up;
      this.went += ds;
      if (h < s.cutHeight) {
        // (it meets the ground: from here it skims it, along the ground, at its height)
        const fd = flat(this.v, up) || anyFlat(up);
        const lift = s.cutHeight - h;
        if (this.skim && lift > 0.8 * ds) { this._end(q, g, 'wall'); break; }   // (a rise steeper than it can climb: it strikes)
        if (!this.skim) { this.skim = true; this._burst(g.at, g.water, fd, 1); }
        this.v = fd; this.p = along(g.at, up, s.cutHeight);
      } else this.p = q;
      this.segH = Math.min(this.segH, Math.max(0, h));
      if (g.water) this.segWet = true;
      if (this.went >= s.range) this._end(this.p, g, 'range');
    }
    this.segT += dt;
    if (this.segT >= BLADE_MARK || this.done) this._mark();
    // the shapes follow it
    const sh = this.shape; sh.at = this.p.slice(); sh.dir = this.v.slice(); sh.up = upOf(this.p);
    this.streaks.at = this.p.slice(); this.streaks.vel = scale(this.v, 25);
    // (clippings while it skims dry land; spray over water)
    if (this.skim) {
      if (!this.clip) this.clip = ctx.particles.emitter({ kind: 'leaf', at: this.p, vel: add(scale(this.v, 0.4 * s.speed), scale(upOf(this.p), 5)), spread: 4, radius: s.width * 0.4, rate: 60 + 6 * s.width, colour: GRASS, size: [0.1, 0.1], life: [1.5, 3] });
      this.clip.at = this.p.slice(); this.clip.kind = g.water ? 'spray' : 'leaf'; this.clip.colour = g.water ? [0.62, 0.68, 0.72] : GRASS;
    }
    ctx.gust({ at: this.p, radius: Math.max(8, s.width), mode: 'along', axis: this.v, speed: 25 });
    return true;
  }
  // the stretch flown since the last mark: what stood above the blade there is cut off
  _mark() {
    const ctx = this.ctx, s = this.s, a = this.segA, b = this.p.slice(), r = s.width / 2;
    this.segT = 0; this.segA = b;
    if (dist(a, b) < 0.5 || this.segH === Infinity) return;
    const ga = groundAt(ctx, a).at, gb = groundAt(ctx, b).at;
    // (skimming: mown to stubble, flowers and all; higher up: everything taller than it was)
    const cut = this.segH < 1.5 ? 0.12 : this.segH, wet = this.segWet;
    this.segH = Infinity; this.segWet = false;
    if (cut > 60 || wet && cut < 1.5) return;
    ctx.mark({ shape: 'capsule', a: ga, b: gb, r, cut, edge: 1.5 });
    if (!ctx.trees?.treesIn || !ctx.debris?.tree) return;
    const trees = ctx.trees.treesIn({ a: ga, b: gb, r }, [], { max: 24 }), fly = this.v;
    for (const t of trees) {
      if (this.thrown >= THROWN || t.height <= cut + 0.5) continue;
      // (the top falls the way the blade flew)
      const h = ctx.debris.tree({ tree: t, cut, vel: add(scale(fly, 6 + 0.04 * s.speed), scale(t.up, 1.5)), spin: scale(norm(cross(t.up, fly)), 0.8 + 0.6 * ctx.random()) });
      if (h?.alive) this.thrown++;
    }
  }
  _burst(at, water, fd, k) {
    const ctx = this.ctx, c = this.cast.charge;
    ctx.particles.burst({ kind: water ? 'spray' : 'dust', at, vel: scale(fd, 10), upward: 3, spread: 6, radius: this.s.width * 0.3, count: Math.round((40 + 120 * c) * k), size: water ? [0.2, 0.6] : [1, 4], life: [1, 3] });
    if (water) ctx.water?.ring?.({ at, energy: 0.2 + 0.4 * c, speed: 8 });
  }
  // the blade's end: a gouge where it meets the ground, dust; in the air it fades
  _end(at, g, why) {
    const ctx = this.ctx, s = this.s, c = this.cast.charge;
    this.done = true; this.endAt = this.age + 0.5;
    this.shape.fadeOut ? this.shape.fadeOut(0.35) : this.shape.end?.();
    const low = overGround(ctx, at, g) < s.cutHeight * 2 + 1;
    if (!low) return;
    const fd = flat(this.v, g.up) || anyFlat(g.up);
    if (!g.water) {
      ctx.deform({ kind: 'cut', a: along(g.at, fd, -6), b: g.at, width: Math.max(1.5, 0.3 * s.width), depth: 1.2 });
      ctx.particles.burst({ kind: 'chip', at: g.at, vel: add(scale(fd, 8), scale(g.up, 6)), spread: 6, count: Math.round(20 + 40 * c), size: [0.12, 0.12], life: [1, 2.5] });
    }
    this._burst(g.at, g.water, fd, 1.5);
    sound(ctx, 'gust', 0.3 + 0.4 * c, g.at);
    this.why = why;
  }
  end() { super.end(); this.shape?.end?.(); this.streaks?.stop(); this.clip?.stop(); }
}

// ---- W3 Tornado: a funnel walking the way the view faced
const TORN_TICK = 0.5;            // s: trees thrown, the track marked, so often
class Tornado extends Ability {
  constructor(ctx, s, cast) {
    super(ctx, s, cast);
    const c = cast.charge, g = groundAt(ctx, cast.at);
    this.at = g.at; this.water = g.water;
    this.head = (flat(cast.heading, g.up) || anyFlat(g.up));
    this.ph = [ctx.random() * 6.283, ctx.random() * 6.283];
    this.tick = 0; this.last = this.at.slice(); this.budget = new ThrowBudget(THROWN);
    this.height = 300 + 1100 * (c - 0.15) / 0.85;
    this.reach = s.reachK * s.r;
    this.funnel = ctx.fx.tornado({ at: this.at, radius: s.r, height: this.height, spin: 1.6 + 1.6 * c, colour: DUST });
    this.field = ctx.debris?.field?.({ kind: 'swirl', at: this.at, radius: 1.6 * this.reach, strength: s.lift, axis: g.up }) || null;
    this.dust = ctx.particles.emitter({ kind: 'dust', at: this.at, shape: 'ring', radius: 0.9 * s.r, upward: 0.4 * s.lift, outward: 3, spread: 4, rate: 80 + 140 * c, size: [1.5, 5 + 6 * c], life: [2, 4.5] });
    this.spout = null;
    this.loop = sound(ctx, 'tornado', 0.5 + 0.5 * c, this.at);
    // the cloud base drawn down into a funnel over it
    // (the sky's recipe, docs/briefs/powers-sky-report.md: the wall cloud pulled down over the funnel)
    const cb = cloudBase(ctx), self = this;
    this.cloud = ctx.sky?.cell?.({ at: this.at, base: cb - 600, top: cb + 900, radius: 6 * s.r, spin: 2, tint: [0.62, 0.64, 0.68], life: s.life + 10, grow: 4, follow: () => self.at }) || null;
  }
  update(dt) {
    this.age += dt;
    const ctx = this.ctx, s = this.s, c = this.cast.charge;
    if (this.age >= s.life) return this._fade();
    // walk, with a slow wander, along the ground
    const up = upOf(this.at), wander = 0.35 * Math.sin(this.age * 0.37 + this.ph[0]) + 0.2 * Math.sin(this.age * 0.91 + this.ph[1]);
    const dir = turn(this.head, up, wander * dt);
    this.head = flat(dir, up) || this.head;
    const g = groundAt(ctx, along(this.at, this.head, s.speed * dt));
    this.at = g.at; this.water = g.water;
    this.funnel.at = this.at.slice();
    if (this.field) { this.field.at = this.at.slice(); this.field.axis = g.up; }
    if (this.cloud) this.cloud.at = this.at.slice();
    this.dust.at = this.at.slice(); this.dust.kind = g.water ? 'spray' : 'dust';
    // over water: a waterspout
    if (g.water && !this.spout) this.spout = ctx.particles.emitter({ kind: 'spray', at: this.at, radius: 0.6 * s.r, upward: 1.4 * s.lift, spread: 3, rate: 200 + 200 * c, size: [0.3, 1.2], life: [1.5, 3] });
    if (this.spout) { this.spout.at = this.at.slice(); this.spout.rate = g.water ? 200 + 200 * c : 0; }
    ctx.gust({ at: along(this.at, g.up, 0.2 * this.reach), radius: this.reach, mode: 'swirl', axis: g.up, speed: 20 + 40 * c });
    this.loop?.set?.(0.5 + 0.5 * c, heard(ctx, this.at));
    ctx.shake(0.12 * c * nearness(ctx, this.at, this.reach), 3);
    this.tick += dt;
    if (this.tick >= TORN_TICK) { this.tick -= TORN_TICK; this._tick(g); }
    return true;
  }
  // twice a second: the track torn bare, the trees in its reach thrown up the funnel and out
  _tick(g) {
    const ctx = this.ctx, s = this.s, c = this.cast.charge, a = this.last, b = this.at.slice();
    this.last = b;
    if (!g.water) ctx.mark({ shape: 'capsule', a, b, r: 0.7 * s.r, gone: 1, edge: 0.25 * s.r });
    if (g.water) ctx.water?.ring?.({ at: b, energy: 0.3 + 0.5 * c, speed: 8 });
    const left = this.budget.left(this.age);
    if (left > 0 && ctx.trees?.treesIn && ctx.debris?.tree) {
      const trees = ctx.trees.treesIn({ at: b, r: this.reach }, [], { max: Math.min(left, 10) }), up = g.up;
      let n = 0;
      for (const t of trees) {
        const out = norm(sub(t.at, b)), tan = norm(cross(up, out));
        const v = add(add(scale(tan, 12 + 18 * c), scale(up, s.lift)), scale(out, -4));
        const h = ctx.debris.tree({ tree: t, vel: v, spin: spinOf(ctx, 2.5) });
        if (h?.alive) n++;
        if (n < 3) leavesOff(ctx, t, v, 1);
      }
      this.budget.took(this.age, n);
    }
  }
  _fade() {
    if (!this.fading) {
      const ctx = this.ctx, s = this.s;
      this.fading = this.age;
      this.funnel.fadeOut ? this.funnel.fadeOut(2) : this.funnel.end?.();
      this.field?.end?.(); this.dust.stop(); this.spout?.stop(); this.loop?.stop?.();
      // (a hole in the clouds where the funnel was, drifting off with them)
      ctx.sky?.hole?.({ at: this.at, radius: 3 * s.r + 60, life: 180, grow: 4 });
      this.cloud?.end?.(4);
    }
    return this.age - this.fading < 2;
  }
  end() { super.end(); this.funnel?.end?.(); this.field?.end?.(); this.dust?.stop(); this.spout?.stop(); this.loop?.stop?.(); this.cloud?.end?.(1); }
}

// ---- W4 Cyclone: a ring of wind racing out, laying a wood flat outward; a clear eye in the clouds
class Cyclone extends Ability {
  constructor(ctx, s, cast) {
    super(ctx, s, cast);
    const c = cast.charge, g = groundAt(ctx, cast.at), at = g.at, up = g.up;
    this.at = at; this.up = up; this.water = g.water;
    // what stays: every tree inside laid flat outward, the grass pressed out (rising over 40 s), the eye torn bare
    ctx.mark({ shape: 'disc', at, r: s.r, lean: { mode: 'out', amount: 1 }, grow: s.grow, edge: 0.08 * s.r });
    ctx.mark({ shape: 'disc', at, r: s.r, press: { mode: 'out', amount: 1, heal: 40 }, heal: 40, grow: s.grow, edge: 0.08 * s.r });
    ctx.mark({ shape: 'disc', at, r: 0.5 * s.uprootK * s.r, gone: 1, edge: 0.06 * s.r, grow: 0.5 * s.uprootK * s.grow });   // (torn bare as the front passes)
    // the ring: a lit wall of dust
    const speed = s.r / s.grow;
    this.wall = ctx.fx.ring({ at, up, radius: 2, width: 0.06 * s.r + 4, speed, maxRadius: s.r, life: s.grow + 1.5, dust: true, colour: DUST });
    this.line = null;          // (a line of light for the front glared white over water and hid under the canopy on land: the dust carries it)
    this.speed = speed; this.dustT = 0;
    // the trees of the inner third, thrown outward as the ring reaches them (nearest first)
    this.toThrow = ctx.trees?.treesIn ? ctx.trees.treesIn({ at, r: s.uprootK * s.r }, [], { max: THROWN }) : [];
    this.thrownN = 0;
    for (let i = 0; i < Math.min(6, this.toThrow.length); i++) leavesOff(ctx, this.toThrow[this.toThrow.length - 1 - i], scale(norm(sub(this.toThrow[i].at, at)), 15), 1);
    ctx.sky?.hole?.({ at, radius: 0.5 * s.cloudHoleK * s.r, life: 300, grow: 2 });      // (the clear eye, cloudHoleK r wide)
    if (g.water) ctx.water?.ring?.({ at, energy: 0.8 + 2.2 * c, speed: 0.8 * speed });
    ctx.fx.flash?.({ colour: JADE, power: 0.08 + 0.1 * c, life: 0.4, at, reach: 2 * s.r });
    sound(ctx, 'gust', 0.8 + 0.7 * c, at);
    ctx.shake((0.2 + 0.4 * c) * nearness(ctx, at, s.r), 2);
  }
  update(dt) {
    this.age += dt;
    const ctx = this.ctx, s = this.s, c = this.cast.charge, rNow = Math.min(s.r, this.speed * this.age), at = this.at;
    // dust thrown up along the front ten times a second, as many as its length takes (a wall seen
    // from 900 m up, not specks), and a second more where the front stops, rolling on
    this.dustT += dt;
    if (this.age < s.grow + 1 && this.dustT >= 0.1) {
      this.dustT -= 0.1;
      const after = this.age >= s.grow, n = Math.min(600, Math.round((0.25 + 0.35 * c) * rNow * (after ? 0.5 : 1)) + 12);
      ctx.particles.burst({ kind: this.water ? 'spray' : 'dust', at, shape: 'ring', radius: rNow, outward: after ? 5 : 12 + 10 * c, upward: 4 + 5 * c, spread: 4, count: n, size: [3, 8 + 22 * c], life: [2.5, 5.5] });
      if (!after && !this.water) ctx.particles.burst({ kind: 'leaf', at: upAt(at, 8), shape: 'ring', radius: rNow, outward: 15 + 10 * c, upward: 6, spread: 6, count: Math.round(0.4 * n), life: [3, 6] });
    }
    if (this.age < s.grow) {
      // the wind races out with the ring
      ctx.gust({ at, radius: rNow + 0.15 * s.r, mode: 'out', speed: 30 + 30 * c });
      // trees thrown when the ring reaches them
      while (this.thrownN < this.toThrow.length && dist(this.toThrow[this.thrownN].at, at) <= rNow) {
        const t = this.toThrow[this.thrownN++], out = flat(sub(t.at, at), t.up) || anyFlat(t.up);
        ctx.debris?.tree?.({ tree: t, vel: add(scale(out, 25 + 25 * c), scale(t.up, 8 + 10 * c)), spin: scale(norm(cross(t.up, out)), 1 + ctx.random()) });
      }
    }
    return this.alive && this.age < s.grow + 1.5;
  }
  end() { super.end(); this.wall?.end?.(); this.line?.end?.(); }
}

export const WIND = { gale: Gale, blade: Blade, tornado: Tornado, cyclone: Cyclone };
