// Replay 8: bare trees looked down on. The REAL Trees lists on Haven's opening day (life day 265 at lat -48.5: the first day of
// spring there) over a made-up wood of Haven's high-parkland species on level ground; the shader's tests by hand (harness shaderFar):
//  a far-list tree's upright pictures are culled when edge <= 0 (downT >= EDGE1 = 0.93, 68 degrees);
//  its rosette's texels are thrown away when hash < gone * 1.05 (fragment shader; a petal stays while the tree is in flower): all of them at gone >= 0.96;
//  its solid needs gone < 0.5. A bare tree then has NO make, while its cards still cast its shadow (the shadow pass has edge = 1).
import { makeTrees, shaderFar, COVER, FORM } from './harness.mjs';
const MIX = [[61, 2], [4, 2], [27, 1], [5, 1], [64, 0.8], [65, 0.4]], TOT = MIX.reduce((a, m) => a + m[1], 0);
const W = makeTrees({ lat: -48.5, treeOf: (rnd) => { let r = rnd() * TOT, sp = MIX[0][0]; for (const [s, w] of MIX) { if (r < w) { sp = s; break; } r -= w; } return { tall: 12 + 16 * rnd(), wide: 0.9, species: sp, own: rnd() }; } });
const { trees, rig, place, up } = W;
console.log('eye over the floor | far-list trees in reach | bare (gone > 0.95, not in flower) | of them with no make drawn | the farthest of those along the ground | bare ones with narrowed pictures (edge < 1)');
for (const H of [1.7, 40, 60, 80, 100, 150, 200]) {
  place(0, 3, H); rig.velocity.set(0, 0, 0); trees.dirty = true; trees.update(rig, 265, 0); trees.update(rig, 265, 0.03);
  let inReach = 0, bare = 0, none = 0, far = 0, narrow = 0;
  for (const trio of trees.sets.flat()) { const s = trio[2]; for (let i = 0; i < s.count; i++) {
    const f = shaderFar(trees, s, i); if (f.out) continue; inReach++;
    const open = s.iE.array[4 * i + 3], isBare = f.gone > 0.95 && !(open > 0);
    if (!isBare) continue; bare++;
    const roseLeft = Math.max(0, 1 - f.gone * 1.05);          // (share of the rosette's leaf texels kept)
    if (f.edge <= 0 && roseLeft <= 0 && f.solidG <= 0) { none++; const a = trees.shared.uAnchorRel.value, I = s.iA.array, x = a.x + I[4 * i], y = a.y + I[4 * i + 1], z = a.z + I[4 * i + 2], v = x * up.x + y * up.y + z * up.z; far = Math.max(far, Math.sqrt(Math.max(0, x * x + y * y + z * z - v * v))); }
    else if (f.edge < 1) narrow++;
  } }
  console.log(`  ${String(H).padStart(5)} m | ${String(inReach).padStart(4)} | ${String(bare).padStart(4)} | ${String(none).padStart(4)} | ${far.toFixed(0).padStart(3)} m | ${narrow}`);
}
const sp = COVER.SPECIES[5]; console.log(`(aspen on that day: gone ${COVER.treeLook(sp, 265, 250000 * Math.cos(-48.5 * Math.PI / 180), 0, 250000 * Math.sin(-48.5 * Math.PI / 180), 250000, 0.5, {}).gone}; EDGE0 ${FORM.EDGE0}, EDGE1 ${FORM.EDGE1})`);
