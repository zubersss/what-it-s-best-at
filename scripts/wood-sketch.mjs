// The trees of a place on a made world from straight above, each a dot of its kind, worked out
// without a browser (as the game's workers place them): where the conifers, the broadleaves and
// the trees in flower stand, their drifts and groves, and how many of each. For changes to a
// world's flora (worlds/*.js, life.flora) and to the placing rule (life/treeBlock.js): before
// against after in seconds, where a picture from the air takes a quarter of an hour.
//
//   node scripts/wood-sketch.mjs [--world haven] --lat -58.68 --lon 26.99 [--span 2000] [--px 2] [--out file.png]
//
// The picture: north up, `span` metres wide and high, `px` metres a pixel. Dark green: needle
// trees (three dark greens by kind); light green: broadleaves; pink: a tree that flowers
// (cover.js, blossom); grey: no tree. Prints the count of every species and the share that
// flowers. Water is not known here (in the game it streams in with the land's tiles): a lake
// is grey, and the trees a bank has for being a bank are not drawn.
import { writeFileSync } from 'node:fs';
import { loadWorld } from './lib/loadWorld.mjs';
import { setMadeCover } from './lib/madeCover.mjs';
import { png } from './lib/png.mjs';
import { treeBlock, blockDeg, blockLon, TREE_FLOATS } from '../src/life/treeBlock.js';
import { SPECIES, ARCH } from '../src/life/cover.js';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const lat = +opt('lat', -58.68), lon = +opt('lon', 26.99), span = +opt('span', 2000), px = +opt('px', 2), out = opt('out', 'wood-sketch.png');
const { world, hs } = await loadWorld(opt('world', 'haven'));
const R = world.radius, rad = Math.PI / 180, DEG = blockDeg(R), mLat = rad * R, mLon = rad * R * Math.cos(lat * rad);
setMadeCover(hs, world, lat, lon, { tiles: Math.max(4, Math.ceil(span / 1500) + 3) });
const N = Math.round(span / px), img = new Uint8Array(N * N * 3);
// the ground: water or land, a coarse look every 8 pixels
for (let y = 0; y < N; y += 8) for (let x = 0; x < N; x += 8) {
  const la = (lat + (0.5 - (y + 4) / N) * span / mLat) * rad, lo = (lon + ((x + 4) / N - 0.5) * span / mLon) * rad, cl = Math.cos(la);
  hs.height(cl * Math.cos(lo), cl * Math.sin(lo), Math.sin(la), 4);
  const c = hs.waterDepth > 0 ? [70, 110, 160] : [150, 150, 140];
  for (let j = y; j < Math.min(N, y + 8); j++) for (let i = x; i < Math.min(N, x + 8); i++) { img[(j * N + i) * 3] = c[0]; img[(j * N + i) * 3 + 1] = c[1]; img[(j * N + i) * 3 + 2] = c[2]; }
}
const needle = new Set([ARCH.CONIFER, ARCH.PINE]), NEEDLE = [[22, 70, 48], [16, 52, 66], [50, 82, 36]];          // (three dark greens by the species' number: stands of one kind show)
const counts = new Map(); let total = 0, flower = 0;
const half = span / 2, bi0 = Math.floor((lat - half / mLat) / DEG), bi1 = Math.floor((lat + half / mLat) / DEG);
for (let bi = bi0; bi <= bi1; bi++) {
  const dLon = blockLon(bi, DEG), bj0 = Math.floor((lon - half / mLon) / dLon), bj1 = Math.floor((lon + half / mLon) / dLon);
  for (let bj = bj0; bj <= bj1; bj++) {
    const r = treeBlock(hs, bi, bj, world.life.trees.spacing ?? 7);
    for (let k = 0, q = 0; k < r.count; k++, q += TREE_FLOATS) {
      const X = r.origin[0] + r.trees[q], Y = r.origin[1] + r.trees[q + 1], Z = r.origin[2] + r.trees[q + 2], l = Math.hypot(X, Y, Z);
      const tl = Math.asin(Z / l) / rad, to = ((Math.atan2(Y, X) / rad) + 360) % 360;
      const x = Math.round(((to - lon) * mLon / span + 0.5) * N), y = Math.round((0.5 - (tl - lat) * mLat / span) * N);
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const sp = SPECIES[r.trees[q + 6]], wide = Math.max(1, Math.round(r.trees[q + 3] * r.trees[q + 4] * 0.22 / px));
      total++; counts.set(sp.name, (counts.get(sp.name) || 0) + 1); if (sp.blossom) flower++;
      const c = sp.blossom ? [236, 150, 178] : needle.has(sp.arch) ? NEEDLE[r.trees[q + 6] % 3] : [118, 176, 66];
      for (let j = -wide; j <= wide; j++) for (let i = -wide; i <= wide; i++) {
        if (i * i + j * j > wide * wide + 1) continue;
        const u = x + i, v = y + j; if (u < 0 || v < 0 || u >= N || v >= N) continue;
        // (a tree in flower is drawn over the others: it is what one looks for)
        const o = (v * N + u) * 3; if (!sp.blossom && img[o] === 236) continue;
        img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2];
      }
    }
  }
}
writeFileSync(out, png(N, N, img));
console.log(`${total} trees in ${span} m x ${span} m round ${lat}, ${lon}; ${flower} of them flower (${(100 * flower / Math.max(1, total)).toFixed(1)} %)`);
for (const [name, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(6)}  ${name}`);
console.log(out);
