// Replay: the trees the game places (life/treeBlock.js, as its workers do) in the river's bed below a cut,
// before and after the cut's 'dry' record: the bed dried by the record has waterDepth 0 and nearWater 0, and
// treeBlock gives every place within 30 m of a river's edge at least half density.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { setMadeCover } from '/home/user/what-it-s-best-at/scripts/lib/madeCover.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
import { treeBlock, blockDeg, blockLon, TREE_FLOATS } from '/home/user/what-it-s-best-at/src/life/treeBlock.js';
const R = haven.radius, rad = Math.PI / 180;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const [la, lo, rl, ro] = (process.argv[2] || '-52.6732,11.3272,-52.6802,11.2492').split(',').map(Number);
const rings = ringsAt(la, lo), hs = havenSource(rings);
setMadeCover(hs, haven, rl, ro);
hs.life = haven.life;
const g = (u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN }; };
const u0 = dirOf(rl, ro), g0 = g(u0), flow = heading(u0, g0.fe, g0.fn), t = norm(cross(u0, flow));
const a = go(u0, t, -600), b = go(a, t, 1200);
// the blocks along the river from 300 m to 1.5 km below
const path = []; { let u = u0, f = flow; for (let m = 0; m <= 1500; m += 5) { const side = norm(cross(u, f)); let hit = null; for (const sd of [0, 3, -3, 6, -6, 10, -10]) { const q = go(go(u, f, 5), side, sd), gq = g(q); if (gq.river) { hit = [q, gq]; break; } } if (!hit) break; u = hit[0]; f = heading(u, hit[1].fe, hit[1].fn); if (m >= 300) path.push(u); } }
const DEG = blockDeg(R), blocks = new Map();
for (const p of path) { const lat = Math.asin(p[2]) / rad, lon = ((Math.atan2(p[1], p[0]) / rad) + 360) % 360, bi = Math.floor(lat / DEG), bj = Math.floor(lon / blockLon(bi, DEG)); blocks.set(bi + ',' + bj, [bi, bj]); }
const wetBefore = (d) => { hs.height(d[0], d[1], d[2], 4); return hs.waterDepth > 0; };
const trees = () => { const out = []; for (const [bi, bj] of blocks.values()) { const r = treeBlock(hs, bi, bj, haven.life.trees.spacing ?? 7); for (let k = 0, q = 0; k < r.count; k++, q += TREE_FLOATS) out.push(norm([r.origin[0] + r.trees[q], r.origin[1] + r.trees[q + 1], r.origin[2] + r.trees[q + 2]])); } return out; };
const T0 = trees();
const wet0 = (d) => wetBefore(d);
const inBedNow = (list) => list.filter((d) => wet0(d)).length;
console.log(`${blocks.size} tree blocks along the river 300 m to 1.5 km below the crossing: ${T0.length} trees, ${inBedNow(T0)} standing in water`);
// the bed's places before the records (asked now, before adding them)
const bedPlaces = new Set();
const rec = resolveDeform(hs, { kind: 'cut', a: at(a, g(a).h), b: at(b, g(b).h), width: 60, depth: 150 }, haven);
const T1pre = null;
// remember which tree sites are in water before
const key = (d) => d.map((v) => v.toFixed(9)).join(',');
hs.addDeform(rec);
for (const pts of rec.dryPts || []) hs.addDeform(resolveDeform(hs, { kind: 'dry', pts, width: Math.max(20, 0.4 * 60) }, haven));
const T1 = trees();
// which of the new trees stand where the river ran before: ask a clean source
const clean = havenSource(rings);
const ranBefore = (d) => { clean.height(d[0], d[1], d[2], 4); return clean.waterDepth > 0; };
console.log(`after the cut and its dry record: ${T1.length} trees, ${T1.filter(ranBefore).length} of them standing in the river's old bed`);
