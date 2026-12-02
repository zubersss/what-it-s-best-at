// What resolveDeform costs on the frame it runs (the page's own height source, in Node): a cleave at full
// length (64 km) across the stream of sword-water-test, with its river traced and without.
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
const hs = havenSource(rings);
let calls = 0; const h0 = hs.height.bind(hs); hs.height = (x, y, z, mw) => { calls++; return h0(x, y, z, mw); };
const g = (u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN }; };
let r = null; for (let i = -12; i <= 12 && !r; i++) for (let j = -12; j <= 12; j++) { const u = dirOf(la + i * 0.0003, lo + j * 0.0006), q = g(u); if (q.river && (!r || q.w > r.q.w)) r = { u, q }; }
const flow = heading(r.u, r.q.fe, r.q.fn), t = norm(cross(r.u, flow));
const a = go(r.u, t, -600), b = go(a, t, 64000);
// warm
for (let k = 0; k < 3; k++) resolveDeform(hs, { kind: 'cut', a: at(a, 0), b: at(b, 0), width: 250, depth: 1000, dryPts: [] }, haven);
for (const traced of [false, true]) {
  calls = 0; const t0 = performance.now();
  const rec = resolveDeform(hs, { kind: 'cut', a: at(a, 0), b: at(b, 0), width: 250, depth: 1000, ...(traced ? {} : { dryPts: [] }) }, haven);
  console.log(`${traced ? 'with the river traced' : 'river not traced  '}: ${(performance.now() - t0).toFixed(1)} ms, ${calls} questions of the height function; dry records ${(rec.dryPts || []).map((p) => p.length + ' pts')}`);
}
