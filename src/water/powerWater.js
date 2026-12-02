// The powers on water (docs/briefs/powers.md, part D): rings racing out from every strike, the sea
// parted along a cut for a few seconds (water boiling where heat lies on it is the damage map's:
// the ground's shader reads its heat on water as foam). Water is the ground's own surface, so the
// rings and the parted stretches are worked out by the ground's VERTEX shader (terrainMaterial.js:
// the surface lifted and dropped, its slope and the stretch handed to the pixels), from uniforms
// written here once a frame; and by the same rule on the CPU (heightAt, partAt, atPlace), so that
// what swims and walks rides the drawn surface.
//
// A RING ({ at, energy (m: the first crest's height), speed (m/s) }): its front races out at
// `speed`; behind the front a train of a few crests, the first the tallest, each of length
// L = 3 + 0.05 r when the front is r from the middle (a ring grows longer waves as it spreads), never
// taller than a tenth of L (a steeper wave would have broken), its height falling as the ring
// spreads (as the square root of R0 / (R0 + r)) and with time (LIFE). Where the mesh's vertices are
// too far apart to carry a wave (more than L / 6) it is left out (none from L / 3): no ring is
// drawn as a stair of facets.
// A PARTED STRETCH ({ a, b, halfWidth m, life s }): the water along the line from a to b drawn
// away to its bed, coming in over a fraction of a second and flowing back over the last seconds.
import * as THREE from 'three';

export const WATER_FX = Object.freeze({ RINGS: 4, PARTS: 2, POOL: 16, R0: 12, LIFE: 45, MIN: 0.01, FAR: 30000 });

// Shared by reference (terrainMaterial.js spreads them); written once a frame by PowerWater.update.
export const POWER_WATER_UNIFORMS = {
  // a ring: (centre - camera, planet axes m; the front's radius m), (its height now m, 0, 0, 0); radius 0: none
  uPowerRing: { value: Array.from({ length: 2 * WATER_FX.RINGS }, () => new THREE.Vector4()) },
  // a stretch: (a - camera; half width m), (b - camera; the share of its water drawn away now, 0..1)
  uPowerPart: { value: Array.from({ length: 2 * WATER_FX.PARTS }, () => new THREE.Vector4()) },
  // x: 1 while any ring or stretch lives (the ground's vertices ask nothing of them otherwise)
  uPowerWater: { value: new THREE.Vector4() },
};

export const POWER_WATER_GLSL = /* glsl */`
#ifndef POWER_WATER
#define POWER_WATER
uniform vec4 uPowerRing[${2 * WATER_FX.RINGS}];
uniform vec4 uPowerPart[${2 * WATER_FX.PARTS}];
uniform vec4 uPowerWater;
// The rings at a camera-relative place on the water (up: the vertical there; spacing: metres
// between the mesh's vertices there): x the lift (m), yzw the surface's slope there (planet axes,
// metres a metre: its gradient along the ground).
vec4 powerRings(vec3 rel, vec3 up, float spacing) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${WATER_FX.RINGS}; i++) {
    vec4 c = uPowerRing[2 * i];
    float A = uPowerRing[2 * i + 1].x;
    if (c.w <= 0.0 || A <= 0.0) continue;
    vec3 d = rel - c.xyz;
    d -= up * dot(d, up);
    float dd = length(d), L = 3.0 + 0.05 * c.w, x = c.w - dd;
    if (x <= 0.0 || x >= 6.0 * L) continue;
    float k = (1.0 - smoothstep(L / 6.0, L / 3.0, spacing)) * smoothstep(0.0, L, dd);
    if (k <= 0.0) continue;
    A = min(A, 0.1 * L);
    float q = 0.25 * L, t = clamp(x / q, 0.0, 1.0), s = t * t * (3.0 - 2.0 * t), ds = x < q ? 6.0 * t * (1.0 - t) / q : 0.0;
    float e = exp(-x / (1.5 * L)), E = s * e, dE = (ds - s / (1.5 * L)) * e;
    float ph = 6.2831853 * (x - q) / L, cs = cos(ph), sn = sin(ph);
    float h = A * E * cs, dhdx = A * (dE * cs - E * 6.2831853 / L * sn);
    acc += vec4(h, d * (-dhdx / max(dd, 0.001))) * k;
  }
  return acc;
}
// How much of the water at a camera-relative place the parted stretches have drawn away (0..1).
float powerPart(vec3 rel, vec3 up) {
  float s = 0.0;
  for (int i = 0; i < ${WATER_FX.PARTS}; i++) {
    vec4 a = uPowerPart[2 * i], b = uPowerPart[2 * i + 1];
    if (b.w <= 0.0) continue;
    vec3 ab = b.xyz - a.xyz;
    float t = clamp(dot(rel - a.xyz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    vec3 d = rel - (a.xyz + ab * t);
    d -= up * dot(d, up);
    s = max(s, (1.0 - smoothstep(0.7 * a.w, a.w, length(d))) * b.w);
  }
  return s;
}
#endif
`;

const ringLength = (r) => 3 + 0.05 * r;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// One ring's lift (m) and slope (m a m, outward) at `dd` metres from its middle: the GLSL's rule.
// out: [lift, slope]
export function ringWave(dd, front, height, spacing, out = [0, 0]) {
  const L = ringLength(front), x = front - dd;
  out[0] = 0; out[1] = 0;
  if (!(front > 0) || !(height > 0) || x <= 0 || x >= 6 * L) return out;
  const k = (1 - smooth(L / 6, L / 3, spacing)) * smooth(0, L, dd);
  if (k <= 0) return out;
  const A = Math.min(height, 0.1 * L), q = 0.25 * L, t = Math.min(1, Math.max(0, x / q)), s = t * t * (3 - 2 * t), ds = x < q ? 6 * t * (1 - t) / q : 0;
  const e = Math.exp(-x / (1.5 * L)), E = s * e, dE = (ds - s / (1.5 * L)) * e;
  const ph = 2 * Math.PI * (x - q) / L, cs = Math.cos(ph), sn = Math.sin(ph);
  out[0] = A * E * cs * k; out[1] = -A * (dE * cs - E * 2 * Math.PI / L * sn) * k;
  return out;
}
const _w = [0, 0], _p = [0, 0, 0], _at = { lift: 0, slope: [0, 0, 0], part: 0 };

export class PowerWater {
  constructor() {
    this.rings = []; this.parts = [];
    this.clock = 0; this.cam = [0, 0, 0];
    this.drawn = [];            // the rings in the uniforms this frame: { at, front, height }
    this.drawnParts = [];       // the stretches: { a, b, halfWidth, share }
    this.out = false;
  }

  // The benchmark's cost test: the ground's vertices ask nothing of the rings and stretches while out.
  partOut(out) { this.out = !!out; }

  // { at: [x,y,z] planet m (on the water), energy (m: the first crest's height), speed m/s }
  ring(o) {
    const r = { alive: true, at: [o.at[0], o.at[1], o.at[2]], energy: Math.max(0, o.energy ?? 1), speed: Math.max(0.5, o.speed ?? 12), t0: o.t0 ?? this.clock, front: 0, height: 0, rank: 0 };
    if (this.rings.length >= WATER_FX.POOL) {
      // (the weakest now gives way)
      let k = 0;
      for (let i = 1; i < this.rings.length; i++) if (this._height(this.rings[i]) < this._height(this.rings[k])) k = i;
      this.rings[k].alive = false; this.rings.splice(k, 1);
    }
    this.rings.push(r);
    return r;
  }

  // { a, b: [x,y,z] planet m, halfWidth m, life s }: the water drawn away along a line to its bed
  // fill (m/s): instead, a cut filling from a: the water away from the whole line at first, coming in
  // from a toward b at this speed (the stretch drawn away shrinks from its end at a), gone when it reaches b
  part(o) {
    const p = { alive: true, a: [o.a[0], o.a[1], o.a[2]], b: [(o.b || o.a)[0], (o.b || o.a)[1], (o.b || o.a)[2]], halfWidth: Math.max(1, o.halfWidth ?? 30), life: Math.max(0.5, o.life ?? 6), t0: o.t0 ?? this.clock, share: 0 };
    if (o.fill > 0) {
      p.fill = o.fill; p.a0 = p.a.slice(); p.len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
      p.life = p.len / p.fill + 0.5;
    }
    if (this.parts.length >= 4) { this.parts[0].alive = false; this.parts.shift(); }
    this.parts.push(p);
    return p;
  }

  // a ring's front (m from its middle) and height (m) at the clock
  _front(r) { return r.speed * Math.max(0, this.clock - r.t0); }
  _height(r) {
    const age = Math.max(0, this.clock - r.t0), f = r.speed * age;
    return r.energy * Math.sqrt(WATER_FX.R0 / (WATER_FX.R0 + f)) * Math.exp(-age / WATER_FX.LIFE);
  }
  // a stretch's share of its water drawn away at the clock
  _share(p) {
    const age = this.clock - p.t0;
    if (p.fill) {
      // (the front of the water coming in: the stretch drawn away runs from it to b)
      const k = Math.min(1, Math.max(0, age * p.fill / Math.max(1, p.len)));
      for (let i = 0; i < 3; i++) p.a[i] = p.a0[i] + (p.b[i] - p.a0[i]) * k;
      return age < 0 ? 0 : 1 - smooth(0.97, 1, k);
    }
    const rise = Math.min(0.6, 0.15 * p.life), fall = Math.min(4, 0.4 * p.life);
    if (age < 0 || age > p.life) return 0;
    return smooth(0, rise, age) * (1 - smooth(p.life - fall, p.life, age));
  }

  update(dt, cam, clock) {
    this.clock = clock;
    this.cam[0] = cam.x; this.cam[1] = cam.y; this.cam[2] = cam.z;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.front = this._front(r); r.height = this._height(r);
      if (r.height < WATER_FX.MIN || r.front > WATER_FX.FAR) { r.alive = false; this.rings.splice(i, 1); }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.share = this._share(p);
      if (clock - p.t0 > p.life) { p.alive = false; this.parts.splice(i, 1); }
    }
    // the rings most worth drawing from here: the tallest where its front passes, nearest first
    // (picked in place: nothing is made a frame)
    const c = this.cam, drawn = this.drawn;
    drawn.length = 0;
    for (const r of this.rings) {
      if (!(r.front > 0)) continue;
      const d = Math.hypot(r.at[0] - c[0], r.at[1] - c[1], r.at[2] - c[2]), off = Math.abs(d - r.front);
      r.rank = r.height / (1 + (off / Math.max(200, 0.5 * r.front)) ** 2);
      let k = drawn.length;
      if (k < WATER_FX.RINGS) drawn.push(r); else if (r.rank > drawn[k - 1].rank) drawn[--k] = r; else continue;
      for (; k > 0 && drawn[k - 1].rank < drawn[k].rank; k--) { const t = drawn[k - 1]; drawn[k - 1] = drawn[k]; drawn[k] = t; }
    }
    const U = POWER_WATER_UNIFORMS, ru = U.uPowerRing.value, pu = U.uPowerPart.value;
    for (let i = 0; i < WATER_FX.RINGS; i++) {
      const r = drawn[i], a = ru[2 * i], b = ru[2 * i + 1];
      if (!r) { a.set(0, 0, 0, 0); b.set(0, 0, 0, 0); continue; }
      a.set(r.at[0] - c[0], r.at[1] - c[1], r.at[2] - c[2], r.front); b.set(r.height, 0, 0, 0);
    }
    // (the stretches: the newest that are open)
    const parts = this.drawnParts;
    parts.length = 0;
    for (let i = this.parts.length - 1; i >= 0 && parts.length < WATER_FX.PARTS; i--) if (this.parts[i].share > 0) parts.push(this.parts[i]);
    for (let i = 0; i < WATER_FX.PARTS; i++) {
      const p = parts[i], a = pu[2 * i], b = pu[2 * i + 1];
      if (!p) { a.set(0, 0, 0, 0); b.set(0, 0, 0, 0); continue; }
      a.set(p.a[0] - c[0], p.a[1] - c[1], p.a[2] - c[2], p.halfWidth); b.set(p.b[0] - c[0], p.b[1] - c[1], p.b[2] - c[2], p.share);
    }
    U.uPowerWater.value.set(!this.out && (this.drawn.length || this.drawnParts.length) ? 1 : 0, 0, 0, 0);
  }

  // ---- the CPU's twins (the rings and stretches drawn this frame, as the vertex shader has them) ----

  // The rings' lift (m) at a planet place; spacing: the mesh's vertices there (m; a walker's patch: 0.6).
  heightAt(p, spacing = 0.6) { return this.atPlace(p, spacing, _at).lift; }
  // How much of the water at a planet place is drawn away (0..1).
  partAt(p) { return this.atPlace(p, 0.6, _at).part; }
  // Both, and the slope: out { lift (m), slope: [x, y, z] (planet axes), part (0..1) }. The lift is
  // as the vertex shader has it before the shore's share: none where a stretch has drawn the water
  // away; the caller takes min(1, (depth - 0.15) / 1.5) of it, as it does of the waves.
  // (p: [x, y, z] or a THREE.Vector3)
  atPlace(q, spacing = 0.6, out = { lift: 0, slope: [0, 0, 0], part: 0 }) {
    const p = q.isVector3 ? (_p[0] = q.x, _p[1] = q.y, _p[2] = q.z, _p) : q;
    const l = Math.hypot(p[0], p[1], p[2]) || 1, ux = p[0] / l, uy = p[1] / l, uz = p[2] / l;
    out.lift = 0; out.slope[0] = out.slope[1] = out.slope[2] = 0; out.part = 0;
    for (const r of this.drawn) {
      let dx = p[0] - r.at[0], dy = p[1] - r.at[1], dz = p[2] - r.at[2];
      const v = dx * ux + dy * uy + dz * uz; dx -= ux * v; dy -= uy * v; dz -= uz * v;
      const dd = Math.hypot(dx, dy, dz), w = ringWave(dd, r.front, r.height, spacing, _w), k = w[1] / Math.max(dd, 0.001);
      out.lift += w[0]; out.slope[0] += dx * k; out.slope[1] += dy * k; out.slope[2] += dz * k;
    }
    for (const q of this.drawnParts) {
      const bx = q.b[0] - q.a[0], by = q.b[1] - q.a[1], bz = q.b[2] - q.a[2], ax = p[0] - q.a[0], ay = p[1] - q.a[1], az = p[2] - q.a[2];
      const t = Math.min(1, Math.max(0, (ax * bx + ay * by + az * bz) / Math.max(bx * bx + by * by + bz * bz, 1e-6)));
      let dx = ax - bx * t, dy = ay - by * t, dz = az - bz * t;
      const v = dx * ux + dy * uy + dz * uz; dx -= ux * v; dy -= uy * v; dz -= uz * v;
      out.part = Math.max(out.part, (1 - smooth(0.7 * q.halfWidth, q.halfWidth, Math.hypot(dx, dy, dz))) * q.share);
    }
    // (the rings ride on the water there is: where a stretch has drawn it away, none; as the vertex shader has it)
    out.lift *= 1 - out.part; out.slope[0] *= 1 - out.part; out.slope[1] *= 1 - out.part; out.slope[2] *= 1 - out.part;
    return out;
  }

  get active() { return this.rings.length > 0 || this.parts.length > 0; }

  clear() {
    for (const r of this.rings) r.alive = false;
    for (const p of this.parts) p.alive = false;
    this.rings.length = 0; this.parts.length = 0; this.drawn.length = 0; this.drawnParts.length = 0;
    for (const v of POWER_WATER_UNIFORMS.uPowerRing.value) v.set(0, 0, 0, 0);
    for (const v of POWER_WATER_UNIFORMS.uPowerPart.value) v.set(0, 0, 0, 0);
    POWER_WATER_UNIFORMS.uPowerWater.value.set(0, 0, 0, 0);
  }
}
