// The trees' picture, drawn by rule (no outside artwork): sprays of foliage as cut-outs
// (a fir's hanging bough, a pine's burst of needles, twigs of leaves) and every tree
// shape seen whole from the side, for the trees far off. scripts/make-tree-atlas.mjs
// writes it to public/data/tree_atlas.png; scripts/tree-preview.mjs uses it as it is.
//
// Three numbers a pixel: how much of it is covered (the cut-out), a tone (each needle
// and leaf a little lighter or darker than its neighbours), and what it is: 0 a leaf,
// a half a petal (shown only on a tree in flower), 1 wood.
// Everything is drawn nine times too large and averaged down, so edges are soft enough
// to be cut cleanly at any size.
//
// Plain JavaScript with no canvas: it runs in Node.
import { ATLAS_W, ATLAS_H, SPRAY, SPRAY_COLS, SPRAYS, IMP_W, IMP_H, IMP_HALF, IMP_TALL, impostorCell, CROWN, CROWNS, CROWN_OF, CROWN_BARE, crownCell } from './treeAtlasLayout.js';

const WOOD = 2, PETAL = 1;          // what a polygon is (0: a leaf); halved when averaged down

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SS = 3;                       // drawn this many times too large each way

// A cell being drawn: coordinates 0..1, x to the right, y downward.
class Cell {
  constructor(size) { this.n = size * SS; this.size = size; this.cov = new Uint8Array(this.n * this.n); this.tone = new Float32Array(this.n * this.n); this.wood = new Uint8Array(this.n * this.n); this.xf = null; }
  // a convex polygon, filled
  poly(pts, tone, wood = 0) {
    const n = this.n, X = this.xf;
    const P = pts.map(([x, y]) => X ? [(X[0] * x + X[1] * y + X[4]) * n, (X[2] * x + X[3] * y + X[5]) * n] : [x * n, y * n]);
    let y0 = Infinity, y1 = -Infinity; for (const p of P) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    for (let y = Math.max(0, Math.ceil(y0 - 0.5)); y <= Math.min(n - 1, Math.floor(y1 - 0.5)); y++) {
      const yc = y + 0.5; let a = Infinity, b = -Infinity;
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[(i + 1) % P.length];
        if ((p[1] <= yc) === (q[1] <= yc)) continue;
        const x = p[0] + (q[0] - p[0]) * (yc - p[1]) / (q[1] - p[1]); if (x < a) a = x; if (x > b) b = x;
      }
      for (let x = Math.max(0, Math.ceil(a - 0.5)); x <= Math.min(n - 1, Math.floor(b - 0.5)); x++) { const i = y * n + x; this.cov[i] = 1; this.tone[i] = tone; this.wood[i] = wood; }
    }
  }
  // a twig: a tapering line
  line(x0, y0, x1, y1, w0, w1, tone = 0.5, wood = WOOD) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    this.poly([[x0 + nx * w0, y0 + ny * w0], [x1 + nx * w1, y1 + ny * w1], [x1 - nx * w1, y1 - ny * w1], [x0 - nx * w0, y0 - ny * w0]], tone, wood);
  }
  // a needle: a thin blade from a point, at an angle (radians, 0 = to the right, positive = downward)
  needle(x, y, a, len, w, tone) {
    const c = Math.cos(a), s = Math.sin(a);
    this.poly([[x - s * w, y + c * w], [x + c * len, y + s * len], [x + s * w, y - c * w]], tone);
  }
  // a leaf: from its stalk at a point, `len` long at an angle, `ratio` as wide as long, with a point
  leaf(x, y, a, len, ratio, tone) {
    const c = Math.cos(a), s = Math.sin(a), pts = [], N = 7;
    const w = (t) => 0.5 * ratio * len * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.85);
    for (let k = 0; k <= N; k++) { const t = k / N; pts.push([x + c * len * t - s * w(t), y + s * len * t + c * w(t)]); }
    for (let k = N - 1; k >= 1; k--) { const t = k / N; pts.push([x + c * len * t + s * w(t), y + s * len * t - c * w(t)]); }
    this.poly(pts, tone);
  }
  // a flower: five petals round a small dark middle, `r` across its half, turned by `a`
  flower(x, y, r, a, tone) {
    for (let k = 0; k < 5; k++) {
      const b = a + k * 1.2566, c = Math.cos(b), s = Math.sin(b), pts = [], N = 6;
      for (let j = 0; j <= N; j++) { const t = j / N * 6.2831853, px = 0.55 + 0.45 * Math.cos(t), py = 0.34 * Math.sin(t) * (1 + 0.25 * Math.cos(t)); pts.push([x + (c * px - s * py) * r, y + (s * px + c * py) * r]); }
      this.poly(pts, tone * (0.86 + 0.14 * ((k * 7) % 5) / 4), PETAL);
    }
    const pts = []; for (let j = 0; j < 6; j++) pts.push([x + Math.cos(j * 1.047) * r * 0.2, y + Math.sin(j * 1.047) * r * 0.2]);
    this.poly(pts, 0.35, PETAL);
  }
  // averaged down to its real size: { cov, tone, wood } as numbers 0..1
  down() {
    const s = this.size, n = this.n, cov = new Float32Array(s * s), tone = new Float32Array(s * s), wood = new Float32Array(s * s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      let c = 0, t = 0, w = 0;
      for (let b = 0; b < SS; b++) for (let a = 0; a < SS; a++) { const i = (y * SS + b) * n + x * SS + a; if (this.cov[i]) { c++; t += this.tone[i]; w += this.wood[i]; } }
      const o = y * s + x; cov[o] = c / (SS * SS); tone[o] = c ? t / c : 0; wood[o] = c ? w / c / 2 : 0;
    }
    return { cov, tone, wood, size: s };
  }
}

// A twig with needles down both sides, swept toward its tip and shorter toward it.
function needled(c, R, x0, y0, x1, y1, nlen, step, wide = 0.0052) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), dir = Math.atan2(dy, dx);
  c.line(x0, y0, x1, y1, 0.0045, 0.002, 0.5);
  for (let d = step * 0.5; d < l; d += step) {
    const t = d / l, x = x0 + dx * t, y = y0 + dy * t;
    for (const sd of [-1, 1]) c.needle(x, y, dir + sd * (0.85 + 0.35 * R()), nlen * (1 - 0.45 * t) * (0.75 + 0.5 * R()), wide, 0.6 + 0.4 * R());
  }
  c.needle(x1, y1, dir, nlen * 0.7, wide, 0.9);
}
const IN = (v) => Math.min(0.975, Math.max(0.025, v));

// A fir's bough seen from the side: the branch along the top, sagging, its twigs hanging
// from it and forward, all needled. Root at the left, a fifth of the way down.
function fir(c, R) {
  const P = (t) => [0.02 + 0.95 * t, 0.2 + 0.24 * t * t];
  for (let t = 0.04; t < 0.95; t += 0.04 + 0.022 * R()) {
    const [x, y] = P(t), L = (0.52 * Math.pow(1 - t, 0.65) + 0.07) * (0.75 + 0.5 * R()), a = 0.95 + 0.45 * R();
    const ex = IN(x + Math.cos(a) * L), ey = IN(y + Math.sin(a) * L);
    needled(c, R, x, y, ex, ey, 0.03, 0.008);
    // (smaller twigs off the long ones, and a short one standing up from the branch)
    if (L > 0.16) for (let k = 0; k < 4; k++) { const u = 0.22 + 0.18 * k + 0.1 * R(), sx = x + (ex - x) * u, sy = y + (ey - y) * u, b = a + (k % 2 ? 0.7 : -0.7), l2 = L * 0.33 * (0.7 + 0.5 * R()); needled(c, R, sx, sy, IN(sx + Math.cos(b) * l2), IN(sy + Math.sin(b) * l2), 0.026, 0.008); }
    if (R() < 0.6) { const b = -(0.5 + 0.5 * R()), l2 = 0.05 + 0.07 * R(); needled(c, R, x, y, IN(x + Math.cos(b) * l2), IN(y + Math.sin(b) * l2), 0.026, 0.008); }
  }
  for (let k = 0; k < 12; k++) { const a = P(k / 12), b = P((k + 1) / 12); needled(c, R, a[0], a[1], b[0], b[1], 0.028, 0.008); }
}

// A frond seen from above or below: the branch down the middle, twigs to both sides swept
// forward, twiglets off the long ones.
function firTop(c, R, reach = 0.36, nlen = 0.034) {
  for (let t = 0.05; t < 0.93; t += 0.05 + 0.025 * R()) for (const sd of [-1, 1]) {
    const x = 0.02 + 0.95 * t, L = (reach * Math.pow(1 - t, 0.6) + 0.06) * (0.75 + 0.5 * R()), a = sd * (0.75 + 0.35 * R());
    const ex = IN(x + Math.cos(a) * L), ey = IN(0.5 + Math.sin(a) * L);
    needled(c, R, x, 0.5, ex, ey, nlen, 0.0065);
    if (L > 0.2) for (let k = 0; k < 3; k++) { const u = 0.3 + 0.22 * k + 0.08 * R(), sx = x + (ex - x) * u, sy = 0.5 + (ey - 0.5) * u, b = a + (k % 2 ? 0.75 : -0.75), l2 = L * 0.36 * (0.7 + 0.5 * R()); needled(c, R, sx, sy, IN(sx + Math.cos(b) * l2), IN(sy + Math.sin(b) * l2), nlen * 0.85, 0.008); }
  }
  needled(c, R, 0.02, 0.5, 0.97, 0.5, nlen, 0.008);
}

// What hangs under a bough: the branch along the top of the cell, twigs hanging from it
// like a curtain with a ragged hem, each with its twiglets. Root at the left, 7 % down.
function firHang(c, R) {
  c.line(0.0, 0.07, 1.0, 0.075, 0.007, 0.005, 0.5);
  for (let x = 0.03; x < 0.97; x += 0.035 + 0.02 * R()) {
    const L = (0.14 + 0.36 * R() * R()) * (1 - 0.35 * x), a = 1.5708 - 0.75 + 0.6 * R(), ex = IN(x + Math.cos(a) * L), ey = IN(0.07 + Math.sin(a) * L);
    needled(c, R, x, 0.07, ex, ey, 0.03, 0.0065);
    for (let k = 0; k < 4; k++) { const u = 0.2 + 0.2 * k + 0.08 * R(), sx = x + (ex - x) * u, sy = 0.07 + (ey - 0.07) * u, b = a + (k % 2 ? 0.8 : -0.8), l2 = L * 0.45 * (0.6 + 0.6 * R()); needled(c, R, sx, sy, IN(sx + Math.cos(b) * l2), IN(sy + Math.sin(b) * l2), 0.025, 0.008); }
    if (R() < 0.5) { const l2 = 0.03 + 0.04 * R(); needled(c, R, x, 0.07, IN(x + 0.02), IN(0.07 - l2), 0.022, 0.008); }
  }
}

// A pine's bunch of needles: long ones standing out of a point every way but straight down.
function burst(c, R, n, spread, len) {
  c.line(0.5, 0.98, 0.5, 0.56, 0.012, 0.007, 0.5);
  for (let k = 0; k < n; k++) c.needle(0.5 + (R() - 0.5) * 0.04, 0.56 + (R() - 0.5) * 0.04, -1.5708 + (R() - 0.5) * 2 * spread, len * (0.7 + 0.45 * R()), 0.006, 0.58 + 0.42 * R());
}

// The end of a pine's branch: a forked twig standing on the middle of the cell's bottom
// edge, a tuft of long needles on every end of it.
function pineTwig(c, R) {
  // a tuft: a round brush of needles from one point, most of them forward of it
  const tuftAt = (x, y, dir, n, len, dark) => { for (let k = 0; k < n; k++) { const off = (R() - 0.5) * 5.2; c.needle(x + (R() - 0.5) * 0.012, y + (R() - 0.5) * 0.012, dir + off, len * (0.7 + 0.4 * R()) * (1 - 0.35 * Math.abs(off) / 2.6), 0.0048, (0.55 + 0.45 * R()) * dark); } };
  // [the end's x, y, the way its needles point, where on the stem its twig leaves]
  const ends = [[0.5, 0.3, -1.57, 0.55], [0.22, 0.47, -2.3, 0.72], [0.79, 0.45, -0.85, 0.68], [0.33, 0.2, -1.95, 0.55], [0.69, 0.19, -1.15, 0.55], [0.17, 0.76, -2.8, 0.88], [0.83, 0.74, -0.35, 0.84]];
  c.line(0.5, 0.985, 0.5, 0.52, 0.011, 0.006, 0.5);
  for (const e of ends) { e[0] += (R() - 0.5) * 0.04; e[1] += (R() - 0.5) * 0.04; c.line(0.5, e[3], e[0], e[1], 0.006, 0.0035, 0.5); }
  // (last year's tufts part way along each twig, smaller and darker; then this year's at the ends)
  for (const [x, y, dir, j] of ends) { const u = 0.55 + 0.15 * R(); tuftAt(0.5 + (x - 0.5) * u, j + (y - j) * u, dir, 50, 0.12, 0.72); }
  for (const [x, y, dir] of ends) tuftAt(x, y, dir, 110, 0.185, 0.85);
  for (const [x, y, dir] of ends) tuftAt(x, y, dir, 55, 0.14, 1);
}

// A twig of leaves: side twigs to both sides, a leaf at every joint and at every end, in
// three tones. o: { leaf (length), ratio (width over length), step (between leaves), twigs,
// flowers (a twig in flower: clusters of this many at the joints, few and small leaves) }
function leafy(c, R, o) {
  const tones = [0.52, 0.66, 0.8, 0.9, 1.0], leaves = [], flowers = [];
  const along = (x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), dir = Math.atan2(dy, dx);
    c.line(x0, y0, x1, y1, 0.0045, 0.002, 0.45);
    let sd = R() < 0.5 ? 1 : -1;
    for (let d = o.step * (0.4 + 0.4 * R()); d < l; d += o.step * (0.8 + 0.4 * R())) {
      const t = d / l, x = x0 + dx * t, y = y0 + dy * t;
      leaves.push([x, y, dir + sd * (0.45 + 0.9 * R()), o.leaf * (0.6 + 0.7 * R())]); sd = -sd;
      if (o.flowers) for (let k = 0; k < o.flowers; k++) flowers.push([x + (R() - 0.5) * 0.07, y + (R() - 0.5) * 0.07, 0.028 + 0.014 * R(), R() * 6.28, 0.42 + 0.3 * R() + 0.28 * t]);          // (deeper near the twig's root, paler toward its end)
    }
    leaves.push([x1, y1, dir + (R() - 0.5) * 0.4, o.leaf * (0.9 + 0.3 * R())]);
    if (o.flowers) flowers.push([x1, y1, 0.036, R() * 6.28, 1]);
  };
  const bend = (R() - 0.5) * 0.16, P = (t) => [0.03 + 0.82 * t, 0.5 + bend * t * t];
  for (let k = 0; k < o.twigs; k++) {
    const t = 0.12 + 0.72 * (k + 0.5 * R()) / o.twigs, [x, y] = P(t), sd = k % 2 ? 1 : -1, a = sd * (0.6 + 0.4 * R()), L = (0.34 * (1 - 0.55 * t) + 0.05) * (0.75 + 0.5 * R());
    along(x, y, Math.min(0.93, x + Math.cos(a) * L), Math.min(0.93, Math.max(0.07, y + Math.sin(a) * L)));
  }
  for (let k = 0; k < 6; k++) { const a = P(k / 6), b = P((k + 1) / 6); along(a[0], a[1], b[0], b[1]); }
  // (leaves over the twigs; those whose point would leave the cell are left out)
  for (const [x, y, a, len] of leaves) { const tx = x + Math.cos(a) * len, ty = y + Math.sin(a) * len; if (tx > 0.985 || tx < 0.015 || ty > 0.985 || ty < 0.015) continue; c.leaf(x, y, a, len, o.ratio, tones[Math.floor(R() * 5)]); }
  for (const [x, y, r, a, tone] of flowers) { if (x > 0.955 || x < 0.045 || y > 0.955 || y < 0.045) continue; c.flower(x, y, r, a, tone); }
}

// A fan of short needled twigs from the root: a juniper's or a sagebrush's tuft.
function tuft(c, R) {
  for (let k = 0; k < 11; k++) { const a = (k / 10 - 0.5) * 1.9 + (R() - 0.5) * 0.15, L = 0.5 + 0.38 * R() * Math.cos(a), ex = IN(0.03 + Math.cos(a) * L), ey = IN(0.5 + Math.sin(a) * L); needled(c, R, 0.03, 0.5, ex, ey, 0.024, 0.007, 0.0055); for (let j = 0; j < 3; j++) { const u = 0.35 + 0.2 * j, sx = 0.03 + (ex - 0.03) * u, sy = 0.5 + (ey - 0.5) * u, b = a + (j % 2 ? 0.5 : -0.5), l2 = 0.1 + 0.08 * R(); needled(c, R, sx, sy, IN(sx + Math.cos(b) * l2), IN(sy + Math.sin(b) * l2), 0.022, 0.007, 0.0055); } }
}

// A rosette: sprays laid round a middle (a crown seen from straight above).
function rosette(c, R, draw, n) {
  for (let k = 0; k < n; k++) {
    const a = k / n * 6.2831853 + (R() - 0.5) * 0.3, s = 0.5 * (0.85 + 0.25 * R()), co = Math.cos(a) * s, si = Math.sin(a) * s;
    // (the spray's root, at (0.02, 0.5) of its own cell, goes to the middle)
    c.xf = [co, -si, si, co, 0.5 - (co * 0.02 - si * 0.5), 0.5 - (si * 0.02 + co * 0.5)];
    draw(c, R);
  }
  c.xf = null;
}

const BLOSSOM = { leaf: 0.085, ratio: 0.5, step: 0.07, twigs: 7, flowers: 2 };          // (a few young leaves among the flowers)
const DRAW = {
  fir: (c, R) => fir(c, R), firTop: (c, R) => firTop(c, R), firHang: (c, R) => firHang(c, R),
  pine: (c, R) => burst(c, R, 150, 2.0, 0.44), pine2: (c, R) => burst(c, R, 190, 2.5, 0.4), pineTwig: (c, R) => pineTwig(c, R),
  leaf: (c, R) => leafy(c, R, { leaf: 0.105, ratio: 0.55, step: 0.058, twigs: 7 }), leaf2: (c, R) => leafy(c, R, { leaf: 0.095, ratio: 0.64, step: 0.055, twigs: 8 }),
  aspen: (c, R) => leafy(c, R, { leaf: 0.08, ratio: 0.92, step: 0.08, twigs: 6 }),
  big: (c, R) => leafy(c, R, { leaf: 0.17, ratio: 0.42, step: 0.085, twigs: 6 }),
  fine: (c, R) => leafy(c, R, { leaf: 0.04, ratio: 0.5, step: 0.022, twigs: 11 }),
  blossom: (c, R) => leafy(c, R, BLOSSOM),
  tuft: (c, R) => tuft(c, R),
  roseN: (c, R) => rosette(c, R, (cc, RR) => firTop(cc, RR, 0.3, 0.04), 8), roseL: (c, R) => rosette(c, R, (cc, RR) => leafy(cc, RR, { leaf: 0.12, ratio: 0.6, step: 0.07, twigs: 6 }), 7),
  roseB: (c, R) => rosette(c, R, (cc, RR) => leafy(cc, RR, BLOSSOM), 7),
};

// A crown from above (the far mesh's rosette: what a tree is to anyone looking down on it,
// near trees and far forest alike). One solid rounded mass, never a star of sprays: a dark
// inside, clumps over it, each a little dome of its own with a cut edge of leaves or
// needles, the middle ones highest and lightest and the rim darker all round (which side the
// Sun lights is the mesh's: its normals lean outward). Tone carries the shape; kind
// (`B`: blossom) is petals over most of it with young leaves showing between.
// (Stars of sprays laid round a middle read from the air as snowflakes and paper scraps: the
// critic of 2026-11-24.)
function crownTop(kind, R) {
  const c = new Cell(CROWN), n = c.n, hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
  const blossom = kind === 'B', needles = kind === 'N';
  // clumps: [x, y, radius, height (0 rim .. 1 top)]
  const clumps = [];
  const ring = (count, dist, r0, h, turn) => { for (let k = 0; k < count; k++) { const a = turn + k / count * 6.2831853 + (R() - 0.5) * 0.5, d = dist * (0.88 + 0.24 * R()); clumps.push([0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, r0 * (0.85 + 0.3 * R()), h]); } };
  ring(needles ? 11 : 9, 0.33, needles ? 0.105 : 0.125, 0.0, R() * 6.28);
  ring(needles ? 7 : 6, 0.2, needles ? 0.12 : 0.14, 0.5, R() * 6.28);
  ring(needles ? 3 : 2, 0.07, 0.15, 1.0, R() * 6.28);
  // (each clump's edge: leaves or needles round it)
  const teeth = needles ? 28 : 11, deep = needles ? 0.2 : 0.13;
  const edge = (a, ph) => { const t = ((a * teeth / 6.2831853 + ph) % 1 + 1) % 1; return needles ? 1 - deep * Math.abs(t * 2 - 1) ** 0.6 : 1 - deep * (1 - Math.sin(Math.PI * t)) ; };
  const set = (i, tone, kindOf) => { c.cov[i] = 1; c.tone[i] = tone; c.wood[i] = kindOf; };
  // the dark inside, round under everything (the eye never sees through a crown to the ground)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n - 0.5, v = (y + 0.5) / n - 0.5, d = Math.hypot(u, v); if (d < 0.36 + 0.02 * Math.sin(Math.atan2(v, u) * 7)) set(y * n + x, 0.22 + 0.08 * hash(x >> 3, y >> 3), 0); }
  for (const [cx, cy, r, h] of clumps) {
    const ph = R(), x0 = Math.max(0, Math.floor((cx - r) * n)), x1 = Math.min(n - 1, Math.ceil((cx + r) * n)), y0 = Math.max(0, Math.floor((cy - r) * n)), y1 = Math.min(n - 1, Math.ceil((cy + r) * n));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = (x + 0.5) / n - cx, v = (y + 0.5) / n - cy, d = Math.hypot(u, v), rr = r * edge(Math.atan2(v, u), ph);
      if (d > rr) continue;
      const g = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5), dome = Math.sqrt(Math.max(0, 1 - (g / 0.5) ** 2)), bump = Math.sqrt(Math.max(0, 1 - (d / rr) ** 2));
      // (the leaves' own grain: cells a few texels across, each a little lighter or darker)
      const grain = hash(Math.floor(x / (needles ? 4 : 7)), Math.floor(y / (needles ? 4 : 7))) - 0.5;
      const tone = Math.min(1, Math.max(0.2, 0.3 + 0.32 * dome + 0.22 * bump + 0.16 * h + 0.14 * grain));
      // (in flower: petals over the clump, young leaves showing at its foot and here and there)
      const k = blossom ? (bump < 0.25 || grain > 0.36 ? 0 : PETAL) : 0;
      set(y * n + x, tone, k);
    }
  }
  return c.down();
}

// The sprays: returns the whole picture so far, { W, H, cov, tone, wood } (numbers 0..1).
export function makeSprays() {
  const A = { W: ATLAS_W, H: ATLAS_H, cov: new Float32Array(ATLAS_W * ATLAS_H), tone: new Float32Array(ATLAS_W * ATLAS_H), wood: new Float32Array(ATLAS_W * ATLAS_H) };
  for (const [name, i] of Object.entries(SPRAYS)) {
    const c = new Cell(SPRAY); DRAW[name](c, rng(1000 + i * 77));
    put(A, c.down(), (i % SPRAY_COLS) * SPRAY, Math.floor(i / SPRAY_COLS) * SPRAY);
  }
  // (the crown tops drawn by rule: stand-ins until the trees' own are drawn over them from
  // their meshes, addCrownTops; a picture of sprays alone, make-tree-atlas --sprays, keeps them)
  for (const [kind, k] of Object.entries(CROWNS)) { const [x, y] = crownCell(k); put(A, crownTop(kind === 'N' || kind === 'P' || kind === 'J' ? 'N' : kind === 'B' ? 'B' : 'L', rng(5000 + k * 31)), x, y); }
  return A;
}
function put(A, d, x0, y0, w = d.size, h = d.size) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y0 + y) * A.W + x0 + x, i = y * w + x; A.cov[o] = d.cov[i]; A.tone[o] = d.tone[i]; A.wood[o] = d.wood[i]; }
}

// The picture at a place (u, v in 0..1), blended between its four nearest pixels: [cover, tone, wood].
export function sampleAtlas(A, u, v) {
  const fx = Math.min(A.W - 1.001, Math.max(0, u * A.W - 0.5)), fy = Math.min(A.H - 1.001, Math.max(0, v * A.H - 0.5)), x = Math.floor(fx), y = Math.floor(fy), tx = fx - x, ty = fy - y;
  const i = y * A.W + x, w = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty], k = [i, i + 1, i + A.W, i + A.W + 1];
  let c = 0, t = 0, wd = 0;
  for (let j = 0; j < 4; j++) { const cv = A.cov[k[j]] * w[j]; c += cv; t += A.tone[k[j]] * cv; wd += A.wood[k[j]] * cv; }
  return [c, c > 0 ? t / c : 0, c > 0 ? wd / c : 0];
}

// Every tree shape seen whole from the side, drawn from its near mesh (with the sprays cut
// out as the game cuts them) into its cell. geos: makeTreeGeometries().
export function addImpostors(A, geos) {
  const W = IMP_W * SS, H = IMP_H * SS;
  geos.forEach((variants, arch) => variants.forEach((lods, v) => {
    const g = lods[1], P = g.attributes.position.array, U = g.attributes.aUv.array, L = g.attributes.aLeaf.array, n = P.length / 9;
    const cov = new Uint8Array(W * H), tone = new Float32Array(W * H), wood = new Uint8Array(W * H) /* 0 leaf, 1 petal, 2 wood */, zb = new Float32Array(W * H).fill(-1e9);
    const px = (x) => (x / (2 * IMP_HALF) + 0.5) * W, py = (y) => (1 - y / IMP_TALL) * H;
    for (let t = 0; t < n; t++) {
      const o = t * 9, a = [px(P[o]), py(P[o + 1]), P[o + 2]], b = [px(P[o + 3]), py(P[o + 4]), P[o + 5]], c = [px(P[o + 6]), py(P[o + 7]), P[o + 8]];
      const ua = [U[t * 6], U[t * 6 + 1]], ub = [U[t * 6 + 2], U[t * 6 + 3]], uc = [U[t * 6 + 4], U[t * 6 + 5]], leaf = L[t * 3], card = ua[0] >= 0;
      const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(den) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5, qy = y + 0.5, u = ((b[1] - c[1]) * (qx - c[0]) + (c[0] - b[0]) * (qy - c[1])) / den, w = ((c[1] - a[1]) * (qx - c[0]) + (a[0] - c[0]) * (qy - c[1])) / den, r = 1 - u - w;
        if (u < 0 || w < 0 || r < 0) continue;
        const z = u * a[2] + w * b[2] + r * c[2], i = y * W + x; if (z <= zb[i]) continue;
        // (the dark inside of a crown, 1.25 and 3.25 in treeGeometry.js, is dark in the picture too)
        let tn = leaf < 0.5 ? 0.8 : leaf > 1.1 && leaf < 1.5 ? 0.3 : 0.85, wd = leaf < 0.5 ? WOOD : 0;
        if (card) { const s = sampleAtlas(A, u * ua[0] + w * ub[0] + r * uc[0], u * ua[1] + w * ub[1] + r * uc[1]); if (s[0] < 0.42) continue; tn = s[1] * (leaf > 3.1 && leaf < 3.5 ? 0.4 : 1); wd = s[2] > 0.75 ? WOOD : s[2] > 0.25 ? PETAL : 0; }
        // (what is nearer the eye a little lighter: the tree keeps some depth when it is flat)
        zb[i] = z; cov[i] = 1; tone[i] = tn * (0.82 + 0.18 * Math.min(1, Math.max(0, z / 0.3 * 0.5 + 0.5))); wood[i] = wd;
      }
    }
    const d = { size: 0, cov: new Float32Array(IMP_W * IMP_H), tone: new Float32Array(IMP_W * IMP_H), wood: new Float32Array(IMP_W * IMP_H) };
    for (let y = 0; y < IMP_H; y++) for (let x = 0; x < IMP_W; x++) {
      let c = 0, t = 0, w = 0;
      for (let bb = 0; bb < SS; bb++) for (let aa = 0; aa < SS; aa++) { const i = (y * SS + bb) * W + x * SS + aa; if (cov[i]) { c++; t += tone[i]; w += wood[i]; } }
      const o = y * IMP_W + x; d.cov[o] = c / (SS * SS); d.tone[o] = c ? t / c : 0; d.wood[o] = c ? w / c / 2 : 0;
    }
    put(A, d, ...impostorCell(arch, v), IMP_W, IMP_H);
  }));
  addCrownTops(A, geos);
  return A;
}

// Every crown top, drawn from its tree shape's own middle mesh seen from straight above
// (variant 0; the sprays cut out as the game cuts them, the highest leaf winning). What a
// tree's solid make carries on its domes and its far make as its rosette must be the tree
// one sees near by, looked down on: its finely cut sprays, light on the bunches' tops and
// dark between them. (Drawn by rule, as lobed discs in an even tone, the crowns from above
// were lily pads beside the trees' own meshes: the pictures of 2026-11-29.)
//   tone: the spray's own, darker the lower in the crown a leaf lies (the top bunches are
//   what the sky lights), and the dark heart of a bunch dark;
//   a broad crown's middle is closed (the dark inside: the eye never sees through a crown
//   to the ground); a pine's, a slender tree's and a fir's rim stay open as they are.
const BARE_LACE = 34;                // of a hundred grains of a bare crown's leaf places, so many are twig ends
const CROWN_CLOSED = { L: 0.62, B: 0.62, T: 0.6, U: 0.55, J: 0.7, N: 0.45, P: 0, S: 0 };
export function addCrownTops(A, geos) {
  const W = CROWN * SS, H = CROWN * SS;
  for (const [kind, k] of Object.entries(CROWNS)) {
    const g = geos[CROWN_OF[kind]][0][1], P = g.attributes.position.array, U = g.attributes.aUv.array, L = g.attributes.aLeaf.array, n = P.length / 9;
    // the crown: its foliage's middle, its reach (all but the farthest fiftieth of it) and its heights
    const xs = [], zs = [], ys = [];
    for (let i = 0; i < L.length; i++) if (L[i] > 0.5) { xs.push(P[i * 3]); ys.push(P[i * 3 + 1]); zs.push(P[i * 3 + 2]); }
    const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length), cx = mean(xs), cz = mean(zs);
    const rs = xs.map((x, i) => Math.hypot(x - cx, zs[i] - cz)).sort((a, b) => a - b), reach = (rs[Math.floor(rs.length * 0.98)] || 0.3) * 1.04;
    const yS = ys.slice().sort((a, b) => a - b), yLo = yS[Math.floor(yS.length * 0.08)] || 0, yHi = yS[yS.length - 1] || 1;
    const cov = new Uint8Array(W * H), tone = new Float32Array(W * H), wood = new Uint8Array(W * H), zb = new Float32Array(W * H).fill(-1e9);
    const px = (x) => ((x - cx) / (2 * reach) + 0.5) * W, py = (z) => ((z - cz) / (2 * reach) + 0.5) * H;
    // The crown as it is, and under it (a closed crown only) the same foliage again,
    // drawn in toward the middle and turned, five times over, each lower and darker: between a tree's bunches one
    // looks down on more leaves, not on a hole (the middle mesh has a dozen bunches where a
    // tree has a hundred twigs). [how far drawn in, the turn, how far below, the tone's share]
    // (a bare crown: its boughs and the twigs of its sprays alone, no leaf and nothing closed)
    const bare = !!CROWN_BARE[kind];
    const closed = bare ? 0 : CROWN_CLOSED[kind] || 0;
    const layers = closed > 0 ? [[1, 0, 0, 1], [0.84, 1.3, 10, 0.82], [0.68, 2.9, 20, 0.72], [0.52, 4.3, 30, 0.63], [0.36, 0.7, 40, 0.56], [0.2, 2.1, 50, 0.5]] : [[1, 0, 0, 1]];
    for (const [sc, turn, under, share] of layers) {
      const co = Math.cos(turn) * sc, si = Math.sin(turn) * sc;
      const at = (o) => { const x = P[o] - cx, z = P[o + 2] - cz; return [px(cx + co * x - si * z), py(cz + si * x + co * z), P[o + 1] - under]; };
      for (let t = 0; t < n; t++) {
        const o = t * 9, leaf = L[t * 3];
        if (leaf < 0.5 && closed > 0) continue;          // (a closed crown hides its boughs from above: drawn, their ends showed as dark chevrons among the leaves; an open one, a pine or an aspen, shows them)
        const a = at(o), b = at(o + 3), c = at(o + 6);
        const ua = [U[t * 6], U[t * 6 + 1]], ub = [U[t * 6 + 2], U[t * 6 + 3]], uc = [U[t * 6 + 4], U[t * 6 + 5]], card = ua[0] >= 0;
        if (leaf < 0.5 && Math.max(a[2], b[2], c[2]) < yLo) continue;          // (the bole under the crown: not part of its top)
        if (bare && leaf > 0.5 && !card) continue;          // (a bare crown has no lumps of leaves)
        const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(den) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const qx = x + 0.5, qy = y + 0.5, u = ((b[1] - c[1]) * (qx - c[0]) + (c[0] - b[0]) * (qy - c[1])) / den, w = ((c[1] - a[1]) * (qx - c[0]) + (a[0] - c[0]) * (qy - c[1])) / den, r = 1 - u - w;
          if (u < 0 || w < 0 || r < 0) continue;
          const z = u * a[2] + w * b[2] + r * c[2], i = y * W + x; if (z <= zb[i]) continue;
          let tn = leaf < 0.5 ? 0.6 : leaf > 1.1 && leaf < 1.5 ? 0.3 : 0.85, wd = leaf < 0.5 ? WOOD : 0;
          let tip = false;
          if (card) {
            const sm = sampleAtlas(A, u * ua[0] + w * ub[0] + r * uc[0], u * ua[1] + w * ub[1] + r * uc[1]); if (sm[0] < 0.42) continue;
            // (a bare crown: the twigs of its sprays, and where their leaves were the twigs' fine
            // ends, a third of them in grains two pixels of the picture wide: a lace over the
            // whole crown. By its limbs and the sprays' drawn twigs alone a bare crown was a
            // small pale star, a tenth of its cell.)
            if (bare && !(sm[2] > 0.75)) { if (leaf > 3.1 && leaf < 3.5) continue; const gx = Math.floor(x / (SS * 2)), gy = Math.floor(y / (SS * 2)); if ((((gx * 73856093) ^ (gy * 19349663)) >>> 0) % 100 >= BARE_LACE) continue; tip = true; }
            tn = sm[1] * (leaf > 3.1 && leaf < 3.5 ? 0.4 : 1); wd = sm[2] > 0.75 ? WOOD : sm[2] > 0.25 ? PETAL : 0;
          }
          if (bare) { tn = tip ? 0.5 : 0.62; wd = WOOD; }
          const hN = Math.min(1, Math.max(0, (z + under - yLo) / Math.max(1e-3, yHi - yLo)));
          zb[i] = z; cov[i] = 1; tone[i] = Math.min(1, tn * (0.5 + 0.62 * hN ** 0.8) * share); wood[i] = wd;
        }
      }
    }
    // (a bare crown's twigs are thinner than a pixel of the picture: drawn a little stouter, or
    // from 100 m the lace of them was gone and the crown top with it)
    if (bare) {
      const c0 = Uint8Array.from(cov), t0 = Float32Array.from(tone);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x; if (c0[i]) continue;
        let best = 0; for (const j of [i - 1, i + 1, i - W, i + W]) if (c0[j] && t0[j] > best) best = t0[j];
        if (best > 0) { cov[i] = 1; tone[i] = best; wood[i] = WOOD; }
      }
    }
    // (the closed middle: under everything, to so much of the reach, its rim a little uneven)
    if (closed > 0) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (cov[i]) continue;
      const u = (x + 0.5) / W - 0.5, v = (y + 0.5) / H - 0.5, d = Math.hypot(u, v) * 2;
      if (d < closed * (1 + 0.07 * Math.sin(Math.atan2(v, u) * 7 + k))) { cov[i] = 1; tone[i] = 0.2; wood[i] = kind === 'B' ? PETAL : 0; }          // (a tree in flower is dusky pink inside, not green)
    }
    const d = { size: CROWN, cov: new Float32Array(CROWN * CROWN), tone: new Float32Array(CROWN * CROWN), wood: new Float32Array(CROWN * CROWN) };
    for (let y = 0; y < CROWN; y++) for (let x = 0; x < CROWN; x++) {
      let c = 0, t = 0, w = 0;
      for (let bb = 0; bb < SS; bb++) for (let aa = 0; aa < SS; aa++) { const i = (y * SS + bb) * W + x * SS + aa; if (cov[i]) { c++; t += tone[i]; w += wood[i]; } }
      const o = y * CROWN + x; d.cov[o] = c / (SS * SS); d.tone[o] = c ? t / c : 0; d.wood[o] = c ? w / c / 2 : 0;
    }
    const [x0, y0] = crownCell(k); put(A, d, x0, y0);
  }
  return A;
}

// The picture as bytes, three a pixel: cover, tone, wood. Where nothing is drawn the tone
// is that of what is drawn nearest (so a blended edge is never darker than the leaf).
export function atlasBytes(A) {
  const { W, H } = A, out = new Uint8Array(W * H * 3), tone = Float32Array.from(A.tone), has = Uint8Array.from(A.cov, (c) => (c > 0 ? 1 : 0));
  for (let pass = 0; pass < 6; pass++) {
    const t2 = Float32Array.from(tone), h2 = Uint8Array.from(has);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (has[i]) continue;
      let s = 0, k = 0; for (const j of [i - 1, i + 1, i - W, i + W]) if (has[j]) { s += tone[j]; k++; }
      if (k) { t2[i] = s / k; h2[i] = 1; }
    }
    tone.set(t2); has.set(h2);
  }
  for (let i = 0; i < W * H; i++) { out[i * 3] = Math.round(A.cov[i] * 255); out[i * 3 + 1] = Math.round((has[i] ? tone[i] : 0.8) * 255); out[i * 3 + 2] = Math.round(A.wood[i] * 255); }
  return out;
}
