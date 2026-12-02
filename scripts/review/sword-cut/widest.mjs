import { ringsAt, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { RIVER_STRIDE } from '/home/user/what-it-s-best-at/src/terrain/height/dem.js';
const [lat, lon] = (process.argv[2] || '-58.508,27.0977').split(',').map(Number);
const rings = ringsAt(lat, lon);
for (const m of rings) {
  const s = m.packed.segs, S = RIVER_STRIDE; let best = -1, bw = 0;
  for (let o = 0; o < s.length; o += S) { const w = Math.max(s[o + 6], s[o + 7]); if (w > bw) { bw = w; best = o; } }
  const x = s[best], y = s[best + 1];
  console.log(`zoom ${m.zoom}: ${s.length / S} stretches, widest half-width ${bw.toFixed(1)} m at pixel ${x.toFixed(0)},${y.toFixed(0)} lat ${m.g.latOf(y).toFixed(4)} lon ${m.g.lonOf(x).toFixed(4)} level ${s[best+4].toFixed(1)} depth ${s[best+8].toFixed(2)}`);
}
