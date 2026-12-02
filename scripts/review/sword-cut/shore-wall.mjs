// Replay: a cleave along the coast at 62.5 S (east of 28.1 E), its middle line on the land 40 m from the
// water, its half-width (60 m) reaching 20 m into the sea. resolveDeform asks only the middle line: no
// stretch floods; across the cut the sea stands at 0 beside a dry floor far under it.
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
const hs = havenSource(rings);
const g = (u, mw = 1) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, sea: hs.waterDepth > 0 && hs.flowE === 0 && hs.flowN === 0 }; };
// the shore along a parallel, going east, to 1 m
const shoreOn = (la) => { const u0 = dirOf(la, lon - 0.4), t = heading(u0, 1, 0); let m = 0; for (; m < 40000; m += 10) if (g(go(u0, t, m), 4).sea) break; let lo = m - 10, hi = m; while (hi - lo > 0.5) { const md = (lo + hi) / 2; if (g(go(u0, t, md)).sea) hi = md; else lo = md; } return go(u0, t, lo); };
const s0 = shoreOn(lat - 0.004), s1 = shoreOn(lat + 0.004);
const along = norm([s1[0] - s0[0], s1[1] - s0[1], s1[2] - s0[2]]), mid = norm([(s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2, (s0[2] + s1[2]) / 2]);
const t = norm(cross(cross(mid, along), mid)), seaward = norm(cross(t, mid));
// which side is the sea?
const side = g(go(mid, seaward, 80), 4).sea ? 1 : -1;
const sw = side > 0 ? seaward : seaward.map((v) => -v);
const centre = go(mid, sw, -40), L = 900, a = go(centre, t, -L / 2), b = go(centre, t, L / 2);
const rec = resolveDeform(hs, { kind: 'cut', a: at(a, g(a).h), b: at(b, g(b).h), width: 120, depth: 400 }, haven);
console.log('the middle line wet anywhere before:', (() => { let n = 0; for (let m = 0; m <= L; m += 4) if (g(go(a, t, m)).w > 0) n++; return n; })(), 'samples; flood', JSON.stringify(rec.flood));
const across = (h0) => { const row = []; for (let x = -60; x <= 70; x += 10) { const u = go(go(a, t, L / 2), sw, x - 40 + 40), q = g(u); row.push(`${x >= 0 ? '+' : ''}${x}:${q.h.toFixed(0)}${q.w > 0 ? 'w' : ''}`); } return row.join(' '); };
console.log('across the cut at its middle, m seaward of the middle line : surface (w = water), before:');
console.log('  ' + across());
hs.addDeform(rec);
console.log('after:');
console.log('  ' + across());
