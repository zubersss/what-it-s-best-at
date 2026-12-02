// Replay: the cleave across the 25 m wide river at -52.68 S 11.25 E with its 'dry' record (width 24 m, as
// powers.js makes it for a 60 m cut): across the river 300 m to 1.5 km below the crossing, how much of its
// width still holds water.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const rings = ringsAt(-52.6732, 11.3272), hs = havenSource(rings);
const g = (u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN }; };
const u0 = dirOf(-52.6802, 11.2492), g0 = g(u0);
const flow = heading(u0, g0.fe, g0.fn), t = norm(cross(u0, flow));
const a = go(u0, t, -600), L = 1200, b = go(a, t, L);
// the river below: followed down, every 5 m, re-centred across its flow at each sample
const below = []; let u = u0, f = flow;
for (let m = 0; m <= 1500; m += 5) {
  const side = norm(cross(u, f)); let hit = null;
  for (const sd of [0, 3, -3, 6, -6, 10, -10]) { const q = go(go(u, f, 5), side, sd), gq = g(q); if (gq.river) { hit = [q, gq]; break; } }
  if (!hit) break; u = hit[0]; f = heading(u, hit[1].fe, hit[1].fn);
  if (m >= 300 && m % 100 === 0) { const sd = norm(cross(u, f)); const xs = []; for (let x = -40; x <= 40; x += 1) { const q = go(u, sd, x); if (g(q).river) xs.push(q); } below.push(xs); }
}
const rec = resolveDeform(hs, { kind: 'cut', a: at(a, g(a).h), b: at(b, g(b).h), width: 60, depth: 150 }, haven);
hs.addDeform(rec);
for (const pts of rec.dryPts || []) hs.addDeform(resolveDeform(hs, { kind: 'dry', pts, width: Math.max(20, 0.4 * 60) }, haven));
const rows = below.map((xs) => { const wet = xs.filter((q) => g(q).w > 0.05).length; return `${xs.length} m wide, ${wet} m still wet`; });
console.log(`dry records: ${(rec.dryPts || []).map((p) => p.length + ' pts')}`);
console.log('across the river every 100 m from 300 m below the crossing:\n  ' + rows.join('\n  '));
