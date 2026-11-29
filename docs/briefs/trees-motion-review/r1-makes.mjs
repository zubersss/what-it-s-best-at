// Replay 1: every tree inside the radius, frame by frame, with the REAL Trees lists and the shader's
// tests copied by hand (harness.mjs shaderFar): drawn by how many makes? Walk, level flight, climb, sink.
import { makeTrees, shaderFar, LOD, THREE } from './harness.mjs';
const t0 = Date.now();
const W = makeTrees({});          // firs 8..38 m on a 7 m lattice (species 3: Douglas fir, evergreen)
const { trees, rig, place } = W;
console.log(`wood: ${W.total} trees in 121 blocks (${Date.now() - t0} ms)`);
const keyOf = (s, i) => { const I = s.iA.array, A = trees.anchor; return `${Math.round((A.x + I[4 * i]) * 4)},${Math.round((A.y + I[4 * i + 1]) * 4)},${Math.round((A.z + I[4 * i + 2]) * 4)}`; };
function frame(stats) {
  const sh = trees.shared, a = sh.uAnchorRel.value, rad = sh.uTreeRadius.value, by = new Map();
  const add = (k, what) => { const e = by.get(k) || []; e.push(what); by.set(k, e); };
  let nClose = 0, nNear = 0, tris = 0;
  for (const trio of trees.sets.flat()) {
    for (const lod of [0, 1]) { const s = trio[lod]; if (!s.mesh.visible) continue; for (let i = 0; i < s.count; i++) { const I = s.iA.array; if (Math.hypot(a.x + I[4 * i], a.y + I[4 * i + 1], a.z + I[4 * i + 2]) > rad) continue; add(keyOf(s, i), lod); if (lod) nNear++; else nClose++; tris += s.tris; } }
    const s = trio[2]; if (!s.mesh.visible) continue;
    for (let i = 0; i < s.count; i++) {
      const f = shaderFar(trees, s, i);
      if (f.footLen > rad - 1) continue;          // (the line with the far forest: not this replay's business)
      if (f.out) { add(keyOf(s, i), null); continue; }
      const solidDrawn = f.solid && trio.solid.mesh.visible && trio.solid.geo.instanceCount > i;
      const any = f.cards || f.rosette || solidDrawn;
      add(keyOf(s, i), any ? 2 : 'none');
      if (!any) { stats.noMake++; stats.noMakeEx ??= `downT ${f.downT.toFixed(2)} solidG ${f.solidG.toFixed(2)} foot ${f.footLen.toFixed(0)} m, solids handed over: ${trio.solid.mesh.visible}`; }
      if (f.solid && !solidDrawn) stats.solidMissing++;
    }
  }
  for (const [k, e] of by) { const d = e.filter((x) => x !== null); if (d.length === 0) stats.nobody++; if (d.length > 1) stats.twice++; if (d.includes('none')) stats.blank++; }
  stats.frames++; stats.maxClose = Math.max(stats.maxClose, nClose); stats.maxNear = Math.max(stats.maxNear, nNear); stats.maxTris = Math.max(stats.maxTris, tris);
}
function run(name, path, seconds, fps = 30) {
  trees.setWorld(W.world); trees.atlasReady = true; for (const b of trees.blocks.values()) b.used = 1e12;
  // (setWorld cleared the blocks: plant again)
  const st = { frames: 0, nobody: 0, twice: 0, blank: 0, noMake: 0, solidMissing: 0, maxClose: 0, maxNear: 0, maxTris: 0, builds: 0, fines: 0 };
  let last = null, lastBuilt = null, lastFine = null;
  for (let f = 0; f <= seconds * fps; f++) {
    const t = f / fps, [e, n, h] = path(t), p = place(e, n, h).clone();
    if (last) rig.velocity.subVectors(p, last).multiplyScalar(fps); last = p;
    trees.update(rig, W.day, t);
    if (!lastBuilt || !lastBuilt.equals(trees.builtAt)) { st.builds++; lastBuilt = trees.builtAt.clone(); }
    if (!lastFine || !lastFine.equals(trees.fineAt)) { st.fines++; lastFine = trees.fineAt.clone(); }
    frame(st);
  }
  console.log(`${name}: ${st.frames} frames, ${st.builds} whole lists, ${st.fines} choices; tree-frames drawn by no list ${st.nobody}, by two ${st.twice}; in a far list with no make drawn ${st.noMake}${st.noMakeEx ? ' (' + st.noMakeEx + ')' : ''}; solid wanted, not handed over ${st.solidMissing}; most close ${st.maxClose}, near ${st.maxNear}, their triangles ${(st.maxTris / 1000).toFixed(0)}k`);
  return st;
}
// keep the blocks through setWorld
const keep = new Map(trees.blocks); const _sw = trees.setWorld.bind(trees); trees.setWorld = (w) => { _sw(w); for (const [k, b] of keep) trees.blocks.set(k, b); trees.serial = 100001; };
run('walking 4.5 m/s', (t) => [-120 + 4.5 * t, 3, 1.7], 40);
run('level flight 25 m over the floor, 12 m/s', (t) => [-150 + 12 * t, 3, 25], 22);
run('level flight 60 m over, 20 m/s', (t) => [-150 + 20 * t, 3, 60], 14);
run('level flight 120 m over, 30 m/s', (t) => [-150 + 30 * t, 3, 120], 9);
run('sinking 150 -> 5 m at 15 m/s, 10 m/s forward', (t) => [-100 + 10 * t, 3, Math.max(5, 150 - 15 * t)], 12);
run('climbing 3 -> 200 m at 20 m/s straight up', (t) => [0, 3, 3 + 20 * t], 10);
run('diving 45 degrees 200 -> 10 m at 40 m/s', (t) => [-150 + 28 * t, 3, Math.max(10, 200 - 28 * t)], 9);
console.log(`(${Date.now() - t0} ms)`);
