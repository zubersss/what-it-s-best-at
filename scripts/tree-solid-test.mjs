// The trees' solid make (life/treeGeometry.js, solidOf: what a tree is to whoever looks down
// on it) is the same tree as its middle-distance mesh, and fit to be drawn (no browser, seconds):
//   node scripts/tree-solid-test.mjs [--break tall|wide|lean|grow|cover]
// For every shape and variant: 24 to 90 triangles; its top within 7 % of the tree's height of
// the middle mesh's foliage top, its crown between 0.55 and 1.2 of that foliage's reach, its
// crown's middle within 0.08 of a tree height of it sideways (the lean), or a tree would change
// shape as the eye rises; every face's point of growth (aCrown) inside the solid's own box,
// the stem's its own vertex; its faces plain (aLeaf 1.5, no picture: fir, palm) or cards of the
// trees' picture (3: the domes of the other shapes), its tones 0..1; and the
// shaders that draw it know the code 1.5 (--break: one measure put wrong, to see its check fail).
// And seen from above (70 degrees down, and 45 where the solid is whole by then) a solid covers
// what its near mesh covers, between 0.8 and 1.25 of it, drawn here with the trees' own picture
// cut as the shader cuts it: the two change over at the 60 m line, and a cherry's solid once
// covered 1.4 times its near mesh's ground, a fir's three quarters of its
// (docs/briefs/trees-motion-review.md, 8).
import fs from 'node:fs';
import { makeTreeGeometries } from '../src/life/treeGeometry.js';
import { ATLAS_W, ATLAS_H } from '../src/life/treeAtlasLayout.js';
import { SOLID0, SOLID1, SOLID_B0, SOLID_B1, solidLate } from '../src/life/farTreeForm.js';
import { readPng } from './lib/png.mjs';
const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
const NAMES = ['conifer', 'pine', 'broadleaf', 'tropical', 'umbrella', 'bush', 'palm', 'slender', 'blossom'];
let failed = 0; const fail = (m) => { console.log('FAILED: ' + m); failed++; };
const pct = (a, q) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; };
const geos = makeTreeGeometries(), rows = [];
geos.forEach((variants, a) => variants.forEach((trio, v) => {
  const name = `${NAMES[a]} ${v}`, S = trio.solid, N = trio[1];
  if (!S) return fail(`${name}: no solid make`);
  const sp = S.attributes.position.array, sl = S.attributes.aLeaf.array, sc = S.attributes.aCrown.array, sw = S.attributes.aSway.array, su = S.attributes.aUv.array;
  const np = N.attributes.position.array, nl = N.attributes.aLeaf.array;
  const pts = (P, L, on) => { const o = []; for (let i = 0; i < L.length; i++) if (on(L[i])) o.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); return o; };
  const sf = pts(sp, sl, (l) => l > 0.5), nf = pts(np, nl, (l) => l > 0.5);
  const mid = (Q) => [0, 2].map((i) => Q.reduce((x, p) => x + p[i], 0) / Q.length), reach = (Q, m) => pct(Q.map((p) => Math.hypot(p[0] - m[0], p[2] - m[1])), 0.95);
  const sm = mid(sf), nm = mid(nf);
  let top = Math.max(...sf.map((p) => p[1])), wide = reach(sf, sm) / reach(nf, nm), lean = Math.hypot(sm[0] - nm[0], sm[1] - nm[1]);
  const ntop = pct(nf.map((p) => p[1]), 0.99);
  if (brk === 'tall') top += 0.2; if (brk === 'wide') wide *= 1.6; if (brk === 'lean') lean += 0.2;
  const tris = sl.length / 3;
  if (tris < 24 || tris > 90) fail(`${name}: ${tris} triangles (24 to 90)`);
  if (Math.abs(top - ntop) > 0.07) fail(`${name}: its top at ${top.toFixed(3)} of the tree's height, the middle mesh's foliage at ${ntop.toFixed(3)}`);
  if (wide < 0.55 || wide > 1.2) fail(`${name}: its crown ${wide.toFixed(2)} of the middle mesh's reach (0.55 to 1.2)`);
  if (lean > 0.08) fail(`${name}: its crown's middle ${lean.toFixed(3)} of a tree height off the middle mesh's`);
  // box, growth points, codes, tones
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < sl.length; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], sp[i * 3 + k]); hi[k] = Math.max(hi[k], sp[i * 3 + k]); }
  let badGrow = 0, badCode = 0, badTone = 0;
  for (let i = 0; i < sl.length; i++) {
    const g = [sc[i * 3], sc[i * 3 + 1] + (brk === 'grow' && sl[i] > 0.5 ? 2 : 0), sc[i * 3 + 2]];
    if (sl[i] < 0.5) { if (g.some((x, k) => Math.abs(x - sp[i * 3 + k]) > 1e-6)) badGrow++; }
    else { if (g.some((x, k) => x < lo[k] - 0.02 || x > hi[k] + 0.02)) badGrow++; const plain = Math.abs(sl[i] - 1.5) < 1e-6 && su[i * 2] < 0, dome = Math.abs(sl[i] - 3) < 1e-6 && su[i * 2] >= 0 && su[i * 2] <= 1 && su[i * 2 + 1] >= 0 && su[i * 2 + 1] <= 1; if (!plain && !dome) badCode++; if (!(sw[i * 2 + 1] >= 0 && sw[i * 2 + 1] <= 1)) badTone++; }
  }
  if (badGrow) fail(`${name}: ${badGrow} corners grow from a point outside the solid (aCrown)`);
  if (badCode) fail(`${name}: ${badCode} foliage corners that are neither plain faces of code 1.5 nor cards of the picture (3, inside it)`);
  if (badTone) fail(`${name}: ${badTone} corners with a tone outside 0..1`);
  rows.push(`${name}: ${tris} tris, top ${top.toFixed(2)}/${ntop.toFixed(2)}, crown x${wide.toFixed(2)}`);
}));
console.log('  ' + rows.filter((_, i) => i % 3 === 0).join('\n  '));
// what a tree covers of the picture seen from above: its near mesh against its solid (a 20 m
// tree, orthographic from the eye's direction, 5 cm a pixel; a card's texel counts where the
// picture's cover is 0.42 and more, the shader's nearest cut)
{
  const img = readPng(new URL('../public/data/tree_atlas.png', import.meta.url).pathname), TALL = 20, PX = 0.05, N = 1000;
  const cover = (u, v) => img.data[(Math.min(ATLAS_H - 1, Math.max(0, Math.floor(v * ATLAS_H))) * ATLAS_W + Math.min(ATLAS_W - 1, Math.max(0, Math.floor(u * ATLAS_W)))) * 3] / 255;
  const area = (geo, downT, widen = 1) => {
    const grid = new Uint8Array(N * N), el = Math.asin(downT), az = 0.6;
    const f = [Math.cos(el) * Math.cos(az), -Math.sin(el), Math.cos(el) * Math.sin(az)], r = [-Math.sin(az), 0, Math.cos(az)], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const P = geo.attributes.position.array, U = geo.attributes.aUv.array, n = P.length / 9;
    for (let t = 0; t < n; t++) {
      const sc = [], uv = [];
      for (let k = 0; k < 3; k++) { const i = t * 3 + k, x = P[i * 3] * TALL * widen, y = P[i * 3 + 1] * TALL, z = P[i * 3 + 2] * TALL * widen; sc.push([(x * r[0] + y * r[1] + z * r[2]) / PX + N / 2, (x * u[0] + y * u[1] + z * u[2]) / PX + N / 4]); uv.push([U[i * 2], U[i * 2 + 1]]); }
      const [a, b, c] = sc, den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(den) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(N - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(N - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const w0 = ((b[1] - c[1]) * (px + 0.5 - c[0]) + (c[0] - b[0]) * (py + 0.5 - c[1])) / den, w1 = ((c[1] - a[1]) * (px + 0.5 - c[0]) + (a[0] - c[0]) * (py + 0.5 - c[1])) / den, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        if (uv[0][0] >= 0 && cover(w0 * uv[0][0] + w1 * uv[1][0] + w2 * uv[2][0], w0 * uv[0][1] + w1 * uv[1][1] + w2 * uv[2][1]) < 0.42) continue;
        grid[py * N + px] = 1;
      }
    }
    let m = 0; for (let i = 0; i < grid.length; i++) m += grid[i];
    return m * PX * PX;
  };
  const line = [];
  geos.forEach((variants, a) => {
    const trio = variants[0], late = solidLate(a), cols = [];
    for (const deg of [45, 70]) {
      const downT = Math.sin(deg * Math.PI / 180);
      if (downT < (late ? SOLID1 : SOLID_B1)) continue;          // (the solid is not whole yet from there)
      const x = area(trio.solid, downT, brk === 'cover' ? 1.2 : 1) / area(trio[1], downT);
      if (x < 0.8 || x > 1.25) fail(`${NAMES[a]}: from ${deg} degrees down its solid covers ${x.toFixed(2)} of what its near mesh covers (0.8 to 1.25)`);
      cols.push(`${deg} deg x${x.toFixed(2)}`);
    }
    line.push(`${NAMES[a]} ${cols.join(', ')}`);
  });
  console.log('  covered from above, solid against near mesh: ' + line.join('; '));
}
// the shaders that draw it
const trees = fs.readFileSync(new URL('../src/life/trees.js', import.meta.url), 'utf8');
for (const t of ['bool solid = !card && vLeaf > 1.4 && vLeaf < 1.75;', 'if (solidMake && aLeaf > 0.5) p = mix(aCrown, p, solidGrow(solidG));', 'if (aLeaf > 1.75 && aLeaf < 3.5) { float ph', 'treeCull = treeCull || (solidMake ? solidG <= 0.0 : (aCrown.z > 2.5 && solidG >= 1.0));'])
  if (!trees.includes(t)) fail(`life/trees.js no longer has "${t}": the solid make's code (1.5) or its growth is read another way; bring this test in step`);
console.log(failed ? `tree solids: ${failed} FAILED` : `tree solids: every check passed (${rows.length} solids)`);
process.exit(failed ? 1 : 0);
