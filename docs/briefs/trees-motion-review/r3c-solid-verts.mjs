// Replay 3c: the solids' vertices as handed over (shared corners), a tree; and what is handed over at 45 m over the made-up wood.
import { makeTrees, shaderFar } from './harness.mjs';
const W = makeTrees({}); const { trees, rig, place } = W;
let v = 0, t = 0, n = 0; for (const s of trees.solids) { v += s.geo.attributes.position.count; t += s.tris; n++; }
console.log(`a solid: ${(t / n).toFixed(0)} triangles, ${(v / n).toFixed(0)} vertices handed over (corners shared), mean of ${n}`);
for (const H of [25, 45, 60]) { place(0, 3, H); trees.dirty = true; trees.update(rig, 265, 0); trees.update(rig, 265, 0.03);
  let hv = 0, dv = 0, cutN = 0, beyond = 0, lowN = 0, tot = 0;
  for (const trio of trees.sets.flat()) { if (!trio.solid.mesh.visible) continue; const pv = trio.solid.geo.attributes.position.count; hv += pv * trio.solid.geo.instanceCount;
    for (let i = 0; i < trio[2].count; i++) { const f = shaderFar(trees, trio[2], i); tot++; if (f.solid) dv += pv; else if (f.footLen > trees.shared.uTreeRadius.value) beyond++; else if (f.out) cutN++; else lowN++; } }
  console.log(`eye ${H} m over the floor: solids' vertices run ${(hv / 1000).toFixed(0)}k a frame, of trees that can show a solid ${(dv / 1000).toFixed(0)}k; of the ${tot} trees handed over: inside the near radius (cut) ${cutN}, beyond the reach ${beyond}, seen from too low ${lowN}`); }
