// The powers in the sky (docs/briefs/powers.md, part H): holes punched in the clouds, cuts across
// them, clouds diced and swirled, lit from below by fire, and clouds added (a mushroom over a blast,
// a pyrocumulus over a burning wood, a funnel over a tornado, the disc round the singularity) as
// made-up storm cells, so the near march, the surface beyond it, the far shells, the clouds' shadow
// on the land (the shade atlas), the light on the figure (its probe reads the atlas) and the weather
// at the traveller all agree: one list, read by every part of the clouds' one rule.
//
// THE MARKS (sky/skyGlsl.js SKY_DIST: the GLSL and its JS twins):
//   hole     a column round an axis through the world's middle, all the way up: a disc, or a ring
//   cut      a box long along a line, thin across it, as deep as asked (by default through every
//            layer): a sword's cut; a horizontal one (its thin axis up) slices the clouds along a plane
//   lattice  gaps on a square lattice inside a column: the clouds diced into blocks
//   swirl    the clouds' pattern turned round an axis, most at the axis and none at its radius
// Each is placed in the low layer's OWN axes (the steering: weather/sky/steer.js), so it rides away
// with the clouds as they go, at the day's speed and at any rate of the clock; it opens over `grow`
// seconds and closes over the rest of its `life` (a gap narrows and its edge softens: the clouds
// fill it in). Their clock is the powers' own (page time): they close whether or not the game clock
// runs. The list on the GPU holds SKY_DIST.MAX marks; when it is nearly full the oldest closes over
// CLOSE_FAST seconds to make room, and when a new one finds it full the most closed one goes.
//
// THE CLOUDS ADDED: storm cells of the shared shape (weather/sky/cellShape.js) with no rain, packed
// before the field's own storms into the CELL_MAX slots (at most CELLS of them): the march draws them
// near and far, the shade atlas casts their exact shadows, the mid and high shells are cut round them.
// A made cell takes its own tint (smoke dark, a pyrocumulus grey-white), and no gap cuts it. A cell
// rises and widens over `grow`, turns its noise with `spin`, drifts with the low wind (or follows a
// thing on the ground: `follow`), and fades at the end of its life.
//
// THE GLOWS: a fire, a blast lighting the clouds from below (the brightest GLOWS at the eye are drawn:
// the march, the surface, the far shell and the upper shells add them to the cloud's light).
//
// THE WEATHER AT THE TRAVELLER (twinHere, called by the sky system right after the field is asked):
// under a hole no rain falls and the overcast, the storm's darkness (the meter's hold, the grade, the
// sky dome's grey) and the field's covers there are taken by the same gaps (skyKeepJS).
//
// The governor's step 'power-sky' (sky/skySystem.js SKY_SAVINGS): the THIN nearest gaps alone, no
// lattice and no swirl, one glow.
import { SKY_UNIFORMS, SKY_DIST, SKY_DIST_STATE, SKY_MID_H, SKY_HIGH_H, skyToLowJS, skyFromLowJS, skyKeepJS } from './skyGlsl.js';

export const POWER_SKY = Object.freeze({
  CELLS: 4,            // clouds a power makes at once (the first storm-cell slots; the field's storms keep the rest)
  GLOWS: 2,            // glows drawn at once (SKY_UNIFORMS.uSkyGlow) ...
  GLOW_POOL: 8,        // ... of so many alive
  THIN: 3,             // gaps on the GPU under the governor's step 'power-sky' (the nearest; no lattice, no swirl)
  CLOSE_FAST: 6,       // s: a mark ended by an ability without a time closes over this
  CLOSE_ROOM: 15,      // s: the oldest mark closes over this when the list is nearly full (a cut through its pockets, not in a few frames)
  // a hole: its life, how long it takes to open, its soft edge (a share of its radius, within EDGE_MIN..EDGE_MAX m)
  HOLE_LIFE: 90, HOLE_GROW: 2.5, EDGE: 0.12, EDGE_MIN: 60, EDGE_MAX: 900,
  HOLD: 0.3,           // the share of its life a mark stays whole before it begins to close
  // a cut: at least CUT_MIN m wide either side (a narrower gap is less than one step of the march),
  // and the clouds part along it as it lives: CUT_SPREAD of its width more by half its life
  CUT_LIFE: 60, CUT_GROW: 0.6, CUT_MIN: 60, CUT_SPREAD: 0.8, CUT_DEEP: 1e6,
  LATTICE_LIFE: 45, LATTICE_GROW: 1.2,
  // a swirl: it turns at `spin` up to SWIRL_MAX radians, and unwinds over SWIRL_UNWIND s after its life
  // (at most SWIRL_MAX: the surface's search must take shorter steps in a swirl, sky/skyGlsl.js SKY_DIST)
  SWIRL_LIFE: 12, SWIRL_GROW: 2, SWIRL_MAX: 3, SWIRL_UNWIND: 10,
  // a made cloud
  CELL_LIFE: 120, CELL_GROW: 6, CELL_FADE: 0.25, CELL_WIDTH0: 0.35,
  GLOW_LIFE: 4, GLOW_RISE: 0.2,
  SHADE_MOVE: 25,      // m: the marks change by this before the shade atlas is drawn again at once
  CELL_REACH: 200000,  // m: a made cloud farther than this from the traveller is not handed to the shaders (sky/skySystem.js CELL_REACH)
});
const P = POWER_SKY;
const KIND = { hole: 0, cut: 1, lattice: 2, swirl: 3 };
const NONE = Object.freeze([]);

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const easeOut = (x) => { const t = Math.min(1, Math.max(0, x)); return 1 - (1 - t) ** 3; };
const len3 = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => { const l = len3(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const xyz = (v) => (v == null ? null : Array.isArray(v) || ArrayBuffer.isView(v) ? [v[0], v[1], v[2]] : [v.x, v.y, v.z]);
// a level direction at the unit up u: v made level, else east, else x
const levelAt = (u, v) => {
  for (const c of [v, [-u[1], u[0], 0], [1, 0, 0], [0, 1, 0]]) {
    if (!c) continue;
    const k = dot(c, u), l = [c[0] - u[0] * k, c[1] - u[1] * k, c[2] - u[2] * k];
    if (len3(l) > 1e-6) return unit(l);
  }
  return [1, 0, 0];
};
const put4 = (D, o, a, b, c, d) => { D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; };
// v turned by `a` radians round the unit axis u
const turn = (v, u, a) => { const c = Math.cos(a), s = Math.sin(a), k = dot(u, v) * (1 - c), x = cross(u, v); return [v[0] * c + x[0] * s + u[0] * k, v[1] * c + x[1] * s + u[1] * k, v[2] * c + x[2] * s + u[2] * k]; };

// A mark, a made cloud or a glow: what the abilities hold. `alive` until it is gone; end(s) closes it
// over s seconds from now.
class Handle {
  end(s = P.CLOSE_FAST) {
    if (!this.alive) return this;
    s = Math.max(0.05, s);
    if (this.closeFrom == null || this.age < this.closeFrom) { this.closeFrom = this.age; this.closeLen = s * this.k; }
    else this.closeLen = Math.min(this.closeLen, s * this.k);
    // (a made cloud fades from where it is: its fade's length set so that it goes on from its present strength)
    const f = this.fadeLen != null ? Math.min(1, (this.life - this.age) / this.fadeLen) : 1;
    this.life = Math.min(this.life, this.age + s);
    if (this.fadeLen != null) this.fadeLen = (this.life - this.age) / Math.max(f, 1e-3);
    return this;
  }
}

export class PowerSky {
  // sky: the sky system (sky/skySystem.js), which asks this for its cells, its twin at the traveller
  // and its glows; null in a test
  constructor(sky = null) {
    this.sky = sky;
    if (sky) sky.powerSky = this;
    this.marks = []; this.cells = []; this.glows = [];
    this.R = 0; this.clock = 0;
    this._thin = false;             // the governor's step 'power-sky' (also read from the sky system's savings)
    this.packed = [];               // the marks on the GPU this frame, in their slots' order
    this.cellRecords = [];          // the made clouds as the sky system packs them (storm cells' state)
    this.eyeKeep = 1;               // how much of the cloud the marks leave at the traveller's own place (the fog's veil)
    this._sig = []; this._sigNow = []; this._u = SKY_UNIFORMS;
    this._z = { r: 0, r0: 0, edge: 0, L: 0, hw: 0, th: 0, U: 0 };
    this.out = false;               // the benchmark's 'powers' part left out (partOut): nothing reaches the shaders, nothing is forgotten
    this.packedCount = 0;
  }

  setWorld(world) { this.R = world?.radius || 0; this.clear(); }

  // ---- what the abilities call ------------------------------------------------------------------
  // (every place is in planet axes, m; every mark is turned into the low layer's axes here)
  get _q() { return this._u.uCloudSteer.value; }
  _low(p) { return skyToLowJS(this._q, p); }
  _lowDir(v) { return unit(skyToLowJS(this._q, v)); }

  // { at: [x,y,z] planet m (any height: its whole column is cut), radius m, inner? m (a ring: the
  //   hole between inner and radius), edge? m, life? s, grow? s }
  hole(o) {
    const at = xyz(o.at), radius = Math.max(1, o.radius || 0);
    const m = this._mark('hole', o, P.HOLE_LIFE, P.HOLE_GROW);
    m.u = unit(this._low(at)); m.radius = radius; m.inner = Math.max(0, Math.min(o.inner || 0, radius * 0.95));
    m.edge = o.edge ?? Math.min(P.EDGE_MAX, Math.max(P.EDGE_MIN, P.EDGE * radius));
    return this._add(m);
  }
  // { a, b (planet m: the cut's line), n (unit: its thin axis, across the line), halfWidth m, life? s,
  //   grow? s, span? (m: how far it reaches either side of the line within its plane; by default
  //   through every layer), speed? (m/s: it runs from a toward b at this speed; by default all at once) }
  cut(o) {
    const a = xyz(o.a), b = xyz(o.b);
    const m = this._mark('cut', o, P.CUT_LIFE, P.CUT_GROW);
    const aL = this._low(a), bL = this._low(b), l = unit([bL[0] - aL[0], bL[1] - aL[1], bL[2] - aL[2]]);
    // (its thin axis made square to the line; with none given or one along the line, level and across it)
    let n = o.n ? this._lowDir(xyz(o.n)) : null;
    if (n) { const k = dot(n, l); n = [n[0] - l[0] * k, n[1] - l[1] * k, n[2] - l[2] * k]; }
    if (!n || len3(n) < 1e-6) n = cross(unit(aL), l);
    m.aL = aL; m.l = l; m.n = unit(n); m.length = len3([bL[0] - aL[0], bL[1] - aL[1], bL[2] - aL[2]]);
    m.halfWidth = Math.max(P.CUT_MIN, o.halfWidth || 0); m.span = o.span ?? P.CUT_DEEP; m.speed = o.speed || 0; m.delay = Math.max(0, o.delay || 0);
    return this._add(m);
  }
  // { at, radius m (the column diced), period m (a block's side), halfWidth m (of a gap), heading? (planet:
  //   a level direction the lattice's lines run along), edge?, life?, grow? }
  lattice(o) {
    const at = xyz(o.at), m = this._mark('lattice', o, P.LATTICE_LIFE, P.LATTICE_GROW);
    m.u = unit(this._low(at)); m.radius = Math.max(1, o.radius || 0);
    m.e = levelAt(m.u, o.heading ? this._lowDir(xyz(o.heading)) : null);
    m.period = Math.max(50, o.period || 600); m.halfWidth = Math.max(10, o.halfWidth || 0.12 * m.period);
    m.edge = o.edge ?? Math.max(30, 0.5 * m.halfWidth);
    return this._add(m);
  }
  // { at, radius m, spin rad/s (its sign: which way), life? s, grow? s } (not in the brief's stub: the
  // singularity's clouds swirled into a disc; the gravity builder's to call)
  swirl(o) {
    const at = xyz(o.at), m = this._mark('swirl', o, P.SWIRL_LIFE, P.SWIRL_GROW);
    m.u = unit(this._low(at)); m.radius = Math.max(1, o.radius || 0); m.spin = o.spin || 0.5;
    return this._add(m);
  }
  // { at (planet m: its foot's place; its height is base), radius m, base m (over the sea), top m,
  //   spin? rad/s, tint? [r,g,b] (smoke 0.25: dark), life? s, grow? s, drift? (default true: it goes
  //   with the low wind), follow?: () => [x,y,z] (it stands over that each frame), seed? }
  // A cloud added: a mushroom's cap and stem are two, a pyrocumulus one, a funnel one narrow and low.
  cell(o) {
    const at = xyz(o.at), h = this._handle(o, P.CELL_LIFE, P.CELL_GROW);
    h.kind = 'cell';
    h.radius = Math.max(20, o.radius || 500); h.base = o.base ?? 1500; h.top = Math.max(h.base + 200, o.top ?? h.base + 2000);
    h.spin = o.spin || 0; h.tint = o.tint ? [o.tint[0], o.tint[1], o.tint[2]] : [1, 1, 1];
    h.drift = o.drift !== false && !o.follow; h.follow = o.follow || null;
    h.seed = (o.seed ?? Math.floor((h.base * 7919 + h.radius * 104729) % 4294967296)) >>> 0;
    h.at = at; h.lowAt = this._low(at); h.strength = 0; h.fadeLen = Math.max(0.5, P.CELL_FADE * h.life);
    const u = unit(at); h.frame0 = this._lowDir(levelAt(u, null));
    h.moveTo = (p) => { h.at = xyz(p); h.lowAt = this._low(h.at); };
    // (full: the cloud nearest its end goes - never one just made, as the second half of a mushroom)
    if (this.cells.length >= P.CELLS) {
      let w = 0;
      for (let i = 1; i < this.cells.length; i++) if (this.cells[i].life - this.cells[i].age < this.cells[w].life - this.cells[w].age) w = i;
      this.cells[w].alive = false; this.cells.splice(w, 1);
    }
    this.cells.push(h);
    return h;
  }
  // { at, radius m (its reach: where it is down to half), strength (irradiance: 1 is about the Sun's),
  //   colour? [r,g,b], life? s, rise? s, follow?: () => [x,y,z] }: the clouds lit from below near a fire
  glow(o) {
    const h = this._handle(o, P.GLOW_LIFE, 0);
    h.kind = 'glow'; h.at = xyz(o.at); h.radius = Math.max(10, o.radius || 1500); h.strength = o.strength ?? 0.5;
    h.colour = o.colour ? [o.colour[0], o.colour[1], o.colour[2]] : [1, 0.5, 0.2]; h.rise = o.rise ?? P.GLOW_RISE; h.follow = o.follow || null;
    if (this.glows.length >= P.GLOW_POOL) { const g = this.glows.shift(); g.alive = false; }
    this.glows.push(h);
    return h;
  }

  _handle(o, life, grow) {
    const h = new Handle();
    h.alive = true; h.age = 0; h.k = 1; h.closeFrom = null; h.closeLen = 0;
    h.life = Math.max(0.1, o.life ?? life); h.grow = Math.max(0, o.grow ?? grow);
    return h;
  }
  _mark(kind, o, life, grow) {
    const m = this._handle(o, life, grow);
    m.kind = kind;
    // (it stays whole for HOLD of its life, then closes over the rest)
    m.closeFrom = Math.max(m.grow, P.HOLD * m.life); m.closeLen = Math.max(0.05, m.life - m.closeFrom); m.life0 = m.life;
    return m;
  }
  _add(m) {
    const list = this.marks;
    if (list.length >= SKY_DIST.MAX) {
      // (full: the most closed goes, the oldest of equals)
      let w = 0;
      for (let i = 1; i < list.length; i++) if (list[i].k < list[w].k - 1e-6 || (Math.abs(list[i].k - list[w].k) <= 1e-6 && list[i].age > list[w].age)) w = i;
      list[w].alive = false; list.splice(w, 1);
    }
    list.push(m);
    // (nearly full: the oldest that is not closing yet begins to, so that the next finds room)
    if (list.length >= SKY_DIST.MAX - 1) {
      let o = null;
      for (const x of list) if (x !== m && (x.closeFrom == null || x.age < x.closeFrom) && (!o || x.age > o.age)) o = x;
      o?.end(P.CLOSE_ROOM);
    }
    return m;
  }
  // The low cloud's base and top over the traveller (m over the sea; the field's answer), or null.
  lowLayer() { const h = this.sky?.here; return h && h.base > 0 && h.top > h.base ? { base: h.base, top: h.top } : null; }
  // a mark, a cloud or a glow closed over s seconds (the abilities may call this or handle.end)
  end(h, s = P.CLOSE_FAST) { return h?.end?.(s); }

  // ---- once a frame (Powers.update, after the sky's weatherStep and before the picture) ----------
  update(dt, clock, frame) {
    this.clock = clock;
    if (frame?.R) this.R = frame.R;
    dt = Math.max(0, dt || 0);
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.age += dt;
      if (m.closeFrom != null && m.age > m.closeFrom) m.k = Math.max(0, m.k - dt / Math.max(0.05, m.closeLen));
      const gone = m.kind === 'swirl' ? m.age > m.life + P.SWIRL_UNWIND : m.k <= 0 || m.age > m.life;
      if (gone) { m.alive = false; this.marks.splice(i, 1); }
    }
    for (let i = this.cells.length - 1; i >= 0; i--) {
      const c = this.cells[i];
      c.age += dt;
      if (c.age > c.life) { c.alive = false; this.cells.splice(i, 1); }
    }
    for (let i = this.glows.length - 1; i >= 0; i--) {
      const g = this.glows[i];
      g.age += dt;
      if (g.age > g.life) { g.alive = false; this.glows.splice(i, 1); }
    }
    this._pack();
    this._cellsNow();
  }

  // what a mark is now: its numbers as the GPU takes them
  // (one object, written in place: read it before the next mark's)
  _shape(m) {
    const z = this._z, open = m.grow > 0 ? easeOut(m.age / m.grow) : 1, k = m.k, shut = Math.pow(k, 0.7);
    switch (m.kind) {
      case 'hole': z.r = m.radius * open * shut; z.r0 = m.inner * open * shut; z.edge = m.edge + 0.5 * m.radius * (1 - k); break;
      case 'cut':
        z.L = m.speed > 0 ? Math.min(m.length, m.speed * Math.max(0, m.age - (m.delay || 0))) : m.length;
        // (it does not narrow as a whole: it closes in pockets, the cloud flowing back in from its edges;
        // U how far, SKY_DIST's waves: whole while it holds, shut at the end of its life)
        z.hw = m.halfWidth * open * (1 + P.CUT_SPREAD * sstep(0, 0.5 * (m.life0 || m.life), m.age));      // (on the life first asked: an end() that shortens it must not bring the spread on at once)
        z.U = SKY_DIST.CUT_UMAX * Math.pow(1 - k, 2.3);
        break;
      case 'lattice': z.hw = m.halfWidth * open * shut; z.edge = m.edge * (1 + (1 - k)); break;
      case 'swirl': {
        const th = Math.sign(m.spin) * Math.min(Math.abs(m.spin) * Math.min(m.age, m.life), P.SWIRL_MAX);
        z.th = th * (1 - sstep(m.life, m.life + P.SWIRL_UNWIND, m.age)); z.r = m.radius * open;
        break;
      }
    }
    return z;
  }

  // The list into SKY_UNIFORMS (holes, cuts, lattices, swirls), and the shade atlas told when it moved a shadow.
  _pack() {
    const D = this._u.uSkyDist.value, N = this._u.uSkyDistN.value, V = SKY_DIST.VEC4;
    let list = this.out ? NONE : this.marks;
    if (this.thin && !this.out) {
      // (the governor's step: the nearest THIN gaps alone)
      const eye = this.sky?.eye ? unit(this._low(this.sky.eye)) : null;
      list = list.filter((m) => m.kind === 'hole' || m.kind === 'cut');
      if (eye && list.length > P.THIN) list.sort((a, b) => this._near(b, eye) - this._near(a, eye));
      list.length = Math.min(list.length, P.THIN);
    }
    const packed = this.packed;
    packed.length = 0;
    N.fill(0);
    // (a cut that has not begun to run yet, its delay not over, is no gap: it takes no slot)
    for (let kind = 0; kind < 4; kind++) for (const m of list) if (KIND[m.kind] === kind && packed.length < SKY_DIST.MAX && !(m.kind === 'cut' && m.speed > 0 && m.age <= (m.delay || 0))) { packed.push(m); N[kind]++; }
    D.fill(0);
    const sig = this._sigNow, was = this._sig;
    sig.length = 0;
    for (let s = 0; s < packed.length; s++) {
      const m = packed[s], z = this._shape(m), o = s * V * 4;
      if (m.kind === 'hole') {
        put4(D, o, m.u[0], m.u[1], m.u[2], z.r); put4(D, o + 4, z.r0, z.edge, 0, 0);
        sig.push(KIND.hole, z.r, z.r0);
      } else if (m.kind === 'cut') {
        const h = 0.5 * z.L;
        put4(D, o, m.aL[0] + m.l[0] * h, m.aL[1] + m.l[1] * h, m.aL[2] + m.l[2] * h, h);
        const u1 = 1 + z.U;          // (its thin axis's length: 1 + how unevenly it closes)
        put4(D, o + 4, m.n[0] * u1, m.n[1] * u1, m.n[2] * u1, z.hw); put4(D, o + 8, m.l[0], m.l[1], m.l[2], m.span);
        sig.push(KIND.cut, z.L, z.hw);
      } else if (m.kind === 'lattice') {
        put4(D, o, m.u[0], m.u[1], m.u[2], m.radius); put4(D, o + 4, m.e[0], m.e[1], m.e[2], m.period); put4(D, o + 8, z.hw, z.edge, 0, 0);
        sig.push(KIND.lattice, z.hw, m.radius);
      } else {
        put4(D, o, m.u[0], m.u[1], m.u[2], z.r); put4(D, o + 4, z.th, 0, 0, 0);
        sig.push(KIND.swirl, z.r, z.th * z.r);
      }
    }
    this.packedCount = packed.length;
    // the made clouds move shadows too
    for (const c of this.cells) sig.push(-1, c._r || 0, c._top || 0);
    // The shade atlas is drawn again when the list has changed, or a mark has moved a shadow SHADE_MOVE
    // m (each entry is its kind and two sizes in metres: the kinds exactly, the sizes within that).
    let moved = was.length !== sig.length;
    for (let i = 0; !moved && i < sig.length; i++) moved = i % 3 === 0 ? sig[i] !== was[i] : Math.abs(sig[i] - was[i]) > P.SHADE_MOVE;
    if (moved) { was.length = sig.length; for (let i = 0; i < sig.length; i++) was[i] = sig[i]; SKY_DIST_STATE.version++; }
  }
  // how near a mark is to the traveller (the cosine of the angle between their axes; a cut by its middle)
  _near(m, eye) { return m.kind === 'cut' ? dot(unit([m.aL[0] + m.l[0] * 0.5 * m.length, m.aL[1] + m.l[1] * 0.5 * m.length, m.aL[2] + m.l[2] * 0.5 * m.length]), eye) : dot(m.u, eye); }

  // The made clouds as storm cells' state (weather/sky/cellShape.js cellGeometry takes them), in
  // planet axes now: the sky system puts them first into the cells it packs.
  _cellsNow() {
    const out = this.cellRecords, q = this._q;
    out.length = 0;
    if (this.out) return out;
    for (const c of this.cells) {
      if (c.follow) { const p = xyz(c.follow()); if (p) { c.at = p; c.lowAt = this._low(p); } }
      else if (c.drift) c.at = skyFromLowJS(q, c.lowAt, c.at);
      const u = unit(c.at), g = c.grow > 0 ? easeOut(c.age / c.grow) : 1;
      const fade = Math.min(1, (c.life - c.age) / c.fadeLen);
      const strength = Math.max(0, Math.min(1, g * 1.5, fade));
      // (it rises and widens as it grows: a mushroom's cap climbs on its stem)
      const r = c.radius * (P.CELL_WIDTH0 + (1 - P.CELL_WIDTH0) * g), top = c.base + Math.max(200, (c.top - c.base) * (0.25 + 0.75 * g));
      c._r = r; c._top = top; c.strength = strength;
      // (its own axis turned by its spin: the noise turns with it, a vortex with no shader of its own)
      const e = levelAt(u, turn(skyFromLowJS(q, c.frame0), u, c.spin * c.age));
      // (one record a cloud, written in place)
      const rec = c._rec || (c._rec = { power: true, stage: 1.5, rain: 0, dist: 0 });
      rec.x = u[0]; rec.y = u[1]; rec.z = u[2]; rec.radius = r; rec.base = c.base; rec.top = top; rec.strength = strength;
      rec.frame = e; rec.core = 0.6 * r; rec.age = c.age; rec.seed = c.seed; rec.id = -1 - out.length; rec.tint = c.tint;
      out.push(rec);
    }
    return out;
  }

  // ---- what the sky system asks (sky/skySystem.js) --------------------------------------------------
  // The weather at the traveller (field.at()'s answer, in place) under the marks: no rain falls from a
  // hole, and the cover, the overcast and the storm's darkness over the traveller go with the cloud.
  twinHere(here, pos, R) {
    this.eyeKeep = 1;
    if (this.out || !here || !pos || !(R > 0) || this._u.uSkyDistN.value[0] + this._u.uSkyDistN.value[1] + this._u.uSkyDistN.value[2] < 0.5) return here;
    const dist = { uSkyDist: this._u.uSkyDist.value, uSkyDistN: this._u.uSkyDistN.value }, q = this._q;
    const r = len3(pos), up = [pos[0] / r, pos[1] / r, pos[2] / r];
    const at = (h) => skyKeepJS(dist, skyToLowJS(q, [up[0] * (R + h), up[1] * (R + h), up[2] * (R + h)]));
    const base = here.base > 0 ? here.base : here.field?.base || 1500, top = here.top > base ? here.top : base + 1500;
    const low = at(0.5 * (base + top)), mid = at(SKY_MID_H), high = at(SKY_HIGH_H), eye = skyKeepJS(dist, skyToLowJS(q, pos));
    here.rain *= low; here.snow *= low; here.overcast *= low; here.storm *= low; here.fog *= eye;
    const f = here.field;
    if (f) { f.heap *= low; f.sheet *= low; f.rain *= low; f.mid *= mid; f.high *= high; }
    this.eyeKeep = eye;
    return here;
  }

  // Before the picture: the GLOWS brightest at the eye into SKY_UNIFORMS, from the camera.
  beforeScene(rig) {
    const G = this._u.uSkyGlow.value, cam = rig?.pos;
    G.fill(0);
    if (this.out || !cam || !this.glows.length) return;
    // (each glow's light now, and its rank: how bright it is where the eye is; the GLOWS brightest drawn)
    const n = this.thin ? 1 : P.GLOWS;
    for (const g of this.glows) {
      if (g.follow) { const p = xyz(g.follow()); if (p) g.at = p; }
      const k = Math.min(1, g.age / Math.max(1e-3, g.rise)) * Math.min(1, (g.life - g.age) / Math.max(0.05, Math.min(0.5 * g.life, 1.5)));
      const d = Math.hypot(g.at[0] - cam.x, g.at[1] - cam.y, g.at[2] - cam.z);
      g._p = g.strength * Math.max(0, k); g._rank = g._p / (1 + (d / g.radius) ** 2); g._drawn = false;
    }
    for (let i = 0; i < n; i++) {
      let best = null;
      for (const g of this.glows) if (!g._drawn && g._p > 0 && (!best || g._rank > best._rank)) best = g;
      if (!best) break;
      best._drawn = true;
      const o = 8 * i, p = best._p;
      G[o] = best.at[0] - cam.x; G[o + 1] = best.at[1] - cam.y; G[o + 2] = best.at[2] - cam.z; G[o + 3] = best.radius;
      G[o + 4] = best.colour[0] * p; G[o + 5] = best.colour[1] * p; G[o + 6] = best.colour[2] * p; G[o + 7] = 0;
    }
  }

  // ---- the benchmark's part: everything of the powers out (Powers.partOut calls this) ---------------
  partOut(out) { this.out = !!out; this._pack(); this._cellsNow(); }

  // ---- the governor's step 'power-sky' (sky/skySystem.js) --------------------------------------------
  saving(off) { this._thin = !!off; }
  get thin() { return this._thin || !!this.sky?.saving?.has?.('power-sky'); }
  get live() { return this.marks.length > 0 || this.glows.length > 1; }

  get active() { return this.marks.length + this.cells.length + this.glows.length > 0; }

  // Everything ends at once (a bookmark, a world switch: Powers.clearEffects).
  clear() {
    for (const l of [this.marks, this.cells, this.glows]) { for (const h of l) h.alive = false; l.length = 0; }
    this.packed.length = 0; this.cellRecords.length = 0; this.eyeKeep = 1;
    this._u.uSkyDist.value.fill(0); this._u.uSkyDistN.value.fill(0); this._u.uSkyGlow.value.fill(0);
    if (this._sig.length) SKY_DIST_STATE.version++;
    this._sig.length = 0; this.packedCount = 0;
  }
}
