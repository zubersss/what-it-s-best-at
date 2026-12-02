// Replay: a cleave from the shore out into the sea (62.5 S, east of 28.1 E), 20 km long at full width:
// how many flood stretches its record carries, and what the height function costs at places in the cut
// with them, against the same record with its stretches of one level merged into one.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const lat = -62.5, lon = 28.5, rings = ringsAt(lat, lon);
let hs = havenSource(rings);
const u0 = dirOf(lat, lon - 0.4), t = heading(u0, 1, 0);
let shore = -1; for (let m = 0; m < 40000; m += 20) { const u = go(u0, t, m); hs.height(u[0], u[1], u[2], 4); if (hs.waterDepth > 0 && hs.flowE === 0 && hs.flowN === 0) { shore = m; break; } }
const a = go(u0, t, shore - 300), L = Number(process.argv[2] || 20000), b = go(a, t, L);
const t0 = performance.now();
const rec = resolveDeform(hs, { kind: 'cut', a: at(a, 0), b: at(b, 0), width: 250, depth: 1000 }, haven);
console.log(`resolve: ${(performance.now() - t0).toFixed(0)} ms; flood stretches: ${rec.flood.length}; levels: ${[...new Set(rec.flood.map((s) => s[2]))].join(',')}`);
const merged = { ...rec, flood: [[rec.flood[0][0], rec.flood[rec.flood.length - 1][1], 0, rec.flood[0][3]]] };
const time = (r) => {
  const h = havenSource(rings); h.addDeform(r);
  const pts = []; for (let i = 0; i < 20000; i++) { const m = 100 + (L - 200) * (i / 20000); const s = ((i * 7919) % 200 - 100); pts.push(go(go(a, t, m), norm(cross(go(a, t, m), t)), s * 1.2)); }
  for (const u of pts.slice(0, 2000)) h.height(u[0], u[1], u[2], 2);
  const s0 = performance.now(); let acc = 0; for (const u of pts) acc += h.height(u[0], u[1], u[2], 2);
  return { us: (performance.now() - s0) * 1000 / pts.length, acc };
};
const plain = (() => { const h = havenSource(rings); const pts = []; for (let i = 0; i < 20000; i++) { const m = 100 + (L - 200) * (i / 20000); pts.push(go(a, t, m)); } const s0 = performance.now(); for (const u of pts) h.height(u[0], u[1], u[2], 2); return (performance.now() - s0) * 1000 / pts.length; })();
const A = time(rec), B = time(merged);
console.log(`height(): no deformation ${plain.toFixed(1)} us a sample; the cut as resolved ${A.us.toFixed(1)} us; its stretches merged ${B.us.toFixed(1)} us (same heights: ${Math.abs(A.acc - B.acc) < 1e-3 * 20000})`);
console.log(`a patch of 69 x 69 samples in the cut: ${(A.us * 69 * 69 / 1000).toFixed(1)} ms against ${(B.us * 69 * 69 / 1000).toFixed(1)} ms`);
