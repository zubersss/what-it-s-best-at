// Replay: a cleave straight across a 25 m wide river on Haven (-52.68 S 11.25 E): the water in the cut
// along its middle, every 4 m over the crossing, before the 'dry' record and after it.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const ground = (hs, u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN, dug: hs.dug }; };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const rings = ringsAt(-52.6732, 11.3272);
const hs = havenSource(rings);
const u0 = dirOf(-52.6802, 11.2492), g0 = ground(hs, u0);
const flow = heading(u0, g0.fe, g0.fn), t = norm(cross(u0, flow));
const a = go(u0, t, -600), L = 1200, b = go(a, t, L);
const before = []; for (let m = 580; m <= 640; m += 4) before.push(ground(hs, go(a, t, m), 1));
const rec = resolveDeform(hs, { kind: 'cut', a: at(a, ground(hs, a).h), b: at(b, ground(hs, b).h), width: 60, depth: 150 }, haven);
console.log('flood', JSON.stringify(rec.flood.map((q) => [q[0], q[1], q[2].toFixed(4), q[3]].map((v) => typeof v === 'number' ? +v.toFixed(1) : v))));
hs.addDeform(rec);
const mid = []; for (let m = 580, k = 0; m <= 640; m += 4, k++) { const g = ground(hs, go(a, t, m), 1); mid.push(`${m}: ${before[k].river ? 'river' : 'land '} floor ${(g.h - g.w).toFixed(0)} surface ${g.h.toFixed(1)}`); }
console.log(mid.join('\n'));
for (const pts of rec.dryPts || []) hs.addDeform(resolveDeform(hs, { kind: 'dry', pts, width: Math.max(20, 0.4 * 60) }, haven));
console.log('-- with the dry record:');
const mid2 = []; for (let m = 580; m <= 640; m += 4) { const g = ground(hs, go(a, t, m), 1); mid2.push(`${m}: surface ${g.h.toFixed(1)} water ${g.w.toFixed(1)}`); }
console.log(mid2.join('\n'));
