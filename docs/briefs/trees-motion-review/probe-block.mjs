// How long a block of trees takes a worker (Node, this machine), at Haven's opening place and in its north wood; how many blocks a flight needs.
import { loadWorld } from '../../../scripts/lib/loadWorld.mjs';
import { setMadeCover } from '../../../scripts/lib/madeCover.mjs';
import { treeBlock, blockDeg, blockLon } from '../../../src/life/treeBlock.js';
const { world, hs } = await loadWorld('haven'); const R = world.radius;
for (const [name, lat, lon] of [['opening', world.scene.start.lat, world.scene.start.lon], ['north wood', 22.983, 129.507]]) {
  setMadeCover(hs, world, lat, lon);
  const DEG = blockDeg(R), bi0 = Math.floor(lat / DEG), dLon = blockLon(bi0, DEG), bj0 = Math.floor(lon / dLon); let ms = [], n = 0, tall = [];
  for (let k = -2; k <= 2; k++) for (let j = -2; j <= 2; j++) { const t = performance.now(); const b = treeBlock(hs, bi0 + k, bj0 + j, 7); ms.push(performance.now() - t); n += b.count; for (let q = 0; q < b.count; q++) tall.push(b.trees[q * 10 + 3]); }
  ms.sort((a, b) => a - b); tall.sort((a, b) => a - b);
  console.log(`${name}: 25 blocks, ${n} trees (${(n / 25).toFixed(0)} a block of 111 m), a block ${ms[12].toFixed(1)} ms median, ${ms[24].toFixed(1)} ms worst (without the land's shadow on each tree, which the worker adds); heights ${tall[0]?.toFixed(0)}..${tall[tall.length - 1]?.toFixed(0)} m, median ${tall[tall.length >> 1]?.toFixed(0)} m`);
}
