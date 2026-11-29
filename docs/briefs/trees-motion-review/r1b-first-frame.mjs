// Replay 1b: on which frames is a solid wanted by the shader (solidG > 0) and not handed over by the page?
import { makeTrees, shaderFar } from './harness.mjs';
const W = makeTrees({}); const { trees, rig, place } = W;
function count() { let want = 0, blank = 0; for (const trio of trees.sets.flat()) { const s = trio[2]; if (!s.mesh.visible) continue; for (let i = 0; i < s.count; i++) { const f = shaderFar(trees, s, i); if (f.out) continue; if (f.solid && !trio.solid.mesh.visible) { want++; if (!f.cards && !f.rosette) blank++; } } } return { want, blank }; }
const fps = 30;
// (a) arriving: the first frame the lists hold trees (a bookmark, a teleport, the first block's arrival)
for (const h of [60, 120, 200]) {
  trees.dirty = true; for (const s of trees.sets.flat(2)) { s.count = 0; s.geo.instanceCount = 0; s.mesh.visible = false; } for (const s of trees.solids) { s.geo.instanceCount = 0; s.mesh.visible = false; }
  const rows = [];
  for (let f = 0; f < 4; f++) { place(0, 3, h); rig.velocity.set(0, 0, 0); trees.update(rig, W.day, f / fps); const c = count(); rows.push(`frame ${f}: lookedDown ${trees.lookedDown}, solid wanted and not handed over ${c.want}, of them with no make at all ${c.blank}`); }
  console.log(`standing ${h} m over the wood's floor, lists empty before:\n  ` + rows.join('\n  '));
}
// (b) flying level at 120 m over the floor, 30 m/s: every frame after the first
{ let bad = 0, frames = 0; for (let f = 0; f < 300; f++) { place(-150 + f, 3, 120); rig.velocity.set(30, 0, 0); trees.update(rig, W.day, f / fps); if (f === 0) continue; frames++; const c = count(); if (c.want) bad++; } console.log(`level flight at 120 m, frames after the first: ${bad} of ${frames} with a solid wanted and not handed over`); }
// (c) sinking from 384 m (where trees begin to be shown) with reach growing as blocks arrive is not replayed here
