// Replay 4: how much of the picture a far-list tree covers as the eye's angle takes it from its pictures to its solid make.
// The REAL meshes (treeGeometry.js: far mesh and solid) and the REAL atlas's cut-out; the vertex shader's sizes copied BY HAND
// from TREE_VERT (trees.js 173-190): cards x edge, rosette x (1 - solidG) x mix(0.55, 1, smoothstep(TOP0, TOP1, downT)),
// solid faces mix(aCrown, p, solidG). The tree seen from the eye's direction (orthographic), a 20 m tree, crown width 1, 5 cm a pixel.
import { ss, FORM, ROOT } from './harness.mjs';
import { readPng } from '../../../scripts/lib/png.mjs';
const { makeTreeGeometries } = await import(ROOT + '/src/life/treeGeometry.js');
const L = await import(ROOT + '/src/life/treeAtlasLayout.js');
const img = readPng(ROOT + '/public/data/tree_atlas.png'), geos = makeTreeGeometries();
const cover = (u, v) => img.data[(Math.min(L.ATLAS_H - 1, Math.max(0, Math.floor(v * L.ATLAS_H))) * L.ATLAS_W + Math.min(L.ATLAS_W - 1, Math.max(0, Math.floor(u * L.ATLAS_W)))) * 3] / 255;
const TALL = 20, PX = 0.05, N = 900;
function area(arch, downT, g, parts) {
  const trio = geos[arch][0], grid = new Uint8Array(N * N), el = Math.asin(downT), az = 0.6;
  // the view: looking along (cos el cos az, -sin el, cos el sin az); screen x = right, y = up
  const f = [Math.cos(el) * Math.cos(az), -Math.sin(el), Math.cos(el) * Math.sin(az)], r = [-Math.sin(az), 0, Math.cos(az)], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const edge = (1 - ss(FORM.EDGE0, FORM.EDGE1, downT)) * (1 - g), rose = (1 - g) * (0.55 + 0.45 * ss(FORM.TOP0, FORM.TOP1, downT));
  const draw = (geo, solid) => {
    const P = geo.attributes.position.array, Lf = geo.attributes.aLeaf.array, U = geo.attributes.aUv.array, C = geo.attributes.aCrown.array, n = P.length / 9;
    for (let t = 0; t < n; t++) {
      const s = [], uv = [];
      for (let k = 0; k < 3; k++) {
        const i = t * 3 + k; let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        if (solid) { if (Lf[i] > 0.5) { x = C[i * 3] + (x - C[i * 3]) * g; y = C[i * 3 + 1] + (y - C[i * 3 + 1]) * g; z = C[i * 3 + 2] + (z - C[i * 3 + 2]) * g; } }
        else if (C[i * 3 + 2] > 2.5) { x *= rose; z *= rose; } else if (Lf[i] > 3.5) { x *= edge; z *= edge; }
        x *= TALL; y *= TALL; z *= TALL;
        s.push([(x * r[0] + y * r[1] + z * r[2]) / PX + N / 2, (x * u[0] + y * u[1] + z * u[2]) / PX + N / 4]); uv.push([U[i * 2], U[i * 2 + 1]]);
      }
      const [a, b, c] = s, den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(den) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(N - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(N - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const w0 = ((b[1] - c[1]) * (px + 0.5 - c[0]) + (c[0] - b[0]) * (py + 0.5 - c[1])) / den, w1 = ((c[1] - a[1]) * (px + 0.5 - c[0]) + (a[0] - c[0]) * (py + 0.5 - c[1])) / den, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        if (uv[0][0] >= 0 && cover(w0 * uv[0][0] + w1 * uv[1][0] + w2 * uv[2][0], w0 * uv[0][1] + w1 * uv[1][1] + w2 * uv[2][1]) < 0.42) continue;
        grid[py * N + px] = 1;
      }
    }
  };
  if (parts !== 'solid' && (edge > 0 || g < 1)) draw(trio[2], false);
  if (parts !== 'pictures' && g > 0) draw(trio.solid, true);
  let n = 0; for (let i = 0; i < grid.length; i++) n += grid[i];
  return n * PX * PX;
}
for (const [name, arch, s0, s1] of [['fir (shape 0)', 0, FORM.SOLID0, FORM.SOLID1], ['broadleaf (shape 2)', 2, FORM.SOLID_B0, FORM.SOLID_B1], ['pine (shape 1)', 1, FORM.SOLID_B0, FORM.SOLID_B1]]) {
  console.log(`${name}, 20 m tall: its solid grows between ${(Math.asin(s0) * 180 / Math.PI).toFixed(0)} and ${(Math.asin(s1) * 180 / Math.PI).toFixed(0)} degrees down`);
  for (const k of [-0.15, 0, 0.25, 0.5, 0.75, 1, 1.15]) {
    const downT = s0 + (s1 - s0) * k, g = ss(s0, s1, downT);
    const both = area(arch, downT, g, 'both'), pic = area(arch, downT, 0, 'pictures'), sol = area(arch, downT, 1, 'solid');
    console.log(`  ${(Math.asin(Math.min(1, downT)) * 180 / Math.PI).toFixed(0).padStart(3)} degrees down, solid grown ${(100 * g).toFixed(0).padStart(3)} %: the tree covers ${both.toFixed(1).padStart(5)} m2 (its pictures alone at full size ${pic.toFixed(1)}, its solid alone full grown ${sol.toFixed(1)})  -> ${(100 * both / Math.max(pic, sol)).toFixed(0)} % of the larger`);
  }
}
