// Replay: the marker's ground over water. fx.js _markBuild (1398-1400, and the band's partner 1411-1412)
// takes h = hs.height(...) and adds hs.waterDepth when there is water; the height function already
// returns the water's SURFACE there (deform.js 523-531, layers.js 445: c.h = bed + w / the level).
//   node scripts/review/sword-cut/water-marker.mjs
process.chdir('/home/user/what-it-s-best-at');
const { loadWorld } = await import('/home/user/what-it-s-best-at/scripts/lib/loadWorld.mjs');
const { world, hs } = await loadWorld('haven');
const RAD = Math.PI / 180, dirOf = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; };
let found = 0;
for (let lat = -64; lat <= -40 && found < 6; lat += 0.37) for (let lon = 20; lon <= 60 && found < 6; lon += 0.53) {
  const u = dirOf(lat, lon), h = hs.height(u[0], u[1], u[2], 4), w = hs.waterDepth;
  if (w > 5) { found++; console.log(`${lat.toFixed(2)} ${lon.toFixed(2)}: height() ${h.toFixed(1)} m (the water's surface; sea level ${world.surface?.sea?.level ?? 0}), waterDepth ${w.toFixed(1)} m -> the marker drawn at ${(h + w).toFixed(1)} m + lift, and every band point there flagged "the ground rises through the blade" while the blade is 2 m over the water`); }
}
