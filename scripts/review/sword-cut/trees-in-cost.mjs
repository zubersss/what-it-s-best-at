// Replay: what Trees.treesIn walks for the qi's stretch as the band widens. treesIn (src/life/trees.js
// 1122-1179) scans every far tile whose origin lies within S.r + 0.75 side + 60 of the shape's ball
// middle (S from life/treePowers.js shapeOf: the capsule's ball, r = arc/2 R + span/2 + ... + 50) and runs
// S.test on each of its trees (up to CAP = 12288 a tile), then, for every tree inside, a string key and a
// map lookup, then the drawn rule. Here: the real shapeOf, the far forest's tiles laid as a 900 m grid
// round the eye out to uFar.y = 5600 m, the tiles the scan reaches counted, and S.test timed per call.
//   node scripts/review/sword-cut/trees-in-cost.mjs
const { shapeOf } = await import('/home/user/what-it-s-best-at/src/life/treePowers.js');
const R = 250000, norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const P = (e, n) => norm([1, e / R, n / R]).map((x) => x * R);
const SIDE = 900, FAR = 5600;
// the eye at the origin, the aim 120 m ahead (+e), the first stretch's trees asked over its first 1500 m
for (const span of [900, 1740, 3000, 5000, 10000]) {
  const S = shapeOf({ a: P(120, 0), b: P(1620, 0), r: span / 2 });
  let tiles = 0, inside = 0, tested = 0;
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
    const o = P(i * SIDE, j * SIDE);
    if (Math.hypot(i * SIDE, j * SIDE) > FAR) continue;
    if (Math.hypot(o[0] - S.at[0], o[1] - S.at[1], o[2] - S.at[2]) > S.r + 0.75 * SIDE + 60) continue;
    tiles++;
  }
  // S.test over a tile's worth of points (a uniform wood, 3000 trees a tile), timed
  const pts = []; for (let k = 0; k < 200000; k++) pts.push(P((Math.random() - 0.5) * 2 * FAR, (Math.random() - 0.5) * 2 * FAR));
  let t0 = performance.now(); for (const p of pts) { tested++; if (S.test(p[0], p[1], p[2]) >= 0) inside++; }
  const us = (performance.now() - t0) * 1000 / pts.length;
  console.log(`band ${String(span).padStart(5)} m: far tiles scanned ${String(tiles).padStart(3)} (of the far forest's ${Math.round(Math.PI * FAR * FAR / SIDE / SIDE)}), S.test ${us.toFixed(3)} us a tree; at 3000 trees a tile: ${(tiles * 3000 / 1000).toFixed(0)}k tests, ${(tiles * 3000 * us / 1000).toFixed(1)} ms in Node before the take() of the ${(100 * inside / tested).toFixed(0)} % inside`);
}
