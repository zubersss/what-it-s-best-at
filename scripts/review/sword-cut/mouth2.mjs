// Replay: a 'dry' record as traceDown leaves it (points down a river's bed, ending at the last place of
// running water before the sea) at a river mouth (61.84 S 5.23 E). The sea's water round the mouth before
// and after the record: the op takes a place for river where a river's line is within its half-width
// (c.dem.rivS < c.dem.rivA), the sea too, and dries it.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const [la, lo] = [-61.838, 5.2295];
const rings = ringsAt(la, lo), hs = havenSource(rings);
const g = (u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), still: hs.waterDepth > 0 && hs.flowE === 0 && hs.flowN === 0, fe: hs.flowE, fn: hs.flowN }; };
let r = null; for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) { const u = dirOf(la + i * 0.001, lo + j * 0.002), q = g(u); if (q.river && (!r || q.w > r.q.w)) r = { u, q }; }
// back up its flow 300 m, then down to the sea, as traceDown follows it
let u = r.u; for (let k = 0; k < 60; k++) { const q = g(u); if (!q.river) break; u = go(u, heading(u, q.fe, q.fn), -5); }
let f = heading(u, g(u).fe, g(u).fn); const path = [u]; let mouth = null;
for (let m = 0; m < 3000; m += 5) {
  const side = norm(cross(u, f)); let hit = null;
  for (const sd of [0, 3, -3, 6, -6, 10, -10]) { const q = go(go(u, f, 5), side, sd), gq = g(q); if (gq.river) { hit = [q, gq]; break; } if (gq.still) { mouth = q; break; } }
  if (mouth || !hit) break;
  u = hit[0]; f = heading(u, hit[1].fe, hit[1].fn); path.push(u);
}
console.log(`river ${r.q.w.toFixed(2)} m deep at its deepest; followed ${path.length * 5} m down to ${mouth ? 'still water' : 'nothing'}`);
const pts = path.filter((_, k) => k % 5 === 0 || k === path.length - 1).map((p) => { const h = g(p).h; return [p[0] * (R + h), p[1] * (R + h), p[2] * (R + h)]; });
const round = []; const [E, N] = eastNorth(mouth);
for (let x = -50; x <= 50; x += 4) for (let y = -50; y <= 50; y += 4) { const p = go(go(mouth, E, x), N, y), q = g(p, 1); if (q.still) round.push({ p, w: q.w, h: q.h }); }
hs.addDeform(resolveDeform(hs, { kind: 'dry', pts, width: 24 }, haven));
let lost = 0, worst = 0; for (const s of round) { const q = g(s.p, 1); if (q.w < 0.5 * s.w) { lost++; worst = Math.max(worst, s.w - q.w); } }
console.log(`still water within 50 m of the mouth: ${round.length} places; with the dry record (24 m wide) ${lost} of them have lost more than half their water (the most ${worst.toFixed(2)} m: the sea's bed showing)`);
