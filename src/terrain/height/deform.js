// The ground's shape as the powers have left it (docs/briefs/powers.md, sections 3.1 and 6.C): the
// last term of the height function, after the world's own layers and after the sea. One ordered
// list of deformations (the records of powers/scars.js), the same on the page and in every
// worker, so that the patches, their normals and baked shadows, the walker's and the flier's
// ground, the trees, rocks and grass all agree on where the ground now is.
//
//   const op = makeDeform(world);        (heightSource.js appends it after the last layer)
//   op.set(list) / op.add(rec)           the list (add drops the oldest beyond POOL.deform: it springs back)
//   op(c)                                the height function's step: changes c.h, c.water, c.slope, the flow
//   op.prepare / op.release / op.top     as the other regional ops (layers.js)
//   resolveDeform(hs, rec)               once, on the page, before the record is handed on: where the
//                                        sea or a lake floods it (rec.flood) and how deep it goes (rec.low)
//
// The kinds (fields as scars.js lists them; places are planet-fixed metres, [x, y, z] or {x, y, z}):
//   crater  { at, radius, depth, rim }            a bowl with a raised rim: the paraboloid of the
//                                                 crater layer (layers.js), its rim falling off as 1/t^3
//   bowl    { at, radius, depth, rim }            wide and smooth ((1 - t^2)^2), its rim broken by a noise
//   pit     { at, radius, depth }                 steep sided, a flat uneven floor
//   cut     { a, b, width, depth, floor? }        a slot along the great circle from a to b, `width`
//                                                 across (its walls the outer 15 % each side), `depth`
//                                                 under the ground it crosses (or down to the height
//                                                 `floor`, never more than `depth`); its ends rise over
//                                                 max(width, depth / 2)
//   plane   { a, b, span, n, d, shave }           the ground above the plane n . p = d (n a unit vector in
//                                                 the planet's axes, d in metres) shaved down to it,
//                                                 at most `shave` deep, within `span` metres of the
//                                                 line a-b (span is the half-width); square: true (the
//                                                 sword's) cuts only between a and b, not round its ends
//   lattice { at, radius, spacing, width, depth, angle }   two families of gashes `spacing` apart
//                                                 crossing at right angles (turned by `angle` radians
//                                                 from east), inside a disc
//   dry     { pts: [[x,y,z], ...], width }       a river's bed run dry along a line (below where a cut took
//                                                 its water: resolveDeform traces it as rec.dryPts; the
//                                                 powers hand it on as a record of its own); the ground unchanged
//   any:    pond (m): water stands in it at this level (a crater lake); otherwise resolveDeform decides
//
// Rules this keeps:
// - An empty list changes nothing (the op returns at once: bit-identical heights), and a place no
//   deformation reaches is left exactly as it was.
// - Every feature fades its own detail below c.minWL: a crater or a pit narrower than 0.6 minWL is
//   widened to that and made shallower by the square of the ratio, a cut or a gash narrower than
//   0.75 minWL widened and made shallower by the ratio (the volume and the cross-section are kept:
//   coarse patches neither alias a narrow cut nor lose it); widened more than WIDEN times, or
//   shallower than EPS, a feature fades out. A lattice too fine for the patch is its mean.
// - Water (after the sea op, which has forced c.h to a river's, lake's or the sea's surface): a river
//   cut through goes dry over the first 2 m of digging; the sea and a lake keep their surface and
//   deepen (a raise above the surface leaves dry ground); land stays dry (a pit inland, even under
//   the sea's level, is a dry pit) unless the deformation touches still water, when it floods to that
//   water's level where it was dug (rec.flood, from resolveDeform: once, on the page). A cut or a
//   plane that crosses a river is joined to it as to still water: it fills to the river's surface
//   where it crossed, as far along as its banks hold that level (the river runs into it and fills it
//   to where it would spill), and the river's bed below the crossing runs dry for as far as it can be
//   traced (rec.dryPts, a 'dry' record: its water now goes into the cut).
// - c.slope stays continuous (the larger of the old and the profile's own, eased to 0 under water).
// - Floors never below floorOf(world): the air's tables end 300 m under the world's lowest ground
//   (atmosphere.js), the floor stays 150 m above that (FLOOR_MIN on Haven and Earth), so the air needs
//   no change; the terrain's horizon cull takes the deepest floor made (Terrain.deepest).
// - O(local) a sample: a prepared list per patch (prepare/release), spatial hashes of 3-D cells on
//   the datum sphere for everything else (fine and coarse), never a scan of the whole list.
// Pure JavaScript (workers, the page and Node): no three, no DOM.
import { noise3, hash3, smoothstep } from './noise.js';
import { FLOOR_MIN } from '../../powers/powerDefs.js';
import { POOL } from '../../powers/scars.js';

export const KINDS = ['crater', 'bowl', 'pit', 'cut', 'plane', 'lattice', 'dry'];
const CRATER = 0, BOWL = 1, PIT = 2, CUT = 3, PLANE = 4, LATTICE = 5, DRY = 6;
const INFL_C = 2.2, INFL_B = 1.5;          // where a crater's and a bowl's rims have fallen to nothing (radii)
export const WIDEN = 8;                    // a feature is widened at most this many times on coarse patches, then fades out
export const EPS = 0.05;                   // m: a feature made shallower than this by the widening fades out
const WALL = 0.3;                          // a cut's and a gash's walls: this share of the half-width each side
const DRY_M = 2;                           // m of digging over which a river goes dry, and a flooded hollow fills
// One fault put in by the tests (scripts/sword-cut-ground-test.mjs --break <name>), to see their checks fail.
export const DEFORM_FAULT = { on: null };
const PREP_MAX = 24;                       // a patch's prepared list longer than this: the hash instead
const LEVEL_MW = [16, 256];                // m: the details up to which the fine and the middle hash answer

// The deepest any deformation may dig on a world (m above the datum): FLOOR_MIN where the world's
// lowest ground is about 100 m under its datum (Haven, Earth), always 150 to 250 m under the world's
// lowest ground, inside the air's tables (which end 300 m under it).
export function floorOf(world) {
  const lo = world.terrain?.minAltitude ?? 0;
  return Math.min(lo - 150, Math.max(lo - 250, FLOOR_MIN));
}

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
function unit(p) {
  const x = num(p?.[0] ?? p?.x), y = num(p?.[1] ?? p?.y), z = num(p?.[2] ?? p?.z, 1), l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
const lodW = (w, minWL) => (w * 2 <= minWL ? 0 : Math.min(1, w * 2 / minWL - 1));
const dss = (a, b, x) => { if (x <= a || x >= b) return 0; const u = (x - a) / (b - a); return 6 * u * (1 - u) / (b - a); };   // d smoothstep / dx

// A record as a worker gets it: plain numbers and arrays only (positions as arrays).
// (what resolveDeform writes on a record: a terrain worker's answer copies these back, Terrain.resolveAsync)
export const RESOLVED = ['flood', 'low', 'mean', 'dryPts', 'dryW', '_probe'];
const FIELDS = ['kind', 'radius', 'depth', 'rim', 'width', 'floor', 'span', 'd', 'shave', 'spacing', 'angle', 'pond', 'low', 'mean', 'id'];
const p3 = (p) => [num(p[0] ?? p.x), num(p[1] ?? p.y), num(p[2] ?? p.z)];
export function plainDeform(rec) {
  const o = {};
  for (const k of FIELDS) if (rec[k] !== undefined) o[k] = rec[k];
  for (const k of ['at', 'a', 'b', 'n']) if (rec[k] != null) { const p = rec[k]; o[k] = [num(p[0] ?? p.x), num(p[1] ?? p.y), num(p[2] ?? p.z)]; }
  if (rec.flood !== undefined) o.flood = Array.isArray(rec.flood) ? rec.flood.map((s) => s.slice()) : rec.flood;
  if (Array.isArray(rec.pts)) o.pts = rec.pts.map(p3);
  return o;
}

// A record made ready for the per-sample work (numbers in fields, frames worked out); null for a
// kind it does not know or a place that is not a number (a record that would dig at the pole).
const finite = (p) => p != null && [p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z].every((v) => typeof v === 'number' && Number.isFinite(v)) && Math.hypot(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z) > 0;
export function compileDeform(rec, R, floor) {
  const kind = KINDS.indexOf(rec?.kind);
  if (kind < 0) return null;
  if (kind === DRY ? !Array.isArray(rec.pts) || rec.pts.length < 2 || !rec.pts.every(finite) : kind === CUT || kind === PLANE ? !finite(rec.a) || (rec.b != null && !finite(rec.b)) : !finite(rec.at)) return null;
  const it = { rec, kind, R: R, floor, seq: 0, keys: null, reach: null, bb: null, bx: 0, by: 0, bz: 0, raise: 0, flood: null, stretches: null };
  if (kind === DRY) {
    // the line's points on the datum sphere, and a ball round all of them
    const P = rec.pts.map((p) => { const u = unit(p); return [u[0] * R, u[1] * R, u[2] * R]; });
    let mx = 0, my = 0, mz = 0; for (const p of P) { mx += p[0]; my += p[1]; mz += p[2]; }
    mx /= P.length; my /= P.length; mz /= P.length;
    let half = 0; for (const p of P) half = Math.max(half, Math.hypot(p[0] - mx, p[1] - my, p[2] - mz));
    Object.assign(it, { P, mx, my, mz, half, w: Math.max(2, num(rec.width, 20)), dz: 0 });
    it.rmax = it.w;
    return it;
  }
  if (kind === CUT || kind === PLANE) {
    const a = unit(rec.a), b = unit(rec.b ?? rec.a);
    let nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[0] * b[1] - a[1] * b[0];
    const sn = Math.hypot(nx, ny, nz), cs = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (sn < 1e-12) {                       // (a and b together: any great circle through a)
      const k = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      nx = a[1] * k[2] - a[2] * k[1]; ny = a[2] * k[0] - a[0] * k[2]; nz = a[0] * k[1] - a[1] * k[0];
    }
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    Object.assign(it, { ax: a[0], ay: a[1], az: a[2], nx, ny, nz, tx: ny * a[2] - nz * a[1], ty: nz * a[0] - nx * a[2], tz: nx * a[1] - ny * a[0], len: Math.atan2(sn, cs) * R });
    const half = it.len / (2 * R);
    // (the middle of the arc, for a bounding sphere)
    it.mx = (a[0] * Math.cos(half) + it.tx * Math.sin(half)) * R; it.my = (a[1] * Math.cos(half) + it.ty * Math.sin(half)) * R; it.mz = (a[2] * Math.cos(half) + it.tz * Math.sin(half)) * R;
    it.half = it.len / 2;
    if (kind === CUT) {
      it.w = Math.max(0.01, num(rec.width, 10)); it.D = Math.max(0, num(rec.depth, 10)); it.fl = typeof rec.floor === 'number' ? rec.floor : null;
      it.smax = Math.min(WIDEN, Math.max(1, it.D / EPS));
      it.taper = Math.min(it.len / 2, Math.max(it.w, it.D * 0.5));
      it.rmax = it.w / 2 * it.smax;
      it.dz = it.D;
    } else {
      const n = unit(rec.n ?? rec.a);
      it.pnx = n[0]; it.pny = n[1]; it.pnz = n[2]; it.pd = num(rec.d, R); it.span = Math.max(0.5, num(rec.span, 50)); it.shave = Math.max(0, num(rec.shave, 50));
      // (square ends: the sword's planes cut between their two ends and not round them; one whose ends
      // fall together, a blade thrown straight up or down, cuts nothing on the ground and is refused)
      it.sq = !!rec.square;
      if (it.sq && it.len < 0.5) return null;
      it.rmax = it.span; it.dz = it.shave;
    }
    if (Array.isArray(rec.flood)) it.stretches = rec.flood;
  } else {
    const u = unit(rec.at);
    Object.assign(it, { ux: u[0], uy: u[1], uz: u[2], qx: u[0] * R, qy: u[1] * R, qz: u[2] * R });
    it.Rr = Math.max(0.05, num(rec.radius, 10)); it.D = Math.max(0, num(rec.depth, 0));
    const seed = hash3(Math.round(it.qx), Math.round(it.qy), Math.round(it.qz), 7);
    it.o1 = (seed & 1023) / 97.3; it.o2 = ((seed >>> 10) & 1023) / 89.1; it.o3 = ((seed >>> 20) & 1023) / 83.7;
    if (kind === CRATER || kind === BOWL) {
      it.H = Math.max(0, num(rec.rim, kind === CRATER ? 0.06 * it.Rr : 0.04 * it.Rr));
      it.smax = Math.min(WIDEN, Math.sqrt(Math.max(1, (it.D + it.H) / EPS)));
      it.rmax = (kind === CRATER ? INFL_C : INFL_B) * it.Rr * it.smax;
      it.raise = it.H; it.dz = it.D + it.H;
    } else if (kind === PIT) {
      it.smax = Math.min(WIDEN, Math.sqrt(Math.max(1, it.D / EPS)));
      it.rmax = it.Rr * it.smax; it.dz = it.D;
    } else {                                  // lattice
      it.sp = Math.max(0.5, num(rec.spacing, 20)); it.w = Math.min(it.sp * 0.45, Math.max(0.05, num(rec.width, 4)));
      const ang = num(rec.angle, 0);
      // (east and north at the middle, turned by the angle)
      let ex = -u[1], ey = u[0], ez = 0; const el = Math.hypot(ex, ey);
      if (el < 1e-9) { ex = 1; ey = 0; } else { ex /= el; ey /= el; }
      const kx = u[1] * ez - u[2] * ey, ky = u[2] * ex - u[0] * ez, kz = u[0] * ey - u[1] * ex;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      it.e1x = ex * ca + kx * sa; it.e1y = ey * ca + ky * sa; it.e1z = ez * ca + kz * sa;
      it.e2x = -ex * sa + kx * ca; it.e2y = -ey * sa + ky * ca; it.e2z = -ez * sa + kz * ca;
      it.s1 = seed ^ 0x2b1; it.s2 = seed ^ 0x6c3;
      it.rmax = it.Rr; it.dz = it.D;
      it.mean = typeof rec.mean === 'number' ? rec.mean : latticeMean(it);
    }
    if (typeof rec.flood === 'number') it.flood = rec.flood;
  }
  if (typeof rec.pond === 'number') { if (it.stretches == null && (kind === CUT || kind === PLANE)) it.stretches = [[-1e18, 1e18, rec.pond]]; else if (kind !== CUT && kind !== PLANE) it.flood = rec.pond; }
  return it;
}

// A lattice's mean depth (share of its depth) at full detail: each family's values over 32 of its
// lines (64 samples across each spacing), and the mean of the larger of two, one from each family
// (the families cross at right angles: every pair of places along them meets once).
function latticeMean(it) {
  const sp = it.sp, hw = it.w / 2, wall = WALL * hw, N = 32 * 64;
  const fam = (seed) => { const v = []; let sum = 0; for (let i = 0; i < N; i++) { const g = gash((i + 0.5) / 64 * sp, sp, hw, wall, seed).v; if (g > 0) { v.push(g); sum += g; } } v.sort((p, q) => p - q); return { v, sum }; };
  const A = fam(it.s1), B = fam(it.s2), a = A.v, b = B.v;
  // (E[max] = E[a] + E[b] - E[min], and E[min] = the integral over v of P(a > v) P(b > v): a sweep
  // over both sorted lists, where each is a step function)
  let i = 0, j = 0, v = 0, emin = 0;
  while (i < a.length && j < b.length) {
    const next = a[i] < b[j] ? a[i] : b[j];
    emin += (a.length - i) * (b.length - j) * (next - v);
    v = next;
    while (i < a.length && a[i] === v) i++;
    while (j < b.length && b[j] === v) j++;
  }
  return (A.sum + B.sum) / N - emin / (N * N);
}
const _g = { v: 0, dv: 0 };
// One family's gash at a coordinate across its lines: depth share (0..1, times the line's own
// depth: 0.6 to 1 by a hash of its number) and its slope share (per metre).
function gash(X, sp, hw, wall, seed) {
  const i = Math.round(X / sp), dx = Math.abs(X - i * sp);
  if (dx >= hw) { _g.v = 0; _g.dv = 0; return _g; }
  const j = 0.6 + 0.4 * (hash3(i, 17, 3, seed) / 4294967296);
  _g.v = j * (1 - smoothstep(hw - wall, hw, dx)); _g.dv = j * dss(hw - wall, hw, dx);
  return _g;
}

// Metres from a place (unit direction) to the core of a deformation (its middle; a cut's or a
// plane's line), along the datum sphere (chords for the round kinds).
export function distanceTo(it, x, y, z) {
  const R = it.R;
  if (it.kind === DRY) return dryDist(it, x * R, y * R, z * R);
  if (it.kind === CUT || it.kind === PLANE) {
    const sn = x * it.nx + y * it.ny + z * it.nz;
    const across = Math.asin(sn > 1 ? 1 : sn < -1 ? -1 : sn) * R;
    const along = Math.atan2(x * it.tx + y * it.ty + z * it.tz, x * it.ax + y * it.ay + z * it.az) * R;
    const off = along < 0 ? -along : along > it.len ? along - it.len : 0;
    return Math.hypot(off, across);
  }
  const dx = x * R - it.qx, dy = y * R - it.qy, dz = z * R - it.qz;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// m from a datum point to a dry record's line
function dryDist(it, px, py, pz) {
  const P = it.P; let best = Infinity;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], ax = px - a[0], ay = py - a[1], az = pz - a[2];
    const t = Math.min(1, Math.max(0, (ax * bx + ay * by + az * bz) / Math.max(1e-9, bx * bx + by * by + bz * bz)));
    const d = Math.hypot(ax - bx * t, ay - by * t, az - bz * t);
    if (d < best) best = d;
  }
  return best;
}

// How far from its core a deformation changes the ground at any detail up to mw (m): its reach at
// mw, or, where it has faded out by then, the widest it reached before (it.rmax).
export function reachUpTo(it, mw) { const r = reachAt(it, mw); return r > 0 ? r : it.rmax; }

// How far from its core a deformation changes the ground on a patch of this detail (m; 0: not at
// all there, it has faded out). The widest it ever reaches is it.rmax.
export function reachAt(it, minWL) {
  switch (it.kind) {
    case CRATER: case BOWL: case PIT: {
      const Re = Math.max(it.Rr, 0.6 * minWL);
      if (Re / it.Rr >= it.smax) return 0;
      return Re * (it.kind === CRATER ? INFL_C : it.kind === BOWL ? INFL_B : 1);
    }
    case CUT: { const hw = Math.max(it.w, 0.75 * minWL) / 2; return hw * 2 / it.w >= it.smax ? 0 : hw; }
    case PLANE: return it.span;
    case DRY: return it.w;
    default: return it.Rr;
  }
}

// --- one deformation at one place --------------------------------------------------------------
// The new bed (m above the datum) where the ground's bed is `bed`, at the unit direction (x, y, z)
// (datum point px, py, pz), for patches of detail mw. out.dv: the profile's slope (tan) there;
// out.tilt/out.k: a plane's tilt and how much the place takes it; out.hit: it reaches here;
// out.fl: the level water floods it to here (-Infinity: none); out.fw: how much of that holds.
const NOFL = -Infinity;
export function bedAfter(it, x, y, z, px, py, pz, bed, mw, out) {
  out.hit = false; out.dv = 0; out.k = 0; out.fl = NOFL; out.fw = 0; out.dry = 0;
  switch (it.kind) {
    case DRY: {
      const ex = px - it.mx, ey = py - it.my, ez = pz - it.mz, lim = it.half + it.w;
      if (ex * ex + ey * ey + ez * ez >= lim * lim) return bed;
      const d = dryDist(it, px, py, pz);
      if (d >= it.w) return bed;
      out.hit = true; out.dry = 1 - smoothstep(0.6 * it.w, it.w, d);
      return bed;
    }
    case CRATER: case BOWL: case PIT: {
      const dx = px - it.qx, dy = py - it.qy, dz = pz - it.qz, d2 = dx * dx + dy * dy + dz * dz;
      const Re = it.Rr > 0.6 * mw ? it.Rr : 0.6 * mw, s = Re / it.Rr;
      if (s >= it.smax) return bed;
      const infl = Re * (it.kind === CRATER ? INFL_C : it.kind === BOWL ? INFL_B : 1);
      if (d2 >= infl * infl) return bed;
      const fade = s > it.smax * 0.5 ? 1 - smoothstep(it.smax * 0.5, it.smax, s) : 1, k = fade / (s * s);
      const De = it.D * k, r = Math.sqrt(d2);
      let v = 0, dv = 0;
      if (it.kind === CRATER) {
        const He = it.H * k;
        // (an outline a little out of round: no two craters are circles)
        let t = r / Re; const wl = 0.8 * Re, lw = lodW(wl, mw);
        if (lw > 0) t *= 1 + 0.07 * lw * noise3(dx / wl + it.o1, dy / wl + it.o2, dz / wl + it.o3);
        if (t >= INFL_C) return bed;
        if (t < 1) { v = He - (De + He) * (1 - t * t); dv = (De + He) * 2 * t / Re; }
        else { const fd = 1 - smoothstep(1.25, INFL_C, t), t3 = t * t * t; v = He * fd / t3; dv = (De + He) * 2 * fd / (t3 * t * Re); }
      } else if (it.kind === BOWL) {
        const He = it.H * k, t = r / Re;
        if (t < 1) { const q = 1 - t * t; v = -De * q * q; dv = De * 4 * t * q / Re; }
        if (He > 0 && t > 0.7) {
          // a broken rim: raised in places, gone in others
          const wl = 0.3 * Re, lw = lodW(wl, mw);
          const n = lw > 0 ? lw * noise3(dx / wl + it.o1, dy / wl + it.o2, dz / wl + it.o3) : 0;
          const br = Math.min(1, Math.max(0, 0.45 + 1.4 * n));
          const s1 = smoothstep(0.7, 1, t), s2 = 1 - smoothstep(1, INFL_B, t);
          v += He * br * s1 * s2;
          const d = He * br * Math.abs(dss(0.7, 1, t) * s2 - s1 * dss(1, INFL_B, t)) / Re;
          if (d > dv) dv = d;
        }
      } else {
        const wall = 0.2 * Re;
        if (r >= Re) return bed;
        const p = 1 - smoothstep(Re - wall, Re, r);
        const wl = 0.4 * Re, lw = lodW(wl, mw);
        const n = lw > 0 ? lw * noise3(dx / wl + it.o1, dy / wl + it.o2, dz / wl + it.o3) : 0;
        v = -De * p * (1 + 0.08 * n); dv = De * dss(Re - wall, Re, r);
      }
      out.hit = true; out.dv = dv;
      if (it.flood !== null) { out.fl = it.flood; out.fw = 1; }
      return bed + v;
    }
    case CUT: case PLANE: {
      // (a bounding sphere first: most places are nowhere near)
      const ex = px - it.mx, ey = py - it.my, ez = pz - it.mz, lim = it.half + it.rmax;
      if (ex * ex + ey * ey + ez * ez >= lim * lim) return bed;
      const R = it.R, sn = x * it.nx + y * it.ny + z * it.nz;
      const across = Math.asin(sn > 1 ? 1 : sn < -1 ? -1 : sn) * R, ac = across < 0 ? -across : across;
      const along = Math.atan2(x * it.tx + y * it.ty + z * it.tz, x * it.ax + y * it.ay + z * it.az) * R;
      let next = bed, wide = 0;
      if (it.kind === CUT) {
        const hw = (it.w > 0.75 * mw ? it.w : 0.75 * mw) * 0.5, s = 2 * hw / it.w;
        if (s >= it.smax || ac >= hw || along <= 0 || along >= it.len) return bed;
        const fade = s > it.smax * 0.5 ? 1 - smoothstep(it.smax * 0.5, it.smax, s) : 1;
        const wall = WALL * hw, f = 1 - smoothstep(hw - wall, hw, ac);
        const T = it.taper, g = smoothstep(0, T, along) * smoothstep(0, T, it.len - along);
        let amount = it.D;
        if (it.fl !== null) { const above = bed - it.fl; amount = above <= 0 ? 0 : above < it.D ? above : it.D; }
        amount *= fade / s;
        next = bed - amount * f * g;
        const da = amount * g * dss(hw - wall, hw, ac), dl = amount * f * Math.abs(dss(0, T, along) * smoothstep(0, T, it.len - along) - smoothstep(0, T, along) * dss(0, T, it.len - along));
        out.dv = da > dl ? da : dl;
        wide = hw;
      } else {
        const off = along < 0 ? -along : along > it.len ? along - it.len : 0;
        const soft = Math.min(it.span, Math.max(0.15 * it.span, 0.5 * mw));
        // (square ends, the sword's: nothing beyond the line's two ends but a fade as wide as the
        // patch's detail asks, at most `soft`; round ends: within `span` of the line's ends)
        const endSoft = it.sq ? Math.min(soft, Math.max(1, 0.5 * mw)) : 0;
        if (it.sq ? off >= endSoft : off > 0 && Math.hypot(off, across) >= it.span) return bed;
        const dist = it.sq || off <= 0 ? ac : Math.hypot(off, across);
        if (dist >= it.span) return bed;
        let nu = x * it.pnx + y * it.pny + z * it.pnz;
        if (it.sq && off > 0) {
          // (beyond a square end, in its fade: the plane as it stands at the end, carried on level: a
          // plane falling past its end (the qi's dive) digs nothing there however coarse the patch)
          const th = (along < 0 ? off : -off) / R, c = Math.cos(th), si = Math.sin(th), nn = sn * (1 - c);
          const ex = x * c + (it.ny * z - it.nz * y) * si + it.nx * nn, ey = y * c + (it.nz * x - it.nx * z) * si + it.ny * nn, ez = z * c + (it.nx * y - it.ny * x) * si + it.nz * nn;
          nu = ex * it.pnx + ey * it.pny + ez * it.pnz;
        }
        if (nu < 0.05) return bed;
        const hp = it.pd / nu - R, over = bed - hp;
        if (over <= 0) return bed;
        const wgt = (1 - smoothstep(it.span - soft, it.span, dist)) * (it.sq && off > 0 ? 1 - smoothstep(0, endSoft, off) : 1);
        next = bed - (over < it.shave ? over : it.shave) * wgt;
        // (where shaved, the ground lies as the plane does)
        out.k = Math.min(1, over / 3) * (1 - Math.min(1, Math.max(0, (over - it.shave) / 3))) * wgt;
        out.tilt = Math.sqrt(Math.max(0, 1 - nu * nu)) / nu;
        wide = it.span;
      }
      out.hit = true;
      if (it.stretches) {
        // (flooded where this stretch of it reaches water it does not spill out of; see resolveDeform.
        // Where two meet, the one whose water stands highest here as weighed by its ramp: by the level
        // alone, a neighbour's fading ramp a few mm higher took a whole stretch's place, and the water
        // had a hole 150 m deep where a cleave crossed a river)
        const st = it.stretches, ramp = Math.max(10, wide);
        let best = 0;
        for (let q = 0; q < st.length; q++) {
          const a0 = st[q][0], a1 = st[q][1], o = along < a0 ? a0 - along : along > a1 ? along - a1 : 0;
          if (o >= ramp) continue;
          const w = o > 0 ? 1 - smoothstep(0, ramp, o) : 1, held = (st[q][2] - next) * w;
          if (DEFORM_FAULT.on === 'hole' ? st[q][2] > out.fl || (st[q][2] === out.fl && w > out.fw) : held > best) { best = held; out.fl = st[q][2]; out.fw = w; }
        }
      }
      return next;
    }
    default: {                                   // lattice
      const dx = px - it.qx, dy = py - it.qy, dz = pz - it.qz;
      if (dx * dx + dy * dy + dz * dz >= it.Rr * it.Rr) return bed;
      const X = dx * it.e1x + dy * it.e1y + dz * it.e1z, Y = dx * it.e2x + dy * it.e2y + dz * it.e2z, r = Math.hypot(X, Y);
      if (r >= it.Rr) return bed;
      const band = Math.min(it.Rr, Math.max(1.5 * it.sp, 0.08 * it.Rr, 0.6 * mw)), wd = 1 - smoothstep(it.Rr - band, it.Rr, r);
      // (handed over to the mean as the widening brings the gashes together: from their own width
      // or 0.35 of the spacing, whichever is wider, so a lattice is whole at full detail)
      const we = it.w > 0.75 * mw ? it.w : 0.75 * mw, t0 = Math.max(0.35, it.w / it.sp), t = smoothstep(t0, t0 + 0.3, we / it.sp), M = it.D * it.mean;
      let dig = M, dv = M * dss(it.Rr - band, it.Rr, r);
      if (t < 1) {
        const hw = we / 2, wall = WALL * hw, De = it.D * it.w / we;
        const g1 = gash(X, it.sp, hw, wall, it.s1), v1 = g1.v, d1 = g1.dv;
        const g2 = gash(Y, it.sp, hw, wall, it.s2), v2 = g2.v, d2 = g2.dv;
        dig = M + (De * (v1 > v2 ? v1 : v2) - M) * (1 - t);
        const ds = De * (d1 > d2 ? d1 : d2) * (1 - t) * wd;
        if (ds > dv) dv = ds;
      }
      out.hit = true; out.dv = dv;
      if (it.flood !== null) { out.fl = it.flood; out.fw = 1; }
      return bed - dig * wd;
    }
  }
}

// --- the op -------------------------------------------------------------------------------------
export function makeDeform(world) {
  const R = world.radius, floor = floorOf(world);
  // Three hashes of 3-D cells near the datum sphere, by the detail a place is asked at: up to
  // LEVEL_MW[0] (16 m: patches near the eye, the walker, the trees) cells of 256 m holding each
  // deformation as far as it reaches at that detail; up to LEVEL_MW[1] (256 m) cells of 1 km; beyond
  // that cells of 16 km holding it as far as it ever reaches (widened on the coarsest patches and the
  // far shadow rays). A place is looked up in the one its detail asks of; each holds its
  // deformations in their order. (One level only, a cluster of small craters shared a cell and every
  // sample of a shadow ray went through all of them: a patch's bake took twice as long.)
  const base = Math.max(1, Math.ceil(R / 16384) / 1024), SIZES = [256 * base, 1024 * base, 16384 * base];
  const items = [];                  // compiled, in order
  const maps = [new Map(), new Map(), new Map()];
  let seq = 0, raises = 0;
  const prep = []; let prepN = 0, prepOn = false, prepAll = 0, ppx = 0, ppy = 0, ppz = 0, prho2 = 0, prepMW = Infinity, prepLv = 2;
  const memo = [[NaN, NaN, NaN, null], [NaN, NaN, NaN, null], [NaN, NaN, NaN, null]];      // the cell of each level looked up last
  const o = { hit: false, dv: 0, k: 0, tilt: 0, fl: NOFL, fw: 0 };
  let until = Infinity;              // (the deformations from this one on left out: refineDeform asks the ground as it was before one)
  const key = (ix, iy, iz) => ((ix + 32768) * 65536 + (iy + 32768)) * 65536 + (iz + 32768);
  const levelOf = (mw) => (mw <= LEVEL_MW[0] ? 0 : mw <= LEVEL_MW[1] ? 1 : 2);

  // Every cell (of size S, in map M) near the datum sphere that a ball (centre metres, radius) meets.
  const ball = (it, cx, cy, cz, rad, M, S, keys) => {
    const x0 = Math.floor((cx - rad) / S), x1 = Math.floor((cx + rad) / S);
    const y0 = Math.floor((cy - rad) / S), y1 = Math.floor((cy + rad) / S);
    const z0 = Math.floor((cz - rad) / S), z1 = Math.floor((cz + rad) / S);
    const near = 0.87 * S, r2 = rad * rad;
    for (let ix = x0; ix <= x1; ix++) {
      const bx = Math.max(ix * S, Math.min(cx, (ix + 1) * S)) - cx, mxc = (ix + 0.5) * S;
      for (let iy = y0; iy <= y1; iy++) {
        const by = Math.max(iy * S, Math.min(cy, (iy + 1) * S)) - cy, myc = (iy + 0.5) * S;
        if (bx * bx + by * by > r2) continue;
        for (let iz = z0; iz <= z1; iz++) {
          const bz = Math.max(iz * S, Math.min(cz, (iz + 1) * S)) - cz;
          if (bx * bx + by * by + bz * bz > r2) continue;
          const mzc = (iz + 0.5) * S, rc = Math.sqrt(mxc * mxc + myc * myc + mzc * mzc);
          if (Math.abs(rc - R) > near) continue;          // (no point of the datum sphere in it)
          const k = key(ix, iy, iz);
          let arr = M.get(k);
          if (!arr) { arr = []; M.set(k, arr); }
          if (arr[arr.length - 1] !== it) { arr.push(it); keys.push(k); }
        }
      }
    }
  };
  const cover = (it, rad, M, S, keys) => {
    if (it.kind === DRY) {
      // (balls along the line, at most S / 2 apart)
      for (let i = 0; i + 1 < it.P.length; i++) {
        const a = it.P[i], b = it.P[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (S / 2)));
        for (let k = 0; k <= n; k++) ball(it, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, a[2] + (b[2] - a[2]) * k / n, rad + S / 4 + 1, M, S, keys);
      }
    } else if (it.kind === CUT || it.kind === PLANE) {
      // (balls along the arc, d apart and d / 2 wider than the reach, so that they cover between them:
      // d is S / 2, or the reach itself for a wide record. At S / 2 a band 1.7 km wide was some forty balls
      // each as wide as the band, the same cells over and over: 5 to 11 ms in the frame it was cut)
      const d = Math.max(S / 2, Math.min(rad, 4 * S)), steps = Math.max(1, Math.ceil(it.len / d));
      for (let i = 0; i <= steps; i++) {
        const t = it.len * i / steps / R, c = Math.cos(t), s = Math.sin(t);
        ball(it, (it.ax * c + it.tx * s) * R, (it.ay * c + it.ty * s) * R, (it.az * c + it.tz * s) * R, rad + it.len / steps / 2 + 1, M, S, keys);
      }
    } else ball(it, it.qx, it.qy, it.qz, rad + 1, M, S, keys);
  };
  const insert = (it) => {
    // (how far it reaches at any detail up to each level's: the reach grows with the widening
    // until the feature fades out, then it is nothing there)
    const seg = it.kind === CUT || it.kind === PLANE || it.kind === DRY;
    it.reach = [reachUpTo(it, LEVEL_MW[0]), reachUpTo(it, LEVEL_MW[1]), it.rmax];
    // (a bounding sphere for each level, tried before anything else at a place)
    it.bx = seg ? it.mx : it.qx; it.by = seg ? it.my : it.qy; it.bz = seg ? it.mz : it.qz;
    it.bb = it.reach.map((r) => { const b = r + (seg ? it.half : 0) + 1; return b * b; });
    it.keys = [[], [], []];
    for (let l = 0; l < 3; l++) cover(it, it.reach[l], maps[l], SIZES[l], it.keys[l]);
  };
  const remove = (it) => {
    for (let l = 0; l < 3; l++) for (const k of it.keys[l]) {
      const arr = maps[l].get(k); if (!arr) continue;
      const i = arr.indexOf(it); if (i >= 0) arr.splice(i, 1);
      if (!arr.length) maps[l].delete(k);
    }
    it.keys = null;
    if (it.raise > 0) raises--;
  };
  const forget = () => { for (const m of memo) m[0] = NaN; topKey = NaN; };
  const push = (rec) => {
    const it = compileDeform(rec, R, floor);
    if (!it) return;
    it.seq = seq++;
    items.push(it); insert(it);
    if (it.raise > 0) raises++;
    forget();
  };
  // The deformations a place can be reached by at a level (the live list of its cell).
  const listAt = (px, py, pz, lv) => {
    const S = SIZES[lv], m = memo[lv], ix = Math.floor(px / S), iy = Math.floor(py / S), iz = Math.floor(pz / S);
    if (ix !== m[0] || iy !== m[1] || iz !== m[2]) { m[0] = ix; m[1] = iy; m[2] = iz; m[3] = maps[lv].get(key(ix, iy, iz)) || null; }
    return m[3];
  };

  const fn = (c) => {
    if (items.length === 0) return;
    let list, cnt, lv;
    if (prepOn && c.minWL <= prepMW) {
      const ex = c.px - ppx, ey = c.py - ppy, ez = c.pz - ppz;
      if (ex * ex + ey * ey + ez * ez <= prho2) { list = prep; cnt = prepN; lv = prepLv; }
    }
    if (list === undefined) { lv = levelOf(c.minWL); list = listAt(c.px, c.py, c.pz, lv); cnt = list ? list.length : 0; }
    if (!cnt) return;
    const bed0 = c.h - c.water, mw = c.minWL, px = c.px, py = c.py, pz = c.pz;
    let bed = bed0, sl = c.slope, hit = false, fl = NOFL, fw = 0, held = 0, dried = 0, shaved = 0;
    for (let i = 0; i < cnt; i++) {
      const it = list[i], dx = px - it.bx, dy = py - it.by, dz = pz - it.bz;
      if (it.seq >= until || dx * dx + dy * dy + dz * dz >= it.bb[lv]) continue;
      const was = bed;
      bed = bedAfter(it, c.x, c.y, c.z, px, py, pz, bed, mw, o);
      if (!o.hit) continue;
      hit = true;
      if (it.kind === PLANE) shaved += was - bed;
      if (o.dry > dried) dried = o.dry;
      if (o.dv > sl) sl = o.dv;
      if (o.k > 0) sl += (o.tilt - sl) * o.k;
      // (the water that stands highest over the ground here, weighed by how much of it holds)
      if (o.fw > 0) { const h = (o.fl - bed) * o.fw; if (h > held) { held = h; fl = o.fl; fw = o.fw; } }
    }
    if (!hit) return;
    // (never under the floor; ground that was already lower stays where it was)
    const low = bed0 < floor ? bed0 : floor;
    if (bed < low) { if (shaved > 0) shaved = Math.max(0, shaved - (low - bed)); bed = low; }
    const dug = bed0 - bed;
    // (for the patches' shading: a cut's walls darker toward its floor. Only where walls stand: ground a
    // plane shaved level is open ground under the sky, not a canyon's floor)
    const walled = DEFORM_FAULT.on === 'qi' ? dug : dug - shaved;
    c.dug = walled > 0 ? walled : 0;
    if (c.water > 0) {
      const s = c.h;
      const river = c.flowE !== 0 || c.flowN !== 0 || (c.dem != null && c.dem.rivS < c.dem.rivA);
      if (river) {
        // (a river cut through: its bed dug away, the water runs off down the cut, and the cut fills to
        // the river's level where it holds it (fl); below the crossing its bed runs dry (dried))
        const dry = Math.max(smoothstep(0, DRY_M, dug), dried);
        let w = Math.max(0, s - bed) * (1 - dry);
        if (fl > bed) w = Math.max(w, (fl - bed) * smoothstep(0, DRY_M, dug) * fw);
        c.water = w; c.h = bed + w;
        if (dry > 0) { c.flowE *= 1 - dry; c.flowN *= 1 - dry; }
        // (a bed a 'dry' record has run dry, for what is placed on the ground: bare, as it was under water)
        if (dried > 0 && w <= 0.05 && DEFORM_FAULT.on !== 'bed') c.dried = dried;
      } else { c.water = s > bed ? s - bed : 0; c.h = s > bed ? s : bed; }
    } else {
      c.h = bed;
      if (fl > bed) {
        // (dug next to still water: it floods to that water's level where it was dug)
        const w = (fl - bed) * smoothstep(0, DRY_M, dug) * fw;
        if (w > 0) { c.water = w; c.h = bed + w; }
      }
    }
    // (the slope fades under water, as the sea op has it)
    c.slope = c.water > 0 ? sl * (1 - smoothstep(0, 1, c.water)) : sl;
  };

  // A patch's region: the deformations that can reach it, collected once. mwMax (optional): the
  // coarsest detail it will be asked at (a patch's own): then only what reaches that far at a detail
  // up to that is kept (a fine patch among small craters holds only the few round it), and a place
  // asked at a coarser detail goes to the hash.
  fn.prepare = (px, py, pz, rho, mwMax) => {
    prepN = 0; prepOn = false; prepAll = 0;
    if (!items.length) return;
    const x = px / R, y = py / R, z = pz / R, l = Math.hypot(x, y, z) || 1, tight = mwMax > 0;
    for (const it of items) {
      let r = it.rmax;
      if (tight) r = reachUpTo(it, mwMax);
      if (distanceTo(it, x / l, y / l, z / l) < r + rho * 1.05 + 2) prep[prepN++] = it;
    }
    // (a region so wide that it holds many is better served by the hash's finer cells)
    ppx = px; ppy = py; ppz = pz; prho2 = rho * rho; prepMW = tight ? mwMax : Infinity; prepLv = tight ? levelOf(mwMax) : 2;
    prepOn = prepN <= PREP_MAX; prepAll = prepN;
  };
  fn.release = () => { prepOn = false; prepN = 0; prepAll = 0; prep.length = 0; };
  // Does any deformation change the ground within rho metres of a place (unit direction), on a
  // patch of detail mw? (The terrain asks the same of a patch: Terrain._touches.)
  fn.reaches = (x, y, z, rho, mw) => {
    for (const it of items) { const r = reachAt(it, mw); if (r > 0 && distanceTo(it, x, y, z) < r + rho) return true; }
    return false;
  };

  // The most the rims raise the ground within `reach` metres of a place (for the shadow rays'
  // ceiling: heightSource.ceilingAt). Remembered for the last place's cell of reach / 4.
  let topKey = NaN, topReach = NaN, topVal = 0;
  fn.top = (x, y, z, reach) => {
    if (!raises) return 0;
    const q = Math.max(SIZES[1], reach / 4), k = key(Math.floor(x * R / q), Math.floor(y * R / q), Math.floor(z * R / q));
    if (k === topKey && reach === topReach) return topVal;
    let top = 0;
    for (const it of items) if (it.raise > top && distanceTo(it, x, y, z) < reach + it.rmax + q * 0.87) top = it.raise;
    topKey = k; topReach = reach; topVal = top;
    return top;
  };

  fn.set = (list) => {
    for (const it of items) it.keys = null;
    items.length = 0; for (const m of maps) m.clear(); raises = 0; forget(); fn.release();
    const from = Math.max(0, (list?.length || 0) - POOL.deform);
    for (let i = from; i < (list?.length || 0); i++) push(list[i]);
  };
  // Appends one; beyond the pool the oldest goes (and is returned: its ground springs back).
  fn.add = (rec) => {
    let gone = null;
    if (items.length >= POOL.deform) { const it = items.shift(); remove(it); gone = it.rec; }
    push(rec); fn.release();
    return gone;
  };
  Object.defineProperties(fn, {
    records: { get: () => items.map((it) => it.rec) },
    count: { get: () => items.length },
    prepared: { get: () => prepAll },
    cellCount: { get: () => maps[0].size + maps[1].size + maps[2].size },
  });
  // The ground as it was before this record (its own deformation and every later one left out), or
  // (null) as it is: refineDeform asks a record's line again so.
  fn.until = (rec) => { until = Infinity; if (rec) for (const it of items) if (it.rec === rec) { until = it.seq; break; } };
  fn.floor = floor; fn.sizes = SIZES; fn.levels = LEVEL_MW;
  fn.items = items;                 // (read-only: for the tests)
  fn.listAt = (px, py, pz, mw = 0) => listAt(px, py, pz, levelOf(mw)) || [];     // (for the tests: the live list)
  return fn;
}

// A river followed down its flow from where a cut crossed it ({ x, y, z } a unit direction there, fe,
// fn its flow): the points of its bed, from beyond the cut's own width to where the river ends (no
// water, still water, or DRY_TRACE m): the stretch that runs dry, points 25 m apart. A stream a few
// metres wide that bends away from a step is found again a few metres to either side; each point kept
// is put on the river's middle line (the height source's riverS: how far that is), and w is how far
// from the line the bed reaches (its widest half-width and a margin), for the 'dry' record's width.
const DRY_TRACE = 4000, DRY_STEP = 5, DRY_KEEP = 5;       // m traced at most; m a step; one point in DRY_KEEP kept
const FINE_LEN = 1200, FINE_STEP = 8, FINE_MW = 3;     // m: resolveDeform asks the first FINE_LEN of a line every FINE_STEP at FINE_MW detail
const LIP_OUT = 3;                                     // m outside a cut's lips where the ground beside it is asked
function traceDown(hs, R, r, wide) {
  let x = r.x, y = r.y, z = r.z, fe = r.fe, fn = r.fn, half = 0;
  const pts = [], SIDE = [0, 3, -3, 6, -6, 10, -10];
  const frame = (x, y, z) => { let ex = -y, ey = x; const el = Math.hypot(ex, ey) || 1; ex /= el; ey /= el; return [ex, ey, -z * ey, z * ex, x * ey - y * ex]; };
  const step = (x, y, z, ex, ey, nx, ny, nz, ae, an) => { let qx = x + (ex * ae + nx * an) / R, qy = y + (ey * ae + ny * an) / R, qz = z + (nz * an) / R; const l = Math.hypot(qx, qy, qz); return [qx / l, qy / l, qz / l]; };
  for (let m = 0, k = 0; m < DRY_TRACE; m += DRY_STEP, k++) {
    const f = Math.hypot(fe, fn);
    if (!(f > 0)) break;
    const [ex, ey, nx, ny, nz] = frame(x, y, z), ue = fe / f, un = fn / f;
    // (ahead along the flow, and across it if the stream has bent away)
    let found = null;
    for (const sd of SIDE) {
      const [qx, qy, qz] = step(x, y, z, ex, ey, nx, ny, nz, ue * DRY_STEP - un * sd, un * DRY_STEP + ue * sd);
      const h = hs.height(qx, qy, qz, FINE_MW);
      if (hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0)) { found = [qx, qy, qz, h, hs.flowE, hs.flowN, hs.riverS, hs.riverA]; break; }
      if (hs.waterDepth > 0) { found = null; break; }               // (still water: the river ends in it)
    }
    if (!found) break;
    [x, y, z] = found; fe = found[4]; fn = found[5];
    let h = found[3];
    if (found[7] > half) half = found[7];
    if (m > wide * 0.6 && (pts.length === 0 || k % DRY_KEEP === 0)) {
      // (on the middle line: riverS metres to one side or the other, across the flow)
      const off = found[6];
      if (off > 0.5 && off < 1e6 && DEFORM_FAULT.on !== 'bed') {
        let bestS = off;
        for (const sd of [off, -off]) {
          const [qx, qy, qz] = step(x, y, z, ex, ey, nx, ny, nz, -un * sd, ue * sd), hq = hs.height(qx, qy, qz, FINE_MW);
          if (hs.waterDepth > 0 && hs.riverS < bestS) { bestS = hs.riverS; x = qx; y = qy; z = qz; h = hq; }
        }
      }
      pts.push([x * (R + h), y * (R + h), z * (R + h)]);
    }
  }
  return { pts, w: half + 3 };
}

// The 'dry' records a resolved cut's dryPts make (handed on as records of their own: powers.js), each
// as wide as the river it runs dry: fully dry out to 0.6 of the width from its line.
export function dryRecords(rec, pts = rec.dryPts) {
  return (pts || []).map((p) => {
    const k = (rec.dryPts || []).indexOf(p), w = rec.dryW?.[k];
    return { kind: 'dry', pts: p, width: DEFORM_FAULT.on === 'bed' ? Math.max(20, 0.4 * (rec.width || rec.span || 50)) : Math.max(20, w > 0 ? w / 0.6 : 0.4 * (rec.width || rec.span || 50)) };
  });
}

// --- the water along a cut's or a plane's line (resolveDeform, refineDeform) --------------------------
// The places asked along the line: every FINE_STEP m over its first FINE_LEN m (where a stream a few
// metres wide is still seen), then coarser; ms[i] m along, asked at the detail mws[i]. At each: the
// ground on the middle line before the record and after it, its water, and the ground just outside each
// lip (LIP_OUT m beyond the wall, the water's surface where there is water): the record keeps them
// (rec._probe, on the page only) so that finer water arriving later is asked only where it is finer.
function lineProbe(it, R) {
  const wide = it.kind === CUT ? it.w : it.span * 2;
  const coarse = Math.min(250, Math.max(10, wide)), ms = [], mws = [];
  const fineTo = it.kind === CUT ? Math.min(it.len, FINE_LEN) : 0;      // (a plane's water is asked coarsely: its sides stand over water a cut's narrow line would miss)
  for (let m = 0; m < fineTo; m += FINE_STEP) { ms.push(m); mws.push(FINE_MW); }
  const rest = it.len - fineTo, nc = rest > 0 ? Math.max(1, Math.min(4000, Math.ceil(rest / coarse))) : 0;
  for (let k = 0; k <= nc; k++) { ms.push(fineTo + rest * k / Math.max(1, nc)); mws.push(Math.max(1, Math.min(rest / Math.max(1, nc), wide / 3))); }
  // (kept with the record as long as it lives, up to 512 of them: 4-byte numbers, 26 bytes a place)
  const n = ms.length, F = () => new Float32Array(n);
  return { n, wide, asked: 0, ms: Float32Array.from(ms), mws: Float32Array.from(mws), next: F(), mid: F(), lvl: F().fill(NaN), side: F(), fe: F(), fn: F(), riv: new Uint8Array(n), wz: new Int8Array(n) };
}
const placeOn = (it, R, m) => { const t = m / R, cs = Math.cos(t), sn = Math.sin(t); return [it.ax * cs + it.tx * sn, it.ay * cs + it.ty * sn, it.az * cs + it.tz * sn]; };
function probeAt(hs, it, R, pr, i, o) {
  const [x, y, z] = placeOn(it, R, pr.ms[i]), mw = pr.mws[i];
  const h = hs.height(x, y, z, mw), w = hs.waterDepth, river = w > 0 && (hs.flowE !== 0 || hs.flowN !== 0);
  pr.mid[i] = h; pr.riv[i] = river ? 1 : 0; pr.fe[i] = hs.flowE; pr.fn[i] = hs.flowN;
  pr.next[i] = bedAfter(it, x, y, z, x * R, y * R, z * R, h - w, mw, o);
  pr.wz[i] = hs.waterZoomAt ? Math.min(127, hs.waterZoomAt(x, y, z)) : 127;
  // (water on the middle line, a sea, a lake or a river crossed: joined to the cut, its surface the level;
  // and water inside either wall's top, which the cut opens: a sea or a stream its side reaches. Asked
  // at the wall's own scale: a coarse question is a cheap one)
  let lvl = w > 0 ? h : NaN;
  const hw = it.kind === CUT ? it.w / 2 : it.span, mwl = Math.max(mw, 0.25 * hw);
  for (const sd of [1, -1]) {
    const [lx, ly, lz] = across(it, R, x, y, z, sd * hw * (1 - 0.5 * WALL));
    const hl = hs.height(lx, ly, lz, mwl);
    if (hs.waterDepth > 0 && hl > pr.next[i] + 0.05 && !(hl <= lvl) && DEFORM_FAULT.on !== 'shore') lvl = hl;
  }
  pr.lvl[i] = lvl; pr.side[i] = NaN;           // (the ground beside: asked only where water reaches, sideAt)
}
// m across the line from a place on it (a unit direction), toward the record's normal
const across = (it, R, x, y, z, m) => { const a = m / R, ca = Math.cos(a), sa = Math.sin(a); return [x * ca + it.nx * sa, y * ca + it.ny * sa, z * ca + it.nz * sa]; };
// The lowest ground beside the line at a place: on the line (the water's surface where there is water)
// and just outside each lip (LIP_OUT m beyond the wall), where the walls stand. Asked once, when water
// first reaches there.
function sideAt(hs, it, R, pr, j) {
  if (!Number.isNaN(pr.side[j])) return pr.side[j];
  let side = pr.mid[j];
  if (DEFORM_FAULT.on !== 'lip') {
    const [x, y, z] = placeOn(it, R, pr.ms[j]), hw = it.kind === CUT ? it.w / 2 : it.span;
    for (const sd of [1, -1]) { const [lx, ly, lz] = across(it, R, x, y, z, sd * (hw + LIP_OUT)), hl = hs.height(lx, ly, lz, pr.mws[j]); if (hl < side) side = hl; }
    pr.asked += 2;
  }
  return (pr.side[j] = side);
}
// From every run of water along the line (places of water in a row: one river crossed, one sea),
// outward while the dug ground lies under its level and the ground beside the line
// holds it; where the ground beside (on the middle line or outside either lip) is lower than the water,
// it runs out there and the level is that ground's (it fills to where it spills), worked again from the
// run with each lower level until it holds. Stretches of one level, whatever water they came from, are
// one: [from m, to m, level, where along the line its water comes in from].
function solveFlood(hs, it, R, pr) {
  const n = pr.n, { ms, next, lvl } = pr, side = (j) => sideAt(hs, it, R, pr, j);
  const still = (j) => !Number.isNaN(lvl[j]);
  const cover = new Float64Array(n).fill(NaN), src = new Float64Array(n);
  const runs = !(DEFORM_FAULT.on === 'sea' || DEFORM_FAULT.on === 'hole');          // (the fault: every place of water its own source, as before)
  // (from a run at level L: how far its water reaches each way, L lowered where it spills)
  const walk = (r, L) => {
    let lo = r.i0, hi = r.i1;
    for (let pass = 0; pass < 8; pass++) {
      const was = L;
      if (DEFORM_FAULT.on !== 'ridge') { lo = r.i0; hi = r.i1; }
      for (let j = r.i0; j <= r.i1; j++) { const sd = side(j); if (sd < L - 0.5) L = Math.max(next[j], sd); }
      for (const dir of [-1, 1]) for (let j = (dir < 0 ? r.i0 : r.i1) + dir; j >= 0 && j < n; j += dir) {
        if (still(j) && Math.abs(lvl[j] - L) < 0.5) break;      // (the same water: it goes on from there)
        if (!(next[j] < L)) break;
        { const sd = side(j); if (sd < L - 0.5) L = Math.max(next[j], sd); }
        if (dir < 0) lo = Math.min(lo, j); else hi = Math.max(hi, j);
      }
      if (L === was) break;
    }
    r.L = L; r.lo = lo; r.hi = hi;
  };
  const list = [];
  for (let i = 0; i < n; i++) {
    if (!still(i)) continue;
    // (a run: the places of water in a row, one water whatever their levels (a river's surface falls
    // across a crossing, and a cut's lips reach it up and down stream): it stands at the lowest
    // ground beside it, the rule below)
    let i1 = i; while (runs && i1 + 1 < n && still(i1 + 1)) i1++;
    const r = { i0: i, i1, L: -Infinity, lo: i, hi: i1, from: 0.5 * (ms[i] + ms[i1]) };
    for (let j = i; j <= i1; j++) if (lvl[j] > r.L) r.L = lvl[j];
    walk(r, r.L); list.push(r); i = i1;
  }
  // (water joined along the cut is one water: where two runs' reaches meet, the higher drains to the
  // lower, and its reach is worked again at that level)
  // (the runs are in order along the line: neighbours only, a few rounds)
  for (let round = 0; runs && round <= list.length + 1; round++) {
    let moved = false;
    for (let k = 0; k + 1 < list.length; k++) {
      const A = list[k], B = list[k + 1];
      if (A.hi + 1 < B.lo || Math.abs(A.L - B.L) <= 0.05) continue;
      if (A.L > B.L) walk(A, B.L); else walk(B, A.L);
      moved = true;
    }
    if (!moved) break;
  }
  for (const r of list) for (let j = r.lo; j <= r.hi; j++) if (next[j] < r.L - 0.05 && !(cover[j] >= r.L)) { cover[j] = r.L; src[j] = r.from; }      // (the water's own place too: a river's bed dug there fills; the sea's keeps its own rule)
  const out = [], SAME = DEFORM_FAULT.on === 'sea' || DEFORM_FAULT.on === 'hole' ? 0 : 0.05;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(cover[i])) continue;
    let j = i, top = cover[i], at = src[i];
    while (j + 1 < n && !Number.isNaN(cover[j + 1]) && Math.abs(cover[j + 1] - cover[i]) <= SAME && (SAME > 0 || src[j + 1] === src[i])) { j++; if (cover[j] > top) top = cover[j]; }
    const lo = i > 0 ? 0.5 * (ms[i - 1] + ms[i]) : 0, hi = j + 1 < n ? 0.5 * (ms[j] + ms[j + 1]) : it.len;
    out.push([Math.max(0, lo), Math.min(it.len, hi), top, at]);
    i = j;
  }
  return out.length ? out : null;
}
// The rivers the middle line crosses (the first place of each), for traceDown.
function riversOf(it, R, pr) {
  const out = [];
  for (let i = 0; i < pr.n; i++) {
    if (!pr.riv[i] || (i > 0 && pr.riv[i - 1])) continue;
    const [x, y, z] = placeOn(it, R, pr.ms[i]);
    out.push({ i, x, y, z, fe: pr.fe[i], fn: pr.fn[i] });
  }
  return out;
}

// --- once, on the page, before a record is handed on --------------------------------------------
// Where the deformation lets still water in (rec.flood: for a round kind the level of the sea or
// lake it reaches, or null; for a cut or a plane the stretches along it, [from m, to m, level, from],
// that are joined to such water and hold it), and the lowest floor it makes (rec.low, m). Asked of
// the ground as it is now (the page's height function, every earlier deformation in it), so the
// page, every worker and the world's record handed back later all agree. Records that have both
// are left as they are. (A cut's or a plane's line is asked again where finer water has come since:
// refineDeform.)
export function resolveDeform(hs, rec, world) {
  if (rec.flood !== undefined && rec.low !== undefined) return rec;
  const R = hs.radius, floor = floorOf(world || { terrain: { minAltitude: -100 } });
  const it = compileDeform(rec, R, floor);
  if (!it || it.kind === DRY) { rec.flood = null; rec.low = Infinity; return rec; }
  const o = { hit: false, dv: 0, k: 0, tilt: 0, fl: NOFL, fw: 0 };
  const probe = (x, y, z, mw) => {
    const h = hs.height(x, y, z, mw), w = hs.waterDepth;
    return { h, w, still: w > 0 && hs.flowE === 0 && hs.flowN === 0, river: w > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN, bed: h - w };
  };
  let low = Infinity;
  if (it.kind === CUT || it.kind === PLANE) {
    const pr = lineProbe(it, R);
    for (let i = 0; i < pr.n; i++) { probeAt(hs, it, R, pr, i, o); if (pr.next[i] < low) low = pr.next[i]; }
    // a river crossed: its bed below the crossing runs dry, traced down its flow (rec.dryPts)
    const rivers = riversOf(it, R, pr);
    if (rivers.length && rec.dryPts === undefined) traced(hs, R, rec, rivers, pr.wide);
    rec.flood = typeof rec.pond !== 'number' ? solveFlood(hs, it, R, pr) : null;
    rec._probe = pr;
  } else {
    const rad = it.Rr * (it.kind === CRATER ? 1.15 : 1), mw = Math.max(0.5, rad / 12);
    const ex0 = -it.uy, ey0 = it.ux, el = Math.hypot(ex0, ey0) || 1, ex = el > 1e-9 ? ex0 / el : 1, ey = el > 1e-9 ? ey0 / el : 0;
    const kx = -it.uz * ey, ky = it.uz * ex, kz = it.ux * ey - it.uy * ex;
    let best = null, bestR = Infinity, lowBed = Infinity;
    for (const f of [0, 0.35, 0.7, 1.0]) for (let a = 0; a < (f ? 8 : 1); a++) {
      const ang = a * Math.PI / 4 + f, d = f * rad / R, ca = Math.cos(ang), sa = Math.sin(ang);
      let x = it.ux + (ex * ca + kx * sa) * d, y = it.uy + (ey * ca + ky * sa) * d, z = it.uz + (kz * sa) * d;
      const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
      const p = probe(x, y, z, mw);
      const nb = bedAfter(it, x, y, z, x * R, y * R, z * R, p.bed, 0.5, o);
      if (nb < low) low = nb;
      if (p.bed < lowBed) lowBed = p.bed;
      if (p.still && f < bestR) { best = p.h; bestR = f; }
    }
    // (the deepest it can go: its depth under the lowest ground it was probed at; the probes
    // may fall between a lattice's gashes and beside a crater's deepest point)
    low = Math.min(low, lowBed - it.D * (it.kind === PIT ? 1.1 : 1));
    rec.flood = typeof rec.pond === 'number' ? null : best;
  }
  rec.low = Math.max(floor, low);
  if (it.kind === LATTICE) rec.mean = it.mean;          // (worked out once: the workers and a world's record handed back take it as it is)
  return rec;
}

// The rivers a line crosses traced down their flow (at most two): rec.dryPts (each a run of points) and
// rec.dryW (how far from each run the bed reaches, m). Returns the new runs.
function traced(hs, R, rec, rivers, wide) {
  const tr = rivers.slice(0, 2).map((r) => traceDown(hs, R, r, wide)).filter((t) => t.pts.length > 1);
  rec.dryPts = tr.map((t) => t.pts); rec.dryW = tr.map((t) => t.w);
  return rec.dryPts;
}

// A cut's or a plane's water asked again where finer water has come since it was resolved (on the
// page: a finer ring of rivers and lakes arriving over its line, Terrain.setRing). resolveDeform asks
// the page's water, and beyond the fine ring (some 12 km) the coarser rings have no stream under
// 3 m3/s: a cleave across a brook resolved from afar stayed dry when the traveller came to it, and
// one resolved beside it filled. Only the places along the line where the water now answers from a
// finer ring than it did are asked again (none: nothing is asked, it returns at once), with the
// ground as it was before the record (its own deformation and later ones left out); the rest keep
// what they had. Returns null (not a line, or no probes kept), or { changed: the record's water
// changed (rec.flood, rec.low, and its dryPts if a river is crossed now that was not seen before),
// asked: heights asked, dry: the new 'dry' records to hand on }.
export function refineDeform(hs, rec, world) {
  const pr = rec?._probe;
  if (!pr || typeof rec.pond === 'number' || DEFORM_FAULT.on === 'rings') return null;
  const R = hs.radius, floor = floorOf(world || { terrain: { minAltitude: -100 } });
  const it = compileDeform(rec, R, floor);
  if (!it || (it.kind !== CUT && it.kind !== PLANE) || !hs.waterZoomAt) return null;
  const todo = [];
  for (let i = 0; i < pr.n; i++) { const [x, y, z] = placeOn(it, R, pr.ms[i]); if (hs.waterZoomAt(x, y, z) > pr.wz[i]) todo.push(i); }
  if (!todo.length) return { changed: false, asked: 0, dry: [] };
  const op = hs.deformOp, o = { hit: false, dv: 0, k: 0, tilt: 0, fl: NOFL, fw: 0 };
  const was = JSON.stringify(rec.flood ?? null), hadDry = rec.dryPts;
  let dry = [];
  pr.asked = 0;
  op?.until(rec);
  try {
    for (const i of todo) { probeAt(hs, it, R, pr, i, o); pr.asked += 3; }
    const rivers = riversOf(it, R, pr);
    if (rivers.length && !(hadDry && hadDry.length)) dry = dryRecords(rec, traced(hs, R, rec, rivers, pr.wide));
    rec.flood = solveFlood(hs, it, R, pr);
  } finally { op?.until(null); }
  const asked = pr.asked;
  let low = Infinity; for (let i = 0; i < pr.n; i++) if (pr.next[i] < low) low = pr.next[i];
  rec.low = Math.max(floor, low);
  return { changed: JSON.stringify(rec.flood) !== was || dry.length > 0, asked, dry };
}
