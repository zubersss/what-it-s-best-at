// Replay 1c: the trees drawn by two lists at once (near mesh and far cards): how far from the near radius at the last choice?
// And the lists against the shader's cut with the governor's savings on, bobbing up and down over the wood.
import { makeTrees, shaderFar, LOD } from './harness.mjs';
const W = makeTrees({}); const { trees, rig, place } = W;
function run(name, path, seconds, setup) {
  trees.dirty = true; setup?.();
  let last = null, nobody = 0, twice = 0, worst = 0, frames = 0, late = 0, lateD = 1e9;
  for (let f = 0; f <= seconds * 30; f++) {
    const t = f / 30, [e, n, h] = path(t), p = place(e, n, h).clone(); if (last) rig.velocity.subVectors(p, last).multiplyScalar(30); last = p;
    trees.update(rig, W.day, t); frames++;
    const sh = trees.shared, cut = sh.uLodCut.value, u = sh.uTreeUp.value, a = sh.uAnchorRel.value, rad = sh.uTreeRadius.value, seen = new Map();
    const near = LOD.radii(trees.fraction, trees.closeOn !== false).near;
    for (const trio of trees.sets.flat()) for (const lod of [0, 1, 2]) { const s = trio[lod]; for (let i = 0; i < s.count; i++) {
      const I = s.iA.array, x = I[4 * i], y = I[4 * i + 1], z = I[4 * i + 2], h = I[4 * i + 3];
      if (Math.hypot(a.x + x, a.y + y, a.z + z) > rad - 1) continue;
      const dCut = Math.sqrt(LOD.treeD2(x - cut.x, y - cut.y, z - cut.z, u.x, u.y, u.z, h));
      if (lod === 2 && dCut < cut.w) { if (!seen.has(`${x},${y},${z}`)) seen.set(`${x},${y},${z}`, { n: 0, dCut }); continue; }
      const k = `${x},${y},${z}`, e2 = seen.get(k) || { n: 0, dCut }; e2.n++; seen.set(k, e2);
      // a far card still drawn although the eye NOW is well inside the near radius of it (the lists are a step old)
      if (lod === 2) { const dNow = Math.sqrt(LOD.treeD2(a.x + x, a.y + y, a.z + z, u.x, u.y, u.z, h)); if (dNow < near) { late++; lateD = Math.min(lateD, dNow); } }
    } }
    for (const e2 of seen.values()) { if (e2.n === 0) nobody++; if (e2.n > 1) { twice++; worst = Math.max(worst, Math.abs(e2.dCut - near)); } }
  }
  console.log(`${name}: ${frames} frames; by no list ${nobody}; by two ${twice} (the farthest of them ${worst.toFixed(4)} m from the near radius at the choice); far cards drawn inside the near radius of the eye as it is now: ${late} tree-frames, the nearest ${lateD < 1e9 ? lateD.toFixed(1) + ' m' : '-'}`);
}
run('bobbing 20..70 m over the floor at 12 m/s forward', (t) => [-120 + 12 * t, 3, 45 + 25 * Math.sin(t * 0.9)], 20);
run('the same, trees-far (0.66)', (t) => [-120 + 12 * t, 3, 45 + 25 * Math.sin(t * 0.9)], 20, () => trees.setFraction(0.66));
run('the same, close mesh off', (t) => [-120 + 12 * t, 3, 45 + 25 * Math.sin(t * 0.9)], 20, () => { trees.setFraction(1); trees.closeOn = false; trees.dirty = true; });
run('boosted 36 m/s at 60 m, full shapes', (t) => [-200 + 36 * t, 3, 60], 11, () => { trees.closeOn = true; trees.dirty = true; });
run('sinking fast 30 m/s onto the wood from 150 m', (t) => [0, 3, Math.max(8, 150 - 30 * t)], 6);
