// Replay on Haven's own land and water: a cleave across a river wider than one fine sample (8 m):
// the record's flood stretches, and the water surface along the cut's middle.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const ground = (hs, u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), still: hs.waterDepth > 0 && hs.flowE === 0 && hs.flowN === 0, fe: hs.flowE, fn: hs.flowN }; };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const [lat, lon] = (process.argv[2] || '-58.508,27.0977').split(',').map(Number);
const rings = ringsAt(lat, lon);
let hs = havenSource(rings);
// the widest river near: scan 0.04 deg round
let best = null;
for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) {
  const u = dirOf(lat + i * 0.001, lon + j * 0.002), g = ground(hs, u, 2);
  if (g.river && (!best || g.w > best.g.w)) best = { u, g, la: lat + i * 0.001, lo: lon + j * 0.002 };
}
const flow = heading(best.u, best.g.fe, best.g.fn), across = norm(cross(best.u, flow));
let wl = 0; for (let m = -60; m <= 60; m += 0.5) if (ground(hs, go(best.u, across, m), 2).river) wl += 0.5;
console.log(`river at ${best.la.toFixed(4)} ${best.lo.toFixed(4)}: ${best.g.w.toFixed(2)} m deep, surface ${best.g.h.toFixed(1)} m, ${wl} m wide across its flow`);
for (const ang of [0, 40, 60]) {
  hs = havenSource(rings);
  const c = Math.cos(ang * Math.PI / 180), s = Math.sin(ang * Math.PI / 180);
  const t = norm([across[0] * c + flow[0] * s, across[1] * c + flow[1] * s, across[2] * c + flow[2] * s]);
  const a = go(best.u, t, -600), L = 1200, b = go(a, t, L);
  const rec = resolveDeform(hs, { kind: 'cut', a: at(a, ground(hs, a).h), b: at(b, ground(hs, b).h), width: 60, depth: 150 }, haven);
  hs.addDeform(rec);
  const prof = []; for (let m = 520; m <= 680; m += 8) { const g = ground(hs, go(a, t, m), 1); prof.push(`${m}:${g.h.toFixed(0)}${g.w > 0 ? '' : '(dry)'}`); }
  console.log(`cut at ${ang} deg from straight across: flood ${JSON.stringify(rec.flood?.map((q) => q.map((v) => Math.round(v))))}`);
  console.log('   surface along its middle near the river (m:metres):', prof.join(' '));
}
