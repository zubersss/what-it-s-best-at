import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const la = -58.508, lo = 27.0977, rings = ringsAt(la, lo);
let hs = havenSource(rings);
const g = (u, mw = 1) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN }; };
let r = null; for (let i = -12; i <= 12 && !r; i++) for (let j = -12; j <= 12; j++) { const u = dirOf(la + i * 0.0003, lo + j * 0.0006), q = g(u, 2); if (q.river && (!r || q.w > r.q.w)) r = { u, q }; }
console.log('river', r.q.h, r.q.w);
const u0 = r.u, q0 = r.q, flow = heading(u0, q0.fe, q0.fn), t = norm(cross(u0, flow));
const a = go(u0, t, -600), L = 1200, b = go(a, t, L);
const rec = resolveDeform(hs, { kind: 'cut', a: at(a, g(a).h), b: at(b, g(b).h), width: 60, depth: 150 }, haven);
console.log(JSON.stringify(rec.flood));
