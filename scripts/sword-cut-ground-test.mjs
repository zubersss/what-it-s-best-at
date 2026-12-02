// The sword's cut in the ground and its water: the eight faults the cold review found (docs/briefs/sword-cut-review.md,
// part C; the reviewer's replays in scripts/review/sword-cut/), each a check on Haven's own land and water in Node
// (scripts/lib/havenWater.mjs) or on a made-up line of ground (no browser, about a minute):
//   1 hole    a cleave across a 25 m river: its water one level across the crossing, no hole in it
//   2 bed     the river's bed below the crossing runs dry across its whole width, and no tree, rock or tuft
//             springs up in it (hs.dried tells the placers)
//   3 lip     the water in a flooded cut never stands over the ground just outside its lips
//   4 ridge   a pit behind a ridge in the cut stays dry when the water spills lower on the other side
//   5 shore   a cut along a coast whose side reaches into the sea fills from the sea
//   6 rings   a cut resolved where the traveller stood far off fills as one resolved beside it, once the
//             finer water arrives (refineDeform, as the page does at a ring's arrival)
//   7 sea     a cleave out to sea carries a few flood stretches, not one a sample
//   8 qi      ground the Qi's plane shaves level is not darkened as a canyon's floor (hs.dug)
//   9 worker  a cut's water worked out in a terrain worker (a plain copy sent, its answer copied back by
//             RESOLVED, Terrain.resolveAsync) is the record the page would have worked out itself
//   node scripts/sword-cut-ground-test.mjs [--only 1,3] [--break hole|bed|lip|ridge|shore|rings|sea|qi|worker]
import { ringsAt, havenSource, dirOf, haven } from './lib/havenWater.mjs';
import { setMadeCover } from './lib/madeCover.mjs';
import { resolveDeform, refineDeform, makeDeform, dryRecords, plainDeform, RESOLVED, DEFORM_FAULT } from '../src/terrain/height/deform.js';
import { treeBlock, blockDeg, blockLon, TREE_FLOATS } from '../src/life/treeBlock.js';

const arg = (k) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null);
const BREAK = arg('--break'), ONLY = arg('--only') ? arg('--only').split(',').map(Number) : null;
if (BREAK) DEFORM_FAULT.on = BREAK;
const R = haven.radius;
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FAIL ' + what); } else console.log('ok   ' + what); };
const want = (n) => !ONLY || ONLY.includes(n);
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (u, t, m) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return norm([u[0] * c + t[0] * s, u[1] * c + t[1] * s, u[2] * c + t[2] * s]); };
const eastNorth = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]); e = [e[0] / l, e[1] / l, 0]; return [e, cross(u, e)]; };
const heading = (u, e, n) => { const [E, N] = eastNorth(u); return norm([E[0] * e + N[0] * n, E[1] * e + N[1] * n, E[2] * e + N[2] * n]); };
const at = (u, h) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const G = (hs, u, mw = 1) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, river: hs.waterDepth > 0 && (hs.flowE !== 0 || hs.flowN !== 0), still: hs.waterDepth > 0 && hs.flowE === 0 && hs.flowN === 0, fe: hs.flowE, fn: hs.flowN, dug: hs.dug, dried: hs.dried, slope: hs.baseSlope }; };
// the cut as the cleave makes it: resolved, put in, its dry records after it (as powers.js does)
const cutInto = (hs, a, b, width, depth) => {
  const rec = resolveDeform(hs, { kind: 'cut', a: at(a, G(hs, a).h), b: at(b, G(hs, b).h), width, depth }, haven);
  hs.addDeform(rec);
  for (const d of dryRecords(rec)) hs.addDeform(resolveDeform(hs, d, haven));
  return rec;
};
// a river followed down (or up: sign -1) its flow from u, every 5 m, found again within 10 m to either side
const follow = (hs, u, flow, metres, sign = 1) => {
  const out = []; let f = flow;
  for (let m = 0; m <= metres; m += 5) {
    const side = norm(cross(u, f)); let hit = null;
    for (const sd of [0, 3, -3, 6, -6, 10, -10]) { const q = go(go(u, f, 5 * sign), side, sd), g = G(hs, q, 2); if (g.river) { hit = [q, g]; break; } }
    if (!hit) break;
    u = hit[0]; f = heading(u, hit[1].fe, hit[1].fn); out.push([m, u, f]);
  }
  return out;
};

// ---- 1, 2. the cleave across the 25 m river at 52.68 S 11.25 E (river-hole2, wide-dry, bed-trees)
if (want(1) || want(2)) {
  const rings = ringsAt(-52.6732, 11.3272), hs = havenSource(rings), clean = havenSource(rings);
  const u0 = dirOf(-52.6802, 11.2492), g0 = G(hs, u0, 2), flow = heading(u0, g0.fe, g0.fn), t = norm(cross(u0, flow));
  const a = go(u0, t, -600), b = go(a, t, 1200);
  const below = follow(hs, u0, flow, 1500).filter(([m]) => m >= 300);
  // (the blocks of trees along the river below, and the trees in them before the cut)
  setMadeCover(hs, haven, -52.6802, 11.2492); hs.life = haven.life;
  const DEG = blockDeg(R), blocks = new Map(), rad = Math.PI / 180;
  for (const [, p] of below) { const lat = Math.asin(p[2]) / rad, lon = ((Math.atan2(p[1], p[0]) / rad) + 360) % 360, bi = Math.floor(lat / DEG), bj = Math.floor(lon / blockLon(bi, DEG)); blocks.set(bi + ',' + bj, [bi, bj]); }
  const trees = () => { const out = []; for (const [bi, bj] of blocks.values()) { const r = treeBlock(hs, bi, bj, haven.life.trees.spacing ?? 7); for (let k = 0, q = 0; k < r.count; k++, q += TREE_FLOATS) out.push(norm([r.origin[0] + r.trees[q], r.origin[1] + r.trees[q + 1], r.origin[2] + r.trees[q + 2]])); } return out; };
  const T0 = trees();
  const across = below.filter(([m]) => m % 100 === 0).map(([, u, f]) => { const sd = norm(cross(u, f)), xs = []; for (let x = -40; x <= 40; x += 1) { const q = go(u, sd, x); if (G(hs, q, 2).river) xs.push(q); } return xs; });
  const rec = cutInto(hs, a, b, 60, 150);
  if (want(1)) {
    const lv = (rec.flood || []).map((s) => s[2]), spread = lv.length ? Math.max(...lv) - Math.min(...lv) : Infinity;
    let worst = 0, where = 0, n = 0;
    for (let m = 540; m <= 680; m += 2) { const g = G(hs, go(a, t, m), 1); if (!(g.w > 0)) continue; n++; const d = Math.abs(g.h - Math.max(...lv)); if (d > worst) { worst = d; where = m; } }
    check(n > 60 && worst < 0.5, `1 hole: the water across the crossing stands at one level (${n} places of 71 wet, the worst ${worst.toFixed(1)} m off the level at ${where} m along)`);
    check(spread < 0.05 && rec.flood.length <= 2, `1 hole: one stretch of one water, not one a sample (${rec.flood?.length} stretches, levels ${spread.toFixed(3)} m apart)`);
  }
  if (want(2)) {
    const wet = across.map((xs) => xs.filter((q) => G(hs, q, 2).w > 0.05).length), width = across.map((xs) => xs.length);
    check(wet.length > 5 && wet.every((n) => n === 0), `2 bed: the river 300 m to 1.5 km below runs dry across its width (${width.join(',')} m wide; still wet ${wet.join(',')} m)`);
    const T1 = trees(), ranBefore = (d) => { clean.height(d[0], d[1], d[2], 4); return clean.waterDepth > 0; }, inBed = T1.filter(ranBefore).length;
    check(inBed === 0, `2 bed: no tree springs up in the dried bed (${inBed} of ${T1.length} trees there; ${T0.length} before)`);
    let dried = 0, all = 0; for (const xs of across) for (const q of xs) { all++; if (G(hs, q, 4).dried > 0.5) dried++; }
    check(all > 0 && dried === all, `2 bed: the placers are told where the bed has dried (hs.dried at ${dried} of ${all} places of the old bed)`);
  }
}

// ---- 3. the water never over the ground outside the lips (lip.mjs: three cleaves across rivers)
if (want(3)) {
  for (const [la, lo, rl, ro, width, depth] of [[-52.6732, 11.3272, -52.6802, 11.2492, 60, 150], [-58.508, 27.0977, null, null, 60, 150], [-58.508, 27.0977, null, null, 250, 1000]]) {
    const hs = havenSource(ringsAt(la, lo));
    let u0;
    if (rl != null) u0 = dirOf(rl, ro);
    else { let r = null; for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) { const u = dirOf(la + i * 0.0003, lo + j * 0.0006), q = G(hs, u, 2); if (q.river && (!r || q.w > r.q.w)) r = { u, q }; } u0 = r.u; }
    const q0 = G(hs, u0, 2), flow = heading(u0, q0.fe, q0.fn), t = norm(cross(u0, flow)), side = norm(cross(t, u0));
    const a = go(u0, t, -600), L = 1200, b = go(a, t, L), hw = width / 2;
    const outside = []; for (let m = 0; m <= L; m += 10) { const c = go(a, t, m); outside.push([m, G(hs, go(c, side, hw + 3)).h, G(hs, go(c, side, -hw - 3)).h]); }
    const rec = resolveDeform(hs, { kind: 'cut', a: at(a, G(hs, a).h), b: at(b, G(hs, b).h), width, depth }, haven);
    hs.addDeform(rec);
    let worst = { d: 0 }, wet = 0;
    for (const [m, l1, l2] of outside) {
      const c = go(a, t, m);
      for (const [x, gl] of [[hw - 4, l1], [-(hw - 4), l2]]) { const q = G(hs, go(c, side, x)); if (q.w > 0.5) { wet++; const d = q.h - gl; if (d > worst.d) worst = { d, m }; } }
    }
    check(wet > 20 && worst.d < 0.5, `3 lip: a cut ${width} m wide across the river near ${la} ${lo} (${wet} wet places by its walls): its water at most ${worst.d.toFixed(1)} m over the ground 3 m outside the lip beside it${worst.m != null ? ` (${worst.m} m along)` : ''}`);
  }
}

// ---- 4, 7. made-up ground along the equator, the cut running east from longitude 0 (spill-pass1)
const lineSource = (g, water, Rr = 250000) => ({
  radius: Rr, waterDepth: 0, flowE: 0, flowN: 0, dug: 0, dried: 0, waterZoomAt: () => Infinity,
  height(x, y) { const m = Math.atan2(y, x) * Rr, w = water(m); if (w) { this.waterDepth = 1; this.flowE = 0; this.flowN = w === 'river' ? 1 : 0; return w === 'river' ? 100 : 0; } this.waterDepth = 0; this.flowE = 0; this.flowN = 0; return g(m); },
});
const alongLine = (rec, hs, world, ms) => {
  const op = makeDeform(world); op.add(rec);
  return ms.map((m) => {
    const t = m / world.radius, x = Math.cos(t), y = Math.sin(t);
    const c = { x, y, z: 0, px: x * world.radius, py: y * world.radius, pz: 0, h: 0, slope: 0, minWL: 2, water: 0, flowE: 0, flowN: 0, dem: null, dug: 0, map: null };
    c.h = hs.height(x, y, 0, 2); c.water = hs.waterDepth; c.flowE = hs.flowE; c.flowN = hs.flowN;
    op(c); return { m, water: c.water, surface: c.h };
  });
};
if (want(4)) {
  const world = { radius: 250000, terrain: { minAltitude: -100 } };
  const hs = lineSource((m) => (m < 300 ? 100 : m < 400 ? 140 : m < 700 ? 105 : m < 800 ? 70 : 105), (m) => (m >= 494 && m <= 499 ? 'river' : null));
  const L = 1000, rec = resolveDeform(hs, { kind: 'cut', a: [250000, 0, 0], b: [250000 * Math.cos(L / 250000), 250000 * Math.sin(L / 250000), 0], width: 20, depth: 50 }, world);
  const pts = alongLine(rec, hs, world, [150, 250, 450, 600, 750]);
  check(pts[0].water === 0 && pts[1].water === 0 && pts.slice(2).every((p) => Math.abs(p.surface - 70) < 0.1), `4 ridge: behind the ridge the cut stays dry, the river's side fills to where it spills (70 m): ${pts.map((p) => `${p.m}:${p.water > 0 ? p.surface.toFixed(0) : 'dry'}`).join(' ')}`);
}
if (want(7)) {
  // a cut 20 km long from the land out to sea: the sea's samples are all one water
  const world = { radius: 250000, terrain: { minAltitude: -2000 } };
  const hs = lineSource((m) => 30 - m * 0.01, (m) => (m > 1000 ? 'sea' : null));
  const L = 20000, rec = resolveDeform(hs, { kind: 'cut', a: [250000, 0, 0], b: [250000 * Math.cos(L / 250000), 250000 * Math.sin(L / 250000), 0], width: 250, depth: 1000 }, world);
  check(Array.isArray(rec.flood) && rec.flood.length <= 2, `7 sea: a cleave 20 km out to sea carries ${rec.flood?.length} flood stretch(es) (one a sample of sea before)`);
}

// ---- 5. a cut along the coast at 62.5 S, its side reaching into the sea (shore-wall)
if (want(5)) {
  const lat = -62.5, lon = 28.5, hs = havenSource(ringsAt(lat, lon));
  const shoreOn = (la) => { const u0 = dirOf(la, lon - 0.4), t = heading(u0, 1, 0); let m = 0; for (; m < 40000; m += 10) if (G(hs, go(u0, t, m), 4).still) break; let lo = m - 10, hi = m; while (hi - lo > 0.5) { const md = (lo + hi) / 2; if (G(hs, go(u0, t, md)).still) hi = md; else lo = md; } return go(u0, t, lo); };
  const s0 = shoreOn(lat - 0.004), s1 = shoreOn(lat + 0.004);
  const along = norm([s1[0] - s0[0], s1[1] - s0[1], s1[2] - s0[2]]), mid = norm([(s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2, (s0[2] + s1[2]) / 2]);
  const t = norm(cross(cross(mid, along), mid)), seaward = norm(cross(t, mid));
  const sw = G(hs, go(mid, seaward, 80), 4).still ? seaward : seaward.map((v) => -v);
  const centre = go(mid, sw, -40), L = 900, a = go(centre, t, -L / 2), b = go(centre, t, L / 2);
  const rec = resolveDeform(hs, { kind: 'cut', a: at(a, G(hs, a).h), b: at(b, G(hs, b).h), width: 120, depth: 400 }, haven);
  hs.addDeform(rec);
  const row = []; let dry = 0; for (let x = -50; x <= 30; x += 10) { const q = G(hs, go(go(a, t, L / 2), sw, x)); row.push(`${x}:${q.h.toFixed(0)}${q.w > 0 ? 'w' : ''}`); if (!(q.w > 0) || Math.abs(q.h) > 0.6) dry++; }
  check(dry === 0, `5 shore: a cut along the coast whose side reaches into the sea fills to the sea's level (${row.join(' ')}; flood ${JSON.stringify(rec.flood?.map((s) => s.map((v) => Math.round(v))))})`);
}

// ---- 6. the same cleave across the 3.5 m stream at 58.508 S 27.098 E, resolved from 20 km off (ring-dep2)
if (want(6)) {
  const nearRings = ringsAt(-58.508, 27.0977), near = havenSource(nearRings);
  let rr = null; for (let i = -12; i <= 12 && !rr; i++) for (let j = -12; j <= 12; j++) { const u = dirOf(-58.508 + i * 0.0003, 27.0977 + j * 0.0006), q = G(near, u, 2); if (q.river && (!rr || q.w > rr.q.w)) rr = { u, q }; }
  const flow = heading(rr.u, rr.q.fe, rr.q.fn), t = norm(cross(rr.u, flow)), a = go(rr.u, t, -600), b = go(a, t, 1200);
  const mk = () => ({ kind: 'cut', a: at(a, 0), b: at(b, 0), width: 60, depth: 150 });
  const r1 = resolveDeform(near, mk(), haven);
  // the page, its traveller 20 km north: rings round there; the record resolved with them, put in
  const farRings = ringsAt(-58.508 + 4.6, 27.0977), page = havenSource(farRings);
  const r2 = resolveDeform(page, mk(), haven);
  const before = JSON.stringify(r2.flood);
  page.addDeform(r2);
  // ... then the traveller flies to it: the finer rings arrive, the page refines the record
  nearRings.forEach((m, slot) => { if (m) page.setRing(slot, { data: new Int16Array(m.W * m.W), width: m.W, height: m.W, zoom: m.zoom, tx: m.tx, ty: m.ty, waterOnly: true, water: m.packed }); });
  const res = refineDeform(page, r2, haven);
  const lv = (r) => (r.flood || []).map((s) => s[2].toFixed(1)).join(',');
  check(before === 'null' && res && res.changed && lv(r2) === lv(r1) && (r2.dryPts || []).length === (r1.dryPts || []).length && res.dry.length === (r1.dryPts || []).length,
    `6 rings: resolved from 20 km off (flood ${before}), refined when the fine water arrives: flood at ${lv(r2) || 'none'} m and ${(r2.dryPts || []).length} dry record(s) (${res?.dry?.length} new), as resolved beside it (${lv(r1)} m, ${(r1.dryPts || []).length})`);
  // (and nothing to do when nothing finer has come: the second time asks no height)
  const again = refineDeform(page, r2, haven);
  check(again && !again.changed && again.asked === 0, `6 rings: refined again with the same rings: nothing changes, no height asked (${again?.asked})`);
  // the page's ground at the crossing: the cut holds water
  for (const d of res?.dry || []) page.addDeform(resolveDeform(page, d, haven));
  page.setDeforms(page.deforms);
  let wet = 0; for (let m = 560; m <= 640; m += 8) if (G(page, go(a, t, m), 1).w > 0) wet++;
  check(wet >= 9, `6 rings: the page's cut at the crossing holds water after the refinement (${wet} of 11 places)`);
}

// ---- 8. the Qi's plane shaves the hills in a valley at 58.68 S 26.99 E (qi-dug)
if (want(8)) {
  const la = -58.68, lo = 26.99, hs = havenSource(ringsAt(la, lo));
  const c0 = dirOf(la, lo), [E, N] = eastNorth(c0);
  let aim = null; for (let x = -1500; x <= 1500; x += 50) for (let y = -1500; y <= 1500; y += 50) { const u = go(go(c0, E, x), N, y), h = hs.height(u[0], u[1], u[2], 4); if (hs.waterDepth === 0 && (!aim || h < aim.h)) aim = { u, h }; }
  const a = go(aim.u, E, -2500), b = go(aim.u, E, 2500);
  const rec = resolveDeform(hs, { kind: 'plane', a: a.map((v) => v * R), b: b.map((v) => v * R), span: 500, n: aim.u, d: R + aim.h + 2, shave: 300 }, haven);
  hs.addDeform(rec);
  let shaved = 0; const deep = [];
  for (let x = -2400; x <= 2400; x += 40) for (let y = -480; y <= 480; y += 40) { const u = go(go(aim.u, E, x), N, y); hs.height(u[0], u[1], u[2], 4); if (hs.baseSlope < 0.05 && hs.dug > 2) deep.push(hs.dug); }
  // (shaved level: lower than before by more than 2 m, and level)
  const clean = havenSource(ringsAt(la, lo));
  for (let x = -2400; x <= 2400; x += 40) for (let y = -480; y <= 480; y += 40) { const u = go(go(aim.u, E, x), N, y); const h0 = clean.height(u[0], u[1], u[2], 4), h1 = hs.height(u[0], u[1], u[2], 4); if (h0 - h1 > 2 && hs.baseSlope < 0.05) shaved++; }
  check(shaved > 1000 && deep.length === 0, `8 qi: ${shaved} places shaved level by the plane, ${deep.length} of them darkened as a canyon's floor (hs.dug over 2 m)`);
}

// ---- 9. the worker's answer: the river crossing of 1 (a flood, dry records), resolved on the page and the worker's way
if (want(9)) {
  const rings = ringsAt(-52.6732, 11.3272), page = havenSource(rings), worker = havenSource(rings);
  const u0 = dirOf(-52.6802, 11.2492), g0 = G(page, u0, 2), flow = heading(u0, g0.fe, g0.fn), t = norm(cross(u0, flow));
  const a = go(u0, t, -600), b = go(a, t, 1200);
  const mk = () => ({ kind: 'cut', a: at(a, G(page, a).h), b: at(b, G(page, b).h), width: 40, depth: 120 });
  const own = resolveDeform(page, mk(), haven);
  // (the worker's way: a plain copy through the structured clone a message makes, resolved there, its answer
  // sent back the same way and copied onto the page's record by the one list)
  const rec = mk(), sent = structuredClone(plainDeform(rec));
  resolveDeform(worker, sent, haven);
  const back = structuredClone(Object.fromEntries(RESOLVED.map((k) => [k, sent[k]])));
  if (BREAK === 'worker') delete back.dryPts;
  for (const k of RESOLVED) if (back[k] !== undefined) rec[k] = back[k];
  const keys = (r) => Object.keys(r).filter((k) => r[k] !== undefined).sort().join(',');
  const same = keys(own) === keys(rec) && Object.keys(own).every((k) => JSON.stringify(own[k]) === JSON.stringify(rec[k]));
  check(same && Array.isArray(own.flood) && (own.dryPts || []).length > 0,
    `9 worker: the cut resolved in a worker is the page's own record (fields ${keys(rec)}; flood ${(own.flood || []).length} stretch(es), ${(own.dryPts || []).length} dry run(s))`);
  // (and the dry records made from it are the same)
  check(JSON.stringify(dryRecords(own).map(plainDeform)) === JSON.stringify(dryRecords(rec).map(plainDeform)), '9 worker: its dry records are the same');
}

console.log(failed ? `sword-cut-ground-test: ${failed} failed` : 'sword-cut-ground-test: all passed');
process.exit(failed ? 1 : 0);
