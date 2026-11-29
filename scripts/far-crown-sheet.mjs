// A far tree's solid crown ALONE, looked down on, before and after its two tones: a patch of
// closed wood (left) and lone trees (right), firs among broad crowns, drawn without a browser
// in seconds. The crown's shape is the vertex shader's of life/farForest.js copied here, the
// two-tone rule is read from life/farTreeForm.js (crownSide, crownNeighbour); the Sun's and
// the sky's strengths and the leaf's colour are a sketch, not the game's.
//   node scripts/far-crown-sheet.mjs [--out file.png] [--dist 600] [--sun 12,40,70] [--down 35,65] [--scale 3] [--gaps 0.45]
// Rows: each angle looked down at, as it was (top) and in two tones (under it). Columns: the Sun's height (it stands in the west, left).
// --gaps: how much of the Sun the ground between the crowns of the closed wood keeps in the "after" rows (1: as lit as the crowns, as before).
import fs from 'node:fs';
import { makeTreeGeometries } from '../src/life/treeGeometry.js';
import { widths, crownSide, crownNeighbour } from '../src/life/farTreeForm.js';
import { png } from './lib/png.mjs';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const out = opt('out', 'far-crown-sheet.png'), S = +opt('scale', 3), dist = +opt('dist', 600), GAPS = +opt('gaps', 0.45);
const SUNS = opt('sun', '12,40,70').split(',').map(Number), DOWN = opt('down', '35,65').split(',').map(Number);
const PATCH = 130, CW = Math.round(PATCH * S), CH = Math.round(PATCH * S * 0.62), FULL = 450, VARIANTS = 3;
const geos = makeTreeGeometries();
const cellOf = (a, v) => {
  const g = geos[a][v][2], P = g.attributes.position.array;
  let r = 0, hw = 0, tall = 0;
  for (let i = 12; i < 18; i++) r = Math.max(r, Math.abs(P[i * 3]));
  for (let i = 0; i < 6; i++) { hw = Math.max(hw, Math.hypot(P[i * 3], P[i * 3 + 2])); tall = Math.max(tall, P[i * 3 + 1]); }
  return { r, hw, tall, mid: g.userData.mid ?? 0.6, fir: a === 0 };
};
let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const TREES = [];
for (let z = -PATCH / 2 - 30; z < PATCH / 2 + 30; z += 7) for (let x = -PATCH / 2 - 30; x < PATCH / 2 + 30; x += 7) {
  const dens = x < 12 ? 1 : 0.05, u = rnd(), a = [0, 2, 2, 1][Math.floor(rnd() * 4)], v = Math.floor(rnd() * VARIANTS), rank = rnd(), h = (a === 0 ? 26 : a === 2 ? 17 : 20) * (0.72 + 0.5 * rnd()), wide = (a === 0 ? 0.8 : 1) * (0.85 + 0.35 * rnd()), turn = rnd(), jx = rnd(), jz = rnd();
  if (u < dens) TREES.push({ x: x + 7 * (0.15 + 0.7 * jx), z: z + 7 * (0.15 + 0.7 * jz), h, wide, own: turn, rank, dens, cell: cellOf(a, v) });
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t, norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const paintLit = (nl) => ss(-0.04, 0.34, nl) * (0.62 + 0.38 * ss(0.3, 1.0, nl));
const SUNC = [1.0, 0.96, 0.86], SKY = [0.20, 0.27, 0.42], LEAF = [0.105, 0.2, 0.06];

const W = CW * SUNS.length, H = CH * DOWN.length * 2, img = new Float32Array(W * H * 3);
function cellDraw(ox, oy, sunDeg, downDeg, tones) {
  const el = downDeg * Math.PI / 180, se = Math.sin(el), ce = Math.cos(el), keep = Math.min(1, (FULL / dist) ** 2);
  const sl = sunDeg * Math.PI / 180, SUN = [-Math.cos(sl), Math.sin(sl), 0], V = [0, se, -ce];      // (x east, y up, z north; the eye in the south)
  const zb = new Float32Array(CW * CH).fill(-1e9);
  const proj = (p) => [CW / 2 + p[0] * S, CH * 0.5 - (p[1] * ce + p[2] * se) * S, p[1] * se - p[2] * ce];
  const sunLight = SUNC.map((c) => c * (0.35 + 0.65 * ss(0, 0.5, Math.sin(sl)))).map((c, k) => c * (sunDeg < 20 ? [1.25, 0.8, 0.5][k] : 1));
  // the ground: the canopy between the crowns of the closed wood in the crowns' own lit green; open ground east of it
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const q = ((oy + y) * W + ox + x) * 3, wood = (x - CW / 2) / S < 12, n = 0.94 + 0.12 * ((x * 7 + y * 13) % 5) / 5;
    const lit = Math.max(0, SUN[1]) * (wood && tones ? GAPS : 1);
    const alb = wood ? LEAF.map((c) => c * 0.9) : [0.25, 0.24, 0.1];
    for (let k = 0; k < 3; k++) img[q + k] = alb[k] * n * (sunLight[k] * lit + SKY[k] * (wood && tones ? 0.75 : 1));
  }
  const tri = (P3, attr, shade) => {
    const p = P3.map(proj), [a, b, d] = p;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))), x1 = Math.min(CW - 1, Math.ceil(Math.max(a[0], b[0], d[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))), y1 = Math.min(CH - 1, Math.ceil(Math.max(a[1], b[1], d[1])));
    const den = (b[1] - d[1]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[1] - d[1]);
    if (Math.abs(den) < 1e-9) return;
    const e1 = [0, 1, 2].map((k) => P3[1][k] - P3[0][k]), e2 = [0, 1, 2].map((k) => P3[2][k] - P3[0][k]);
    let fn = norm([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
    if (dot(fn, V) < 0) fn = fn.map((c) => -c);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, u = ((b[1] - d[1]) * (px - d[0]) + (d[0] - b[0]) * (py - d[1])) / den, v = ((d[1] - a[1]) * (px - d[0]) + (a[0] - d[0]) * (py - d[1])) / den, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const z = u * a[2] + v * b[2] + w * d[2], i = y * CW + x;
      if (z <= zb[i]) continue;
      zb[i] = z;
      const at = (k) => u * attr[0][k] + v * attr[1][k] + w * attr[2][k];
      const col = shade(norm([at(0) + fn[0] * 0.9, at(1) + fn[1] * 0.9, at(2) + fn[2] * 0.9].map((c, k) => c)), at(3), at(4));
      const q = ((oy + y) * W + ox + x) * 3;
      for (let k = 0; k < 3; k++) img[q + k] = col[k];
    }
  };
  for (const t of TREES) {
    if (t.rank >= keep) continue;
    const g = t.cell, wd = widths(keep, se, t.dens), fir = g.fir;
    const top = g.tall, half = Math.max(top - g.mid, 0.12), wide = t.wide * (fir ? Math.min(wd.rose, 2.4) : wd.rose), turn = t.own * 6.2831853;
    const verts = [];          // [position, round normal, painted tone, the Sun its neighbours leave]
    const add = (lev, j) => {
      const j6 = j, odd = j % 2, ang = j / 6 * 6.2831853 + (lev === 2 ? 0.5236 : 0) + turn;
      const own1 = (t.own * 7.13 + j6 * 0.37) % 1, r = g.r * wide * (0.86 + 0.2 * own1);
      let ls = [0, top, 0];
      if (lev === 2) ls = fir ? [Math.cos(ang) * r * 0.62, g.mid - half * 0.95, Math.sin(ang) * r * 0.62] : [Math.cos(ang) * r * 0.5, g.mid - half * 0.8, Math.sin(ang) * r * 0.5];
      else if (lev === 1) ls = fir ? [Math.cos(ang) * r * mix(1, 0.7, odd), g.mid - half * mix(0.85, 0.55, odd), Math.sin(ang) * r * mix(1, 0.7, odd)] : [Math.cos(ang) * r, g.mid + half * (0.1 * own1 - 0.05), Math.sin(ang) * r];
      const na = [ls[0] / Math.max(wide, 1e-3), ls[1] - g.mid + 0.05, ls[2] / Math.max(wide, 1e-3)], nb = [na[0], (ls[1] - g.mid) * 0.8, na[2]];
      const A = norm([na[0], na[1] + 1e-4, na[2]]), B = norm([nb[0], nb[1] + 1e-4, nb[2]]), nl = norm([A[0] * 0.45 + B[0] * 0.8, A[1] * 0.45 + B[1] * 0.8 + 0.3, A[2] * 0.45 + B[2] * 0.8]);
      const tone = lev === 0 ? 1 : lev === 1 ? (fir ? mix(0.8, 0.5, odd) : 0.7) : 0.22;
      verts.push({ p: [t.x + ls[0] * t.h, ls[1] * t.h, t.z + ls[2] * t.h], n: nl, tone, sun: crownNeighbour((top - ls[1]) * t.h, t.dens, SUN[1]) });
    };
    add(0, 0); for (const lev of [1, 2]) for (let j = 0; j < 6; j++) add(lev, j);
    const shade = (N, tone, sunLeft) => {
      const up = [0, 1, 0], nl = dot(N, SUN), nu = N[1];
      let leaf = LEAF.map((c) => c * mix(0.5, 1.12, ss(-0.5, 0.6, nu)) * 0.76);
      leaf = leaf.map((c) => c * (tones ? mix(0.5, 1.0, ss(0, 0.7, tone)) : mix(0.42, 1.12, tone)) * (0.5 + 0.22 * ((t.own * 13.7) % 1)) / 0.61 * (fir ? 0.7 : 1));
      let lit = paintLit(nl * 0.75 + 0.25), through = Math.max(-nl, 0) * 0.28 + 0.4 * Math.pow(Math.max(-dot(V, SUN), 0), 4);
      if (tones) { lit = crownSide(nl) * sunLeft; through = 0; }
      const open = mix(0.5, 1.0, ss(-0.6, 0.8, nu)) * 0.8, glow = 0.07 * ss(0, 0.25, SUN[1]);
      return [0, 1, 2].map((k) => leaf[k] * (sunLight[k] * lit + SKY[k] * open) + leaf[k] * sunLight[k] * (through * [1.1, 1.25, 0.6][k] + glow * [0.9, 1.2, 0.5][k]));
    };
    const A = (i) => [...verts[i].n, verts[i].tone, verts[i].sun], P = (i) => verts[i].p;
    for (let j = 0; j < 6; j++) { const a = 1 + j, b = 1 + (j + 1) % 6, c = 7 + j, d = 7 + (j + 1) % 6; for (const [i0, i1, i2] of [[0, b, a], [a, b, c], [c, b, d]]) tri([P(i0), P(i1), P(i2)], [A(i0), A(i1), A(i2)], shade); }
  }
}
SUNS.forEach((sun, ci) => DOWN.forEach((a, ri) => { cellDraw(ci * CW, ri * 2 * CH, sun, a, false); cellDraw(ci * CW, (ri * 2 + 1) * CH, sun, a, true); }));
const bytes = Buffer.alloc(W * H * 3);
for (let i = 0; i < bytes.length; i++) bytes[i] = Math.min(255, Math.pow(Math.max(0, img[i]), 1 / 2.2) * 470);
// (a rule between the cells)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x % CW === 0 || y % CH === 0) { const q = (y * W + x) * 3; bytes[q] = bytes[q + 1] = bytes[q + 2] = y % (2 * CH) === 0 || x % CW === 0 ? 255 : 90; }
fs.writeFileSync(out, png(W, H, bytes));
console.log(`${out}: ${dist} m off (${(100 * Math.min(1, (FULL / dist) ** 2)).toFixed(0)} % of the sites); columns: the Sun ${SUNS.join(', ')} degrees up, in the west (left); rows: looked down on at ${DOWN.map((d) => d + ' (as it was), ' + d + ' (two tones)').join(', ')} degrees`);
