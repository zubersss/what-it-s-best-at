// The powers' manager (docs/briefs/powers.md): which power is chosen, the held ability and its
// charge, the aim, casting, the live abilities, and the services they act through. Runs once a
// frame after the character is placed (App.frame, after updateHero) and before anything is drawn.
// Its clock is page time (capped steps), never the game clock: the powers do not stop when the
// clock is paused, nor race at x3600.
import * as THREE from 'three';
import { POWERS, SLOT_KEYS, NEXT_POWER_KEY, size, chargeOf, TAP } from './powerDefs.js';
import { Scars } from './scars.js';
import { DamageMap } from './damageMap.js';
import { PowerLights } from './lights.js';
import { setGusts, GUSTS } from './gusts.js';
import { aimPick, groundUnder } from './aim.js';
import { Particles } from '../fx/particles.js';
import { PowerFx } from './fx.js';
import { Debris } from './debris.js';
import { PowerSky } from '../sky/powerSky.js';
import { PowerWater } from '../water/powerWater.js';
import { Placeholder } from './abilities/base.js';
import { ABILITIES } from './abilities/index.js';

const STEP = 0.05;            // screenshot casts are run in steps of this (s)
const MAX_DT = 0.1;           // the clock's longest step

// mulberry32: the powers' own seeded numbers (pictures repeat)
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Powers {
  constructor(app) {
    this.app = app;
    this.clock = 0;
    this.power = 0;                         // index in POWERS
    this.slots = [0, 1, 2, 3].map(() => ({ down: false, held: 0, charge: 0, cool: 0, live: null }));
    this.live = [];                         // abilities running
    this.gustList = [];                     // this frame's gusts (abilities push, cleared each frame)
    this.aim = { at: [0, 0, 0], hit: false, water: false, dist: 0, up: [0, 0, 1] };
    this.charging = -1;                     // the slot being charged, -1 none
    this.scars = new Scars();
    this.damage = new DamageMap(app.renderer, this.scars, app.hs);
    this.lights = new PowerLights();
    this.particles = new Particles();
    this.fx = new PowerFx();
    this.debris = new Debris();
    this.sky = new PowerSky(app.sky);
    this.water = new PowerWater();
    this.random = rng(1234567);
    this.shake = { amount: 0, t: 0 };
    this.scene = new THREE.Scene();         // transparent effects drawn with the terrain's depth (and again in the eye's slice)
    this.setWorld(app.world, app.hs);
    this.ctx = this._services();
    this._shotCast = !!app.params.cast;     // a cast asked for by the URL (screenshots)
    this._shotDone = !this._shotCast;
  }

  get current() { return POWERS[this.power]; }

  setWorld(world, hs) {
    this.world = world; this.hs = hs; this.R = world.radius;
    this.gravity = world.gravity ?? 9.81;
    this.scars.setWorld(world.id);
    for (const s of [this.damage, this.particles, this.fx, this.debris, this.sky]) s.setWorld?.(world, hs);
    this.clearEffects();
    // (the record of a world comes back with it: the ground's shape is handed to the terrain again)
    this.app.terrain?.setDeforms?.(this.scars.deforms);
  }

  // Effects end (a bookmark, a world switch); what was done to the world stays.
  clearEffects() {
    for (const a of this.live) a.end();
    this.live.length = 0;
    for (const s of this.slots) { s.down = false; s.held = 0; s.live = null; }
    this.charging = -1;
    for (const s of [this.lights, this.particles, this.fx, this.debris, this.sky, this.water]) s.clear?.();
  }

  // What the abilities act through.
  _services() {
    const p = this, app = this.app;
    return {
      get clock() { return p.clock; }, get R() { return p.R; }, get gravity() { return p.gravity; }, get hs() { return p.hs; },
      get shot() { return app.shotMode; }, app,
      scars: p.scars, damage: p.damage, lights: p.lights, particles: p.particles, fx: p.fx, debris: p.debris, sky: p.sky, water: p.water,
      get terrain() { return app.terrain; }, get trees() { return app.trees; }, get farForest() { return app.farForest; }, get grass() { return app.grass; },
      get leaves() { return app.kicked || null; }, get rocks() { return app.rocks; }, get farRocks() { return app.farRocks; }, get audio() { return app.audio; },
      get hero() { return app.hero; }, get rig() { return app.rig; },
      // the record, and the terrain told of the ground's new shape
      deform(rec) { const r = p.scars.deform(rec); app.terrain?.deform?.(r); return r; },
      mark(rec) { return p.scars.mark(rec); },
      ignite(rec) { return p.scars.ignite({ wind: p.windDir(rec.at), ...rec }); },
      gust(g) { if (p.gustList.length < GUSTS) p.gustList.push(g); },
      shake(amount, decay = 3) { p.shake.amount = Math.max(p.shake.amount, amount); p.shake.decay = decay; },
      random: () => p.random(),
      wind: (at) => p.windVel(at),
      ground: (pt, out) => groundUnder(p.hs, p.R, pt, out),
      up: (pt) => { const r = Math.hypot(pt[0], pt[1], pt[2]); return [pt[0] / r, pt[1] / r, pt[2] / r]; },
    };
  }

  // The day's ground wind (m/s, planet axes) and its direction along the ground.
  windVel() {
    const w = this.app.terrain?.shared?.uWind?.value;
    return w ? [w.x * w.w, w.y * w.w, w.z * w.w] : [0, 0, 0];
  }
  windDir(at) {
    const v = this.windVel(at), l = Math.hypot(v[0], v[1], v[2]);
    return l > 0.3 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
  }

  // The cast as it would be now for a slot: from the hand to where the reticle meets the world.
  _cast(rig, def, charge) {
    const app = this.app, hero = app.hero;
    const eye = [rig.pos.x, rig.pos.y, rig.pos.z], f = rig.forward;
    const reach = this._reach(def, charge);
    aimPick(this.hs, this.R, eye, [f.x, f.y, f.z], reach, this.aim);
    const self = [rig.pos.x + rig.heroRel.x, rig.pos.y + rig.heroRel.y, rig.pos.z + rig.heroRel.z];
    const hand = hero?.hands?.R?.pos;                           // (planet m, set by the character each frame)
    const from = hand ? [hand[0], hand[1], hand[2]] : self;
    const to = this.aim.at;
    let dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const up = this.aim.up, lu = rig.localUp;
    // (the view's way along the ground)
    const fd = f.x * lu[0] + f.y * lu[1] + f.z * lu[2];
    let hx = f.x - lu[0] * fd, hy = f.y - lu[1] * fd, hz = f.z - lu[2] * fd;
    const hl = Math.hypot(hx, hy, hz);
    if (hl < 1e-3) { const n = rig.up; hx = n.x; hy = n.y; hz = n.z; } else { hx /= hl; hy /= hl; hz /= hl; }
    return { from, dir: [dx, dy, dz], at: to.slice(), hit: this.aim.hit, water: this.aim.water, up: up.slice(), heading: [hx, hy, hz], eye, self, charge };
  }

  // How far the reticle looks for this ability (m).
  _reach(def, charge) {
    const s = size(def, charge);
    return Math.max(2000, s.range || 0, (s.reach || 0) * 3, (s.r || 0) * 6, (s.length || 0) * 0.5, 30000);
  }

  _start(slot, rig, charge) {
    const power = this.current, def = power.abilities[slot];
    const cast = this._cast(rig, def, charge), s = size(def, charge);
    const Make = ABILITIES[`${power.id}.${def.id}`];
    const a = Make ? new Make(this.ctx, s, cast, def, power) : new Placeholder(this.ctx, s, cast, power);
    a.power = power.id; a.slot = slot; a.def = def;
    this.live.push(a);
    this.slots[slot].cool = def.cooldown;
    if (this.app.hero) this.app.hero.cast = { power: power.id, ability: def.id, t: 0, dir: cast.dir, weight: 1 };
    return a;
  }

  // Once a frame. input: the app's Input (or NO_INPUT while a panel is open); rig: the camera rig.
  update(dt, input, rig) {
    const app = this.app;
    if (app.shotMode) {
      if (!this._shotDone && app.frameCount >= 2) this._shotRun(rig);
      dt = 0;
    }
    dt = Math.min(MAX_DT, Math.max(0, dt));
    this._step(dt, input, rig, !app.shotMode && rig.mode === 'hero' && !app.photo && !app.benchmark?.active);
  }

  _step(dt, input, rig, canCast) {
    this.clock += dt;
    this.gustList.length = 0;
    // choosing the power
    if (canCast && input.hit?.(NEXT_POWER_KEY)) this.setPower((this.power + (input.down('ShiftLeft') || input.down('ShiftRight') ? POWERS.length - 1 : 1)) % POWERS.length);
    // the four slots: hold to charge, let go to cast (a held ability acts while held)
    for (let k = 0; k < 4; k++) {
      const s = this.slots[k], def = this.current.abilities[k];
      s.cool = Math.max(0, s.cool - dt);
      const down = canCast && (input.down(SLOT_KEYS[k]) || input.down('Ability' + (k + 1)));
      const pressed = canCast && (input.hit(SLOT_KEYS[k]) || input.hit('Ability' + (k + 1)));
      if (pressed) {
        // pressed again while its last cast lives and wants it (the uplift's throw)
        const mine = this.live.find((a) => a.slot === k && a.alive && a.again);
        if (mine && mine.again(this._cast(rig, def, 1))) { s.down = false; continue; }
        if (s.cool <= 0) { s.down = true; s.held = 0; this.charging = k; if (def.hold) s.live = this._start(k, rig, TAP); }
      }
      if (s.down) {
        s.held += dt; s.charge = chargeOf(this.current, s.held);
        if (s.live?.alive) s.live.hold(dt, this._cast(rig, def, s.charge));
        if (!down || (def.hold && s.held > (def.maxHold || 6))) {
          if (s.live) { s.live.release(this._cast(rig, def, s.charge)); s.live = null; }
          else this._start(k, rig, s.charge);
          s.down = false; s.held = 0;
          if (this.charging === k) this.charging = -1;
        }
      }
    }
    // the marker of the charge on the ground
    if (this.charging >= 0) {
      const s = this.slots[this.charging], def = this.current.abilities[this.charging];
      const c = this._cast(rig, def, s.charge), z = size(def, s.charge);
      this.fx.marker({ kind: def.marker, at: c.at, up: c.up, dir: c.heading, size: z, colour: this.current.colour });
    } else this.fx.marker(null);
    // the live abilities
    for (let i = this.live.length - 1; i >= 0; i--) {
      const a = this.live[i];
      if (!a.update(dt) || !a.alive) { a.alive = false; this.live.splice(i, 1); }
    }
    // the services' frame
    const cam = rig.pos;
    setGusts(this.gustList, cam);
    this.scars.update(this.clock);
    this.damage.update(rig, this.clock, this.app.shotMode);
    this.lights.update(dt, cam, this.clock, this.app.shotMode);
    this.particles.update(dt, rig, this.clock);
    this.fx.update(dt, rig, this.clock);
    this.debris.update(dt, rig, this.clock);
    this.sky.update(dt, this.clock, this.app.sky?.frame);
    this.water.update(dt, cam, this.clock);
    this.shake.amount *= Math.exp(-dt * (this.shake.decay || 3));
  }

  setPower(i) {
    if (i === this.power) return;
    for (const s of this.slots) { if (s.live) { s.live.release?.(null); s.live = null; } s.down = false; s.held = 0; }
    this.charging = -1;
    this.power = i;
    this.app.toast?.show?.(`${this.current.name}: ${this.current.abilities.map((a) => a.name).join(' · ')}`, 1800);
  }

  // ?cast=<power>.<n>&charge=<0..1>&castage=<s>: cast once at the reticle and run the clock to that age.
  _shotRun(rig) {
    this._shotDone = true;
    const p = this.app.params, [pid, n] = String(p.cast).split('.');
    const i = POWERS.findIndex((q) => q.id === pid), slot = Math.max(1, Math.min(4, +n || 1)) - 1;
    if (i < 0) return;
    this.power = i;
    const charge = Math.max(TAP, Math.min(1, p.charge ?? 1)), age = Math.max(0, p.castage ?? 1);
    const def = this.current.abilities[slot];
    const a = this._start(slot, rig, charge);
    if (def.hold) { for (let t = 0; t < Math.min(age, def.maxHold || 6); t += STEP) { a.hold(STEP, this._cast(rig, def, charge)); this._step(STEP, NO_KEYS, rig, false); } a.release(this._cast(rig, def, charge)); }
    else for (let t = 0; t < age; t += STEP) this._step(STEP, NO_KEYS, rig, false);
  }

  // Drawn after the weather (App.frame): with the terrain's depth, then in the eye's slice.
  // (the effects' builder draws: particles and shapes; c = { renderer, rig, aspect, near, far, slice })
  drawWorld(c) {
    if (!this.scene.visible) return;
    this.fx.drawWorld?.(c, this.scene); this.particles.drawWorld?.(c, this.scene);
    if (this.scene.children.length) c.renderer.render(this.scene, c.rig.camera);
  }
  drawEye(c) { if (this.scene.visible) { this.fx.drawEye?.(c); this.particles.drawEye?.(c); } }

  // After the picture: the view's shake taken out again (powers/shake.js puts it in, in update).
  endFrame(rig) { this.shaker?.restore(rig); }

  // In screenshot mode: not ready while the ground of a cast is being rebuilt or the damage drawn.
  get busy() { return !this._shotDone || this.damage.busy || !!this.app.terrain?.deformBusy; }
  get active() { return this.live.length > 0 || this.charging >= 0 || this.lights.active; }

  // the benchmark's cost test: everything of the powers out
  partOut(out) { this.scene.visible = !out; this.damage.partOut?.(out); }

  // a world hand-over turns the axes: what is in flight ends rather than veer
  turnAxes() { this.clearEffects(); }
}

const NO_KEYS = { down: () => false, hit: () => false };
