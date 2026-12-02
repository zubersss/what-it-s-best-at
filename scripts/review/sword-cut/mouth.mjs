// Replay: a river that runs into the sea (61.84 S 5.23 E, the widest river of the middle ring there). A cut
// across it 1.5 km above its mouth: the 'dry' record traced down to the sea; the sea's water round the mouth
// before and after the records (the op takes a place for river where the river's line is near, c.dem.rivS <
// c.dem.rivA, also in the sea or a lake, and dries it).
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const [la, lo] = (process.argv[2] || '-61.838,5.2295').split(',').map(Number);
const rings = ringsAt(la, lo), hs = havenSource(rings);
const g = (u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), still: hs.waterDepth > 0 && hs.flowE === 0 && hs.flowN === 0, fe: hs.flowE, fn: hs.flowN }; };
// a river place near, and the mouth: followed down its flow until still water
const cands = []; for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) { const u = dirOf(la + i * 0.002, lo + j * 0.004), q = g(u); if (q.river) cands.push({ u, q }); }
cands.sort((p, q) => q.q.w - p.q.w); cands.splice(0, cands.findIndex((c) => c.q.w < 1.2));
let r, path, mouth;
for (r of cands.slice(0, 400)) {
  let u = r.u, f = heading(u, r.q.fe, r.q.fn); path = [u]; mouth = null;
  for (let m = 0; m < 6000; m += 5) {
    const side = norm(cross(u, f)); let hit = null;
    for (const sd of [0, 3, -3, 6, -6, 10, -10]) { const q = go(go(u, f, 5), side, sd), gq = g(q); if (gq.river) { hit = [q, gq]; break; } if (gq.still) { mouth = q; break; } }
    if (mouth || !hit) break;
    u = hit[0]; f = heading(u, hit[1].fe, hit[1].fn); path.push(u);
  }
  if (process.env.DBG) console.log(r.q.w.toFixed(2), path.length * 5, !!mouth);
  if (mouth && path.length >= 120) break;
}
console.log(`river ${r.q.w.toFixed(2)} m deep; followed ${path.length * 5} m to ${mouth ? 'still water' : 'its end'}`);
if (!mouth || path.length < 120) { console.log('no mouth found far enough down'); process.exit(0); }
// the cut across it 1.5 km above the mouth
const c0 = path[path.length - 100], q0 = g(c0), fl = heading(c0, q0.fe, q0.fn), t = norm(cross(c0, fl));
const a = go(c0, t, -300), b = go(c0, t, 300);
// the still water round the mouth: places within 40 m of it
const round = []; const [E, N] = eastNorth(mouth);
for (let x = -40; x <= 40; x += 4) for (let y = -40; y <= 40; y += 4) { const p = go(go(mouth, E, x), N, y), q = g(p, 1); if (q.still) round.push({ p, w: q.w, h: q.h }); }
const rec = resolveDeform(hs, { kind: 'cut', a: at(a, g(a).h), b: at(b, g(b).h), width: 60, depth: 150 }, haven);
hs.addDeform(rec);
for (const pts of rec.dryPts || []) hs.addDeform(resolveDeform(hs, { kind: 'dry', pts, width: Math.max(20, 0.4 * 60) }, haven));
console.log(`the cut's dry records: ${(rec.dryPts || []).map((p) => p.length + ' points')}`);
let lost = 0, worst = 0; for (const s of round) { const q = g(s.p, 1); if (q.w < 0.5 * s.w) { lost++; worst = Math.max(worst, s.w - q.w); } }
console.log(`still water within 40 m of the mouth: ${round.length} places; after the records ${lost} of them have lost more than half their water (the deepest loss ${worst.toFixed(2)} m)`);
