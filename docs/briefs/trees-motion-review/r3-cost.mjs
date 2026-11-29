// Replay 3: what the lists hold and hand the GPU by the eye's height over a closed wood (7 m lattice, trees 8..38 m,
// Haven's high-parkland species), with the REAL Trees: the stem rule (as it is) against the foot rule (as it was), counted
// from the same list; the solids handed over against the solids the shader can draw; the page's time for the lists.
import { makeTrees, shaderFar, LOD } from './harness.mjs';
const MIX = [[61, 2], [4, 2], [27, 1], [5, 1], [64, 0.8], [65, 0.4]], TOT = MIX.reduce((a, m) => a + m[1], 0);
const W = makeTrees({ treeOf: (rnd) => { let r = rnd() * TOT, sp = MIX[0][0]; for (const [s, w] of MIX) { if (r < w) { sp = s; break; } r -= w; } return { tall: 8 + 30 * rnd(), wide: 0.9, species: sp, own: rnd() }; } });
const { trees, rig, place } = W;
const triOf = (lod) => { let t = 0, n = 0; for (const trio of trees.sets.flat()) { t += trio[lod].tris; n++; } return t / n; };
const solidTri = trees.solids.reduce((a, s) => a + s.tris, 0) / trees.solids.length;
console.log(`triangles a tree (mean over the 27 shapes): close ${triOf(0).toFixed(0)}, near ${triOf(1).toFixed(0)}, far cards ${triOf(2).toFixed(0)}, solid ${solidTri.toFixed(0)}`);
console.log('eye over the floor | stem rule: close, near, their triangles | foot rule: close, near, triangles | far list | solids handed over (trees, triangles) | solids the shader draws (trees, triangles) | cards the shader draws');
for (const H of [1.7, 15, 25, 45, 60, 80, 100, 120, 200]) {
  place(0, 3, H); rig.velocity.set(0, 0, 0); trees.dirty = true; trees.update(rig, 265, 0); trees.update(rig, 265, 0.03);
  let c = 0, n = 0, tri = 0, fc = 0, fn = 0, ftri = 0, far = 0, sHand = 0, sHandTri = 0, sDraw = 0, sDrawTri = 0, cards = 0;
  const A = trees.anchor, ex = rig.pos.x - A.x, ey = rig.pos.y - A.y, ez = rig.pos.z - A.z;
  for (const trio of trees.sets.flat()) {
    c += trio[0].count; n += trio[1].count; tri += trio[0].count * trio[0].tris + trio[1].count * trio[1].tris; far += trio[2].count;
    if (trio.solid.mesh.visible) { sHand += trio.solid.geo.instanceCount; sHandTri += trio.solid.geo.instanceCount * trio.solid.tris; }
    for (let i = 0; i < trio[2].count; i++) { const f = shaderFar(trees, trio[2], i); if (f.solid) { sDraw++; sDrawTri += trio.solid.tris; } if (f.cards) cards++; }
  }
  // the foot rule, from the whole list (every tree in reach, feet from the anchor = the eye here)
  for (const e of trees._list) { const d2 = (e.x - ex) ** 2 + (e.y - ey) ** 2 + (e.z - ez) ** 2, m = LOD.makeOf(d2, 20, 60); if (m === 0) { fc++; ftri += e.trio[0].tris; } else if (m === 1) { fn++; ftri += e.trio[1].tris; } }
  console.log(`  ${String(H).padStart(5)} m | ${String(c).padStart(3)}, ${String(n).padStart(3)}, ${(tri / 1000).toFixed(0).padStart(3)}k | ${String(fc).padStart(3)}, ${String(fn).padStart(3)}, ${(ftri / 1000).toFixed(0).padStart(3)}k | ${far} | ${sHand}, ${(sHandTri / 1000).toFixed(0)}k | ${sDraw}, ${(sDrawTri / 1000).toFixed(0)}k | ${cards}`);
}
// the page's time: the whole list and the fine lists, as flown (this machine, Node)
{ place(0, 3, 30); let tb = 0, nb = 0, tf = 0, nf = 0;
  for (let k = 0; k < 30; k++) { place(k * 26, 3, 30); const t = performance.now(); trees._build(rig, 240); tb += performance.now() - t; nb++; }
  for (let k = 0; k < 60; k++) { place(29 * 26 + k * 0.4, 3, 30); const t = performance.now(); trees._fine(rig.pos); tf += performance.now() - t; nf++; }
  let tl = 0; for (let k = 0; k < 200; k++) { place(29 * 26, 3, 1.7); const t = performance.now(); trees._lookDown(rig); tl += performance.now() - t; }
  console.log(`page time here (Node, one core): the whole list ${(tb / nb).toFixed(2)} ms (${trees._list.length} trees), the close and near lists ${(tf / nf).toFixed(2)} ms, the looked-down test on the ground (no early out) ${(tl / 200).toFixed(3)} ms a frame`); }
// a walker on a hillside who looks down on ONE tree: are all the solids handed over?
{ place(0, 3, 1.7); trees.dirty = true; trees.update(rig, 265, 0); trees.update(rig, 265, 0.03); const flat = trees.lookedDown;
  console.log(`walker on level ground: lookedDown ${flat}, solids handed over ${trees.solidTrees}`); }
