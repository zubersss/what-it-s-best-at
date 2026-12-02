// The record of everything the powers have done to a world (docs/briefs/powers.md, section 3).
// One record, many readers: the height function reads the deformations (terrain/height/deform.js
// through Terrain.deform), the damage map draws the marks (powers/damageMap.js), and the
// abilities only ever write here. Pure JavaScript (no three, no DOM): the page, workers and Node.
//
// Every place is planet-fixed metres from the world's centre ([x, y, z], doubles). Times are on
// the powers' own clock (seconds, Powers.clock): page time, never the game clock.
//
// DEFORMATIONS (the ground's shape), handed unchanged to the deform op; its kinds and fields:
//   { kind: 'crater', at, radius, depth, rim }              a bowl with a raised rim (blasts, impacts)
//   { kind: 'bowl', at, radius, depth, rim }                 wide and smooth, a broken rim (gravity's crush)
//   { kind: 'pit', at, radius, depth }                       steep sided (the uplift's hole, the singularity)
//   { kind: 'cut', a, b, width, depth, floor? }              a slot along a great circle from a to b (sword cuts, gouges)
//   { kind: 'plane', a, b, span, n, d, shave }               ground above a plane (n . p = d) shaved off within
//                                                            `span` of the line a-b, at most `shave` deep (Sword Qi)
//   { kind: 'lattice', at, radius, spacing, width, depth, angle }   crossing gashes inside a disc
// Floors are never below FLOOR_MIN (powerDefs.js).
//
// MARKS (what stands and grows: drawn into the damage map). A shape and its values:
//   shape 'disc'    { at, r }
//   shape 'ring'    { at, r0, r1 }                         an annulus
//   shape 'capsule' { a, b, r }                             a strip
//                                                           (square: true, the sword's: cut off square at a and b)
//   shape 'cone'    { at, dir, reach, half }               a sector on the ground (dir: unit, half: radians)
//   shape 'lattice' { at, r, spacing, width, angle }       crossing lines inside a disc
//   shape 'fire'    made by ignite(): a fire that grows downwind (see fireAt)
//   edge: m of ragged edge (default 2)
//   grow: s for the shape to reach its size from its middle (a ring of wind racing out); default 0
// values (all optional; 0..1 unless said):
//   burn   char and ash on the ground, trees bare and black, grass stubble
//   gone   nothing left standing: trees, grass, flowers and rocks gone, the ground bare earth
//   heat   burning or glowing now; it fades over `cool` seconds after the shape reaches a place
//   cool   s (default 20)
//   cut    m: trees and grass cut at this height over the ground; or cutPlane: { n, d } (planet axes:
//          everything above the plane n . p = d is cut off)
//   lean   { mode: 'out' | 'in' | 'along' | 'swirl', dir?, amount }: trees laid over (1: lying flat),
//          'out' away from the middle, 'in' toward it, 'along' the unit dir, 'swirl' round the middle
//   press  { mode, dir?, amount, heal }: grass pressed flat the same way, rising again over heal s
//   heal   s: the whole mark fades away over this time after its birth (wind's pressed grass); 0 = never
export const POOL = { deform: 512, mark: 2048 };

const len3 = (v) => Math.hypot(v[0], v[1], v[2]);

export class Scars {
  constructor() {
    this.worlds = new Map();
    this.clock = 0;
    this.setWorld('none');
  }

  // Each world keeps its own record; switching back finds it as it was.
  setWorld(id) {
    if (!this.worlds.has(id)) this.worlds.set(id, { deforms: [], marks: [], deformSerial: 0, markSerial: 0, nextId: 1 });
    this.w = this.worlds.get(id);
    this.dirty = [{ all: true }];
  }

  get deforms() { return this.w.deforms; }
  get marks() { return this.w.marks; }
  get deformSerial() { return this.w.deformSerial; }
  get markSerial() { return this.w.markSerial; }

  // The ground's shape. Returns the record (with id and t0), which the caller hands to Terrain.deform.
  deform(rec) {
    const w = this.w;
    const r = { ...rec, id: w.nextId++, t0: this.clock };
    if (w.deforms.length >= POOL.deform) w.deforms.shift();          // (the oldest springs back: 512 of them first)
    w.deforms.push(r); w.deformSerial++;
    return r;
  }

  // A mark on what stands and grows.
  mark(rec) {
    const w = this.w;
    const m = { edge: 2, grow: 0, cool: 20, heal: 0, ...rec, id: w.nextId++, t0: rec.t0 ?? this.clock };
    if (w.marks.length >= POOL.mark) { const old = w.marks.shift(); this.dirty.push(boxOf(old)); }
    w.marks.push(m); w.markSerial++;
    this.dirty.push(boxOf(m, this.clock));
    return m;
  }

  // A fire that spreads downwind from `at`: { at, r0, speed (m/s), max (m), wind (unit, planet axes,
  // along the ground), burnFor (s the front burns at a place), heat }. Its shape at time t is fireAt().
  ignite(rec) {
    return this.mark({ shape: 'fire', burn: 1, heat: 1, cool: rec.burnFor ?? 25, r0: 3, speed: 0.6, max: 80, wind: [0, 0, 0], ...rec });
  }

  // Advances healing and growing marks; anything that changed goes to the dirty list.
  update(clock) {
    const dt = clock - this.clock; this.clock = clock;
    if (dt <= 0) return;
    const w = this.w;
    for (let i = w.marks.length - 1; i >= 0; i--) {
      const m = w.marks[i], age = clock - m.t0;
      if (m.heal > 0 && age > m.heal) { w.marks.splice(i, 1); w.markSerial++; this.dirty.push(boxOf(m)); continue; }
      // (a growing, healing, burning or cooling mark, or one whose press is rising again over its own
      // time, is drawn again now and then: a growing shape (a fire spreading, a ring racing out) twice
      // a second, one that only cools, fades or rises again once a second: over twenty seconds a
      // step a second is not seen, and with the marks of a few big casts alive the map was drawing
      // all the time. Live while it was at the last call, so that a step past its end draws it once
      // more, as it is now)
      const was = age - dt, grows = (m.grow > 0 && was < m.grow + 0.5) || (m.shape === 'fire' && was < liveFor(m) + 0.5);
      const live = grows || m.heal > 0 || (m.heat > 0 && was < liveFor(m) + m.cool) || (m.press?.heal > 0 && was < m.press.heal + 0.5);
      const rate = grows ? 2 : 1;
      if (live && Math.floor(age * rate) !== Math.floor(was * rate)) this.dirty.push(boxOf(m, clock));
    }
  }

  // The places drawn again since the last call ({ at, r } or { all: true }).
  takeDirty() { const d = this.dirty; this.dirty = []; return d; }

  // Every mark whose box reaches a place (for the raster and the abilities).
  marksNear(p, r, out = []) {
    out.length = 0;
    for (const m of this.w.marks) {
      const b = boxOf(m, this.clock);
      const d = Math.hypot(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]);
      if (d < b.r + r) out.push(m);
    }
    return out;
  }

  clear() { const w = this.w; w.deforms.length = 0; w.marks.length = 0; w.deformSerial++; w.markSerial++; this.dirty = [{ all: true }]; }
}

// How long a mark's shape keeps changing (a fire grows to its size, a ring races out).
function liveFor(m) {
  if (m.shape === 'fire') return Math.max(0, (m.max - m.r0) / Math.max(0.01, m.speed));
  return m.grow || 0;
}

// A fire at time t (s on the powers' clock): an ellipse grown from r0 at `speed` up to `max`,
// stretched downwind (its middle carried half the growth downwind, its long half-axis 1.6 times
// its short one at full size). Returns { at, along (unit), a (long half-axis m), b (short), front }
// where `front` (m) is how deep the burning band behind its edge is.
export function fireAt(m, t, out = {}) {
  const age = Math.max(0, t - m.t0);
  const r = Math.min(m.max, m.r0 + m.speed * age), grown = (r - m.r0) / Math.max(1e-6, m.max - m.r0);
  const wl = len3(m.wind), wd = wl > 1e-6 ? [m.wind[0] / wl, m.wind[1] / wl, m.wind[2] / wl] : [0, 0, 0];
  const shift = wl > 1e-6 ? 0.5 * (r - m.r0) : 0;
  out.at = [m.at[0] + wd[0] * shift, m.at[1] + wd[1] * shift, m.at[2] + wd[2] * shift];
  out.along = wd; out.a = r * (1 + 0.6 * grown * (wl > 1e-6 ? 1 : 0)); out.b = r;
  out.front = r >= m.max ? 0 : Math.max(4, 0.12 * r);
  out.growing = r < m.max;
  return out;
}

// A sphere round everything a mark can touch at time t: { at, r }.
export function boxOf(m, t = Infinity) {
  const edge = m.edge || 2;
  switch (m.shape) {
    case 'disc': case 'lattice': return { at: m.at, r: m.r + edge };
    case 'ring': return { at: m.at, r: m.r1 + edge };
    case 'cone': return { at: m.at, r: m.reach + edge };
    case 'capsule': {
      const at = [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2, (m.a[2] + m.b[2]) / 2];
      return { at, r: Math.hypot(m.a[0] - at[0], m.a[1] - at[1], m.a[2] - at[2]) + m.r + edge };
    }
    case 'fire': {
      const f = fireAt(m, Number.isFinite(t) ? t : m.t0 + 1e6);
      return { at: f.at, r: f.a + edge };
    }
    default: return { at: m.at || [0, 0, 0], r: (m.r || 0) + edge };
  }
}
