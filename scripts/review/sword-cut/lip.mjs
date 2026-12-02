// Replay: the cleave across the river at -52.68 S 11.25 E (as river-hole.mjs) and the one in
// sword-water-test (58.508 S 27.098 E): the water's surface inside the cut against the ground just
// outside its lips. The level comes from the ground on the middle line only.
import { ringsAt, havenSource, dirOf, haven } from '/home/user/what-it-s-best-at/scripts/lib/havenWater.mjs';
import { resolveDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = haven.radius;
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
for (const [la, lo, rl, ro, width, depth] of [[-52.6732, 11.3272, -52.6802, 11.2492, 60, 150], [-58.508, 27.0977, null, null, 60, 150], [-58.508, 27.0977, null, null, 250, 1000]]) {
  const rings = ringsAt(la, lo), hs = havenSource(rings);
  const g = (u, mw = 1) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN }; };
  let u0;
  if (rl != null) u0 = dirOf(rl, ro);
  else { let r = null; for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) { const u = dirOf(la + i * 0.0003, lo + j * 0.0006), q = g(u, 2); if (q.river && (!r || q.w > r.q.w)) r = { u, q }; } u0 = r.u; }
  const q0 = g(u0, 2), flow = heading(u0, q0.fe, q0.fn), t = norm(cross(u0, flow)), side = norm(cross(t, u0));
  const a = go(u0, t, -600), L = 1200, b = go(a, t, L), hw = width / 2;
  const outside = []; for (let m = 0; m <= L; m += 10) { const c = go(a, t, m); outside.push([m, g(go(c, side, hw + 3)).h, g(go(c, side, -hw - 3)).h]); }
  const rec = resolveDeform(hs, { kind: 'cut', a: at(a, g(a).h), b: at(b, g(b).h), width, depth }, haven);
  hs.addDeform(rec);
  let worst = { d: -Infinity };
  for (const [m, l1, l2] of outside) {
    const c = go(a, t, m);
    for (const [x, gl] of [[hw - 4, l1], [-(hw - 4), l2]]) { const q = g(go(c, side, x)); if (q.w > 0.5) { const d = q.h - gl; if (d > worst.d) worst = { d, m, x, surf: q.h, lip: gl }; } }
  }
  console.log(`cut ${width} m wide, ${depth} m deep across the river near ${la} ${lo}: flood levels ${[...new Set((rec.flood || []).map((s) => s[2].toFixed(1)))].join(',')}; worst: the water's surface ${worst.surf?.toFixed(1)} m, ${worst.d.toFixed(1)} m over the ground 3 m outside the lip beside it (${worst.m} m along, ${worst.x > 0 ? 'right' : 'left'} wall, the lip ${worst.lip?.toFixed(1)} m)`);
}
