// How far must one fly level from a place before the height over the ground passes 384 m (where trees.js stops showing near trees)?
import { loadWorld } from '../../../scripts/lib/loadWorld.mjs';
const { world, hs } = await loadWorld('haven');
const R = world.radius, RAD = Math.PI / 180;
const dir = (la, lo) => [Math.cos(la * RAD) * Math.cos(lo * RAD), Math.cos(la * RAD) * Math.sin(lo * RAD), Math.sin(la * RAD)];
const hAt = (la, lo) => { const d = dir(la, lo); return hs.height(d[0], d[1], d[2], 8); };
const mLat = R * RAD;
function probe(name, lat, lon, over = 10) {
  const h0 = hAt(lat, lon), mLon = mLat * Math.cos(lat * RAD); let best = null;
  for (let hd = 0; hd < 360; hd += 15) {
    for (let s = 10; s <= 400; s += 10) {
      const la = lat + s * Math.cos(hd * RAD) / mLat, lo = lon + s * Math.sin(hd * RAD) / mLon, agl = h0 + over - hAt(la, lo);
      if (agl > 384) { if (!best || s < best.s) best = { hd, s, agl }; break; }
    }
  }
  let drop = 0; for (let hd = 0; hd < 360; hd += 15) for (const s of [120, 240]) { const la = lat + s * Math.cos(hd * RAD) / mLat, lo = lon + s * Math.sin(hd * RAD) / mLon; drop = Math.max(drop, h0 - hAt(la, lo)); }
  console.log(`${name} (${lat.toFixed(3)}, ${lon.toFixed(3)}; ground ${h0.toFixed(0)} m): largest drop within 240 m ${drop.toFixed(0)} m; level flight ${over} m over it passes 384 m over the ground after ${best ? best.s + ' m (heading ' + best.hd + ')' : 'more than 400 m in every direction'}`);
  return drop;
}
const s = world.scene.start; probe('the opening place', s.lat, s.lon);
for (const [k, b] of Object.entries(world.scene.bookmarks || {})) if (b && b.lat != null) probe('bookmark ' + k, b.lat, b.lon);
// a coarse scan of the land: how common is a drop of more than 300 m within 240 m?
let n = 0, big = 0, t0 = Date.now(), worst = 0, worstAt = null; let seed = 99; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
while (Date.now() - t0 < 25000) {
  const lat = Math.asin(rnd() * 2 - 1) / RAD, lon = rnd() * 360, h0 = hAt(lat, lon); if (h0 < 5) continue;
  const mLon = mLat * Math.cos(lat * RAD); let drop = 0;
  for (let hd = 0; hd < 360; hd += 45) { const la = lat + 200 * Math.cos(hd * RAD) / mLat, lo = lon + 200 * Math.sin(hd * RAD) / mLon; drop = Math.max(drop, h0 - hAt(la, lo)); }
  n++; if (drop > 250) big++; if (drop > worst) { worst = drop; worstAt = [lat, lon]; }
}
console.log(`random land: ${n} places; a drop of more than 250 m within 200 m at ${big} (${(100 * big / n).toFixed(2)} %); the largest ${worst.toFixed(0)} m at ${worstAt.map((v) => v.toFixed(3))}`);
