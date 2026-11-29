// Replay 9: what a tree covers of the picture on the two sides of the 60 m line (its near mesh inside, its solid or its
// pictures outside), seen from above. REAL meshes, the REAL atlas's cut-out (cover >= 0.42, the shader's nearest cut);
// orthographic from the eye's direction; a 20 m tree of crown width 1; 5 cm a pixel. The far make's sizes by hand from TREE_VERT.
import { ss, FORM, ROOT } from './harness.mjs';
import { readPng } from '../../../scripts/lib/png.mjs';
const { makeTreeGeometries } = await import(ROOT + '/src/life/treeGeometry.js');
const L = await import(ROOT + '/src/life/treeAtlasLayout.js');
const img = readPng(ROOT + '/public/data/tree_atlas.png'), geos = makeTreeGeometries();
const cover = (u, v) => img.data[(Math.min(L.ATLAS_H - 1, Math.max(0, Math.floor(v * L.ATLAS_H))) * L.ATLAS_W + Math.min(L.ATLAS_W - 1, Math.max(0, Math.floor(u * L.ATLAS_W)))) * 3] / 255;
const TALL = 20, PX = 0.05, N = 1000, NAMES = ['conifer', 'pine', 'broadleaf', 'tropical', 'umbrella', 'bush', 'palm', 'slender', 'blossom'];
function area(geo, downT, kind, g = 1) {
  const grid = new Uint8Array(N * N), el = Math.asin(downT), az = 0.6;
  const f = [Math.cos(el) * Math.cos(az), -Math.sin(el), Math.cos(el) * Math.sin(az)], r = [-Math.sin(az), 0, Math.cos(az)], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const edge = (1 - ss(FORM.EDGE0, FORM.EDGE1, downT)), rose = 0.55 + 0.45 * ss(FORM.TOP0, FORM.TOP1, downT);
  const P = geo.attributes.position.array, Lf = geo.attributes.aLeaf.array, U = geo.attributes.aUv.array, C = geo.attributes.aCrown.array, n = P.length / 9;
  let x0g = N, x1g = 0;
  for (let t = 0; t < n; t++) {
    const s = [], uv = [];
    for (let k = 0; k < 3; k++) {
      const i = t * 3 + k; let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (kind === 'far') { if (C[i * 3 + 2] > 2.5) { x *= rose; z *= rose; } else if (Lf[i] > 3.5) { x *= edge; z *= edge; } }
      x *= TALL; y *= TALL; z *= TALL;
      s.push([(x * r[0] + y * r[1] + z * r[2]) / PX + N / 2, (x * u[0] + y * u[1] + z * u[2]) / PX + N / 4]); uv.push([U[i * 2], U[i * 2 + 1]]);
    }
    if (kind === 'far' && Lf[t * 3] > 3.5 && edge <= 0) continue;
    const [a, b, c] = s, den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(den) < 1e-9) continue;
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
}
console.log('m2 of the picture a 20 m tree covers, variant 0 | 45 degrees down: near mesh, outside the line (what, m2, x) | 70 degrees down: near mesh, outside (what, m2, x)');
for (let a = 0; a < geos.length; a++) {
  const trio = geos[a][0], late = FORM.solidLate(a), cols = [];
  for (const deg of [45, 70]) {
    const downT = Math.sin(deg * Math.PI / 180), g = ss(late ? FORM.SOLID0 : FORM.SOLID_B0, late ? FORM.SOLID1 : FORM.SOLID_B1, downT);
    const near = area(trio[1], downT, 'near');
    // (outside the line: the solid where it is full grown, its pictures where it has not begun; in between both, part grown: replay 4)
    const out = g >= 1 ? area(trio.solid, downT, 'solid') : g <= 0 ? area(trio[2], downT, 'far') : null;
    cols.push(out == null ? `near ${near.toFixed(0)}, outside part grown (${(100 * g).toFixed(0)} %)` : `near ${near.toFixed(0)}, ${g >= 1 ? 'solid' : 'pictures'} ${out.toFixed(0)} (x${(out / near).toFixed(2)})`);
  }
  console.log(`  ${NAMES[a].padEnd(9)} | ${cols.join(' | ')}`);
}
