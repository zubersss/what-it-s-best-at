// What fills with water when the sword cuts, and what stays dry (height/deform.js: the deform op's water
// rule and resolveDeform), on Haven's own land and water in Node (scripts/lib/havenWater.mjs: the tile
// worker's rivers and lakes round a place), at three places (no browser, a minute):
//   sea     a cut from the land into the sea: it fills to the sea's level along the stretch joined to
//           the sea, and the record says where the water comes in from (the cleave fills it from there
//           over seconds: powerWater part with fill)
//   inland  a cut far from water whose floor lies far under the sea's level: dry, all of it
//   river   a cut across a river: it fills to the river's surface where it holds it, the river's bed
//           below the crossing runs dry (the 'dry' record traced down its flow), above it the river runs
//   node scripts/sword-water-test.mjs [--verbose] [--break river|dry|inland]
import { ringsAt, havenSource, dirOf, haven } from './lib/havenWater.mjs';
import { resolveDeform, dryRecords } from '../src/terrain/height/deform.js';

const verbose = process.argv.includes('--verbose');
const BREAK = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
const R = haven.radius, D = 180 / Math.PI;
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FAIL ' + what); } else console.log('ok   ' + what); };
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// a unit direction m metres from u along the unit tangent t
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const ground = (hs, u, mw = 2) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, still: hs.waterDepth > 0 && hs.flowE === 0 && hs.flowN === 0, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), fe: hs.flowE, fn: hs.flowN }; };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
// the cut, as the cleave makes it, put into the height source (resolved first, the dry records after)
function cutInto(hs, a, t, L, width, depth) {
  const ga = ground(hs, a), b = go(a, t, L), gb = ground(hs, b);
  const rec = resolveDeform(hs, { kind: 'cut', a: at(a, ga.h), b: at(b, gb.h), width, depth }, haven);
  if (BREAK === 'river') rec.flood = null;
  hs.addDeform(rec);
  const dry = [];
  for (const r of BREAK === 'dry' ? [] : dryRecords(rec)) { const d = resolveDeform(hs, r, haven); hs.addDeform(d); dry.push(d); }
  return { rec, dry, b };
}
// the water along the cut's middle, every `step` m: [m, ground's surface, water depth]
function along(hs, a, t, L, step = 25) { const out = []; for (let m = 0; m <= L; m += step) { const u = go(a, t, m), g = ground(hs, u, 1); out.push([m, g.h, g.w, g.still, g.river]); } return out; }

// ---- 1. the sea: a cut 3 km long from the land east into the sea, at the coast found at 62.5 S 28.5 E
{
  const lat = -62.5, lon = 28.5, hs = havenSource(ringsAt(lat, lon));
  // the shore along the parallel: the last land before the sea, going east
  let u0 = dirOf(lat, lon - 0.4), t = heading(u0, 1, 0), shore = -1;
  for (let m = 0; m < 40000; m += 20) { const g = ground(hs, go(u0, t, m), 4); if (g.still) { shore = m; break; } }
  check(shore > 0, `sea: the shore found ${(shore / 1000).toFixed(1)} km east of 62.5 S 28.1 E`);
  if (shore > 0) {
    const a = go(u0, t, shore - 2000), L = 3000, before = along(hs, a, t, L);
    const { rec } = cutInto(hs, a, t, L, 60, 200);
    const after = along(hs, a, t, L);
    const sea = before.find((p) => p[3])?.[1] ?? 0;
    const land = after.filter((p, i) => !before[i][2] && p[0] > 200);
    const wet = land.filter((p) => p[2] > 1), level = wet.length ? Math.max(...wet.map((p) => Math.abs(p[1] - sea))) : Infinity;
    check(Array.isArray(rec.flood) && rec.flood.length >= 1 && rec.flood.every((s) => s.length === 4), `sea: the record's flooded stretches, each with where its water comes in (${JSON.stringify(rec.flood?.map((s) => s.map((x) => Math.round(x))))})`);
    check(wet.length > 0.8 * land.length && level < 0.6, `sea: the cut through the land fills to the sea's level (${wet.length} of ${land.length} places on the old land under water, the surface within ${level.toFixed(2)} m of the sea's ${sea.toFixed(2)} m)`);
    const src = rec.flood?.[0]?.[3];
    check(src >= shore - 2000 - 100 && src <= L, `sea: its water comes in from the sea's end (${src?.toFixed(0)} m along; the shore ${shore - (shore - 2000)} m)`);
    if (verbose) for (const p of after.filter((_, i) => i % 8 === 0)) console.log('   ', p.map((x) => (typeof x === 'number' ? x.toFixed(1) : x)).join(' '));
  }
}

// ---- 2. inland: a cut 4 km long, 1 km deep, through the wood at 58.68 S 26.99 E (land 340 to 600 m up, no sea near)
{
  const lat = -58.68, lon = 26.99, hs = havenSource(ringsAt(lat, lon));
  // (a way from there that crosses no water at all, asked every 4 m across the cut's whole width: a
  // stream crossed, or one its side reaches, would fill it)
  const a = dirOf(lat, lon), L = 4000;
  let t = null;
  const dryWay = (c) => [0, -30, 30, -58, 58].every((x) => { for (let m = 0; m <= L; m += 4) { const u = go(a, c, m), s = norm(cross(u, c)), q = ground(hs, go(u, s, x), 1); if (q.w > 0) return false; } return true; });
  for (let k = 0; k < 24 && !t; k++) { const c = heading(a, Math.cos(k * Math.PI / 12), Math.sin(k * Math.PI / 12)); if (dryWay(c)) t = c; }
  check(!!t, 'inland: a way 4 km long whose cut (120 m wide) meets no water');
  t = t || heading(a, 1, 0);
  const before = along(hs, a, t, L);
  const { rec } = cutInto(hs, a, t, L, 120, 1000);
  if (BREAK === 'inland') hs.addDeform(resolveDeform(hs, { kind: 'cut', a: at(a, 0), b: at(go(a, t, L), 0), width: 120, depth: 10, pond: 0 }, haven));
  const after = along(hs, a, t, L);
  const lowest = Math.min(...after.map((p) => p[1])), wet = after.filter((p, i) => p[2] > 0 && !before[i][2]);
  check(lowest < 0 && wet.length === 0 && !rec.flood, `inland: its floor ${lowest.toFixed(0)} m, under the sea's level, and dry (${wet.length} places under water; flood ${JSON.stringify(rec.flood)})`);
}

// ---- 3. a river: the stream found at 58.508 S 27.098 E (running south-west), cut across 1.2 km
{
  const lat = -58.508, lon = 27.0977, hs = havenSource(ringsAt(lat, lon));
  // the river's own cell nearest there
  let r = null;
  for (let i = -12; i <= 12 && !r; i++) for (let j = -12; j <= 12; j++) { const u = dirOf(lat + i * 0.0003, lon + j * 0.0006), g = ground(hs, u, 2); if (g.river && (!r || g.w > r.g.w)) r = { u, g }; }
  check(!!r, `river: a river found near ${lat} ${lon}${r ? ` (${r.g.w.toFixed(2)} m deep, its surface ${r.g.h.toFixed(1)} m, running ${r.g.fe.toFixed(2)} E ${r.g.fn.toFixed(2)} N m/s)` : ''}`);
  if (r) {
    const flow = heading(r.u, r.g.fe, r.g.fn), t = norm(cross(r.u, flow));          // (across the flow)
    const a = go(r.u, t, -600), L = 1200, surf = r.g.h;
    // the river below and above the crossing, before
    const downs = [], ups = [];
    // (followed 5 m a step, found again within 10 m to either side where it bends: as the game traces it)
    const follow = (sign, out) => {
      let u = r.u, f = flow;
      for (let m = 0; m < 1500; m += 5) {
        const side = norm(cross(u, f)); let hit = null;
        for (const sd of [0, 3, -3, 6, -6, 10, -10]) { const q = go(go(u, f, 5 * sign), side, sd), g = ground(hs, q, 2); if (g.river) { hit = [q, g]; break; } }
        if (!hit) break;
        u = hit[0]; f = heading(u, hit[1].fe, hit[1].fn);
        if (m > 300 && m % 25 === 0) out.push(u);
      }
    };
    follow(1, downs); follow(-1, ups);
    const before = along(hs, a, t, L, 10);
    const walls = []; { const sd = norm(cross(r.u, t)); for (let m = 0; m <= L; m += 10) { const c = go(a, t, m); walls.push([ground(hs, go(c, sd, 33), 1).h, ground(hs, go(c, sd, -33), 1).h]); } }
    const { rec, dry } = cutInto(hs, a, t, L, 60, 150);
    const after = along(hs, a, t, L, 10);
    // (it fills to where it spills: the level is the river's surface, or lower where the ground beside the
    // cut is lower than that: the water would run out over it there)
    const L0 = rec.flood?.[0]?.[2] ?? NaN, inS = (m) => (rec.flood || []).some((q) => m > q[0] + 30 && m < q[1] - 30);
    const wet = after.filter((p) => p[2] > 0.5 && inS(p[0])), lvl = wet.length ? Math.max(...wet.map((p) => Math.abs(p[1] - L0))) : Infinity;
    check(L0 <= surf + 0.01 && wet.length >= 0.5 * after.length && lvl < 0.05, `river: the cut fills to where it spills (${wet.length} of ${after.length} places along it under water, within ${lvl.toFixed(2)} m of ${L0.toFixed(1)} m, the stream's surface ${surf.toFixed(1)} m; flood ${JSON.stringify(rec.flood?.map((s) => s.map((x) => Math.round(x))))})`);
    // (the spill: somewhere along the stretch the ground the cut's walls stand on (just outside either
    // lip) or the ground on its line stands at the level)
    let lip = before.reduce((m, p) => Math.min(m, Math.abs(p[1] - L0)), Infinity);
    for (let m = 0; m <= L; m += 10) for (const x of [33, -33]) lip = Math.min(lip, Math.abs(walls[m / 10][x > 0 ? 0 : 1] - L0));
    check(lip < 2, `river: ... the level is the lowest ground the cut's walls stand on (${lip.toFixed(2)} m from it)`);
    const downDry = downs.filter((u) => ground(hs, u, 4).w <= 0.01).length, upWet = ups.filter((u) => ground(hs, u, 4).w > 0).length;
    check(dry.length >= 1 && downs.length > 3 && downDry >= 0.8 * downs.length, `river: its bed below the crossing runs dry (${downDry} of ${downs.length} places 300 m to 1.5 km down it; ${dry.length} dry record(s) of ${dry.map((d) => d.pts.length)} points)`);
    check(ups.length === 0 || upWet >= 0.8 * ups.length, `river: above the crossing it runs on (${upWet} of ${ups.length} places still water)`);
    void before;
  }
}
console.log(failed ? `sword-water-test: ${failed} failed` : 'sword-water-test: all passed');
process.exit(failed ? 1 : 0);
