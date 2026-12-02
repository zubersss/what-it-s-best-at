// Replay: a Sword Qi's plane (span 500 m, shave 300 m, level 2 m over an aim point in a valley at 58.68 S
// 26.99 E) shaves the hills in its band flat; hs.dug there, and the sky light chunkBuilder.js gives that open,
// level ground (DUG_SHADE 0.55, DUG_DEPTH 120 m) against the same ground unshaved.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
import { DUG_SHADE, DUG_DEPTH } from '/home/user/what-it-s-best-at/src/terrain/chunkBuilder.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const la = -58.68, lo = 26.99, hs = havenSource(ringsAt(la, lo));
const c0 = dirOf(la, lo), [E, N] = eastNorth(c0);
// the lowest dry ground within 1.5 km: the aim point
let aim = null; for (let x = -1500; x <= 1500; x += 50) for (let y = -1500; y <= 1500; y += 50) { const u = go(go(c0, E, x), N, y), h = hs.height(u[0], u[1], u[2], 4); if (hs.waterDepth === 0 && (!aim || h < aim.h)) aim = { u, h }; }
const n = aim.u, d = R + aim.h + 2, a = go(aim.u, E, -2500), b = go(aim.u, E, 2500);
const rec = resolveDeform(hs, { kind: 'plane', a: a.map((v) => v * R), b: b.map((v) => v * R), span: 500, n, d, shave: 300 }, haven);
hs.addDeform(rec);
const sky = (dug) => 1 - DUG_SHADE * (1 - Math.exp(-dug / DUG_DEPTH));
let shaved = 0, deep = [], total = 0;
for (let x = -2400; x <= 2400; x += 40) for (let y = -480; y <= 480; y += 40) {
  const u = go(go(aim.u, E, x), N, y); hs.height(u[0], u[1], u[2], 4); total++;
  if (hs.dug > 2 && hs.baseSlope < 0.05) { shaved++; deep.push(hs.dug); }
}
deep.sort((p, q) => p - q);
const med = deep[deep.length >> 1] ?? 0, max = deep[deep.length - 1] ?? 0;
console.log(`aim ${aim.h.toFixed(0)} m; of ${total} places in the band ${shaved} are shaved level (slope < 0.05, more than 2 m cut away): dug median ${med.toFixed(0)} m, most ${max.toFixed(0)} m`);
console.log(`sky light on that open, level ground: ${sky(med).toFixed(2)} at the median, ${sky(max).toFixed(2)} at the most (1.00 unshaved); the shader's deepK (scree where torn) ${(() => { const s = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }; return s(0.92, 0.6, sky(med)).toFixed(2) + ' / ' + s(0.92, 0.6, sky(max)).toFixed(2); })()}`);
