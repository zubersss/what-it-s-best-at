// What a crown-top picture holds: covered texels, and of them wood (blue > 0.75), petals (blue about a half), leaves.
import { readPng } from '../../../scripts/lib/png.mjs';
import { CROWN, CROWNS, crownCell, impostorCell, IMP_W, IMP_H } from '../../../src/life/treeAtlasLayout.js';
const t0 = Date.now(); const img = readPng('../../../public/data/tree_atlas.png'); const ch = img.data.length / (img.w * img.h);
console.log(`atlas ${img.w} x ${img.h}, ${ch} channels (${Date.now() - t0} ms)`);
const stat = (x0, y0, w, h) => { let cov = 0, wood = 0, petal = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const o = (y * img.w + x) * ch; if (img.data[o] / 255 < 0.42) continue; cov++; const b = img.data[o + 2] / 255; if (b > 0.75) wood++; else if (b > 0.25) petal++; } return { cov, wood, petal, n: w * h }; };
for (const [kind, k] of Object.entries(CROWNS)) { const [x, y] = crownCell(k), s = stat(x, y, CROWN, CROWN); console.log(`crown top ${kind}: covered ${(100 * s.cov / s.n).toFixed(0)} % of the cell; of that wood ${(100 * s.wood / Math.max(1, s.cov)).toFixed(1)} %, petals ${(100 * s.petal / Math.max(1, s.cov)).toFixed(1)} %`); }
for (const [name, arch] of [['slender (aspen)', 7], ['broadleaf', 2], ['blossom', 8], ['conifer', 0]]) { const [x, y] = impostorCell(arch, 0), s = stat(x, y, IMP_W, IMP_H); console.log(`whole tree ${name}: covered ${(100 * s.cov / s.n).toFixed(0)} %; of that wood ${(100 * s.wood / Math.max(1, s.cov)).toFixed(1)} %, petals ${(100 * s.petal / Math.max(1, s.cov)).toFixed(1)} %`); }
