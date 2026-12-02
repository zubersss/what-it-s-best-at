// Replay: the same cleave record (across the 3.5 m stream at 58.504 S 27.156 E) resolved by the page with the
// rings it holds when the traveller stands at the stream, and when it stands 20 km north (the fine ring then
// lies elsewhere; the middle ring keeps only rivers of 3 m3/s and more).
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const near = havenSource(ringsAt(-58.508, 27.0977));
const g = (hs, u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN }; };
let rr = null; for (let i = -12; i <= 12 && !rr; i++) for (let j = -12; j <= 12; j++) { const u = dirOf(-58.508 + i * 0.0003, 27.0977 + j * 0.0006), q = g(near, u); if (q.river && (!rr || q.w > rr.q.w)) rr = { u, q }; }
const u0 = rr.u, g0 = rr.q;
const flow = heading(u0, g0.fe, g0.fn), t = norm(cross(u0, flow));
const a = go(u0, t, -600), b = go(a, t, 1200);
const mk = () => ({ kind: 'cut', a: at(a, 0), b: at(b, 0), width: 60, depth: 150 });
const r1 = resolveDeform(near, mk(), haven);
const far = havenSource(ringsAt(-58.508 + Number(process.argv[2] || 0.18), 27.0977));
const r2 = resolveDeform(far, mk(), haven);
console.log(`the stream at the crossing, rings round the traveller there: ${g0.river ? 'river' : 'none'}; 20 km north: ${g(far, u0).river ? 'river' : g(far, u0).w > 0 ? 'water' : 'none'}`);
console.log(`resolved there:  flood ${JSON.stringify(r1.flood?.map((s) => s.map((v) => Math.round(v))))}, dry records ${(r1.dryPts || []).length}`);
console.log(`resolved 20 km off: flood ${JSON.stringify(r2.flood)}, dry records ${(r2.dryPts || []).length}`);
// and what a traveller who then flies to the cut sees, with the record resolved from afar
const path = []; { let u = u0, f = flow; for (let m = 0; m <= 1500; m += 5) { const side = norm(cross(u, f)); let hit = null; for (const sd of [0, 3, -3, 6, -6, 10, -10]) { const q = go(go(u, f, 5), side, sd), gq = g(near, q); if (gq.river) { hit = [q, gq]; break; } } if (!hit) break; u = hit[0]; f = heading(u, hit[1].fe, hit[1].fn); if (m > 300 && m % 25 === 0) path.push(u); } }
near.addDeform(r2);
const row = []; for (let m = 560; m <= 640; m += 8) { const q = g(near, go(a, t, m), 1); row.push(`${m}:${q.w > 0 ? q.w.toFixed(1) + 'm' : 'dry'}`); }
const downWet = path.filter((p) => g(near, p, 4).w > 0).length;
console.log(`then seen from the cut: water along its middle at the crossing ${row.join(' ')}; the stream 300 m to 1.5 km below: ${downWet} of ${path.length} places still running`);
