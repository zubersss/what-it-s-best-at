// What the powers do to the trees (docs/briefs/powers.md, sections 3 and 6, part E), one rule for
// every make of a tree: the near meshes and their shadows (life/trees.js, TREE_VERT), the far
// forest (life/farForest.js) and the thrown trees (life/treeDebris.js) all ask the functions here.
//
// - The damage map (powers/damageMap.js, dmgA / dmgB) is read once at a tree's FOOT: every vertex of
//   a tree reads the same texel, so a tree is whole or gone, burnt or not, as one thing.
//     gone   the tree is thrown out of the picture (each tree at a point of its own on a ragged edge)
//     burn   leaves scorched brown at a fire's edge; further in the tree is bare (its season's rule for
//            leaves off, every make: life/season.js) with bark and twigs charred, no flowers, its
//            shadow thinned as a bare tree's is; while the place is hot its wood glows (embers)
//     lean   the whole tree turned about its foot toward the map's lean, out to lying on the ground
//     cut    everything above the cut's height over the foot thrown away, at a clean edge
// - The powers' winds (powers/gusts.js, gustAt) bend a tree: a turn about its foot that grows with the
//   height up the tree (a stem that bows, never a shear that stretches it).
//
// Written so that scripts/lib/glslRun.mjs can run it in Node (no out parameters, no attributes):
// scripts/trees-damage-test.mjs runs this very text against the JS twins below.
import { DAMAGE_UNIFORMS } from '../powers/damageMap.js';
import { GUST_UNIFORMS, GUSTS } from '../powers/gusts.js';

// The most a tree is turned (rad): laid over by the map (its crown resting on the ground), and in all.
export const LEAN_MAX = 1.42, TILT_MAX = 1.45;
// A tree stands whole while it is cut no lower than this share of its height (0.9 of its pictures'
// top, which stand 1.1 of its height: the far forest's rule) and laid over by less than 0.6 rad:
// only such a tree has a crown's top and a solid make, near and far (treeStands below). Two rules
// once (0.85 of its height near, 0.99 far): a tree cut in between was a solid inside the 240 m line
// and its pictures beyond it.
export const STAND_CUT = 0.99, STAND_LEAN = 0.6;
// A burnt tree's bark and twigs, and leaves scorched at a fire's edge (colours as the species' are given).
export const CHAR = [0.03, 0.026, 0.024], SCORCH = [0.13, 0.06, 0.018];

// The colour of glowing wood for an amount of embers (0..1): radiance, as the rest of a lit
// surface is before uExposure. Both fragment shaders of the trees ask it (one colour near and far).
export const EMBER_GLSL = /* glsl */`
vec3 emberColour(float e) { return vec3(1.0, 0.32, 0.07) * (0.09 * e); }`;

export const TREE_POWER_GLSL = /* glsl */`
uniform vec4 uPowerTrees;      // x: 1 the near trees read the powers' winds, w: 1 they read the damage map (each only on a frame something of the powers comes within their reach: Trees._powersRead); y: 1 the far trees bend in the winds (the governor's power-trees), z: 1 burnt wood glows while hot
${EMBER_GLSL}
// whether a tree stands whole (cut: m up the tree, -1 none; h: its height; lean: its turn laid over):
// only such a tree has a crown's top and a solid make (near and far: the one rule, STAND_CUT)
bool treeStands(float cut, float h, vec3 lean) { return (cut < 0.0 || cut > ${STAND_CUT.toFixed(3)} * h) && dot(lean, lean) < ${(STAND_LEAN * STAND_LEAN).toFixed(3)}; }
// v turned about the axis up x t by |t| radians: t lies along the ground, toward where the top goes
vec3 tiltTurn(vec3 v, vec3 t, vec3 up) {
  float a = length(t);
  if (a < 1e-5) return v;
  vec3 k = cross(up, t) / a;
  float c = cos(a), s = sin(a);
  return v * c + cross(k, v) * s + k * (dot(k, v) * (1.0 - c));
}
// how far (rad) a wind of v m/s along the ground bends a tree: a little at 10, streaming at 35, flat out from 60
float gustBend(float v) { return 1.3 * (1.0 - exp(-v * v / 1225.0)); }
// how burnt a tree is (0..1) where the map's burn is b: each tree at a point of its own, so a fire's edge goes tree by tree
float treeChar(float b, float own) { float t = 0.2 + 0.35 * fract(own * 7.31); return smoothstep(t, t + 0.15, b); }
// whether it is gone (1) where the map's gone is g
float treeGone(float g, float own) { return step(0.3 + 0.4 * fract(own * 13.13), g); }
// leaves scorched at a fire's edge; bark and twigs charred
vec3 scorchLeaf(vec3 c, float b) { return mix(c, vec3(${SCORCH.map((v) => v.toFixed(3)).join(', ')}), smoothstep(0.04, 0.3, b)); }
vec3 charBark(vec3 c, float ch) { return mix(c, vec3(${CHAR.map((v) => v.toFixed(3)).join(', ')}), ch); }
// embers on burnt wood while the place is hot (heat: the map's)
float emberOf(float heat, float ch) { return heat * smoothstep(0.5, 0.9, ch) * uPowerTrees.z; }
// a tree laid over by the map's lean (b: dmgB at its foot): its turn (see tiltTurn), each tree a little its own way
vec3 leanTilt(vec4 b, vec3 up, float own) {
  if (b.z < 0.003) return vec3(0.0);
  vec3 d = dmgLeanDir(b);
  d -= up * dot(d, up);
  float l = length(d);
  if (l < 0.1) return vec3(0.0);
  d /= l;
  float tw = (fract(own * 5.17) - 0.5) * 0.35;
  d = d * cos(tw) + cross(up, d) * sin(tw);
  return d * (min(1.0, b.z * (0.9 + 0.2 * fract(own * 3.71))) * ${LEAN_MAX.toFixed(2)});
}
// the powers' wind on a tree h tall standing at foot (camera-relative): the turn of its top, shuddering
vec3 gustTilt(vec3 foot, vec3 up, float h, float own, float t) {
  vec3 g = gustAt(foot + up * (h * 0.6));
  g -= up * dot(g, up);
  float v = length(g);
  if (v < 0.5) return vec3(0.0);
  return g * (gustBend(v) * (0.86 + 0.14 * sin(t * (2.1 + own) + own * 23.0)) / v);
}
// the turn of a point k of the way up a tree (0 at its foot, 1 at its top): all of the lean, the wind's growing with k
vec3 tiltAt(vec3 lean, vec3 gust, float k) {
  vec3 t = lean + gust * clamp(k, 0.0, 1.0);
  float a = length(t);
  return a > ${TILT_MAX.toFixed(2)} ? t * (${TILT_MAX.toFixed(2)} / a) : t;
}`;

// ---- the same in JavaScript (the CPU's lists, the debris, the tests) ----------------------------

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
export const treeCharJS = (b, own) => { const t = 0.2 + 0.35 * fract(own * 7.31); return smooth(t, t + 0.15, b); };
export const treeGoneJS = (g, own) => (g >= 0.3 + 0.4 * fract(own * 13.13) ? 1 : 0);
export const gustBendJS = (v) => 1.3 * (1 - Math.exp(-v * v / 1225));
export const treeStandsJS = (cut, h, lean) => (cut < 0 || cut > STAND_CUT * h) && (lean ? lean[0] * lean[0] + lean[1] * lean[1] + lean[2] * lean[2] : 0) < STAND_LEAN * STAND_LEAN;
// leanTilt's twin: b the damage map's sample at the foot ({ leanE, leanN, lean }: powers/damageMap.js,
// sample), E and N the map's plane axes (its E, N), up the place's up, own the tree's own number ->
// out [x, y, z], the turn that lays the tree over (as tiltTurn takes it; 0 when it stands)
export function leanTiltJS(b, E, N, up, own, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  if (!(b.lean >= 0.003)) return out;
  let dx = b.leanE * E[0] + b.leanN * N[0], dy = b.leanE * E[1] + b.leanN * N[1], dz = b.leanE * E[2] + b.leanN * N[2];
  const l0 = Math.hypot(dx, dy, dz);
  if (!(l0 > 1e-3)) return out;
  dx /= l0; dy /= l0; dz /= l0;
  const du = dx * up[0] + dy * up[1] + dz * up[2]; dx -= up[0] * du; dy -= up[1] * du; dz -= up[2] * du;
  const l = Math.hypot(dx, dy, dz);
  if (l < 0.1) return out;
  dx /= l; dy /= l; dz /= l;
  const tw = (fract(own * 5.17) - 0.5) * 0.35, c = Math.cos(tw), s = Math.sin(tw);
  const cx = up[1] * dz - up[2] * dy, cy = up[2] * dx - up[0] * dz, cz = up[0] * dy - up[1] * dx;
  const k = Math.min(1, b.lean * (0.9 + 0.2 * fract(own * 3.71))) * Number(LEAN_MAX.toFixed(2));
  out[0] = (dx * c + cx * s) * k; out[1] = (dy * c + cy * s) * k; out[2] = (dz * c + cz * s) * k;
  return out;
}
// lean, gust: [x, y, z] (turns, life/treePowers.js tiltAt); k: how far up the tree
export function tiltAtJS(lean, gust, k, out = [0, 0, 0]) {
  const kk = Math.min(1, Math.max(0, k));
  out[0] = lean[0] + gust[0] * kk; out[1] = lean[1] + gust[1] * kk; out[2] = lean[2] + gust[2] * kk;
  const a = Math.hypot(out[0], out[1], out[2]);
  if (a > TILT_MAX) { out[0] *= TILT_MAX / a; out[1] *= TILT_MAX / a; out[2] *= TILT_MAX / a; }
  return out;
}
// v, t, up: [x, y, z]; out: [x, y, z]
export function tiltTurnJS(v, t, up, out = [0, 0, 0]) {
  const a = Math.hypot(t[0], t[1], t[2]);
  if (a < 1e-5) { out[0] = v[0]; out[1] = v[1]; out[2] = v[2]; return out; }
  const kx = (up[1] * t[2] - up[2] * t[1]) / a, ky = (up[2] * t[0] - up[0] * t[2]) / a, kz = (up[0] * t[1] - up[1] * t[0]) / a;
  const c = Math.cos(a), s = Math.sin(a), kv = kx * v[0] + ky * v[1] + kz * v[2];
  const cx = ky * v[2] - kz * v[1], cy = kz * v[0] - kx * v[2], cz = kx * v[1] - ky * v[0];
  out[0] = v[0] * c + cx * s + kx * kv * (1 - c); out[1] = v[1] * c + cy * s + ky * kv * (1 - c); out[2] = v[2] * c + cz * s + kz * kv * (1 - c);
  return out;
}

// Whether the powers can turn any tree now: anything drawn in the damage map, or a gust blowing.
// (Read where it is needed, in the frame it is needed: the gusts are written after the trees'
// update. Trees.fineCount asks it when the shadow pass draws the fine tile.)
export function powersOnTrees() {
  if (DAMAGE_UNIFORMS.uDmgO.value.w > 0.5) return true;
  const u = GUST_UNIFORMS.uGust.value;
  for (let i = 0; i < GUSTS; i++) if (u[2 * i + 1].w !== 0) return true;
  return false;
}
// Whether a gust reaches a sphere (centre from the camera [x, y, z], radius m) now.
export function gustNear(rel, r) {
  const u = GUST_UNIFORMS.uGust.value;
  for (let i = 0; i < GUSTS; i++) {
    const a = u[2 * i], b = u[2 * i + 1];
    if (b.w !== 0 && Math.hypot(rel[0] - a.x, rel[1] - a.y, rel[2] - a.z) < r + a.w) return true;
  }
  return false;
}

// How far (m) any vertex of a tree can be from its trunk's line once the powers may turn it (see
// life/trees.js treeReach for the upright rule): a turn about the foot keeps every vertex as far
// from the foot as it was, and the foot is on the trunk's line, so the sphere round the foot that
// holds the upright tree and its sway holds the turned tree. b: castBound of the mesh.
export const treeReachTurned = (b, h, crown, W, upright) => Math.max(upright, Math.hypot(h * Math.max(b.hi, -b.lo), h * b.r * crown) + upright - h * b.r * crown);

// ---- the trees taken out one by one (uprooted, thrown) -----------------------------------------
// A world's record of the sites whose tree is gone, by its foot (planet m): the lists and the far
// tiles leave them out whenever they are made again (a tree is worked out again from the rule each
// time it is asked for, and would come back standing). A site is kept by its DIRECTION from the
// world's middle (its foot carried to the radius R along it): a power that reshapes the ground there
// puts the same site back on the new ground, metres higher or lower, and by its foot in space the
// record lost it (a fireball's thrown trees stood again, charred, in its crater). A spatial hash:
// cells of 16 m, a site found within half a metre along the ground (sites are at least 2.1 m apart).
const CELL = 16;
const cellOf = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
// (and cells of 512 m, for "is anything near here at all": a block or a tile asks before its trees do)
const COARSE = 512;
export class SiteSet {
  // R: the radius the sites are measured at (m; the world's: 0 takes the first site's)
  constructor(R = 0) { this.R = R; this.cells = new Map(); this.coarse = new Set(); this.size = 0; this.serial = 0; this.lo = [Infinity, Infinity, Infinity]; this.hi = [-Infinity, -Infinity, -Infinity]; }
  // (how far along its direction a place is carried to lie at R)
  _k(x, y, z) { return this.R / (Math.sqrt(x * x + y * y + z * z) || 1); }
  add(p) {
    if (!this.R) this.R = Math.hypot(p[0], p[1], p[2]) || 1;
    if (this.has(p[0], p[1], p[2])) return false;
    const k = this._k(p[0], p[1], p[2]), x = p[0] * k, y = p[1] * k, z = p[2] * k;
    const key = cellOf(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL));
    let c = this.cells.get(key); if (!c) this.cells.set(key, c = []);
    c.push(x, y, z); this.size++; this.serial++;
    this.coarse.add(cellOf(Math.floor(x / COARSE), Math.floor(y / COARSE), Math.floor(z / COARSE)));
    this.lo[0] = Math.min(this.lo[0], x); this.lo[1] = Math.min(this.lo[1], y); this.lo[2] = Math.min(this.lo[2], z);
    this.hi[0] = Math.max(this.hi[0], x); this.hi[1] = Math.max(this.hi[1], y); this.hi[2] = Math.max(this.hi[2], z);
    return true;
  }
  has(x0, y0, z0) {
    if (!this.size) return false;
    const k = this._k(x0, y0, z0), x = x0 * k, y = y0 * k, z = z0 * k;
    // (every cell within the half metre: a foot just over a cell's edge is found from either side)
    const x1 = Math.floor((x - 0.5) / CELL), x2 = Math.floor((x + 0.5) / CELL), y1 = Math.floor((y - 0.5) / CELL), y2 = Math.floor((y + 0.5) / CELL), z1 = Math.floor((z - 0.5) / CELL), z2 = Math.floor((z + 0.5) / CELL);
    for (let i = x1; i <= x2; i++) for (let j = y1; j <= y2; j++) for (let q = z1; q <= z2; q++) {
      const c = this.cells.get(cellOf(i, j, q));
      if (!c) continue;
      for (let n = 0; n < c.length; n += 3) if ((c[n] - x) ** 2 + (c[n + 1] - y) ** 2 + (c[n + 2] - z) ** 2 < 0.25) return true;
    }
    return false;
  }
  // whether anything in it can lie within r (m along the ground) of a place (box tests, for skipping a
  // block or a tile whole; the place carried to R as the sites are, r with a margin for the carry)
  near(x0, y0, z0, r0) {
    if (!(this.size > 0)) return false;
    const k = this._k(x0, y0, z0), x = x0 * k, y = y0 * k, z = z0 * k, r = r0 * Math.max(1, k) * 1.02 + 1;
    if (!(x > this.lo[0] - r && x < this.hi[0] + r && y > this.lo[1] - r && y < this.hi[1] + r && z > this.lo[2] - r && z < this.hi[2] + r)) return false;
    const x1 = Math.floor((x - r) / COARSE), x2 = Math.floor((x + r) / COARSE), y1 = Math.floor((y - r) / COARSE), y2 = Math.floor((y + r) / COARSE), z1 = Math.floor((z - r) / COARSE), z2 = Math.floor((z + r) / COARSE);
    for (let i = x1; i <= x2; i++) for (let j = y1; j <= y2; j++) for (let q = z1; q <= z2; q++) if (this.coarse.has(cellOf(i, j, q))) return true;
    return false;
  }
  clear() { this.cells.clear(); this.coarse.clear(); this.size = 0; this.serial++; this.lo = [Infinity, Infinity, Infinity]; this.hi = [-Infinity, -Infinity, -Infinity]; }
}

// ---- shapes on the ground (trees.treesIn) --------------------------------------------------------
// A shape: a disc { at, r }, a ring { at, r0, r1 }, a strip { a, b, r, square? } (along the great circle
// from a to b, as the sword's and the blade's cuts are; round at its ends, or with square: true (the
// sword's) cut off square at a and b) or a sector { at, dir, reach, half } (from at, along
// the ground the way dir points, half radians each side). Places are planet-fixed metres; distances
// are along the ground (on the sphere through the place), whatever the height.
// Returns { test(x, y, z) -> distance from the shape's middle (m) or -1 when outside, at, r (a ball
// round it all) }.
export function shapeOf(s) {
  const kind = s.shape || (s.b ? 'capsule' : s.dir ? 'cone' : s.r0 !== undefined ? 'ring' : 'disc');
  const unit = (p) => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l, l]; };
  if (kind === 'capsule') {
    const A = unit(s.a), B = unit(s.b), R = (A[3] + B[3]) / 2;
    let nx = A[1] * B[2] - A[2] * B[1], ny = A[2] * B[0] - A[0] * B[2], nz = A[0] * B[1] - A[1] * B[0];
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const arc = Math.acos(Math.min(1, Math.max(-1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))), half = s.r / R;
    const mid = unit([A[0] + B[0], A[1] + B[1], A[2] + B[2]]);
    // (square: true, the sword's strips: nothing beyond the two ends, and nothing in one of no length)
    const sq = !!s.square;
    if (sq && !(arc * R >= 0.5)) return { at: [mid[0] * R, mid[1] * R, mid[2] * R], r: 0, test: () => -1 };
    return {
      at: [mid[0] * R, mid[1] * R, mid[2] * R], r: R * arc / 2 + s.r + R * (1 - Math.cos(arc / 2)) + 50,
      test(x, y, z) {
        const l = Math.hypot(x, y, z), px = x / l, py = y / l, pz = z / l;
        const across = px * nx + py * ny + pz * nz;
        if (Math.abs(across) > Math.sin(Math.min(1.5, half * 1.01 + 1e-9))) return -1;
        // (along: the angle from A within the plane of the circle)
        const qx = px - nx * across, qy = py - ny * across, qz = pz - nz * across, ql = Math.hypot(qx, qy, qz) || 1;
        const ca = (qx * A[0] + qy * A[1] + qz * A[2]) / ql, sa = ((A[1] * nz - A[2] * ny) * qx + (A[2] * nx - A[0] * nz) * qy + (A[0] * ny - A[1] * nx) * qz) / ql;
        let along = Math.atan2(-sa, ca);
        let d;
        if (along >= 0 && along <= arc) d = Math.abs(Math.asin(Math.max(-1, Math.min(1, across)))) * R;
        else if (sq) return -1;
        else {
          const e = along < 0 ? A : B; d = Math.acos(Math.min(1, Math.max(-1, px * e[0] + py * e[1] + pz * e[2]))) * R;
        }
        return d <= s.r ? Math.abs(along - arc / 2) * R : -1;
      },
    };
  }
  const C = unit(s.at), R = C[3];
  if (kind === 'cone') {
    // (dir along the ground at `at`)
    const dd = s.dir[0] * C[0] + s.dir[1] * C[1] + s.dir[2] * C[2];
    let fx = s.dir[0] - C[0] * dd, fy = s.dir[1] - C[1] * dd, fz = s.dir[2] - C[2] * dd; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    const cosH = Math.cos(s.half), reach = s.reach;
    return {
      at: s.at, r: reach + 50,
      test(x, y, z) {
        const dx = x - s.at[0], dy = y - s.at[1], dz = z - s.at[2], up = dx * C[0] + dy * C[1] + dz * C[2];
        const hx = dx - C[0] * up, hy = dy - C[1] * up, hz = dz - C[2] * up, d = Math.hypot(hx, hy, hz);
        if (d > reach) return -1;
        if (d < 1e-3) return 0;
        return (hx * fx + hy * fy + hz * fz) / d >= cosH ? d : -1;
      },
    };
  }
  const r0 = kind === 'ring' ? s.r0 : 0, r1 = kind === 'ring' ? s.r1 : s.r;
  return {
    at: s.at, r: r1 + R * (1 - Math.cos(r1 / R)) + 50,
    test(x, y, z) {
      const l = Math.hypot(x, y, z), d = Math.acos(Math.min(1, Math.max(-1, (x * C[0] + y * C[1] + z * C[2]) / l))) * R;
      return d <= r1 && d >= r0 ? d : -1;
    },
  };
}
