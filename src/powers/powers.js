// The powers' manager (docs/briefs/powers.md): which power is chosen, the held ability and its
// charge, the aim, casting, the live abilities, and the services they act through. Runs once a
// frame after the character is placed (App.frame, after updateHero) and before anything is drawn.
// Its clock is page time (capped steps), never the game clock: the powers do not stop when the
// clock is paused, nor race at x3600.
//
// One gesture for every ability (section 1 of the brief): hold to charge, aim with the view while
// holding, let go to cast. The four slots answer to the keys of powerDefs.SLOT_KEYS (left and right
// click, C, V) and to the phone's buttons ('Ability1'..'Ability4'); R (or the phone's power button,
// 'PowerNext') chooses the next power, Shift+R the one before, 'Power1'..'Power4' one by number.
//   - a tap (let go within a frame) casts at the least charge (TAP)
//   - a press while the ability cools charges from the moment it is ready; let go within BUFFER s
//     of being ready it is cast when ready, earlier it is dropped
//   - a key taken away without a let-go (the window lost focus, the pointer lock lost, a touch
//     cancelled), a panel opened, the character put away: the charge is dropped, nothing is cast
//   - pressed again while its last cast lives and wants it (the uplift's throw): that, not a charge
//     (the same ability of the same power: another power's on that button is its own)
//   - each ability has its own cool-down (kept by power and slot, running while another power is
//     chosen): a power chosen does not take over the cool-down of the last cast on that button
//   - a press during a GO trip ends the trip (the stick does the same): the player aims
import { Shaker } from './shake.js';
import * as THREE from 'three';
import { POWERS, PLAYABLE, SLOT_KEYS, SLOT_LABELS, NEXT_POWER_KEY, size, sizeHeld, cutSteps, chargeOf, TAP } from './powerDefs.js';
import { Scars } from './scars.js';
import { DamageMap } from './damageMap.js';
import { PowerLights } from './lights.js';
import { setGusts, GUSTS } from './gusts.js';
import { aimPick, aimReach, groundUnder } from './aim.js';
import { qiSurface, qiOutline } from './swordSurface.js';
import { resolveDeform, dryRecords } from '../terrain/height/deform.js';
import { Particles } from '../fx/particles.js';
import { PowerFx } from './fx.js';
import { Debris } from './debris.js';
import { PowerSky } from '../sky/powerSky.js';
import { PowerWater } from '../water/powerWater.js';
import { Ability, Placeholder } from './abilities/base.js';
import { ABILITIES } from './abilities/index.js';
import { PowerBar, fmtDist } from '../ui/powerBar.js';

const STEP = 0.05;            // screenshot casts are run in steps of this (s)
const MAX_DT = 0.1;           // the clock's longest step
export const BUFFER = 0.35;   // let go this close to the end of a cool-down: cast when it ends (s)
const SHOWN_STEP = 0.01;      // a held band's width and blade's height are shown (and cast) in steps of this share
const SHOWN_FRAMES = 3;       // ... at most once in this many frames
const HEAVY_PARTICLES = 1500; // particles alive past which the powers' effects count as heavy (Powers.heavy)
const DEFORM_WAIT = 10;       // frames a deformation waits for its water from a terrain worker before it is worked out on the page (Powers._putIn)
const DEG = Math.PI / 180;

// mulberry32: the powers' own seeded numbers (pictures repeat)
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// What the ground marker shows while an ability charges, at the charge reached (z = size(def, c)):
// r (a ring's or dome's radius), reach and half (a cone's length and half-angle in radians),
// width and length (a strip or a line). One rule for every ability, from its own numbers.
export function markerSize(def, z, out = {}) {
  out.r = (z.r || z.burn || z.crater || 0) * (z.reachK || 1);
  out.reach = z.reach || 0;
  out.half = (z.halfAngle || 0) * DEG;
  out.width = z.width || z.span || 0;
  out.length = z.length || z.range || 0;
  return out;
}

// The vibration of a cast on the phone (ms, or a pattern), by the power's might and the charge.
export function buzzOf(powerId, charge) {
  const c = Math.max(0, Math.min(1, charge));
  switch (powerId) {
    case 'wind': return Math.round(10 + 14 * c);
    case 'fire': return Math.round(16 + 24 * c);
    case 'gravity': return [Math.round(30 + 30 * c), 40, Math.round(50 + 90 * c)];
    case 'sword': return [25, 30, 25, 30, Math.round(80 + 160 * c)];
    default: return 12;
  }
}

const SLOT = () => ({ down: false, held: 0, charge: 0, live: null, queued: -1, at: 0, full: false, fresh: false, cut: 0, drag: 0 });

export class Powers {
  constructor(app) {
    this.app = app;
    this.clock = 0;
    this.frame = 0;
    this.ms = { abilities: 0, scars: 0, damage: 0, lights: 0, particles: 0, fx: 0, debris: 0, sky: 0, water: 0 };   // each part's own work, ms a frame (stats)
    // (the player's powers, as indices of POWERS: the choosing keys and the menu go round these alone;
    // the tests put all four here to try the choosing)
    this.play = POWERS.map((p, i) => i).filter((i) => PLAYABLE.includes(POWERS[i].id));
    this.power = this.play[0] ?? 0;         // index in POWERS (the player's first power)
    this.slots = [0, 1, 2, 3].map(SLOT);
    this.cools = new Float64Array(POWERS.length * 4);   // s left of each ability's cool-down (power * 4 + slot)
    this.live = [];                         // abilities running
    this.deformQueue = [];                  // deformations waiting for their water from a terrain worker (_putIn)
    this.gustList = [];                     // this frame's gusts (abilities push, cleared each frame)
    this.aim = { at: [0, 0, 0], hit: false, water: false, dist: 0, up: [0, 0, 1] };
    this.aimMs = 0;                         // the last pick's time (ms)
    this.casts = 0;                         // casts since the page began
    this.charging = -1;                     // the slot being charged (the one pressed last), -1 none
    this.buffer = BUFFER;                   // (s: let go this close to a cool-down's end, the cast waits for it)
    this.benchAim = 0;                      // (m: the benchmark's cost test asks for the reticle's pick every frame at this reach)
    this.abilities = ABILITIES;             // (by '<power>.<ability>'; the tests put stand-ins here)
    this._makeParts(app);
    this.random = rng(1234567);
    this.shake = { amount: 0, t: 0 };
    this.shaker = new Shaker();             // (powers/shake.js, the character's part: apply in update, restore in endFrame)
    this.scene = new THREE.Scene();         // transparent effects drawn with the terrain's depth (and again in the eye's slice)
    this._marker = { kind: 'ring', at: [0, 0, 0], from: [0, 0, 0], up: [0, 0, 1], dir: [1, 0, 0], size: {}, colour: [1, 1, 1], hit: false, charge: 0 };
    this._aimCast = null;                   // (the cast of the moment, reused frame to frame for the marker)
    this._aimFrame = -1; this._aimReach = -1;
    this._reaches = new Map();
    this.setWorld(app.world, app.hs);
    this.ctx = this._services();
    this._shotCast = !!app.params?.cast;    // a cast asked for by the URL (screenshots)
    this._shotDone = !this._shotCast;
    // the reticle, the bar of powers and the phone's buttons (not in Node)
    this.bar = typeof document !== 'undefined' && app.renderer ? new PowerBar(app, this) : null;
  }

  // The services the abilities act through, each in its part (the tests make stand-ins).
  _makeParts(app) {
    this.scars = new Scars();
    this.damage = new DamageMap(app.renderer, this.scars, app.hs);
    this.lights = new PowerLights();
    this.particles = new Particles(app);
    this.fx = new PowerFx(app);
    this.debris = new Debris(app, this.particles);
    this.sky = new PowerSky(app.sky);
    this.water = new PowerWater();
  }

  get current() { return POWERS[this.power]; }
  // The cool-down left of the ability on button k (s), of the chosen power or another.
  coolOf(k, power = this.power) { return this.cools[power * 4 + k]; }
  _cool(k, s) { this.cools[this.power * 4 + k] = s; }

  // A deformation into the ground (the powers' record, the terrain, the workers) once its water is worked
  // out: by a terrain worker (Terrain.resolveAsync, asked when the record is first in line, so that the
  // worker's list is the page's), on the page only after DEFORM_WAIT frames with no answer (worked out on
  // the page in the frame it was made, a Qi's stretch was 1 to 14 ms and a Cleave's dry riverbed up to
  // 12). In order; a record already resolved (the Cleave's, asked on its rise), screenshots and a page
  // with no workers go in at once. A cut that takes a river's water: the river's bed below it runs dry,
  // records of their own (height/deform.js dryRecords), in line after it.
  _putIn(rec) { this.deformQueue.push({ rec, wait: 0, asked: false }); this._drain(false); }
  _drain(tick) {
    const T = this.app.terrain, Q = this.deformQueue;
    while (Q.length) {
      const q = Q[0], rec = q.rec;
      if (!(rec.flood !== undefined && rec.low !== undefined) && T?.resolveAsync && !this.app.shotMode) {
        if (!q.asked) q.asked = T.resolveAsync(rec);
        if (tick) q.wait++;
        if (q.wait < DEFORM_WAIT) return;
      }
      Q.shift();
      const { _asking, ...plain } = rec, r = this.scars.deform(plain);
      T?.deform?.(r);
      for (const dr of dryRecords(r)) Q.push({ rec: dr, wait: 0, asked: false });
    }
  }

  setWorld(world, hs) {
    // (records still waiting for their water belong to the world being left: kept in its record, worked
    // out on the page when it is handed back, Terrain.setDeforms)
    for (const q of this.deformQueue || []) { const { _asking, ...plain } = q.rec; this.scars.deform(plain); }
    if (this.deformQueue) this.deformQueue.length = 0;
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
    for (const s of this.slots) { s.down = false; s.held = 0; s.charge = 0; s.live = null; s.queued = -1; s.full = false; }
    this.charging = -1;
    for (const s of [this.lights, this.particles, this.fx, this.debris, this.sky, this.water]) s.clear?.();
    this.fx.marker?.(null);
    if (this.app.hero) { this.app.hero.cast = null; this.app.hero.charging = null; }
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
      // the record, and the terrain told of the ground's new shape, once its water is worked out (in a
      // terrain worker: a frame or two later; _putIn). Returns the record as given (the Cleave's is
      // resolved already: it reads its flood at once).
      deform(rec) { p._putIn(rec); return rec; },
      // (where water lets into a deformation, asked ahead on a quiet frame: deform then takes it as it is)
      resolve(rec) { if (app.terrain?.hs && app.world) resolveDeform(app.terrain.hs, rec, app.world); return rec; },
      // (the same in a terrain worker, off the frame: true once asked (or done); the answer lands on rec)
      resolveAsync(rec) { return app.terrain?.resolveAsync ? app.terrain.resolveAsync(rec) : (this.resolve(rec), true); },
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

  // How far the reticle looks for an ability (m): aim.js aimReach from its numbers at full charge.
  reachOf(def) {
    let r = this._reaches.get(def);
    if (r === undefined) { r = aimReach(def, size(def, 1)); this._reaches.set(def, r); }
    return r;
  }

  // The pick of this frame at a reach (once a frame and reach: the marker, a held ability and the
  // cast share it).
  _pick(rig, reach) {
    if (this._aimFrame === this.frame && this._aimReach === reach) return this.aim;
    const f = rig.forward, e = this._eye || (this._eye = [0, 0, 0]), d = this._look || (this._look = [0, 0, 1]), t0 = performance.now();
    e[0] = rig.pos.x; e[1] = rig.pos.y; e[2] = rig.pos.z; d[0] = f.x; d[1] = f.y; d[2] = f.z;
    aimPick(this.hs, this.R, e, d, reach, this.aim);
    this.aimMs = performance.now() - t0;
    this._aimFrame = this.frame; this._aimReach = reach;
    return this.aim;
  }

  // The cast as it would be now for an ability: from the hand to where the reticle meets the world.
  // o: an object to fill (its arrays reused), or null for a fresh one (what an ability keeps).
  //   { from (the hand), dir (unit, hand to aim point), at (aim point), hit, water, up (unit at the
  //     aim point), heading (unit: the view's way along the ground), eye, self (the flier's middle),
  //     view (unit: the line of sight), dist (m from the eye to the aim point), reach, charge }
  _castInto(o, rig, def, charge) {
    if (!o) o = { from: [0, 0, 0], dir: [0, 0, 1], at: [0, 0, 0], up: [0, 0, 1], heading: [1, 0, 0], eye: [0, 0, 0], self: [0, 0, 0], view: [0, 0, 1] };
    const f = rig.forward, p = rig.pos, rel = rig.heroRel;
    const eye = o.eye, self = o.self, view = o.view, from = o.from, at = o.at, up = o.up;
    eye[0] = p.x; eye[1] = p.y; eye[2] = p.z;
    view[0] = f.x; view[1] = f.y; view[2] = f.z;
    if (rel) { self[0] = p.x + rel.x; self[1] = p.y + rel.y; self[2] = p.z + rel.z; } else { self[0] = p.x; self[1] = p.y; self[2] = p.z; }
    const hand = this.app.hero?.hands?.R?.pos;                   // (planet m, set by the character each frame)
    const h = hand || self;
    from[0] = h[0]; from[1] = h[1]; from[2] = h[2];
    if (def.aim === 'self') {
      at[0] = self[0]; at[1] = self[1]; at[2] = self[2];
      const r = Math.hypot(at[0], at[1], at[2]) || 1;
      up[0] = at[0] / r; up[1] = at[1] / r; up[2] = at[2] / r;
      o.hit = false; o.water = false; o.dist = 0; o.reach = 0;
    } else {
      const reach = this.reachOf(def), a = this._pick(rig, reach);
      at[0] = a.at[0]; at[1] = a.at[1]; at[2] = a.at[2];
      up[0] = a.up[0]; up[1] = a.up[1]; up[2] = a.up[2];
      o.hit = a.hit; o.water = a.water; o.dist = a.dist; o.reach = reach;
    }
    let dx = at[0] - from[0], dy = at[1] - from[1], dz = at[2] - from[2];
    const dl = Math.hypot(dx, dy, dz);
    if (dl < 0.5) { dx = f.x; dy = f.y; dz = f.z; } else { dx /= dl; dy /= dl; dz /= dl; }
    o.dir[0] = dx; o.dir[1] = dy; o.dir[2] = dz;
    // (the view's way along the ground)
    const lu = rig.localUp || up;
    const fd = f.x * lu[0] + f.y * lu[1] + f.z * lu[2];
    let hx = f.x - lu[0] * fd, hy = f.y - lu[1] * fd, hz = f.z - lu[2] * fd;
    const hl = Math.hypot(hx, hy, hz);
    if (hl < 1e-3) { const n = rig.up; hx = n.x; hy = n.y; hz = n.z; } else { hx /= hl; hy /= hl; hz /= hl; }
    o.heading[0] = hx; o.heading[1] = hy; o.heading[2] = hz;
    o.charge = charge;
    return o;
  }
  _cast(rig, def, charge) { return this._castInto(null, rig, def, charge); }

  // An ability made and set going (its slot's cool-down begins at the let-go: a held one's at its end).
  _start(slot, rig, charge, held = null) {
    const power = this.current, def = power.abilities[slot], st = this.slots[slot];
    // (an ability that widens or is lowered while held is cast as its marker showed it: Powers._sizeOf)
    const cast = this._cast(rig, def, charge), s = held == null ? size(def, charge) : this._sizeOf(def, charge, held, st, true);
    const Make = this.abilities[`${power.id}.${def.id}`];
    const a = Make ? new Make(this.ctx, s, cast, def, power) : new Placeholder(this.ctx, s, cast, power);
    a.power = power.id; a.slot = slot; a.def = def;
    this.live.push(a);
    if (!def.hold) this._cool(slot, def.cooldown);
    this.casts++;
    if (this.app.hero) a.heroCast = this.app.hero.cast = { power: power.id, ability: def.id, t: 0, dir: cast.dir.slice(), weight: 1 };
    if (!this.app.shotMode) this._buzz(buzzOf(power.id, charge));
    return a;
  }

  // The numbers of a held ability: its charge's, its span grown by the time held, its blade's height as set.
  _sizeOf(def, charge, held, st, keep = false) {
    const z = sizeHeld(def, charge, held, st?.cut || 0, st?.drag || 0);
    // (a band that widens or a blade that is raised while held: shown in steps of a hundredth, and the
    // cast takes the step last shown: the marker's outline is built again at each step, fx._mark)
    if (st && (def.spanGrow || def.cutAt)) {
      const sh = st.shown || (st.shown = { span: z.span, cutH: z.cutH, at: -1e9 });
      // (the band's widening at most every SHOWN_FRAMES frames: each step builds the marker's outline
      // again, some five hundred heights of the ground, and a band widening by a hundredth a frame did it
      // every frame. The blade's height follows the player's own steps at once)
      const due = !keep && this.frame - sh.at >= SHOWN_FRAMES;
      if (due && def.spanGrow && Math.abs(Math.log(z.span / sh.span)) > SHOWN_STEP) { sh.span = z.span; sh.at = this.frame; }
      if (!keep && def.cutAt && Math.abs(Math.log(z.cutH / sh.cutH)) > SHOWN_STEP) sh.cutH = z.cutH;
      if (def.spanGrow) z.span = sh.span;
      if (def.cutAt) z.cutH = sh.cutH;
    }
    return z;
  }

  // A held ability's aim of the moment handed to the figure as well (its cast's pose, while it is
  // still this ability's): the arm and the chest follow the stream, not the aim it began with.
  _aimHeld(a, c) {
    const h = this.app.hero?.cast;
    if (h && h === a.heroCast && h.dir) { h.dir[0] = c.dir[0]; h.dir[1] = c.dir[1]; h.dir[2] = c.dir[2]; }
  }

  _buzz(pattern) {
    if (!this.app.touch?.enabled || typeof navigator === 'undefined' || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch { /* not allowed yet (no gesture): no matter */ }
  }

  // Once a frame. input: the app's Input (or NO_INPUT while a panel is open); rig: the camera rig.
  update(dt, input, rig) {
    const app = this.app;
    if (app.shotMode) {
      // (the cast waits for the scene to have come in: the ground at full detail, the lakes' water,
      // the trees near and far; cast at frame 2 it struck a lake's bed under water that had not
      // arrived and found no trees to throw. At most 400 frames.)
      if (!this._shotDone && app.frameCount >= 2 && (app.frameCount > 400 || this._sceneIn(app))) this._shotRun(rig);
      dt = 0;
    }
    dt = Math.min(MAX_DT, Math.max(0, dt));
    const canCast = !app.shotMode && rig.mode === 'hero' && !app.photo && !app.benchmark?.active && !app.menuOpen && !app.overlayOpen && !app.switching;
    // (once a visit, the first time the powers can be used: where the other three powers are, and the gesture)
    if (canCast && !this._hinted && !app.shotMode) { this._hinted = true; app.toast?.show?.(app.touch?.enabled ? 'The sword: hold a sword button to charge, drag to aim, lift to strike.' : 'The sword: hold left click, right click, C or V to charge, aim with the mouse, let go to strike.', 6000); }
    // (a river a cut was later seen to cross, its water asked again when finer water came: Terrain._refineDeforms)
    const dry = app.terrain?.dryOut;
    if (dry && dry.length) { app.terrain.dryOut = []; for (const dr of dry) this._putIn(dr); }
    this._drain(true);
    this._step(dt, input, rig, canCast);
    if (this.shaker && this.shake.amount > 1e-4 && !app.shotMode) this.shaker.apply(rig, this.shake.amount, this.clock);
    this.bar?.update(this, rig);
  }

  _step(dt, input, rig, canCast) {
    this.frame++;
    this.clock += dt;
    this.gustList.length = 0;
    // (the benchmark's held ability: held with the aim of the moment, let go when its time is up)
    const bh = this._benchHold;
    if (bh) {
      if (!bh.a.alive) this._benchHold = null;
      else { const c = this._cast(rig, bh.a.def, 1); bh.left -= dt; if (bh.left > 0) { bh.a.hold(dt, c); this._aimHeld(bh.a, c); } else { bh.a.release(c); this._benchHold = null; } }
    }
    // choosing the power
    if (canCast) {
      const play = this.play;
      if (play.length > 1 && (input.hit(NEXT_POWER_KEY) || input.hit('PowerNext'))) { const j = play.indexOf(this.power), n = play.length; this.setPower(play[((j < 0 ? 0 : j) + (input.down('ShiftLeft') || input.down('ShiftRight') ? n - 1 : 1)) % n]); }
      for (let i = 0; i < play.length; i++) if (input.hit('Power' + (i + 1))) this.setPower(play[i]);
    }
    // the four slots: hold to charge, let go to cast (a held ability acts while held); every
    // ability's cool-down runs, the chosen power's or not
    for (let i = 0; i < this.cools.length; i++) if (this.cools[i] > 0) this.cools[i] = Math.max(0, this.cools[i] - dt);
    let last = -1;
    for (let k = 0; k < 4; k++) {
      this._slot(k, dt, input, rig, canCast);
      const s = this.slots[k];
      if (s.down && (last < 0 || s.at > this.slots[last].at)) last = k;
    }
    this.charging = last;
    // (while a blade that is raised or lowered charges, the wheel and the finger's drag up and down on its
    // button are the blade's: the rig leaves the telephoto be, the phone's button the view's pitch)
    if (typeof input.endFrame === 'function') input.bladeHeld = last >= 0 && !!this.current.abilities[last].cutAt;
    // (the benchmark's row for the reticle: the pick of a held charge every frame, at this reach)
    if (this.benchAim > 0 && last < 0) this._pick(rig, this.benchAim);
    // the marker of the charge on the ground, and the character told what is charging
    const hero = this.app.hero;
    if (last >= 0) {
      const s = this.slots[last], def = this.current.abilities[last];
      const c = this._aimCast = this._castInto(this._aimCast, rig, def, s.charge), m = this._marker;
      m.kind = def.marker; m.hit = c.hit; m.charge = s.charge; m.colour = this.current.colour;
      const start = (def.marker === 'cone' || def.marker === 'strip') && !def.spanGrow;      // (from the hand along the aim; the rest, and a band, round the aim point)
      const src = start ? c.from : c.at, dir = start ? c.dir : c.heading;
      for (let i = 0; i < 3; i++) { m.at[i] = src[i]; m.from[i] = c.from[i]; m.up[i] = c.up[i]; m.dir[i] = dir[i]; }
      const z = this._sizeOf(def, s.charge, s.held, s);
      markerSize(def, z, m.size); m.size.cutH = z.cutH;
      // (the sword's qi: the ribbon it will cut, worked out as the ability will: swordSurface.js)
      m.outline = this.current.id === 'sword' && def.id === 'qi' ? qiOutline(qiSurface(c, z), 250) : null;
      this.fx.marker(m);
      if (hero) {
        // (one object, filled each frame while an ability charges; null otherwise)
        const h = this._heroCharging || (this._heroCharging = { power: '', ability: '', charge: 0, dir: [0, 0, 1], at: [0, 0, 0] });
        h.power = this.current.id; h.ability = def.id; h.charge = s.charge;
        for (let i = 0; i < 3; i++) { h.dir[i] = c.dir[i]; h.at[i] = c.at[i]; }
        hero.charging = h;
      }
    } else {
      this.fx.marker(this._shotMarker || null);
      if (hero && hero.charging) hero.charging = null;
    }
    if (hero) hero.power = this.current.id;       // (the jian in the hand while the sword is chosen)
    hero?.stepCast?.(dt);               // (the cast's pose on the powers' clock: screenshot casts are exact)
    // the live abilities
    // (each part's own work, ms a frame, eased over about a second: the read-out and scripts/cast-cpu.mjs)
    const T = this.ms, now = () => performance.now();
    let t = now(), t1;
    const L = this.msLast || (this.msLast = {});
    const took = (k) => { t1 = now(); L[k] = t1 - t; T[k] += (t1 - t - T[k]) * 0.05; t = t1; };
    for (let i = this.live.length - 1; i >= 0; i--) {
      const a = this.live[i];
      if (!a.update(dt) || !a.alive) { a.alive = false; this.live.splice(i, 1); }
    }
    took('abilities');
    // the services' frame
    const cam = rig.pos;
    setGusts(this.gustList, cam);
    this.scars.update(this.clock); took('scars');
    this.damage.spareMs = this.app.spareMs || 0;
    this.damage.update(rig, this.clock, this.app.shotMode); took('damage');
    const ds = this.damage.stats || {};
    L['damage: drawn'] = ds.msDraw || 0; L['damage: handed over'] = ds.msUp || 0; L['damage: tiles set up'] = ds.msSetup || 0; L['damage: tiles ordered'] = ds.msOrder || 0;
    L['damage: rows'] = ds.msRows || 0; L['damage: longest rows'] = ds.rowsMax || 0; L['damage: filled from wide'] = ds.msFill || 0; L['damage: marks made ready'] = ds.msPrep || 0; L['damage: staged'] = ds.msStage || 0; L['damage: tiles whole'] = ds.msWhole || 0;
    this.lights.update(dt, cam, this.clock, this.app.shotMode); took('lights');
    this.particles.update(dt, rig, this.clock); took('particles');
    this.fx.update(dt, rig, this.clock); took('fx');
    this.debris.update(dt, rig, this.clock); took('debris');
    this.sky.update(dt, this.clock, this.app.sky?.frame); took('sky');
    this.water.update(dt, cam, this.clock); took('water');
    this.shake.amount *= Math.exp(-dt * (this.shake.decay || 3));
  }

  // Whether the powers' effects are heavy now (the governor's reserve, perf/governor.js setReserve): an
  // ability acting, a charge held (its strike follows), the shapes alive, or the particles many.
  get heavy() { return this.live.length > 0 || this.charging >= 0 || !!this.fx?.active || (this.particles?.alive || 0) > HEAVY_PARTICLES; }

  // One slot's frame: press, hold, let go, a cast waiting for its cool-down, a charge dropped.
  _slot(k, dt, input, rig, canCast) {
    const s = this.slots[k], def = this.current.abilities[k];
    const key = SLOT_KEYS[k], pad = 'Ability' + (k + 1), cool = this.coolOf(k);
    if (!canCast) { if (s.down) this._drop(k, rig); s.queued = -1; return; }
    const down = input.down(key) || input.down(pad);
    const pressed = input.hit(key) || input.hit(pad);
    if (s.down && (input.lost?.(key) || input.lost?.(pad))) { this._drop(k, rig); return; }
    if (pressed && !s.down) {
      if (this.app.transfer) this.app.stopTransfer?.('You have control');
      if (this._again(k, def, rig)) { s.queued = -1; return; }
      s.down = true; s.held = 0; s.charge = TAP; s.full = false; s.queued = -1; s.at = this.frame; s.fresh = true; s.cut = 0; s.drag = 0; s.shown = null;
    }
    if (s.down) {
      // (the blade's height while charging: the wheel's steps, no further than its limits (a step back
      // always moves it), a finger's drag up or down; both as they were on the last frame the button
      // was down: the phone's let-go takes the drag back to nothing in the same moment)
      if (def.cutAt && down) { s.cut = cutSteps(def.cutAt, s.cut + (input.wheel || 0)); s.drag = input.aimY || 0; }
      // (the charge fills only once the ability is ready, from the frame after the press: a tap,
      // down and up within one frame, is the least charge itself; the let-go's frame adds nothing: the
      // cast is what the marker last showed)
      if (cool <= 0) {
        if (def.hold && !s.live) s.live = this._start(k, rig, chargeOf(this.current, s.held));
        if (s.fresh) s.fresh = false; else if (down) s.held += dt;
      }
      s.charge = chargeOf(this.current, s.held);
      if (!s.full && s.charge >= 1) { s.full = true; this._buzz(8); }
      if (s.live?.alive) { const c = this._cast(rig, def, s.charge); s.live.hold(dt, c); this._aimHeld(s.live, c); }
      const over = def.hold && s.live && s.held > (def.maxHold || 6);
      if (!down || over) {
        if (s.live) { s.live.release(this._cast(rig, def, s.charge)); s.live = null; this._cool(k, def.cooldown); }
        else if (cool <= 0) this._start(k, rig, s.charge, s.held);
        else if (cool <= this.buffer && !def.hold) { s.queued = s.charge; s.queuedHeld = s.held; }          // (cast the moment it is ready, as held)
        s.down = false; s.held = 0; s.full = false;
      }
    }
    if (s.queued >= 0 && this.coolOf(k) <= 0) { const c = s.queued; s.queued = -1; this._start(k, rig, c, s.queuedHeld ?? null); }
  }

  // The button of slot k pressed again: the newest live cast of this very ability (this power's,
  // not one of another power left on that button) that wants a second press takes it (the uplift's
  // throw). True if one did. (Only abilities that have a second press are asked: no cast is made
  // for the rest.)
  _again(k, def, rig) {
    let c = null;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const a = this.live[i];
      if (a.def !== def || a.slot !== k || !a.alive || a.again === Ability.prototype.again) continue;
      if (a.again(c || (c = this._cast(rig, a.def, 1)))) return true;
    }
    return false;
  }

  // A charge given up: nothing is cast (a held ability is let go where it is).
  _drop(k, rig) {
    const s = this.slots[k];
    if (s.live) { s.live.release(rig ? this._cast(rig, this.current.abilities[k], s.charge) : null); s.live = null; this._cool(k, this.current.abilities[k].cooldown); }
    s.down = false; s.held = 0; s.full = false; s.queued = -1;
  }

  setPower(i) {
    if (i === this.power || !POWERS[i]) return;
    for (let k = 0; k < 4; k++) this._drop(k, this.app.rig);
    this.charging = -1;
    this.power = i;
    this._buzz(6);
    if (!this.app.shotMode) this.app.toast?.show?.(`${this.current.name}: ${this.current.abilities.map((a) => a.name).join(' · ')}`, 1800);
  }

  // A cast by name, now, at the reticle (screenshots, the benchmark): the cool-down not asked.
  cast(powerId, n, charge = 1, rig = this.app.rig) {
    const i = POWERS.findIndex((q) => q.id === powerId), slot = Math.max(1, Math.min(4, +n || 1)) - 1;
    if (i < 0) return null;
    if (i !== this.power) { for (let k = 0; k < 4; k++) this._drop(k, rig); this.power = i; }
    return this._start(slot, rig, Math.max(TAP, Math.min(1, charge)));
  }

  // ?cast=<power>.<n>&charge=<0..1>&castage=<s>: cast once at the reticle and run the clock to that age.
  _shotRun(rig) {
    this._shotDone = true;
    const p = this.app.params, [pid, n] = String(p.cast).split('.');
    const charge = Math.max(TAP, Math.min(1, p.charge ?? 1)), age = Math.max(0, p.castage ?? 1);
    // (castturn=<deg>: the cast aimed that far to the right of the view, so that a picture sees it from the side)
    const f = rig.forward, keep = f.clone?.(), turn = (p.castturn || 0) * Math.PI / 180;
    if (turn && keep) { const r = rig.pos, l = Math.hypot(r.x, r.y, r.z) || 1; f.applyAxisAngle(f.clone().set(r.x / l, r.y / l, r.z / l), -turn); }
    try {
      if (p.castcharge) { this._shotCharge(pid, n, charge, rig); return; }
      const a = this.cast(pid, n, charge, rig);
      if (!a) return;
      const def = a.def;
      if (def.hold) { for (let t = 0; t < Math.min(age, def.maxHold || 6); t += STEP) { a.hold(STEP, this._cast(rig, def, charge)); this._step(STEP, NO_KEYS, rig, false); } a.release(this._cast(rig, def, charge)); }
      else for (let t = 0; t < age; t += STEP) this._step(STEP, NO_KEYS, rig, false);
    } finally { if (turn && keep) f.copy(keep); }
  }

  // (castcharge=1: the ability held at that charge, not let go: the marker of what it will strike)
  _shotCharge(pid, n, charge, rig) {
    const pi = POWERS.findIndex((p) => p.id === pid), def = POWERS[pi]?.abilities[(+n || 1) - 1];
    if (!def) return;
    const was = this.power; this.power = pi;
    const c = this._castInto(null, rig, def, charge), z = size(def, charge), m = this._shotMarker = { ...this._marker, at: [0, 0, 0], from: [0, 0, 0], up: [0, 0, 1], dir: [1, 0, 0], size: {} };
    m.kind = def.marker; m.hit = c.hit; m.charge = charge; m.colour = POWERS[pi].colour;
    const start = def.marker === 'cone' || def.marker === 'strip', src = start ? c.from : c.at, dir = start ? c.dir : c.heading;
    for (let i = 0; i < 3; i++) { m.at[i] = src[i]; m.from[i] = c.from[i]; m.up[i] = c.up[i]; m.dir[i] = dir[i]; }
    markerSize(def, z, m.size);
    m.outline = pid === 'sword' && def.id === 'qi' ? qiOutline(qiSurface(c, z), 250) : null;
    this.power = was;
    this.fx.marker(m);
  }

  // Drawn after the weather (App.frame): with the terrain's depth, then in the eye's slice.
  // (the effects' builder draws: particles and shapes; c = { renderer, rig, aspect, near, far, slice })
  drawWorld(c) {
    if (!this.scene.visible) return;
    this.fx.drawWorld?.(c, this.scene); this.particles.drawWorld?.(c, this.scene);
    if (this.scene.children.length) c.renderer.render(this.scene, c.rig.camera);
  }
  drawEye(c) { if (this.scene.visible) { this.debris.drawEye?.(c); this.fx.drawEye?.(c); this.particles.drawEye?.(c); } }     // (debris first: it is opaque, the effects blend over it)

  // After the picture: the view's shake taken out again (powers/shake.js puts it in, in update).
  endFrame(rig) { this.shaker?.restore(rig); }

  // In screenshot mode: not ready while the ground of a cast is being rebuilt or the damage drawn.
  _sceneIn(app) {
    const t = app.terrain;
    return app.frameCount > 6 && !!t?.idle && !t.tiles?.busy && !(t.readyRefresh?.length) && !app.trees?.busy && !app.farForest?.busy && !app.grass?.busy;
  }
  get busy() { return !this._shotDone || this.damage.busy || !!this.app.terrain?.deformBusy; }
  get active() { return this.live.length > 0 || this.charging >= 0 || this.lights.active || !!this.fx.active || !!this.debris.active || (this.particles.alive || 0) > 0 || !!this.water.active; }

  // the benchmark's cost test: everything of the powers out
  partOut(out) { this.scene.visible = !out; this.damage.partOut?.(out); this.water.partOut?.(out); this.particles.partOut?.(out); this.fx.partOut?.(out); this.debris.partOut?.(out); this.sky.partOut?.(out); }

  // The benchmark's powers route (perf/benchmark.js havenpowers): one cast now at the reticle, by name;
  // a held ability (the flame stream) held for `held` s first, in the powers' own clock as it runs.
  benchCast(powerId, slot, charge = 1, held = 0) {
    const a = this.cast(powerId, slot + 1, charge);
    if (a && a.def?.hold) this._benchHold = { a, left: Math.max(0.1, held || 1) };
    return a;
  }

  // a world hand-over turns the axes: what is in flight ends rather than veer (App.turnAxes; not
  // the turn of every frame while carried along beside another body, which leaves the powers be)
  turnAxes() { this.clearEffects(); }

  // Every scar of this world healed (the menu): the ground's shape, the burns, the felled woods.
  mend() {
    this.clearEffects();
    this.deformQueue.length = 0;
    this.scars.clear();
    this.app.terrain?.setDeforms?.(this.scars.deforms);
    this.debris.clear?.();
    this.app.toast?.show?.(`${this.world?.name || 'The land'} is whole again`, 2200);
  }

  // The menu's section (App.menuSections): the four powers to choose from, how to use them, and
  // the land mended (asked twice: it cannot be undone).
  menuSection() {
    const touch = !!this.app.touch?.enabled, cur = this.current;
    const how = touch ? 'hold a sword button bottom right to charge, drag the same finger to aim, lift to strike'
      : `hold ${SLOT_LABELS.join(', ')} to charge, aim with the view, let go to strike${this.play.length > 1 ? '; R: next power (Shift+R: back)' : ''}`;
    const scars = this.scars.deforms.length + this.scars.marks.length;
    const asked = this._mendAsked && performance.now() - this._mendAsked < 6000;
    return {
      title: this.play.length > 1 ? 'Powers' : 'The sword',
      note: `${cur.name}: ${cur.abilities.map((a) => a.name).join(' · ')}\n${how}`,
      items: [
        ...(this.play.length > 1 ? this.play.map((i) => { const p = POWERS[i]; return { label: `${p.glyph} ${p.name}`, sub: p.abilities.map((a) => a.name).join(', '), on: i === this.power, stay: true, act: () => this.setPower(i) }; }) : []),
        { label: asked ? 'Mend: sure?' : 'Mend the land', sub: asked ? 'tap again: every scar healed' : scars ? `${scars} scar${scars > 1 ? 's' : ''} on this world` : 'nothing to mend', stay: true,
          act: () => { if (!scars) return; if (asked) { this._mendAsked = 0; this.mend(); } else this._mendAsked = performance.now(); } },
      ],
    };
  }

  // For the read-out (App.collectStats; hud.js): the power, the charge, what lives, the record, the aim's cost.
  stats() {
    const k = this.charging, cur = this.current;
    const held = k >= 0 ? `${cur.abilities[k].name} ${Math.round(this.slots[k].charge * 100)}%` : '';
    const aim = k >= 0 ? `${this.aim.hit ? (this.aim.water ? 'water' : 'ground') : 'air'} ${fmtDist(this.aim.dist)}` : '';
    const live = this.live.length, deforms = this.scars.deforms.length, marks = this.scars.marks.length;
    return {
      power: cur.name, held, charge: k >= 0 ? this.slots[k].charge : 0, aim, live, deforms, marks, casts: this.casts, aimMs: this.aimMs,
      damage: this.damage.stats, particles: this.particles.stats?.(), fx: this.fx.stats?.(), debris: this.debris.stats?.(),
      ms: Object.fromEntries(Object.entries(this.ms).map(([k, v]) => [k, +v.toFixed(2)])),
      text: `${cur.name}${held ? ' · charging ' + held + ' · ' + aim : ''} · ${live} live · ${deforms} ground, ${marks} marks · aim ${this.aimMs.toFixed(2)} ms`,
    };
  }
}

const NO_KEYS = { down: () => false, hit: () => false, up: () => false, lost: () => false };
