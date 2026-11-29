// Replay 3b: the page's time for the lists over a closed wood (Node on this machine: a phone's core is of the same order).
import { makeTrees } from './harness.mjs';
const MIX = [[61, 2], [4, 2], [27, 1], [5, 1], [64, 0.8], [65, 0.4]], TOT = MIX.reduce((a, m) => a + m[1], 0);
const W = makeTrees({ treeOf: (rnd) => { let r = rnd() * TOT, sp = MIX[0][0]; for (const [s, w] of MIX) { if (r < w) { sp = s; break; } r -= w; } return { tall: 8 + 30 * rnd(), wide: 0.9, species: sp, own: rnd() }; } });
const { trees, rig, place } = W;
for (const H of [1.7, 30]) {
  let tb = [], tf = [];
  for (let k = 0; k < 12; k++) { place(-150 + k * 26, 3, H); const t = performance.now(); trees._build(rig, 240); tb.push(performance.now() - t); }
  const n = trees._list.length;
  for (let k = 0; k < 40; k++) { place(136 + k * 0.5, 3, H); const t = performance.now(); trees._fine(rig.pos); tf.push(performance.now() - t); }
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1], max = (a) => Math.max(...a.slice(2));
  console.log(`eye ${H} m over the floor: the whole list (${n} trees) median ${med(tb).toFixed(1)} ms, worst ${max(tb).toFixed(1)} ms; the close and near lists median ${med(tf).toFixed(2)} ms, worst ${max(tf).toFixed(2)} ms`);
}
// how often: flight speed is max(7, 0.2 x height) m/s, three times that boosted (controls/speedLaw.js)
for (const [H, boost] of [[30, 1], [30, 3], [60, 3], [120, 3]]) { const v = Math.max(7, 0.2 * H) * boost; console.log(`  flying ${H} m up${boost > 1 ? ', boosted' : ''} (${v.toFixed(0)} m/s): the whole list every ${(25 / v).toFixed(2)} s (every ${Math.max(1, Math.round(25 / v * 30))} frames at 30 a second)`); }
